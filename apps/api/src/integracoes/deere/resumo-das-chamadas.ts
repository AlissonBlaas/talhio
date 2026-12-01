import type { ChamadaDeere } from '@talhio/deere';

/** Chamada à John Deere que passa disto é registrada mesmo tendo dado certo. */
export const CHAMADA_LENTA_MS = 3_000;
/** De quanto em quanto tempo sai o resumo (quantas chamadas, por rota). */
export const RESUMO_A_CADA_MS = 10 * 60_000;
/** No máximo estas linhas de falha ou lentidão por resumo: com a John Deere fora do ar, seriam milhares iguais. */
const LINHAS_POR_RESUMO = 30;

/**
 * A rota sem os ids (organização, máquina, talhão, operação), para somar as chamadas iguais:
 * "/organizations/123/fields/abc-9f2/fieldOperations" vira "/organizations/{id}/fields/{id}/fieldOperations".
 * É id todo trecho que tem algum número (os nomes das coleções da John Deere não têm).
 */
export function rotaSemIds(rota: string): string {
  return rota
    .split('/')
    .map((trecho) => (/\d/.test(trecho) && !/^v\d+$/.test(trecho) ? '{id}' : trecho))
    .join('/');
}

/**
 * O log enxuto das chamadas à John Deere: em vez de uma linha por chamada (eram umas 18 mil por hora, 4 MB de log),
 * registra na hora só a que FALHOU ou demorou mais de 3 s, e a cada 10 min um resumo com o total e as rotas mais
 * chamadas. 404 não é falha: é como a John Deere diz "talhão sem operações" ou "máquina sem esse dado".
 * `LOG_DEERE_DETALHE=1` volta a registrar todas.
 */
export class ResumoDasChamadas {
  private porRota = new Map<string, number>();
  /** Por rota COM os ids (a máquina, o talhão): para o resumo dizer quem mais gastou chamadas no período. */
  private porAlvo = new Map<string, number>();
  private total = 0;
  private falhas = 0;
  private lentas = 0;
  private semDado = 0;
  /** Chamadas que esperaram mais de 1 s pela vez na NOSSA fila antes de ir à John Deere (sinal de rajada nossa). */
  private naFila = 0;
  private maiorEspera = 0;
  private linhas = 0;
  private desde: number;

  constructor(
    private readonly registrar: (linha: string) => void,
    private readonly avisar: (linha: string) => void = registrar,
    agora = Date.now(),
  ) {
    this.desde = agora;
  }

  anotar(c: ChamadaDeere): void {
    const rota = `${c.metodo} ${rotaSemIds(c.rota)}`;
    this.total++;
    this.porRota.set(rota, (this.porRota.get(rota) ?? 0) + 1);
    if (rota.includes('{id}')) this.porAlvo.set(c.rota, (this.porAlvo.get(c.rota) ?? 0) + 1);
    const falhou = c.status === null || (c.status >= 400 && c.status !== 404);
    if (c.status === 404) this.semDado++;
    if ((c.esperaMs ?? 0) > 1000) this.naFila++;
    this.maiorEspera = Math.max(this.maiorEspera, c.esperaMs ?? 0);
    if (falhou) this.falhas++;
    else if (c.ms > CHAMADA_LENTA_MS) this.lentas++;
    else return;
    if (this.linhas++ >= LINHAS_POR_RESUMO) return;
    // A rota vai inteira (com os ids): é o que permite achar a máquina ou o talhão do problema. Na que FALHOU vão
    // também os parâmetros (datas e filtros): um 400 quase sempre é o período pedido, e sem eles não dá para saber.
    this.avisar(`${c.metodo} ${c.rota}${falhou && c.consulta ? `?${c.consulta.slice(0, 300)}` : ''} -> ${c.status ?? 'SEM RESPOSTA'} em ${c.ms} ms${falhou ? '' : ' (lenta)'}`);
  }

  /** Registra o resumo do período e recomeça a contagem. Sem chamada no período, não registra nada. */
  fechar(agora = Date.now()): void {
    if (this.total > 0) {
      const minutos = Math.max(1, Math.round((agora - this.desde) / 60_000));
      const rotas = [...this.porRota].sort((a, b) => b[1] - a[1]);
      const principais = rotas.slice(0, 8).map(([rota, n]) => `${rota} ${n}`);
      const resto = rotas.slice(8).reduce((s, [, n]) => s + n, 0);
      const caladas = Math.max(0, this.linhas - LINHAS_POR_RESUMO);
      // As 5 máquinas ou talhões com mais chamadas (a rota inteira, com o id): é onde aparece a que está sendo lida demais.
      const campeas = [...this.porAlvo].sort((a, b) => b[1] - a[1]).slice(0, 5).map(([alvo, n]) => `${alvo} ${n}`);
      this.registrar(
        `${this.total} chamada(s) à John Deere em ${minutos} min (${Math.round((this.total * 60) / minutos)} por hora): ${this.falhas} com falha, ${this.lentas} lenta(s), ${this.semDado} sem dado (404), ${this.naFila} esperaram mais de 1 s na nossa fila (a maior espera: ${this.maiorEspera} ms)` +
          `${caladas ? `; ${caladas} linha(s) de falha ou lentidão não registradas` : ''}. Por rota: ${principais.join('; ')}${resto ? `; outras ${resto}` : ''}${campeas.length ? `. Quem mais foi lido: ${campeas.join('; ')}` : ''}`,
      );
    }
    this.porRota = new Map();
    this.porAlvo = new Map();
    this.total = this.falhas = this.lentas = this.semDado = this.linhas = this.naFila = this.maiorEspera = 0;
    this.desde = agora;
  }
}
