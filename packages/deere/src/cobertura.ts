import type { TalhaoExterno } from './tipos';

/** Ponto do caminho, só com o que a cobertura usa. */
type Ponto = { t: number; lng: number; lat: number; kmh: number };

/**
 * O chão de um talhão que a máquina cobriu num dia, como uma grade de células quadradas. É uma conta de geometria:
 * o caminho que a máquina fez em ritmo de serviço, alargado pela largura do implemento. O Talhio não sabe se o
 * implemento estava baixado: manobra de cabeceira dentro do talhão também conta como chão coberto.
 */
export interface CoberturaDoTalhao {
  talhaoId: string;
  nome: string;
  /** Lado da célula, em metros. */
  celM: number;
  colunas: number;
  linhas: number;
  /** Canto sudoeste da grade. */
  lng0: number;
  lat0: number;
  /** Células cujo centro cai dentro do contorno (o talhão inteiro). */
  celulas: number;
  /** Das células do talhão, as que o caminho cobriu no dia. */
  cobertas: number;
  /** Das cobertas, as que a mesma máquina cobriu de novo no mesmo dia, em outra passada. */
  repassadas: number;
  /** Largura usada na conta, em metros. */
  larguraM: number;
  /** Um bit por célula da grade (linha a linha, a partir do sul): 1 = coberta. Em base64. */
  mapa: string;
}

const M_POR_GRAU = 111_320;
const CELULA_M = 3;
const MAXIMO_DE_CELULAS = 600_000;
/** Acima disso a máquina está se deslocando, não trabalhando (o mesmo corte de `areasDoCaminho`). */
const TRANSPORTE_KMH = 16;
/** Dois pontos mais afastados no tempo que isso não viram um trecho: ligar com uma reta seria inventar o caminho. */
const MAIOR_INTERVALO_MS = 30_000;
/** Uma célula coberta de novo depois desse tempo é outra passada; antes disso é a mesma passada andando. */
const OUTRA_PASSADA_MS = 60_000;

function dentroDoAnel(lng: number, lat: number, anel: [number, number][]): boolean {
  let dentro = false;
  for (let i = 0, j = anel.length - 1; i < anel.length; j = i++) {
    const [xi, yi] = anel[i]!;
    const [xj, yj] = anel[j]!;
    if (yi > lat !== yj > lat && lng < ((xj - xi) * (lat - yi)) / (yj - yi) + xi) dentro = !dentro;
  }
  return dentro;
}

interface Grade {
  talhao: TalhaoExterno;
  larguraM: number;
  celM: number;
  colunas: number;
  linhas: number;
  lng0: number;
  lat0: number;
  mPorLng: number;
  /** Sem largura conhecida: a grade guarda só o RASTRO (uma trilha fina por onde a máquina passou), não a área. */
  rastro: boolean;
  /** 1 = célula do talhão. Só é montada quando o caminho chega perto. */
  mascara: Uint8Array | null;
  vezes: Uint8Array | null;
  ultima: Float64Array | null;
}

function gradeDe(talhao: TalhaoExterno, larguraM: number | null): Grade | null {
  if (talhao.contorno.length < 3) return null;
  const lngs = talhao.contorno.map((p) => p[0]);
  const lats = talhao.contorno.map((p) => p[1]);
  const lng0 = Math.min(...lngs);
  const lat0 = Math.min(...lats);
  const mPorLng = M_POR_GRAU * Math.cos((((lat0 + Math.max(...lats)) / 2) * Math.PI) / 180);
  const larguraDaGrade = (Math.max(...lngs) - lng0) * mPorLng;
  const alturaDaGrade = (Math.max(...lats) - lat0) * M_POR_GRAU;
  if (!(larguraDaGrade > 0) || !(alturaDaGrade > 0)) return null;
  const celM = Math.max(CELULA_M, Math.ceil(Math.sqrt((larguraDaGrade * alturaDaGrade) / MAXIMO_DE_CELULAS)));
  // Sem largura, a trilha tem duas células: é o mínimo para a linha sair contínua em qualquer direção.
  return { talhao, larguraM: larguraM ?? celM * 2, rastro: larguraM === null, celM, colunas: Math.ceil(larguraDaGrade / celM), linhas: Math.ceil(alturaDaGrade / celM), lng0, lat0, mPorLng, mascara: null, vezes: null, ultima: null };
}

/**
 * As máscaras já montadas (1 = célula do talhão), por talhão. A máscara só depende do contorno, e montá-la é o que
 * custa na cobertura (um teste de "dentro do contorno" por célula: mais de 90% do tempo da conta). Quem faz muitas
 * contas com os mesmos talhões (a thread de contas) passa um destes e cada talhão é montado uma vez. Guarda por
 * OBJETO do talhão: talhão de contorno novo é outro objeto, e quando a lista de talhões é descartada as máscaras vão junto.
 */
export interface MascarasDosTalhoes {
  get(talhao: TalhaoExterno): Uint8Array | undefined;
  set(talhao: TalhaoExterno, mascara: Uint8Array): void;
}

/**
 * Guarda de máscaras com teto de memória: passou do teto, saem as que não são usadas há mais tempo (e são montadas de
 * novo se voltarem a ser pedidas). A chave é `prefixo|id do talhão`; o `prefixo` separa as listas de talhões (uma por
 * fazenda e por versão do mapa), e a quantidade de pontos e o primeiro ponto do contorno conferem que é o mesmo desenho.
 */
export class GuardaDeMascaras {
  private readonly guardadas = new Map<string, { mascara: Uint8Array; pontos: number; lng: number; lat: number }>();
  private ocupado = 0;

  constructor(private readonly limiteBytes = 96 * 1024 * 1024) {}

  get bytes(): number {
    return this.ocupado;
  }

  /** As máscaras de uma lista de talhões (a do `prefixo`), no formato que `coberturaDoCaminho` aceita. */
  de(prefixo: string | number): MascarasDosTalhoes {
    return {
      get: (talhao) => {
        const chave = `${prefixo}|${talhao.id}`;
        const g = this.guardadas.get(chave);
        if (!g || g.pontos !== talhao.contorno.length || g.lng !== talhao.contorno[0]?.[0] || g.lat !== talhao.contorno[0]?.[1]) return undefined;
        // Usada agora: vai para o fim da fila de saída.
        this.guardadas.delete(chave);
        this.guardadas.set(chave, g);
        return g.mascara;
      },
      set: (talhao, mascara) => {
        const chave = `${prefixo}|${talhao.id}`;
        const antiga = this.guardadas.get(chave);
        if (antiga) this.ocupado -= antiga.mascara.length;
        this.guardadas.delete(chave);
        this.guardadas.set(chave, { mascara, pontos: talhao.contorno.length, lng: talhao.contorno[0]?.[0] ?? 0, lat: talhao.contorno[0]?.[1] ?? 0 });
        this.ocupado += mascara.length;
        for (const [outra, g] of this.guardadas) {
          if (this.ocupado <= this.limiteBytes || outra === chave) break;
          this.guardadas.delete(outra);
          this.ocupado -= g.mascara.length;
        }
      },
    };
  }
}

function montar(g: Grade, mascaras?: MascarasDosTalhoes): void {
  const total = g.colunas * g.linhas;
  g.vezes = new Uint8Array(total);
  g.ultima = new Float64Array(total);
  const pronta = mascaras?.get(g.talhao);
  if (pronta && pronta.length === total) {
    g.mascara = pronta;
    return;
  }
  g.mascara = new Uint8Array(total);
  for (let l = 0; l < g.linhas; l++) {
    const lat = g.lat0 + ((l + 0.5) * g.celM) / M_POR_GRAU;
    for (let c = 0; c < g.colunas; c++) {
      if (dentroDoAnel(g.lng0 + ((c + 0.5) * g.celM) / g.mPorLng, lat, g.talhao.contorno)) g.mascara[l * g.colunas + c] = 1;
    }
  }
  mascaras?.set(g.talhao, g.mascara);
}

/**
 * A cobertura de UMA máquina num dia, em construção: as grades dos talhões e quantos pontos do caminho já entraram.
 * Serve para o dia de HOJE, que cresce: em vez de refazer o dia inteiro a cada leitura, `alimentarCobertura` acrescenta
 * só os pontos novos. O resultado é o mesmo de `coberturaDoCaminho` com o caminho inteiro (que é feita com estas
 * mesmas três funções), desde que os pontos já alimentados não mudem: `marca` é a impressão digital deles, para
 * quem guarda o estado conferir (`marcaDosPontos`).
 */
export interface EstadoDaCobertura {
  grades: Grade[];
  /** Quantos pontos do caminho já foram alimentados. */
  pontos: number;
  /** Impressão digital dos pontos alimentados (ver `marcaDosPontos`). */
  marca: number;
  mascaras?: MascarasDosTalhoes;
}

/** Começa uma cobertura vazia para estes talhões e larguras (as mesmas regras de largura de `coberturaDoCaminho`). */
export function novaCobertura(talhoes: TalhaoExterno[], larguras: Map<string, number> = new Map(), larguraDaMaquina?: number | null, mascaras?: MascarasDosTalhoes): EstadoDaCobertura {
  const grades = talhoes
    .map((t) => {
      const largura = larguraDaMaquina && larguraDaMaquina > 0 ? larguraDaMaquina : larguras.get(t.id);
      return gradeDe(t, largura && largura > 0 ? largura : null);
    })
    .filter((g): g is Grade => g !== null);
  return { grades, pontos: 0, marca: MARCA_VAZIA, mascaras };
}

const MARCA_VAZIA = 2166136261;
const numeros = new Float64Array(4);
const bytes = new Uint8Array(numeros.buffer);

/** Impressão digital de uma sequência de pontos (hora, posição e velocidade de cada um, na ordem), continuando de `marca`. */
export function marcaDosPontos(pontos: Ponto[], de = 0, ate = pontos.length, marca = MARCA_VAZIA): number {
  let h = marca;
  for (let i = de; i < ate; i++) {
    const p = pontos[i]!;
    numeros[0] = p.t;
    numeros[1] = p.lng;
    numeros[2] = p.lat;
    numeros[3] = p.kmh;
    for (let b = 0; b < 32; b++) h = Math.imul(h ^ bytes[b]!, 16777619);
  }
  return h >>> 0;
}

/**
 * Acrescenta ao estado os pontos de `pontos` que ainda não entraram (do índice `estado.pontos` em diante). `pontos` é
 * o caminho INTEIRO do dia até agora: o trecho entre o último ponto antigo e o primeiro novo também é pintado.
 */
export function alimentarCobertura(estado: EstadoDaCobertura, pontos: Ponto[]): void {
  const { grades } = estado;
  for (let i = Math.max(0, estado.pontos - 1); grades.length > 0 && i + 1 < pontos.length; i++) {
    const p = pontos[i]!;
    const q = pontos[i + 1]!;
    const dt = q.t - p.t;
    if (dt <= 0 || dt > MAIOR_INTERVALO_MS || p.kmh < 0.5 || p.kmh >= TRANSPORTE_KMH) continue;
    for (const g of grades) {
      const meia = g.larguraM / 2;
      // Trecho em metros, na grade do talhão.
      const ax = (p.lng - g.lng0) * g.mPorLng;
      const ay = (p.lat - g.lat0) * M_POR_GRAU;
      const bx = (q.lng - g.lng0) * g.mPorLng;
      const by = (q.lat - g.lat0) * M_POR_GRAU;
      const c0 = Math.max(0, Math.floor((Math.min(ax, bx) - meia) / g.celM));
      const c1 = Math.min(g.colunas - 1, Math.floor((Math.max(ax, bx) + meia) / g.celM));
      const l0 = Math.max(0, Math.floor((Math.min(ay, by) - meia) / g.celM));
      const l1 = Math.min(g.linhas - 1, Math.floor((Math.max(ay, by) + meia) / g.celM));
      if (c0 > c1 || l0 > l1) continue;
      if (!g.mascara) montar(g, estado.mascaras);
      const dx = bx - ax;
      const dy = by - ay;
      const comprimento2 = dx * dx + dy * dy;
      for (let l = l0; l <= l1; l++) {
        const y = (l + 0.5) * g.celM;
        for (let c = c0; c <= c1; c++) {
          const indice = l * g.colunas + c;
          if (!g.mascara![indice]) continue;
          const x = (c + 0.5) * g.celM;
          const u = comprimento2 > 0 ? Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / comprimento2)) : 0;
          if (Math.hypot(x - (ax + u * dx), y - (ay + u * dy)) > meia) continue;
          if (g.vezes![indice] === 0) g.vezes![indice] = 1;
          else if (p.t - g.ultima![indice]! > OUTRA_PASSADA_MS) g.vezes![indice] = 2;
          g.ultima![indice] = q.t;
        }
      }
    }
  }
  estado.marca = marcaDosPontos(pontos, Math.min(estado.pontos, pontos.length), pontos.length, estado.marca);
  estado.pontos = Math.max(estado.pontos, pontos.length);
}

/** A cobertura como está agora (só os talhões com alguma célula coberta). Não mexe no estado: pode continuar sendo alimentado. */
export function coberturaAteAgora(estado: EstadoDaCobertura): CoberturaDoTalhao[] {
  const saida: CoberturaDoTalhao[] = [];
  for (const g of estado.grades) {
    if (!g.mascara || !g.vezes) continue;
    const bits = new Uint8Array(Math.ceil(g.vezes.length / 8));
    let celulas = 0;
    let cobertas = 0;
    let repassadas = 0;
    for (let i = 0; i < g.vezes.length; i++) {
      if (g.mascara[i]) celulas++;
      if (g.vezes[i]! > 0) {
        cobertas++;
        bits[i >> 3]! |= 1 << (i & 7);
        if (g.vezes[i] === 2) repassadas++;
      }
    }
    if (cobertas === 0) continue;
    saida.push({ talhaoId: g.talhao.id, nome: g.talhao.nome, celM: g.celM, colunas: g.colunas, linhas: g.linhas, lng0: g.lng0, lat0: g.lat0, celulas, cobertas, repassadas: g.rastro ? 0 : repassadas, larguraM: g.rastro ? 0 : g.larguraM, mapa: Buffer.from(bits).toString('base64') });
  }
  return saida;
}

/**
 * As coberturas de HOJE em construção, uma por máquina (`chave`), com teto de memória. A cada pedido chega o caminho
 * inteiro do dia até agora; se os pontos que já tinham entrado continuam os mesmos (e os talhões e a largura também),
 * só os novos são acrescentados. Qualquer diferença (ponto que chegou atrasado no meio do caminho, talhões ou largura
 * novos, outro dia) refaz aquela máquina do zero: o resultado é SEMPRE o de `coberturaDoCaminho` com o caminho inteiro.
 * Passou do teto, sai o estado da máquina pedida há mais tempo (se ela voltar, é refeita do zero, uma vez).
 */
export class CoberturasEmConstrucao {
  private readonly estados = new Map<string, { conjunto: string | number; largura: number | null; estado: EstadoDaCobertura; bytes: number }>();
  private ocupado = 0;
  /** Quantas vezes a conta começou do zero e quantas só acrescentou (para medir e testar). */
  doZero = 0;
  acrescentadas = 0;

  constructor(private readonly limiteBytes = 96 * 1024 * 1024) {}

  get bytes(): number {
    return this.ocupado;
  }
  get maquinas(): number {
    return this.estados.size;
  }

  /**
   * `conjunto` identifica a lista de talhões e de larguras das passadas (muda quando qualquer uma delas muda).
   */
  calcular(chave: string, conjunto: string | number, pontos: Ponto[], talhoes: TalhaoExterno[], larguras: Map<string, number>, larguraDaMaquina: number | null | undefined, mascaras?: MascarasDosTalhoes): CoberturaDoTalhao[] {
    const largura = larguraDaMaquina ?? null;
    let guardado = this.estados.get(chave);
    if (guardado) {
      this.estados.delete(chave);
      this.ocupado -= guardado.bytes;
      const { estado } = guardado;
      const serve = guardado.conjunto === conjunto && guardado.largura === largura && estado.pontos <= pontos.length && marcaDosPontos(pontos, 0, estado.pontos) === estado.marca;
      if (!serve) guardado = undefined;
    }
    if (guardado) this.acrescentadas++;
    else {
      this.doZero++;
      guardado = { conjunto, largura, estado: novaCobertura(talhoes, larguras, larguraDaMaquina, mascaras), bytes: 0 };
    }
    alimentarCobertura(guardado.estado, pontos);
    guardado.bytes = bytesDaCobertura(guardado.estado);
    this.estados.set(chave, guardado);
    this.ocupado += guardado.bytes;
    for (const [outra, e] of this.estados) {
      if (this.ocupado <= this.limiteBytes || outra === chave) break;
      this.estados.delete(outra);
      this.ocupado -= e.bytes;
    }
    return coberturaAteAgora(guardado.estado);
  }
}

/** Quanta memória o estado ocupa, em bytes (as grades já montadas; a máscara é dividida com as outras máquinas e não conta). */
export function bytesDaCobertura(estado: EstadoDaCobertura): number {
  let total = 0;
  for (const g of estado.grades) if (g.vezes) total += g.vezes.length * 9;
  return total;
}

/**
 * Cobertura de cada talhão pelo caminho de UMA máquina num dia. Só entram trechos em ritmo de serviço (0,5 a 16 km/h)
 * entre dois pontos com até 30 s de intervalo. A largura é a informada para a máquina ou, sem ela, a das linhas do
 * talhão. Talhão sem nenhuma das duas não tem ÁREA coberta (não se usa largura padrão: seria inventar): dele sai só
 * o RASTRO, uma trilha fina por onde a máquina passou, marcado com `larguraM: 0`. O rastro serve para DESENHAR; quem
 * soma área tem de deixar de fora os itens com `larguraM` 0 (`temArea`).
 * Devolve só os talhões em que alguma célula foi coberta.
 */
export function coberturaDoCaminho(pontos: Ponto[], talhoes: TalhaoExterno[], larguras: Map<string, number> = new Map(), larguraDaMaquina?: number | null, mascaras?: MascarasDosTalhoes): CoberturaDoTalhao[] {
  const estado = novaCobertura(talhoes, larguras, larguraDaMaquina, mascaras);
  if (estado.grades.length === 0) return [];
  alimentarCobertura(estado, pontos);
  return coberturaAteAgora(estado);
}

/** A cobertura tem ÁREA (largura conhecida)? Falso = é só o rastro da máquina, que serve para desenhar e não para somar hectares. */
export const temArea = (c: { larguraM: number }) => c.larguraM > 0;

export interface CoberturaSomada {
  talhaoId: string;
  nome: string;
  /** Parte do talhão coberta por alguma máquina em algum dia, de 0 a 1. */
  parteCoberta: number;
  /** Chão repassado (mesma máquina, mesmo dia, outra passada), como parte do talhão, de 0 a 1. Soma dos dias. */
  parteRepassada: number;
  /** Quantos dias de máquina entraram na soma. */
  diasDeMaquina: number;
}

/**
 * Junta as coberturas de vários dias e máquinas, por talhão: a parte coberta é a UNIÃO dos mapas (o mesmo chão
 * coberto em dois dias conta uma vez); o repassado é a soma do de cada dia. Se o contorno do talhão mudou no meio do
 * período (a grade é outra), só entram os dias com a grade mais recente. `dias` em ordem do mais antigo ao mais novo.
 */
export function somarCoberturas(dias: CoberturaDoTalhao[]): CoberturaSomada[] {
  const porTalhao = new Map<string, CoberturaDoTalhao[]>();
  for (const d of dias) porTalhao.set(d.talhaoId, [...(porTalhao.get(d.talhaoId) ?? []), d]);
  const saida: CoberturaSomada[] = [];
  for (const lista of porTalhao.values()) {
    const base = lista[lista.length - 1]!;
    const mesmos = lista.filter((d) => d.celM === base.celM && d.colunas === base.colunas && d.linhas === base.linhas && d.lng0 === base.lng0 && d.lat0 === base.lat0 && d.celulas === base.celulas);
    if (base.celulas <= 0) continue;
    const uniao = new Uint8Array(Math.ceil((base.colunas * base.linhas) / 8));
    let repassadas = 0;
    for (const d of mesmos) {
      const bits = Buffer.from(d.mapa, 'base64');
      for (let i = 0; i < uniao.length && i < bits.length; i++) uniao[i]! |= bits[i]!;
      repassadas += d.repassadas;
    }
    let cobertas = 0;
    for (const byte of uniao) for (let b = byte; b; b &= b - 1) cobertas++;
    saida.push({ talhaoId: base.talhaoId, nome: base.nome, parteCoberta: Math.min(1, cobertas / base.celulas), parteRepassada: repassadas / base.celulas, diasDeMaquina: mesmos.length });
  }
  return saida;
}

/** O chão coberto de UM talhão em vários dias e máquinas, como um mapa só (ver `unirCoberturas`). */
export interface CoberturaUnida {
  celM: number;
  colunas: number;
  linhas: number;
  lng0: number;
  lat0: number;
  /** Células do talhão na grade (o talhão inteiro). */
  celulas: number;
  /** Parte do talhão coberta, de 0 a 1. */
  parteCoberta: number;
  /** Primeiro e último dia que entraram no mapa. */
  desde: string;
  ate: string;
  /** Um bit por célula (linha a linha, a partir do sul): 1 = alguma máquina passou ali em algum dos dias. Em base64. */
  mapa: string;
}

/**
 * UNIÃO dos mapas de cobertura de um talhão (todos do mesmo `talhaoId`, do dia mais antigo ao mais novo): é o que o
 * mapa do aplicativo pinta como "já feito". Se o contorno mudou no meio do período (a grade é outra), só entram os
 * dias com a grade mais recente, como em `somarCoberturas`. Nulo sem nenhum dia.
 */
export function unirCoberturas(dias: (CoberturaDoTalhao & { dia: string })[]): CoberturaUnida | null {
  const base = dias[dias.length - 1];
  if (!base || base.celulas <= 0) return null;
  const mesmos = dias.filter((d) => d.celM === base.celM && d.colunas === base.colunas && d.linhas === base.linhas && d.lng0 === base.lng0 && d.lat0 === base.lat0 && d.celulas === base.celulas);
  const uniao = new Uint8Array(Math.ceil((base.colunas * base.linhas) / 8));
  for (const d of mesmos) {
    const bits = Buffer.from(d.mapa, 'base64');
    for (let i = 0; i < uniao.length && i < bits.length; i++) uniao[i]! |= bits[i]!;
  }
  let cobertas = 0;
  for (const byte of uniao) for (let b = byte; b; b &= b - 1) cobertas++;
  const datas = mesmos.map((d) => d.dia).sort();
  return { celM: base.celM, colunas: base.colunas, linhas: base.linhas, lng0: base.lng0, lat0: base.lat0, celulas: base.celulas, parteCoberta: Math.min(1, cobertas / base.celulas), desde: datas[0]!, ate: datas[datas.length - 1]!, mapa: Buffer.from(uniao).toString('base64') };
}

/** Metros por grau de longitude na grade de um talhão: a MESMA conta de `gradeDe`, para quem lê o mapa achar a célula certa. */
export function metrosPorGrauDeLngDaGrade(contorno: [number, number][]): number {
  const lats = contorno.map((p) => p[1]);
  return M_POR_GRAU * Math.cos((((Math.min(...lats) + Math.max(...lats)) / 2) * Math.PI) / 180);
}

/** O mapa de cobertura reduzido para caber num desenho pequeno (ver `miniaturaDaCobertura`). */
export interface MiniaturaDaCobertura {
  /** Lado da célula da miniatura, em metros. */
  celM: number;
  colunas: number;
  linhas: number;
  /** Um bit por célula (linha a linha, a partir do sul). Em base64. */
  mapa: string;
}

/**
 * Reduz o mapa de cobertura a no máximo `lado` células no lado maior, para desenhar o talhão em tamanho de figura
 * (relatório, PDF) sem mandar o mapa inteiro. Uma célula da miniatura fica marcada quando pelo menos um quarto das
 * células dela foi coberto: bloco tocado só de raspão não pinta.
 */
export function miniaturaDaCobertura(uniao: Pick<CoberturaUnida, 'celM' | 'colunas' | 'linhas' | 'mapa'>, lado = 64): MiniaturaDaCobertura {
  const fator = Math.max(1, Math.ceil(Math.max(uniao.colunas, uniao.linhas) / lado));
  const colunas = Math.ceil(uniao.colunas / fator);
  const linhas = Math.ceil(uniao.linhas / fator);
  const origem = Buffer.from(uniao.mapa, 'base64');
  const contagem = new Uint16Array(colunas * linhas);
  for (let l = 0; l < uniao.linhas; l++) {
    for (let c = 0; c < uniao.colunas; c++) {
      const i = l * uniao.colunas + c;
      if ((origem[i >> 3] ?? 0) & (1 << (i & 7))) contagem[Math.floor(l / fator) * colunas + Math.floor(c / fator)]!++;
    }
  }
  const bits = new Uint8Array(Math.ceil((colunas * linhas) / 8));
  const minimo = Math.max(1, Math.ceil((fator * fator) / 4));
  for (let i = 0; i < contagem.length; i++) if (contagem[i]! >= minimo) bits[i >> 3]! |= 1 << (i & 7);
  return { celM: uniao.celM * fator, colunas, linhas, mapa: Buffer.from(bits).toString('base64') };
}
