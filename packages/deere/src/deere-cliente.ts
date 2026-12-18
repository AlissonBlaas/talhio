/** Erro da John Deere com um código estável para a API traduzir em resposta. */
export class DeereErro extends Error {
  constructor(
    readonly codigo: 'DEERE_LIMITE' | 'DEERE_TERMOS' | 'DEERE_SEM_ACESSO' | 'DEERE_NAO_ENCONTRADO' | 'DEERE_ERRO',
    mensagem: string,
    readonly status: number,
    /** Rota que falhou (sem endereço-base nem parâmetros), para achar o problema nos logs. */
    readonly rota?: string,
    /** Texto que a Deere mandou junto de um 401/403 (diz a licença e os escopos que faltam). Só para o log, nunca vai ao app. */
    readonly detalhe?: string,
  ) {
    super(mensagem);
    this.name = 'DeereErro';
  }
}

export const ACEITA_JSON = 'application/vnd.deere.axiom.v3+json';

export interface ClienteDeereConfig {
  baseUrl: string;
  /** Token de acesso válido da fazenda (a renovação fica no backend). */
  obterToken: (orgId: string) => Promise<string>;
  http?: typeof fetch;
  /** Espera entre tentativas; os testes trocam por uma versão instantânea. */
  esperar?: (ms: number) => Promise<void>;
  /** Recebe uma linha por chamada à John Deere (rota, resposta, tempo, quantos itens). Nunca leva token nem dado da fazenda. */
  registrar?: (linha: string) => void;
  /**
   * Recebe cada chamada já terminada, em números (para contar por rota e avisar só das que falharam ou demoraram,
   * sem uma linha de log por chamada). Uma por tentativa.
   */
  aoChamar?: (chamada: ChamadaDeere) => void;
  /**
   * Teto de chamadas por fazenda na última hora (padrão `CHAMADAS_POR_HORA`). A partir de 80% dele, as leituras que
   * não são do ao vivo (passado, horas, operações, mapa) esperam a vez, até 2 min cada; a posição e o estado das
   * máquinas e tudo o que é escrita passam sempre. Ninguém recebe erro por causa do teto.
   */
  chamadasPorHora?: number;
  /** Chamado uma vez por hora e por fazenda quando ela passa do teto. */
  aoApertar?: (orgId: string, usadas: number, teto: number) => void;
  /** Consultas simultâneas à John Deere somando todas as fazendas (padrão `SIMULTANEAS_NO_TOTAL`). Por fazenda são sempre 6. */
  simultaneasNoTotal?: number;
}

/** Uma chamada à John Deere, terminada. Sem token, sem parâmetros e sem dado da fazenda. */
export interface ChamadaDeere {
  metodo: string;
  /** Caminho sem o endereço do servidor e sem os parâmetros (ex.: "/organizations/1/fields/2/fieldOperations"). */
  rota: string;
  /** Resposta HTTP; nulo = não houve resposta (prazo estourado, rede). */
  status: number | null;
  ms: number;
  /** A fazenda (o id do Talhio) que fez a chamada. */
  orgId?: string;
  /** Quanto a chamada esperou pela vez na nossa fila (no máximo 6 ao mesmo tempo) ANTES de ir à John Deere. Não entra em `ms`. */
  esperaMs?: number;
  /** Os parâmetros do endereço (datas, filtros), sem o "?". Só para explicar uma falha no log; nunca levam token. */
  consulta?: string;
}

type Pagina<T> = { values?: T; links?: { rel: string; uri: string }[] };

const TENTATIVAS = 3;
/**
 * No máximo estas consultas à John Deere ao mesmo tempo POR FAZENDA (as demais esperam na fila): evita 429 e não trava
 * o servidor. Era um limite só para o servidor inteiro: com várias fazendas, todas disputavam as mesmas 6 vagas e, no
 * teste de carga, a partir de umas 5 fazendas as consultas ao vivo esperavam segundos atrás das das outras (com 10, a
 * fila nunca esvaziava).
 */
export const SIMULTANEAS_POR_FAZENDA = 6;
/** E no máximo estas no servidor inteiro, somando todas as fazendas (`ClienteDeereConfig.simultaneasNoTotal` troca). */
export const SIMULTANEAS_NO_TOTAL = 24;
/**
 * Teto padrão de chamadas por fazenda e por hora: umas 3 vezes o que uma fazenda de 30 tratores (6 trabalhando) gasta
 * com alguém olhando o tempo todo (uns 14 mil: só a posição de cada máquina andando, a cada 2 s, são 1.800 por hora).
 * É um freio para defeito ou abuso, não para o uso normal.
 */
export const CHAMADAS_POR_HORA = 40_000;
/** A partir desta parte do teto, o que não é ao vivo espera. */
const APERTO = 0.8;
const ESPERA_MAXIMA_NO_APERTO_MS = 2 * 60_000;
/** Uma consulta que não responde nesse tempo é cortada, para não deixar a tela esperando. */
const PRAZO_MS = 20_000;
const PAGINAS_MAX = 50;

/** GET na API da John Deere: token da fazenda, paginação pelo link `nextPage` e nova tentativa em 429/503. */
export class ClienteDeere {
  private readonly http: typeof fetch;
  private readonly semFila: typeof fetch;
  private ativas = 0;
  private readonly ativasPorFazenda = new Map<string, number>();
  private readonly fila: { orgId: string; vez: () => void }[] = [];
  /** Consultas de leitura idênticas em andamento: quem pede a mesma coisa junto recebe a mesma resposta. */
  private readonly emAndamento = new Map<string, Promise<unknown>>();
  private readonly esperar: (ms: number) => Promise<void>;

  constructor(private readonly cfg: ClienteDeereConfig) {
    const base = cfg.http ?? fetch;
    this.semFila = base;
    // Toda chamada passa pela fila (limite de concorrência) e tem prazo.
    this.http = (async (url, init) => {
      // Arquivo do export: não é de uma fazenda em particular para a fila (conta só no total).
      await this.entrar('');
      try {
        return await base(url, { ...init, signal: init?.signal ?? AbortSignal.timeout(PRAZO_MS) });
      } finally {
        this.sair('');
      }
    }) as typeof fetch;
    this.esperar = cfg.esperar ?? ((ms) => new Promise((ok) => setTimeout(ok, ms)));
  }

  /** Um recurso só. `caminho` começa com "/" (ex.: "/organizations/1/fields/2"). */
  async obter<T>(orgId: string, caminho: string, cabecalhos?: Record<string, string>): Promise<T> {
    return this.pedir<T>(orgId, caminho.startsWith('http') ? caminho : `${this.cfg.baseUrl}${caminho}`, undefined, false, ACEITA_JSON, cabecalhos);
  }

  /** Como `obter`, pedindo à Deere a lista inteira numa resposta só (sem paginar). Usado nas medições da máquina. */
  async obterCompleto<T>(orgId: string, caminho: string): Promise<T> {
    return this.pedir<T>(orgId, caminho.startsWith('http') ? caminho : `${this.cfg.baseUrl}${caminho}`, undefined, false, ACEITA_JSON, { 'x-deere-no-paging': 'true' });
  }

  /** Todos os itens de uma lista, seguindo as páginas. */
  async listar<T>(orgId: string, caminho: string, aceita?: string, cabecalhos?: Record<string, string>): Promise<T[]> {
    const itens: T[] = [];
    let proxima: string | null = caminho.startsWith('http') ? caminho : `${this.cfg.baseUrl}${caminho}`;
    for (let i = 0; proxima && i < PAGINAS_MAX; i++) {
      const pagina: Pagina<T | T[]> = await this.pedir<Pagina<T | T[]>>(orgId, proxima, undefined, false, aceita, cabecalhos);
      // Algumas APIs devolvem `values` como lista, outras como um objeto só.
      const valores = pagina.values === undefined ? [] : Array.isArray(pagina.values) ? pagina.values : [pagina.values];
      itens.push(...(valores as T[]));
      proxima = pagina.links?.find((l) => l.rel === 'nextPage')?.uri ?? null;
    }
    return itens;
  }

  /**
   * POST de um recurso novo. A Deere responde 201 com o endereço do recurso no cabeçalho `Location`; devolve o id
   * (último trecho) ou, se não houver, o `id` do corpo. `base` troca a raiz (o export fica em /isg, não em /platform).
   */
  async criar(orgId: string, caminho: string, corpo: unknown, opcoes: { base?: string; cabecalhos?: Record<string, string> } = {}): Promise<string | null> {
    const resposta = await this.pedir<Response>(orgId, `${opcoes.base ?? this.cfg.baseUrl}${caminho}`, { method: 'POST', corpo, cabecalhos: opcoes.cabecalhos }, true);
    const local = resposta.headers.get('Location');
    if (local) return local.split('/').filter(Boolean).pop() ?? null;
    const texto = await resposta.text().catch(() => '');
    try {
      const id = (JSON.parse(texto) as { id?: unknown }).id;
      return typeof id === 'string' || typeof id === 'number' ? String(id) : null;
    } catch {
      return null;
    }
  }

  /** PUT: troca um recurso que já existe (a Deere responde 204, sem corpo). */
  async atualizar(orgId: string, caminho: string, corpo: unknown): Promise<void> {
    await this.pedir<Response>(orgId, `${this.cfg.baseUrl}${caminho}`, { method: 'PUT', corpo }, true);
  }

  /** DELETE. O que não existe mais (404) sobe como `DEERE_NAO_ENCONTRADO`: quem chama decide se isso é erro. */
  async apagar(orgId: string, caminho: string): Promise<void> {
    await this.pedir<Response>(orgId, `${this.cfg.baseUrl}${caminho}`, { method: 'DELETE', corpo: undefined }, true);
  }

  /** GET que devolve o corpo como texto (a API ISO 15143-3 responde em XML). */
  async texto(orgId: string, url: string, aceita: string): Promise<string> {
    return (await this.pedir<Response>(orgId, url, undefined, true, aceita)).text();
  }

  /** Baixa um arquivo de endereço assinado (sem token: o endereço já carrega a permissão). */
  async baixar(url: string): Promise<Uint8Array> {
    const inicio = Date.now();
    const resposta = await this.http(url);
    this.cfg.registrar?.(`GET arquivo do export -> ${resposta.status} em ${Date.now() - inicio} ms`);
    this.cfg.aoChamar?.({ metodo: 'GET', rota: 'arquivo do export', status: resposta.status, ms: Date.now() - inicio });
    if (!resposta.ok) throw new DeereErro('DEERE_ERRO', `Não consegui baixar o arquivo da John Deere (${resposta.status}).`, resposta.status);
    return new Uint8Array(await resposta.arrayBuffer());
  }

  /** Chamadas de cada fazenda, minuto a minuto, na última hora. */
  private readonly porMinuto = new Map<string, { minuto: number; n: number }[]>();
  private readonly avisadaEm = new Map<string, number>();

  /** Quantas chamadas a fazenda fez na última hora. */
  chamadasNaUltimaHora(orgId: string, agora = Date.now()): number {
    const minutoAtual = Math.floor(agora / 60_000);
    const lista = this.porMinuto.get(orgId);
    if (!lista) return 0;
    while (lista.length && lista[0]!.minuto <= minutoAtual - 60) lista.shift();
    let total = 0;
    for (const m of lista) total += m.n;
    return total;
  }

  private contar(orgId: string): void {
    const minuto = Math.floor(Date.now() / 60_000);
    let lista = this.porMinuto.get(orgId);
    if (!lista) this.porMinuto.set(orgId, (lista = []));
    const ultimo = lista[lista.length - 1];
    if (ultimo && ultimo.minuto === minuto) ultimo.n++;
    else lista.push({ minuto, n: 1 });
    const teto = this.cfg.chamadasPorHora ?? CHAMADAS_POR_HORA;
    const usadas = this.chamadasNaUltimaHora(orgId);
    if (usadas > teto && Date.now() - (this.avisadaEm.get(orgId) ?? 0) >= 3_600_000) {
      this.avisadaEm.set(orgId, Date.now());
      this.cfg.aoApertar?.(orgId, usadas, teto);
    }
  }

  /** É leitura do ao vivo (posição e estado da máquina)? Essas nunca esperam pelo teto. */
  private aoVivo(url: string): boolean {
    return url.includes('lastKnown=true') || url.includes('/deviceStateReports');
  }

  /** Perto do teto da fazenda, a leitura que não é do ao vivo espera a hora andar (até 2 min), e então vai. */
  private async esperarOTeto(orgId: string, url: string): Promise<void> {
    if (this.aoVivo(url)) return;
    const teto = this.cfg.chamadasPorHora ?? CHAMADAS_POR_HORA;
    for (let esperado = 0; esperado < ESPERA_MAXIMA_NO_APERTO_MS && this.chamadasNaUltimaHora(orgId) >= teto * APERTO; esperado += 5_000) await this.esperar(5_000);
  }

  private temVaga(orgId: string): boolean {
    return this.ativas < (this.cfg.simultaneasNoTotal ?? SIMULTANEAS_NO_TOTAL) && (this.ativasPorFazenda.get(orgId) ?? 0) < SIMULTANEAS_POR_FAZENDA;
  }

  private ocupar(orgId: string): void {
    this.ativas++;
    this.ativasPorFazenda.set(orgId, (this.ativasPorFazenda.get(orgId) ?? 0) + 1);
  }

  private entrar(orgId: string): Promise<void> {
    if (this.temVaga(orgId)) {
      this.ocupar(orgId);
      return Promise.resolve();
    }
    return new Promise((vez) => this.fila.push({ orgId, vez }));
  }

  private sair(orgId: string): void {
    this.ativas--;
    const dela = (this.ativasPorFazenda.get(orgId) ?? 1) - 1;
    if (dela > 0) this.ativasPorFazenda.set(orgId, dela);
    else this.ativasPorFazenda.delete(orgId);
    // A vaga vai para quem espera há mais tempo E pode entrar (a fazenda dele tem vaga): uma fazenda com muita
    // consulta na fila não segura a vez das outras.
    for (let i = 0; i < this.fila.length && this.ativas < (this.cfg.simultaneasNoTotal ?? SIMULTANEAS_NO_TOTAL); i++) {
      const esperando = this.fila[i]!;
      if (!this.temVaga(esperando.orgId)) continue;
      this.fila.splice(i--, 1);
      this.ocupar(esperando.orgId);
      esperando.vez();
    }
  }

  private pedir<T>(orgId: string, url: string, envio?: { method: string; corpo: unknown; cabecalhos?: Record<string, string> }, bruto = false, aceita: string = ACEITA_JSON, extras?: Record<string, string>): Promise<T> {
    if (envio || bruto) return this.executar<T>(orgId, url, envio, bruto, aceita, extras);
    const chave = `${orgId}|${aceita}|${url}`;
    const igual = this.emAndamento.get(chave) as Promise<T> | undefined;
    if (igual) return igual;
    const nova = this.executar<T>(orgId, url, envio, bruto, aceita, extras).finally(() => this.emAndamento.delete(chave));
    this.emAndamento.set(chave, nova);
    return nova;
  }

  private async executar<T>(orgId: string, url: string, envio?: { method: string; corpo: unknown; cabecalhos?: Record<string, string> }, bruto = false, aceita: string = ACEITA_JSON, extras?: Record<string, string>): Promise<T> {
    const rota = url.replace(this.cfg.baseUrl, '').replace(/^https?:\/\/[^/]+/, '').split('?')[0];
    const metodo = envio?.method ?? 'GET';
    const consulta = url.split('?')[1];
    // Para o log: caminho com os parâmetros (datas, filtros), sem o endereço do servidor.
    const alvo = `${envio?.method ?? 'GET'} ${url.replace(/^https?:\/\/[^/]+/, '')}`;
    for (let tentativa = 1; ; tentativa++) {
      // O tempo da chamada conta só a John Deere: a espera pela vez na nossa fila é medida à parte (`esperaMs`). Antes
      // as duas iam somadas, e uma rajada nossa aparecia no log como "John Deere lenta".
      const token = await this.cfg.obterToken(orgId);
      const pedido = Date.now();
      // Só leitura espera pelo teto; o que a pessoa mandou fazer (criar, trocar, apagar) vai na hora.
      if (!envio) await this.esperarOTeto(orgId, url);
      this.contar(orgId);
      await this.entrar(orgId);
      const inicio = Date.now();
      const esperaMs = inicio - pedido;
      let resposta: Response;
      try {
        resposta = await this.semFila(url, {
          signal: AbortSignal.timeout(PRAZO_MS),
          method: envio?.method ?? 'GET',
          headers: {
            Authorization: `Bearer ${token}`,
            Accept: aceita,
            ...extras,
            ...(envio ? { 'Content-Type': ACEITA_JSON, ...envio.cabecalhos } : {}),
          },
          ...(envio ? { body: JSON.stringify(envio.corpo) } : {}),
        });
      } catch (erro) {
        this.sair(orgId);
        this.cfg.registrar?.(`${alvo} -> SEM RESPOSTA em ${Date.now() - inicio} ms (${erro instanceof Error ? erro.name : 'erro'})`);
        this.cfg.aoChamar?.({ metodo, rota: rota ?? '', status: null, ms: Date.now() - inicio, consulta, esperaMs, orgId });
        throw erro;
      }
      this.sair(orgId);
      const ms = Date.now() - inicio;
      this.cfg.aoChamar?.({ metodo, rota: rota ?? '', status: resposta.status, ms, consulta, esperaMs, orgId });
      if (resposta.ok) {
        if (bruto) {
          this.cfg.registrar?.(`${alvo} -> ${resposta.status} em ${ms} ms`);
          return resposta as unknown as T;
        }
        const corpo = (await resposta.json()) as T;
        if (this.cfg.registrar) {
          const valores = (corpo as { values?: unknown } | null)?.values;
          const itens = Array.isArray(valores) ? valores : valores ? [valores] : [];
          const primeiro = itens[0];
          this.cfg.registrar(`${alvo} -> ${resposta.status} em ${ms} ms, ${itens.length} item(ns)${primeiro && typeof primeiro === 'object' ? `, campos: ${Object.keys(primeiro).join(',')}` : ''}`);
        }
        return corpo;
      }
      this.cfg.registrar?.(`${alvo} -> ${resposta.status} em ${ms} ms${tentativa > 1 ? ` (tentativa ${tentativa})` : ''}`);

      const repetivel = resposta.status === 429 || resposta.status === 503;
      if (repetivel && tentativa < TENTATIVAS) {
        const segundos = Number(resposta.headers.get('Retry-After'));
        await this.esperar((Number.isFinite(segundos) && segundos > 0 ? Math.min(segundos, 8) : tentativa * 2) * 1000);
        continue;
      }
      if (resposta.status === 429 || resposta.status === 503) throw new DeereErro('DEERE_LIMITE', 'A John Deere está limitando as consultas. Tente de novo em instantes.', resposta.status, rota);
      if (resposta.status === 403 && resposta.headers.get('X-Deere-Terms-Location')) {
        throw new DeereErro('DEERE_TERMOS', 'O dono da organização precisa aceitar os novos termos da John Deere.', 403, rota);
      }
      if (resposta.status === 401 || resposta.status === 403) {
        const detalhe = (await resposta.text().catch(() => '')).replace(/\s+/g, ' ').trim().slice(0, 400) || undefined;
        throw new DeereErro('DEERE_SEM_ACESSO', 'A John Deere negou o acesso. Confira a conexão em Config.', resposta.status, rota, detalhe);
      }
      if (resposta.status === 404) throw new DeereErro('DEERE_NAO_ENCONTRADO', 'A John Deere não encontrou esse dado.', 404, rota);
      // 400 e 409 trazem no corpo o motivo da recusa (campo inválido, id repetido): vai para o log, nunca para o app.
      const motivo = envio ? (await resposta.text().catch(() => '')).replace(/\s+/g, ' ').trim().slice(0, 600) || undefined : undefined;
      if (motivo) this.cfg.registrar?.(`${alvo} -> motivo da recusa: ${motivo}`);
      throw new DeereErro('DEERE_ERRO', `A John Deere respondeu ${resposta.status}.`, resposta.status, rota, motivo);
    }
  }
}
