import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { Worker } from 'node:worker_threads';
import type { TrechoDoCaminho } from './caminho';
import type { CoberturaDoTalhao } from './cobertura';
import type { ContasDoCaminhoGuardado, ContasDoDia, PedidoDeContas, PontoDoCaminho } from './deere-provedor';
import type { TalhaoExterno } from './tipos';

/**
 * Fila ÚNICA do processo para refazer os dias passados: uma fazenda por vez. Sem isto, várias fazendas mudando juntas
 * (ou todas ao subir a API) somavam as contas pesadas na mesma máquina de 2 núcleos.
 */
let fila: Promise<unknown> = Promise.resolve();

export function naFilaDoRefazer<T>(tarefa: () => Promise<T>): Promise<T> {
  const vez = fila.then(tarefa, tarefa);
  fila = vez.catch(() => undefined);
  return vez;
}

/**
 * Quem faz as contas pesadas do caminho de uma máquina num dia, para um conjunto de talhões e larguras das passadas.
 * Ver `fazerContas` (`deere-provedor.ts`): é a mesma conta, só muda ONDE ela roda.
 */
export interface ContasDosDias {
  /** Dia passado, a partir do caminho guardado (`refazerPeloCaminho`). */
  guardado(trechos: TrechoDoCaminho[], largura: number | null | undefined): Promise<ContasDoCaminhoGuardado>;
  /** Dia inteiro, a partir dos pontos lidos da John Deere (busca do passado). */
  doDia(pontos: PontoDoCaminho[], largura: number | null | undefined): Promise<ContasDoDia>;
  /** Só a cobertura (o dia de hoje, que cresce enquanto a máquina trabalha). */
  /** `chave` (máquina e dia): a thread guarda a cobertura em construção e só acrescenta os pontos novos. */
  cobertura(pontos: { t: number; lng: number; lat: number; kmh: number }[], largura: number | null | undefined, chave?: string): Promise<CoberturaDoTalhao[]>;
}

/**
 * A vez de cada pedido na thread de contas. A thread faz uma conta por vez e não interrompe a que começou, mas entre
 * uma e outra atende primeiro a mais urgente: a cobertura de HOJE (alguém está olhando o mapa) passa na frente da
 * busca do passado, e as duas passam na frente do recálculo de todos os dias. Assim, com um recálculo de minutos em
 * curso, a tela espera no máximo a conta de um dia que já estava rodando (um ou dois segundos), nunca a fila inteira.
 */
export type VezNaThread = 'hoje' | 'passado' | 'refazer';
const ORDEM: Record<VezNaThread, number> = { hoje: 0, passado: 1, refazer: 2 };

/** O arquivo compilado da thread, ao lado deste (`dist/refazer-trabalhador.js`). */
export const ARQUIVO_DA_THREAD = join(__dirname, 'refazer-trabalhador.js');

/**
 * A thread guarda os talhões dos últimos conjuntos usados, para não recebê-los de novo a cada conta. O número de cada
 * conjunto não muda enquanto a lista de talhões e o mapa de larguras forem os mesmos objetos (horas): as máscaras e as
 * coberturas em construção da thread são guardadas por esse número e continuam valendo mesmo que os talhões tenham de
 * ser mandados de novo.
 */
const CONJUNTOS_GUARDADOS = 24;

interface Conjunto {
  id: number;
  talhoes: TalhaoExterno[];
  larguras: Map<string, number>;
}

interface Tarefa {
  ordem: number;
  seq: number;
  conjunto: Conjunto;
  pedido: PedidoDeContas;
  compacto?: Float64Array;
  /** Quando entrou na fila. */
  em: number;
  resolve: (resultado: unknown) => void;
  reject: (erro: Error) => void;
}

/**
 * A thread de contas (worker_threads): UMA por processo, uma conta por vez. A grade de cobertura de um dia leva de
 * décimos de segundo a segundos de processador; feita na thread da API, ninguém era atendido enquanto isso. Nasce no
 * primeiro pedido e morre depois de `ociosaMs` (5 min) sem trabalho, levando as máscaras e as coberturas em construção que guardava. Se a thread não abre ou cai, o pedido dá erro: nunca
 * cai de volta para a thread da API.
 */
export class ThreadDeContas {
  private thread: Worker | null = null;
  private readonly espera: Tarefa[] = [];
  private emCurso: Tarefa | null = null;
  private seq = 0;
  private proximoConjunto = 1;
  /** O número de cada conjunto (por identidade da lista de talhões e do mapa de larguras) e os que a thread viva já recebeu. */
  private readonly conjuntos = new WeakMap<TalhaoExterno[], WeakMap<Map<string, number>, Conjunto>>();
  private readonly recebidos: number[] = [];
  private relogio: ReturnType<typeof setTimeout> | null = null;

  constructor(
    private readonly arquivo = ARQUIVO_DA_THREAD,
    private readonly ociosaMs = 5 * 60_000,
  ) {}

  private maiorFila = 0;
  private maiorEsperaMs = 0;
  private contas = 0;

  /**
   * Desde a última vez que isto foi lido: quantas contas a thread começou, o maior tamanho da fila e a maior espera de
   * uma conta até começar. É o que mostra se a thread de contas está dando conta (para o resumo de saúde do servidor).
   */
  medidas(zerar = true): { contas: number; maiorFila: number; maiorEsperaMs: number; naFilaAgora: number } {
    const lidas = { contas: this.contas, maiorFila: this.maiorFila, maiorEsperaMs: this.maiorEsperaMs, naFilaAgora: this.espera.length };
    if (zerar) this.contas = this.maiorFila = this.maiorEsperaMs = 0;
    return lidas;
  }

  /** Há uma thread viva agora? (testes e diagnóstico) */
  get viva(): boolean {
    return this.thread !== null;
  }

  /** `compacto`: os pontos do pedido como números corridos (hora, lng, lat, km/h), entregues à thread sem cópia. */
  pedir<T>(talhoes: TalhaoExterno[], larguras: Map<string, number>, pedido: PedidoDeContas, vez: VezNaThread, compacto?: Float64Array): Promise<T> {
    return new Promise<T>((resolve, reject) => {
      this.espera.push({ ordem: ORDEM[vez], seq: this.seq++, conjunto: this.conjuntoDe(talhoes, larguras), pedido, compacto, em: Date.now(), resolve: resolve as (r: unknown) => void, reject });
      this.maiorFila = Math.max(this.maiorFila, this.espera.length);
      this.seguir();
    });
  }

  private conjuntoDe(talhoes: TalhaoExterno[], larguras: Map<string, number>): Conjunto {
    let dosTalhoes = this.conjuntos.get(talhoes);
    if (!dosTalhoes) this.conjuntos.set(talhoes, (dosTalhoes = new WeakMap()));
    let conjunto = dosTalhoes.get(larguras);
    if (!conjunto) dosTalhoes.set(larguras, (conjunto = { id: this.proximoConjunto++, talhoes, larguras }));
    return conjunto;
  }

  private seguir(): void {
    if (this.emCurso || this.espera.length === 0) return;
    if (this.relogio) clearTimeout(this.relogio);
    this.relogio = null;
    let thread: Worker;
    try {
      thread = this.abrir();
    } catch (e) {
      const erro = e instanceof Error ? e : new Error(String(e));
      for (const t of this.espera.splice(0)) t.reject(erro);
      return;
    }
    // A mais urgente; entre iguais, a que chegou primeiro.
    let escolhida = 0;
    for (let i = 1; i < this.espera.length; i++) {
      const [a, b] = [this.espera[i]!, this.espera[escolhida]!];
      if (a.ordem < b.ordem || (a.ordem === b.ordem && a.seq < b.seq)) escolhida = i;
    }
    const tarefa = this.espera.splice(escolhida, 1)[0]!;
    this.emCurso = tarefa;
    this.maiorEsperaMs = Math.max(this.maiorEsperaMs, Date.now() - tarefa.em);
    this.contas++;
    const { conjunto } = tarefa;
    const novo = this.recebidos.includes(conjunto.id) ? undefined : { talhoes: conjunto.talhoes, larguras: [...conjunto.larguras] };
    const esquecer: number[] = [];
    if (novo) {
      this.recebidos.push(conjunto.id);
      while (this.recebidos.length > CONJUNTOS_GUARDADOS) esquecer.push(this.recebidos.shift()!);
    }
    thread.postMessage({ id: tarefa.seq, conjunto: conjunto.id, novo, esquecer, pedido: tarefa.pedido, compacto: tarefa.compacto }, tarefa.compacto ? [tarefa.compacto.buffer as ArrayBuffer] : []);
  }

  private abrir(): Worker {
    if (this.thread) return this.thread;
    if (!existsSync(this.arquivo)) throw new Error(`arquivo da thread de contas não encontrado: ${this.arquivo}`);
    const thread = new Worker(this.arquivo);
    // Não segura o processo de pé: ao desligar a API, a conta em curso é abandonada (quem pediu refaz na próxima subida).
    thread.unref();
    const caiu = (erro: Error) => {
      if (this.thread !== thread) return;
      this.thread = null;
      this.recebidos.length = 0;
      const perdidas = [...(this.emCurso ? [this.emCurso] : []), ...this.espera.splice(0)];
      this.emCurso = null;
      for (const t of perdidas) t.reject(erro);
    };
    thread.on('message', (resposta: { id: number; resultado?: unknown; erro?: string }) => {
      const tarefa = this.emCurso;
      if (!tarefa || tarefa.seq !== resposta.id) return;
      this.emCurso = null;
      if (resposta.erro === undefined) tarefa.resolve(resposta.resultado);
      else tarefa.reject(new Error(resposta.erro));
      if (this.espera.length) this.seguir();
      else this.descansar();
    });
    thread.on('error', (erro) => caiu(erro instanceof Error ? erro : new Error(String(erro))));
    thread.on('exit', (codigo) => caiu(new Error(`a thread de contas terminou antes da hora (código ${codigo})`)));
    this.thread = thread;
    return thread;
  }

  /** Sem trabalho: a thread fica um tempo à espera do próximo pedido e depois é encerrada (devolve a memória). */
  private descansar(): void {
    if (this.relogio) clearTimeout(this.relogio);
    this.relogio = setTimeout(() => {
      this.relogio = null;
      if (!this.emCurso && this.espera.length === 0) void this.fechar();
    }, this.ociosaMs);
    (this.relogio as { unref?: () => void }).unref?.();
  }

  /** Encerra a thread. O que estava em curso ou esperando dá erro. */
  async fechar(): Promise<void> {
    if (this.relogio) clearTimeout(this.relogio);
    this.relogio = null;
    const thread = this.thread;
    this.thread = null;
    this.recebidos.length = 0;
    const erro = new Error('a thread de contas foi encerrada');
    const perdidas = [...(this.emCurso ? [this.emCurso] : []), ...this.espera.splice(0)];
    this.emCurso = null;
    for (const t of perdidas) t.reject(erro);
    if (thread) await thread.terminate();
  }
}

/** A thread de contas do processo. */
export const threadDeContas = new ThreadDeContas();

/** As contas na thread à parte, com a vez (`VezNaThread`) de quem pede. */
export class ContasNaThread implements ContasDosDias {
  constructor(
    private readonly talhoes: TalhaoExterno[],
    private readonly larguras: Map<string, number>,
    private readonly vez: VezNaThread,
    private readonly thread: ThreadDeContas = threadDeContas,
  ) {}

  guardado(trechos: TrechoDoCaminho[], largura: number | null | undefined): Promise<ContasDoCaminhoGuardado> {
    return this.thread.pedir(this.talhoes, this.larguras, { tipo: 'guardado', trechos, largura }, this.vez);
  }

  doDia(pontos: PontoDoCaminho[], largura: number | null | undefined): Promise<ContasDoDia> {
    return this.thread.pedir(this.talhoes, this.larguras, { tipo: 'dia', pontos, largura }, this.vez);
  }

  cobertura(pontos: { t: number; lng: number; lat: number; kmh: number }[], largura: number | null | undefined, chave?: string): Promise<CoberturaDoTalhao[]> {
    // O caminho de hoje vai a cada pedido: como números corridos e sem cópia (um dia tem milhares de pontos).
    const compacto = new Float64Array(pontos.length * 4);
    for (let i = 0; i < pontos.length; i++) {
      const p = pontos[i]!;
      compacto[i * 4] = p.t;
      compacto[i * 4 + 1] = p.lng;
      compacto[i * 4 + 2] = p.lat;
      compacto[i * 4 + 3] = p.kmh;
    }
    return this.thread.pedir(this.talhoes, this.larguras, { tipo: 'cobertura', pontos: [], largura, chave }, this.vez, compacto);
  }
}

/**
 * As contas na própria thread da API, cedendo a vez antes de cada uma. Só para testes e para comparar com a thread à
 * parte (`DeereConfig.contasNoProcesso`): em produção, cada conta prende a API pelo tempo que leva.
 */
export class ContasNoProcesso implements ContasDosDias {
  constructor(private readonly fazer: (pedido: PedidoDeContas) => unknown) {}

  private async depois<T>(pedido: PedidoDeContas): Promise<T> {
    await new Promise<void>((resolve) => setImmediate(resolve));
    return this.fazer(pedido) as T;
  }

  guardado(trechos: TrechoDoCaminho[], largura: number | null | undefined): Promise<ContasDoCaminhoGuardado> {
    return this.depois({ tipo: 'guardado', trechos, largura });
  }

  doDia(pontos: PontoDoCaminho[], largura: number | null | undefined): Promise<ContasDoDia> {
    return this.depois({ tipo: 'dia', pontos, largura });
  }

  cobertura(pontos: { t: number; lng: number; lat: number; kmh: number }[], largura: number | null | undefined): Promise<CoberturaDoTalhao[]> {
    // No processo (testes): sempre a conta inteira, sem guardar nada. É a referência com que a incremental é comparada.
    return this.depois({ tipo: 'cobertura', pontos, largura });
  }
}
