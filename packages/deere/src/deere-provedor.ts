import { densificarCaminho, simplificarCaminho, type TrechoDoCaminho } from './caminho';
import { coberturaDoCaminho, temArea, type CoberturaDoTalhao, type CoberturasEmConstrucao, type MascarasDosTalhoes } from './cobertura';
import { ClienteDeere, DeereErro, type ChamadaDeere } from './deere-cliente';
import { marcaDoRefeito, oQueMudou, passaPerto, type MarcaDoRefeito } from './marca-do-refeito';
import { ContasNaThread, ContasNoProcesso, naFilaDoRefazer, type ContasDosDias, type VezNaThread } from './refazer-fila';
import { lerExportacao, resumoDoExport, type DiaDeMaquina } from './exportacao';
import { acharIdsDeMedicao, lerConsumoDiario, type ConsumoDoDia } from './medicoes';
import { lerAlertas, type AlertaDaMaquina } from './alertas';
import { lerAnaliseDaMaquina, type AnaliseDaMaquina } from './medicoes-analise';
import {
  areaDaMedicao,
  fatiaDoDia,
  inicioDoDia,
  linhaDe,
  medicaoEscolhida,
  operacaoDe,
  operadorDaOperacao,
  type LinhaDeere,
  type MedicaoDeOperacaoDeere,
  type OperacaoDeere,
  campoParaEnviar,
  contornoParaEnviar,
  linhaParaEnviar,
  limiteAtivo,
  maquinaDe,
  medicoesDe,
  posicaoDe,
  contornoDe,
  talhaoDe,
  velocidadeKmHDe,
  combustivelPctDe,
  type CampoDeere,
  type EquipamentoDeere,
  type EstadoDoAparelhoDeere,
  type HorasDoMotorDeere,
  type LimiteDeere,
  type PontoDeere,
} from './deere-mapeadores';
import type { FazendaImportada } from './gen4';
import { manejoDaOperacao, MEDICAO_DO_MANEJO, tipoDoManejo, type ManejoDaOperacao, type MedicaoDoManejoDeere, type OperacaoComProdutosDeere } from './manejos';
import type { ProvedorMaquinas } from './provedor-maquinas';
import type {
  AtividadeDiariaExterna,
  AtividadeExterna,
  LinhaExterna,
  MaquinaExterna,
  MedicoesExternas,
  PlanoExterno,
  PosicaoExterna,
  ResultadoSincronizacao,
  ResumoFazendaExterno,
  TalhaoExterno,
  UsoDoDiaExterno,
  PlanoEnviado,
  CulturaExterna,
  InsumosExternos,
  ImplementoExterno,
  NovoImplementoExterno,
  SituacaoDoPlano,
} from './tipos';

/** O que o provedor precisa do banco para guardar o que lê dos exports. Quem implementa filtra tudo por orgId. */
export interface ArmazemAtividade {
  /** Versão (fim + modificação) com que cada operação foi lida pela última vez. */
  versoes(orgId: string): Promise<Map<string, string>>;
  guardar(orgId: string, operacaoId: string, versao: string, dias: DiaDeMaquina[]): Promise<void>;
  /** Totais guardados da máquina no dia, somando as operações; nulo se nada foi lido para aquele dia. */
  buscar(orgId: string, maquinaId: string, dia: string): Promise<DiaDeMaquina | null>;
}

/** Fechamento de um dia de uma máquina, calculado do caminho que ela fez (Breadcrumbs). */
export interface UsoDoDiaGuardado {
  trabalhandoH: number;
  ociosoH: number;
  transporteH: number;
  /** Hectares estimados pelo caminho, dentro e fora dos talhões. */
  areaHa: number;
  /** Quanto desses hectares foi fora de todos os talhões. */
  areaForaHa: number;
  /** Quantas paradas de 2 min ou mais. */
  paradas: number;
  porTalhao: { talhaoId: string | null; nome: string; andandoH: number; paradoH: number }[];
  /** Quantos pontos do caminho a Deere devolveu (0 = a máquina não trabalhou no dia). */
  pontos: number;
  /** Litros gastos no dia, pela queda do nível do tanque. Nulo sem leitura confiável ou sem a capacidade do tanque. */
  combustivelL: number | null;
  /** O mesmo dia separado por turno (ver `usoPorTurno`). Ausente ou nulo nos dias fechados antes de isso existir. */
  porTurno?: UsoDoTurno[] | null;
  /** O chão de cada talhão que a máquina cobriu no dia (ver `coberturaDoCaminho`). Ausente nos dias fechados antes de isso existir. */
  cobertura?: CoberturaDoTalhao[] | null;
  /**
   * O caminho do dia, reduzido (ver `simplificarCaminho`). Só na gravação: `buscar` não o devolve (é grande), quem lê
   * é `caminhos`. Lista vazia = o dia foi lido e não há caminho; ausente = não mexer no que está guardado.
   */
  caminho?: TrechoDoCaminho[];
}

/** A cobertura de um talhão por uma máquina num dia. */
export type CoberturaGuardada = CoberturaDoTalhao & { maquinaId: string; dia: string };

/** Os turnos do dia, como na escala do Talhio: manhã das 5h ao meio-dia, tarde até as 18h, noite no resto. */
export type TurnoDoUso = 'manha' | 'tarde' | 'noite';
export interface UsoDoTurno {
  turno: TurnoDoUso;
  trabalhandoH: number;
  ociosoH: number;
  transporteH: number;
  /** Hectares pelo caminho feito dentro do turno. */
  areaHa: number;
}

/** Onde os fechamentos diários ficam guardados (o banco do Talhio). */
export interface ArmazemDeUso {
  buscar(orgId: string, maquinaId: string, dia: string): Promise<UsoDoDiaGuardado | null>;
  /** Dias já fechados da fazenda, como "maquinaId|AAAA-MM-DD". */
  fechados(orgId: string): Promise<Set<string>>;
  guardar(orgId: string, maquinaId: string, dia: string, uso: UsoDoDiaGuardado): Promise<void>;
  /**
   * Dias fechados ANTES de o Talhio guardar turnos e cobertura (têm caminho, mas não têm os dois), como
   * "maquinaId|AAAA-MM-DD": a busca do passado relê o caminho deles para completar.
   */
  incompletos?(orgId: string): Promise<Set<string>>;
  /** Coberturas guardadas da fazenda entre dois dias (inclusive), da mais antiga à mais nova. */
  coberturas?(orgId: string, de: string, ate: string, talhaoIds?: string[]): Promise<CoberturaGuardada[]>;
  /** O caminho guardado de uma máquina entre dois dias (inclusive), do dia mais antigo ao mais novo. */
  caminhos?(orgId: string, maquinaId: string, de: string, ate: string): Promise<{ dia: string; trechos: TrechoDoCaminho[] }[]>;
  /** Todos os dias que têm caminho guardado, de qualquer idade (para refazer as contas dos talhões sem a John Deere). */
  diasComCaminho?(orgId: string): Promise<{ maquinaId: string; dia: string }[]>;
  /** Marca os fechamentos que ainda dá para refazer (últimos 45 dias) para a busca do passado RELER, sem apagar nada. */
  refazer?(orgId: string): Promise<void>;
  /** A marca dos talhões e larguras com que os dias passados foram refeitos pela última vez (ver `MarcaDoRefeito`). Nulo = nunca. */
  marcaDoRefeito?(orgId: string): Promise<MarcaDoRefeito | null>;
  guardarMarcaDoRefeito?(orgId: string, marca: MarcaDoRefeito): Promise<void>;
  /** Apaga os fechamentos da fazenda, para serem refeitos (os talhões mudaram). */
  limpar?(orgId: string): Promise<void>;
}

/** Área e horas de uma máquina num dia, tiradas das operações de campo da John Deere. */
export interface AreaDoDia {
  maquinaId: string;
  /** AAAA-MM-DD, horário de Brasília. */
  dia: string;
  areaHa: number;
  horas: number;
}

/** Onde fica guardada a área por máquina e dia lida das operações de campo (meses passados inclusive). */
export interface ArmazemDeArea {
  buscar(orgId: string, maquinaId: string, dia: string): Promise<{ areaHa: number; horas: number } | null>;
}

/**
 * Leituras do combustível ACUMULADO de cada máquina (litros que o motor já gastou na vida, pela ISO 15143-3). É o
 * mesmo número do monitor. Guardando a última leitura de cada dia, os litros de um dia são a diferença entre a
 * última leitura dele e a última do dia anterior: conta exata, sem estimativa.
 */
export interface ArmazemDeCombustivel {
  guardar(orgId: string, dia: string, leituras: { serie: string; litros: number; horasMotor?: number | null; litrosEm?: Date | null; horasEm?: Date | null }[]): Promise<void>;
  /** Horas dos contadores (da Deere) das leituras do dia. Sem elas não dá para saber se litro e horas são do mesmo momento. */
  tempos?(orgId: string, serie: string, dia: string): Promise<TemposDaLeitura | null>;
  /** Última leitura do acumulado vista no dia, ou nulo se não houve. */
  buscar(orgId: string, serie: string, dia: string): Promise<number | null>;
  /** Primeira leitura do dia e a hora dela. Serve de base do dia quando não há a última leitura de ontem. */
  primeira?(orgId: string, serie: string, dia: string): Promise<{ litros: number; em: Date; horasMotor: number | null } | null>;
  /** Horas de motor acumuladas (ISO) da última leitura do dia: o L/h usa as horas da MESMA leitura do combustível. */
  buscarHoras?(orgId: string, serie: string, dia: string): Promise<number | null>;
  /** Consumo do dia importado do Operations Center (litros e horas de motor do mesmo dia), se houver. */
  importado?(orgId: string, maquinaId: string, dia: string): Promise<{ litros: number; horasMotor: number | null; horasOcioso?: number | null } | null>;
}

/** Uma leitura da frota (ISO 15143-3): combustível e horas de motor acumulados, lidos juntos. */
export interface LeituraDaFrota {
  litros: number;
  horasMotor: number | null;
  /** Hora em que a máquina reportou cada contador (atributo `datetime` da Deere). O combustível e as horas NÃO vêm do mesmo instante. */
  litrosEm: Date | null;
  horasEm: Date | null;
}

/** As horas em que foram lidos os contadores de um dia: da última leitura e da primeira. */
export interface TemposDaLeitura {
  litrosEm: Date | null;
  horasEm: Date | null;
  primeiraLitrosEm: Date | null;
  primeiraHorasEm: Date | null;
}

/**
 * Cópia durável (fora do processo) do que o provedor guarda em memória. Tudo aqui é só o ÚLTIMO valor lido da John
 * Deere: serve para a primeira resposta depois de um reinício e é trocado pela leitura nova em seguida.
 */
export interface MemoriaDoProvedor {
  /** Tudo o que está guardado da fazenda, por chave. */
  ler(orgId: string): Promise<Map<string, unknown>>;
  /** Guarda (não espera gravar, e não pode falhar para quem chama). O valor pode ter Map, Date e Float64Array. */
  gravar(orgId: string, chave: string, valor: unknown): void;
  /** Apaga o que foi guardado da fazenda: tudo, ou só as chaves que começam por um dos `comecos`. */
  apagar(orgId: string, comecos?: string[]): void;
}

/** O que `guardado` copia para a memória durável (o primeiro trecho da chave). O resto é barato ou só de relatório. */
const LEMBRADOS = new Set(['talhoes', 'campos', 'maquinas', 'linhas', 'larguras', 'resumo', 'nome', 'horas', 'ligado', 'ligado62', 'estado']);
/**
 * Consultas guardadas cuja chave leva um período ou um nome (a análise de uma máquina de tal dia a tal dia, uma lista
 * do cadastro): cada pedido diferente cria uma entrada nova, que não serve para mais ninguém depois de vencer. A
 * `faxina` apaga essas (valor e "último valor"); as outras têm uma entrada por fazenda, máquina ou talhão e ficam.
 */
const PASSAGEIROS = new Set(['analise', 'cadastro']);
/** De quanto em quanto tempo a faxina do que ficou velho na memória roda (no caminho de uma consulta qualquer). */
const FAXINA_A_CADA_MS = 10 * 60_000;
/** Quantas áreas de operação (uma por operação de campo, que não muda) ficam guardadas; passou disso, saem as mais antigas. */
const AREAS_GUARDADAS = 5_000;
/** O caminho de hoje de cada máquina é grande: vai para a memória durável no máximo uma vez por minuto. */
const CAMINHO_LEMBRADO_A_CADA_MS = 60_000;

export interface DeereConfig {
  clientId: string;
  clientSecret: string;
  /** Sandbox ou produção. */
  baseUrl: string;
  /** Raiz da Equipment API (lista de máquinas), que não fica em /platform. */
  equipamentosUrl?: string;
  /** Devolve um access token válido para a organização (renovação fica no backend). */
  obterToken: (orgId: string) => Promise<string>;
  /** Id da organização no Operations Center escolhida pela fazenda (nosso orgId -> id da John Deere). */
  obterOrganizacao: (orgId: string) => Promise<string>;
  /** Todas as organizações em uso (a principal primeiro). Sem isso, só a principal. Máquinas e talhões são lidos de todas. */
  obterOrganizacoes?: (orgId: string) => Promise<string[]>;
  /** Onde o resultado dos exports fica guardado (o banco do Talhio). Sem isso, não há sincronização. */
  armazem?: ArmazemAtividade;
  /** Largura do implemento que o administrador informou para cada máquina, em metros (id da máquina -> largura). */
  obterLarguras?: (orgId: string) => Promise<Map<string, number>>;
  /** Fechamento diário pelo caminho (dias passados). Sem isso, só o dia de hoje tem trajeto. */
  diario?: ArmazemDeUso;
  /** Área por máquina e dia já lida das operações de campo e guardada no banco. É o que dá área a meses antigos. */
  areas?: ArmazemDeArea;
  /** Onde ficam as leituras do combustível acumulado do motor. Sem isto, o relatório só tem litros quando o export os traz. */
  combustivel?: ArmazemDeCombustivel;
  /**
   * Liga a ESTIMATIVA dos litros pela queda do nível do tanque quando o motor não informa. Desligada por padrão:
   * o sensor do tanque não bate com o monitor, e número de combustível que não é exato não entra no relatório.
   */
  combustivelPeloTanque?: boolean;
  /**
   * Faz as contas de `refazerPeloCaminho` na própria thread da API, em vez de numa thread à parte. Só para testes e
   * para comparar os dois caminhos: em produção isto prende a API enquanto calcula.
   */
  contasNoProcesso?: boolean;
  /** Só para testes. */
  http?: typeof fetch;
  esperar?: (ms: number) => Promise<void>;
  /** Raiz da API ISO 15143-3 (AEMP 2.0): combustível gasto e horas ociosas acumulados por máquina. */
  aempUrl?: string;
  /** Uma linha de log por chamada à John Deere (ver `ClienteDeereConfig.registrar`) e as notas do provedor. */
  registrar?: (linha: string) => void;
  /**
   * Log enxuto: `registrar` recebe só as notas do provedor (busca do passado, dias refeitos, falhas), sem a linha por
   * chamada à John Deere nem a de cada leitura do rastro. As chamadas saem em números por `aoChamar`.
   */
  logEnxuto?: boolean;
  /**
   * Onde fica uma cópia do que as primeiras telas pedem (talhões, máquinas, última posição, caminho de hoje,
   * operações), para a API recém-subida responder com o último valor conhecido enquanto relê a John Deere por trás
   * (ver `restaurar`). Sem isto, tudo vive só na memória e os primeiros pedidos depois de um reinício esperam a John Deere.
   */
  memoria?: MemoriaDoProvedor;
  /** Teto de chamadas à John Deere por fazenda e por hora (ver `ClienteDeereConfig.chamadasPorHora`). */
  chamadasPorHora?: number;
  /** Cada chamada à John Deere, terminada (ver `ClienteDeereConfig.aoChamar`). */
  aoChamar?: (chamada: ChamadaDeere) => void;
}

const ROTULO = { plantio: 'Plantio', pulverizacao: 'Pulverização', adubacao: 'Adubação', colheita: 'Colheita' } as const;

/** Muda quando a operação muda (fim ou modificação): é o que decide reler o export. */
const versaoDe = (op: OperacaoDeere): string => `${op.endDate ?? ''}|${op.modifiedTime ?? ''}`;

/** Hoje (AAAA-MM-DD) no fuso da fazenda. */
export type PontoDoCaminho = { t: number; lng: number; lat: number; kmh: number; estado: string; /** Nível do tanque no ponto, de 0 a 100, quando a máquina informa. */ tanque?: number | null };

/** Estado que a Deere informa no ponto (`machineState.rawState`), como texto; "?" quando não vem. */
function estadoBrutoDe(p: PontoDeere): string {
  const e = (p as { machineState?: unknown }).machineState;
  if (e && typeof e === 'object') {
    const o = e as { rawState?: unknown; name?: unknown; state?: unknown };
    return String(o.rawState ?? o.name ?? o.state ?? '?');
  }
  return e === undefined || e === null ? '?' : String(e);
}

/**
 * Capacidade do tanque de combustível, em litros, por modelo (ficha técnica do fabricante). É o que transforma a
 * queda do nível (%) em litros. Modelo fora da lista não tem estimativa por esse caminho.
 */
const TANQUE_L: Record<string, number> = {
  '8270R': 680,
  '6150J': 300,
  // Colheitadeiras e motoniveladora da frota (paradas fora da colheita, mas já ficam prontas).
  S550: 757,
  S760: 950,
  '620G': 417,
};

export function capacidadeDoTanqueL(modelo: string | null | undefined): number | null {
  const chave = (modelo ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  return TANQUE_L[chave] ?? null;
}

/** Capacidade do tanque da máquina: pelo modelo e, se a Deere não informar o modelo, pelo começo do nome ("8270R - 23"). */
function tanqueDa(maquina: Pick<MaquinaExterna, 'modelo' | 'nome'> | undefined): number | null {
  if (!maquina) return null;
  return capacidadeDoTanqueL(maquina.modelo) ?? capacidadeDoTanqueL(maquina.nome.trim().split(/[\s-]+/)[0]);
}

/** Janela em que as leituras do nível viram uma só (a mediana): tira o balanço da boia. */
const JANELA_DO_NIVEL_MS = 5 * 60_000;
/** Subida do nível que só um abastecimento explica. Menos que isso é boia balançando ou trator inclinado. */
const SALTO_DE_ABASTECIMENTO_PCT = 10;
/** Nenhuma máquina da frota gasta isso por hora: acima, a leitura do tanque não é confiável e não vira número. */
const LITROS_POR_HORA_IMPOSSIVEL = 90;

const mediana = (valores: number[]): number => {
  const v = [...valores].sort((a, b) => a - b);
  const meio = Math.floor(v.length / 2);
  return v.length % 2 ? v[meio]! : (v[meio - 1]! + v[meio]!) / 2;
};

/**
 * Litros gastos, pela queda LÍQUIDA do nível do tanque ao longo do caminho. A boia balança o tempo todo com a máquina
 * no campo, então somar cada descida inventa consumo (o primeiro relatório real deu 85 e 129 L/h num 8270R que gasta
 * 24). Aqui: (1) as leituras viram a mediana de cada 5 min, alisada com as vizinhas; (2) o dia é cortado só onde o
 * nível sobe 10% ou mais (abastecimento); (3) cada trecho conta o nível do começo menos o do fim. Balanço para cima e
 * para baixo se anula. Nulo quando não dá para confiar: sem capacidade do tanque, sem leitura, nível parado em cheio
 * com a máquina andando (boia travada) ou resultado acima do que um motor consegue gastar.
 */
export function litrosPelaQuedaDoTanque(pontos: PontoDoCaminho[], capacidadeL: number | null): number | null {
  if (!capacidadeL) return null;
  let leituras = 0;
  let sempreCheio = true;
  let andandoMs = 0;
  let primeira = 0;
  let ultima = 0;
  const janelas = new Map<number, number[]>();
  for (let i = 0; i < pontos.length; i++) {
    const p = pontos[i]!;
    const proximo = pontos[i + 1];
    const passo = proximo ? proximo.t - p.t : 0;
    if (passo > 0 && passo <= 5 * 60_000 && p.kmh >= 0.5) andandoMs += passo;
    const nivel = p.tanque;
    if (nivel === null || nivel === undefined) continue;
    if (leituras === 0) primeira = p.t;
    ultima = p.t;
    leituras++;
    if (nivel < 99.5) sempreCheio = false;
    const janela = Math.floor(p.t / JANELA_DO_NIVEL_MS);
    const lista = janelas.get(janela);
    if (lista) lista.push(nivel);
    else janelas.set(janela, [nivel]);
  }
  if (leituras < 2) return null;
  if (sempreCheio && andandoMs >= CHEIO_SUSPEITO_MS) return null;

  const porJanela = [...janelas].sort((a, b) => a[0] - b[0]).map(([janela, niveis]) => ({ janela, nivel: mediana(niveis) }));
  // Com vizinhas dos dois lados (leituras seguidas), a janela fica com a mediana das três: uma janela torta sozinha
  // não conta. Leitura espaçada (sem vizinha colada) vale como veio.
  const niveis = porJanela.map((atual, i) => {
    const antes = porJanela[i - 1];
    const depois = porJanela[i + 1];
    return antes && depois && antes.janela === atual.janela - 1 && depois.janela === atual.janela + 1 ? mediana([antes.nivel, atual.nivel, depois.nivel]) : atual.nivel;
  });

  let quedaPct = 0;
  let inicio = niveis[0]!;
  let anterior = inicio;
  for (const nivel of niveis.slice(1)) {
    if (nivel >= anterior + SALTO_DE_ABASTECIMENTO_PCT) {
      // Abasteceu: fecha o trecho no nível de antes e recomeça do nível novo.
      quedaPct += Math.max(0, inicio - anterior);
      inicio = nivel;
    }
    anterior = nivel;
  }
  quedaPct += Math.max(0, inicio - anterior);

  const litros = (quedaPct / 100) * capacidadeL;
  // Entre a primeira e a última leitura do nível: se nem com a máquina ligada esse tempo todo o gasto caberia, é defeito.
  const horas = (ultima - primeira) / 3_600_000;
  if (horas > 0 && litros / horas > LITROS_POR_HORA_IMPOSSIVEL) return null;
  return Math.round(litros * 10) / 10;
}

/** Trabalhando esse tempo todo com o tanque ainda cheio, a leitura não é de verdade (um trator gasta bem mais de 1% nesse tempo). */
const CHEIO_SUSPEITO_MS = 90 * 60_000;

/**
 * O tanque marcou cheio (99,5% ou mais) em todos os pontos mais recentes do caminho, somando pelo menos 1 h 30 de
 * máquina andando? Olha do fim para o começo e para no primeiro ponto com outra leitura (abasteceu depois disso).
 */
export function tanqueTravado(pontos: PontoDoCaminho[]): boolean {
  let andando = 0;
  for (let i = pontos.length - 1; i > 0; i--) {
    const p = pontos[i - 1]!;
    if (p.tanque === null || p.tanque === undefined || p.tanque < 99.5) return false;
    const ms = pontos[i]!.t - p.t;
    if (ms > 0 && ms <= 5 * 60_000 && p.kmh >= 0.5) andando += ms;
    if (andando >= CHEIO_SUSPEITO_MS) return true;
  }
  return false;
}

/** Acima disso a máquina está se deslocando, não trabalhando (nenhuma operação de campo roda tão rápido com implemento). */
const TRANSPORTE_KMH = 16;

/**
 * Horas em cada estado, pela velocidade de cada ponto do caminho: parado = ocioso, rápido = transporte, o resto =
 * trabalhando. O tempo de um ponto vai até o seguinte; buraco de sinal maior que 5 min não conta.
 */
export function horasPorEstado(pontos: PontoDoCaminho[]): { trabalhandoH: number; ociosoH: number; transporteH: number } {
  let trabalhando = 0;
  let ocioso = 0;
  let transporte = 0;
  for (let i = 0; i + 1 < pontos.length; i++) {
    const ms = pontos[i + 1]!.t - pontos[i]!.t;
    if (ms <= 0 || ms > 5 * 60_000) continue;
    const kmh = pontos[i]!.kmh;
    if (kmh < 0.5) ocioso += ms;
    else if (kmh >= TRANSPORTE_KMH) transporte += ms;
    else trabalhando += ms;
  }
  const h = (ms: number) => Math.round((ms / 3_600_000) * 10) / 10;
  return { trabalhandoH: h(trabalhando), ociosoH: h(ocioso), transporteH: h(transporte) };
}

/** A mesma regra de `turnoDaHora` do contrato do Talhio (este pacote não depende dele): hora local de 0 a 23. */
const turnoDaHoraLocal = (hora: number): TurnoDoUso => (hora >= 5 && hora < 12 ? 'manha' : hora >= 12 && hora < 18 ? 'tarde' : 'noite');

/**
 * O caminho do dia separado por turno: horas em cada estado e hectares de cada um. Cada ponto pertence ao turno da
 * hora local dele (`deslocamentoHoras`: Brasília = -3); as horas e a área de um turno saem só dos pontos dele, com as
 * mesmas contas do dia inteiro (`horasPorEstado` e `areasDoCaminho`). O pedaço de caminho que atravessa a virada de
 * um turno para o outro não entra em nenhum: a soma dos turnos pode ficar um pouco abaixo do dia. Turno sem ponto não aparece.
 */
export function usoPorTurno(pontos: PontoDoCaminho[], talhoes: TalhaoExterno[], larguras: Map<string, number> = new Map(), larguraDaMaquina?: number | null, deslocamentoHoras = -3): UsoDoTurno[] {
  const grupos = new Map<TurnoDoUso, PontoDoCaminho[]>();
  for (const p of pontos) {
    const turno = turnoDaHoraLocal(new Date(p.t + deslocamentoHoras * 3_600_000).getUTCHours());
    const grupo = grupos.get(turno);
    if (grupo) grupo.push(p);
    else grupos.set(turno, [p]);
  }
  return (['manha', 'tarde', 'noite'] as const)
    .filter((turno) => (grupos.get(turno)?.length ?? 0) >= 2)
    .map((turno) => {
      const doTurno = grupos.get(turno)!;
      return { turno, ...horasPorEstado(doTurno), areaHa: Math.round(areasDoCaminho(doTurno, talhoes, larguras, larguraDaMaquina).totalHa * 10) / 10 };
    });
}

type CaixaDoTalhao = { t: TalhaoExterno; minLng: number; maxLng: number; minLat: number; maxLat: number };
const caixasGuardadas = new WeakMap<TalhaoExterno[], CaixaDoTalhao[]>();

/**
 * A caixa (menor e maior longitude e latitude) de cada talhão, feita uma vez por LISTA de talhões: a lista é a mesma
 * por horas, e refazer as caixas a cada conta (143 talhões, centenas de pontos cada) era parte grande do custo das
 * contas de hoje, que rodam na thread da API para cada máquina andando.
 */
function caixasDe(talhoes: TalhaoExterno[]): CaixaDoTalhao[] {
  let caixas = caixasGuardadas.get(talhoes);
  if (!caixas) {
    caixas = talhoes.map((t) => {
      const lngs = t.contorno.map((p) => p[0]);
      const lats = t.contorno.map((p) => p[1]);
      return { t, minLng: Math.min(...lngs), maxLng: Math.max(...lngs), minLat: Math.min(...lats), maxLat: Math.max(...lats) };
    });
    caixasGuardadas.set(talhoes, caixas);
  }
  return caixas;
}

/** Horas andando e parado dentro de cada talhão, e fora de todos (`talhaoId` nulo). Só o que somou 3 min ou mais. */
export function tempoNosTalhoes(pontos: PontoDoCaminho[], talhoes: TalhaoExterno[]): { talhaoId: string | null; nome: string; andandoH: number; paradoH: number }[] {
  const soma = new Map<string, { talhaoId: string | null; nome: string; andando: number; parado: number }>();
  const caixas = caixasDe(talhoes);
  let ultimo: (typeof caixas)[number] | undefined;
  for (let i = 0; i + 1 < pontos.length; i++) {
    const p = pontos[i]!;
    const ms = pontos[i + 1]!.t - p.t;
    if (ms <= 0 || ms > 5 * 60_000) continue;
    const dentro = (c: (typeof caixas)[number]) => p.lng >= c.minLng && p.lng <= c.maxLng && p.lat >= c.minLat && p.lat <= c.maxLat && dentroDoAnel(p.lng, p.lat, c.t.contorno);
    const achado = ultimo && dentro(ultimo) ? ultimo : caixas.find(dentro);
    ultimo = achado;
    const chave = achado?.t.id ?? '';
    const item = soma.get(chave) ?? { talhaoId: achado?.t.id ?? null, nome: achado?.t.nome ?? 'Fora dos talhões', andando: 0, parado: 0 };
    if (p.kmh < 0.5) item.parado += ms;
    else item.andando += ms;
    soma.set(chave, item);
  }
  const h = (ms: number) => Math.round((ms / 3_600_000) * 10) / 10;
  return [...soma.values()]
    .filter((x) => x.andando + x.parado >= 3 * 60_000)
    .sort((a, b) => b.andando + b.parado - (a.andando + a.parado))
    .map((x) => ({ talhaoId: x.talhaoId, nome: x.nome, andandoH: h(x.andando), paradoH: h(x.parado) }));
}

/** Largura da passada quando o talhão não tem linhas de onde tirar. */
const LARGURA_PADRAO_M = 12;

const metrosEntre = (a: [number, number], b: [number, number]) => Math.hypot((b[1] - a[1]) * 111_320, (b[0] - a[0]) * 111_320 * Math.cos((a[1] * Math.PI) / 180));
const comprimentoM = (linha: [number, number][]) => linha.reduce((s, p, i) => (i === 0 ? 0 : s + metrosEntre(linha[i - 1]!, p)), 0);

/** O ponto [lng, lat] está dentro do anel? (regra par-ímpar) */
function dentroDoAnel(lng: number, lat: number, anel: [number, number][]): boolean {
  let dentro = false;
  for (let i = 0, j = anel.length - 1; i < anel.length; j = i++) {
    const [xi, yi] = anel[i]!;
    const [xj, yj] = anel[j]!;
    if (yi > lat !== yj > lat && lng < ((xj - xi) * (lat - yi)) / (yj - yi) + xi) dentro = !dentro;
  }
  return dentro;
}

export interface AreaDoCaminho {
  /** Tudo o que a máquina cobriu no período, dentro ou fora de talhão. */
  totalHa: number;
  /** A parte coberta dentro de algum talhão com contorno. */
  dentroHa: number;
  /** A parte coberta fora de todos os talhões. */
  foraHa: number;
}

/**
 * Hectares pelo caminho: metros andados em ritmo de serviço (0,5 a 16 km/h) vezes a largura da passada. A área conta
 * em QUALQUER lugar; o talhão serve só para dizer quanto foi dentro e quanto foi fora.
 *
 * Largura: a que o administrador informou para a máquina (`larguraDaMaquina`), se houver. Sem ela: dentro de um
 * talhão com linhas, a das linhas dele (`larguras`); nos outros casos, a média das larguras
 * conhecidas da fazenda (são os mesmos implementos) ou, sem nenhuma, a padrão. Dentro de um talhão a área não passa
 * da área dele (repassar no mesmo lugar não cria terra); fora não há teto.
 */
export function areasDoCaminho(pontos: PontoDoCaminho[], talhoes: TalhaoExterno[], larguras: Map<string, number> = new Map(), larguraDaMaquina?: number | null): AreaDoCaminho {
  const caixas = caixasDe(talhoes);
  const conhecidas = [...larguras.values()];
  // A largura informada para a máquina vale em todo lugar: é o implemento que ela está puxando de verdade.
  const larguraGeral = larguraDaMaquina && larguraDaMaquina > 0 ? larguraDaMaquina : conhecidas.length ? conhecidas.reduce((s, l) => s + l, 0) / conhecidas.length : LARGURA_PADRAO_M;
  const larguraNoTalhao = (id: string) => (larguraDaMaquina && larguraDaMaquina > 0 ? larguraDaMaquina : (larguras.get(id) ?? larguraGeral));
  const metros = new Map<string, number>();
  let metrosFora = 0;
  let ultimo: (typeof caixas)[number] | undefined;
  for (let i = 0; i + 1 < pontos.length; i++) {
    const p = pontos[i]!;
    const q = pontos[i + 1]!;
    if (q.t - p.t <= 0 || q.t - p.t > 5 * 60_000 || p.kmh < 0.5 || p.kmh >= TRANSPORTE_KMH) continue;
    const dentro = (c: (typeof caixas)[number]) => p.lng >= c.minLng && p.lng <= c.maxLng && p.lat >= c.minLat && p.lat <= c.maxLat && dentroDoAnel(p.lng, p.lat, c.t.contorno);
    const achado = ultimo && dentro(ultimo) ? ultimo : caixas.find(dentro);
    ultimo = achado;
    const andado = metrosEntre([p.lng, p.lat], [q.lng, q.lat]);
    if (achado) metros.set(achado.t.id, (metros.get(achado.t.id) ?? 0) + andado);
    else metrosFora += andado;
  }
  let dentroHa = 0;
  for (const { t } of caixas) {
    const andado = metros.get(t.id);
    if (andado) dentroHa += Math.min(t.areaHa, (andado * larguraNoTalhao(t.id)) / 10_000);
  }
  const foraHa = (metrosFora * larguraGeral) / 10_000;
  const um = (v: number) => Math.round(v * 10) / 10;
  return { totalHa: um(dentroHa + foraHa), dentroHa: um(dentroHa), foraHa: um(foraHa) };
}

/** O que `refazerPeloCaminho` recalcula de um dia: só o que depende dos talhões e das larguras. */
export interface ContasDoCaminhoGuardado {
  areaHa: number;
  areaForaHa: number;
  porTalhao: { talhaoId: string | null; nome: string; andandoH: number; paradoH: number }[];
  /** Hectares de cada turno que tem caminho (as horas do turno não saem daqui). */
  areaPorTurno: [TurnoDoUso, number][];
  cobertura: CoberturaDoTalhao[];
}

/**
 * As contas de um dia a partir do caminho GUARDADO (`densificarCaminho` e depois hectares, tempo por talhão, hectares
 * por turno e cobertura). Função pura e pesada (a grade de cobertura): `refazerPeloCaminho` a chama numa thread à
 * parte (`refazer-trabalhador.ts`), nunca na thread que atende a API.
 */
export function contasDoCaminhoGuardado(trechos: TrechoDoCaminho[], talhoes: TalhaoExterno[], larguras: Map<string, number>, larguraDaMaquina?: number | null, mascaras?: MascarasDosTalhoes): ContasDoCaminhoGuardado {
  const pontos = densificarCaminho(trechos);
  const area = areasDoCaminho(pontos, talhoes, larguras, larguraDaMaquina);
  return {
    areaHa: area.totalHa,
    areaForaHa: area.foraHa,
    porTalhao: tempoNosTalhoes(pontos, talhoes),
    areaPorTurno: usoPorTurno(pontos, talhoes, larguras, larguraDaMaquina).map((t) => [t.turno, t.areaHa]),
    cobertura: coberturaDoCaminho(pontos, talhoes, larguras, larguraDaMaquina, mascaras),
  };
}

/** O que a busca do passado calcula de um dia inteiro e que depende dos talhões e das larguras. */
export interface ContasDoDia {
  area: AreaDoCaminho;
  porTalhao: { talhaoId: string | null; nome: string; andandoH: number; paradoH: number }[];
  porTurno: UsoDoTurno[];
  cobertura: CoberturaDoTalhao[];
}

/** Um pedido à thread de contas (`refazer-fila.ts`). */
export type PedidoDeContas =
  | { tipo: 'guardado'; trechos: TrechoDoCaminho[]; largura?: number | null }
  | { tipo: 'dia'; pontos: PontoDoCaminho[]; largura?: number | null }
  | { tipo: 'cobertura'; pontos: { t: number; lng: number; lat: number; kmh: number }[]; largura?: number | null; /** Máquina e dia ("orgId/maquinaId|dia"): com ela, a thread guarda a cobertura em construção e só acrescenta os pontos novos. */ chave?: string };

/** O que a thread de contas guarda de uma conta para a outra (ver `GuardaDeMascaras` e `CoberturasEmConstrucao`). */
export interface ApoioDasContas {
  mascaras?: MascarasDosTalhoes;
  emConstrucao?: CoberturasEmConstrucao;
  /** Identifica a lista de talhões e de larguras deste pedido. */
  conjunto?: string | number;
}

/**
 * As contas pesadas do caminho de uma máquina, pelas MESMAS funções de sempre (`areasDoCaminho`, `tempoNosTalhoes`,
 * `usoPorTurno`, `coberturaDoCaminho`). É o que a thread de contas executa; o resultado não depende de onde roda.
 */
export function fazerContas(pedido: PedidoDeContas, talhoes: TalhaoExterno[], larguras: Map<string, number>, apoio: ApoioDasContas = {}): ContasDoCaminhoGuardado | ContasDoDia | CoberturaDoTalhao[] {
  const { mascaras } = apoio;
  if (pedido.tipo === 'guardado') return contasDoCaminhoGuardado(pedido.trechos, talhoes, larguras, pedido.largura, mascaras);
  if (pedido.tipo === 'cobertura') {
    // Hoje, com onde guardar: só os pontos novos entram na grade. O resultado é o mesmo do caminho inteiro.
    if (pedido.chave && apoio.emConstrucao && apoio.conjunto !== undefined) return apoio.emConstrucao.calcular(pedido.chave, apoio.conjunto, pedido.pontos, talhoes, larguras, pedido.largura, mascaras);
    return coberturaDoCaminho(pedido.pontos, talhoes, larguras, pedido.largura, mascaras);
  }
  return {
    area: areasDoCaminho(pedido.pontos, talhoes, larguras, pedido.largura),
    porTalhao: tempoNosTalhoes(pedido.pontos, talhoes),
    porTurno: usoPorTurno(pedido.pontos, talhoes, larguras, pedido.largura),
    cobertura: coberturaDoCaminho(pedido.pontos, talhoes, larguras, pedido.largura, mascaras),
  };
}

/**
 * O caminho de hoje de uma máquina num formato compacto para a memória durável: cinco números por ponto (hora,
 * longitude, latitude, km/h e nível do tanque; NaN = sem leitura) e o estado de cada um.
 */
export function empacotarCaminho(dia: string, lidoAte: number, pontos: PontoDoCaminho[]): { dia: string; lidoAte: number; numeros: Float64Array; estados: string[] } {
  const numeros = new Float64Array(pontos.length * 5);
  pontos.forEach((p, i) => numeros.set([p.t, p.lng, p.lat, p.kmh, p.tanque ?? Number.NaN], i * 5));
  return { dia, lidoAte, numeros, estados: pontos.map((p) => p.estado) };
}

/** O contrário de `empacotarCaminho`. Nulo se o valor guardado não tem esse formato. */
export function desempacotarCaminho(valor: unknown): { dia: string; lidoAte: number; pontos: PontoDoCaminho[] } | null {
  const v = valor as { dia?: unknown; lidoAte?: unknown; numeros?: unknown; estados?: unknown } | null;
  if (!v || typeof v.dia !== 'string' || typeof v.lidoAte !== 'number' || !(v.numeros instanceof Float64Array) || !Array.isArray(v.estados) || v.numeros.length !== v.estados.length * 5) return null;
  const { numeros, estados } = v as { numeros: Float64Array; estados: string[] };
  const pontos: PontoDoCaminho[] = estados.map((estado, i) => {
    const tanque = numeros[i * 5 + 4]!;
    return { t: numeros[i * 5]!, lng: numeros[i * 5 + 1]!, lat: numeros[i * 5 + 2]!, kmh: numeros[i * 5 + 3]!, estado: String(estado), tanque: Number.isNaN(tanque) ? null : tanque };
  });
  return { dia: v.dia, lidoAte: v.lidoAte, pontos };
}

/** Só o total (dentro + fora dos talhões). */
export function areaDoCaminho(pontos: PontoDoCaminho[], talhoes: TalhaoExterno[], larguras: Map<string, number> = new Map()): number {
  return areasDoCaminho(pontos, talhoes, larguras).totalHa;
}

/**
 * Paradas ao longo do caminho: trechos em que a máquina ficou sem andar (ou sem dar sinal, no mesmo lugar) por
 * 20 s ou mais (toda parada entra, como no mapa da John Deere; antes só as de 2 min). Cada uma com o lugar, a hora
 * em que começou e a duração em minutos (com uma casa: 0,5 = 30 s).
 */
export function paradasDe(pontos: PontoDoCaminho[]): { lng: number; lat: number; inicio: string; minutos: number }[] {
  const MINIMO_MS = 20_000;
  const metros = (a: PontoDoCaminho, b: PontoDoCaminho) => Math.hypot((b.lat - a.lat) * 111_320, (b.lng - a.lng) * 111_320 * Math.cos((a.lat * Math.PI) / 180));
  const paradas: { lng: number; lat: number; inicio: string; minutos: number }[] = [];
  let inicio: PontoDoCaminho | null = null;
  const fechar = (fim: number) => {
    if (inicio && fim - inicio.t >= MINIMO_MS) paradas.push({ lng: inicio.lng, lat: inicio.lat, inicio: new Date(inicio.t).toISOString(), minutos: Math.round((fim - inicio.t) / 6_000) / 10 });
    inicio = null;
  };
  for (let i = 0; i < pontos.length; i++) {
    const p = pontos[i]!;
    const anterior = pontos[i - 1];
    // Buraco de sinal no mesmo lugar (motor desligado): conta como parada desde o último ponto.
    if (anterior && !inicio && p.t - anterior.t > 5 * 60_000 && metros(anterior, p) < 50) inicio = anterior;
    const parado = p.kmh < 0.5;
    if (parado && !inicio) inicio = p;
    else if (!parado && inicio) fechar(p.t);
    else if (inicio && metros(inicio, p) > 50) {
      // Saiu do lugar sem a velocidade acusar: a parada terminou no ponto anterior.
      fechar(anterior?.t ?? p.t);
      if (parado) inicio = p;
    }
  }
  // Ainda parada no último ponto conhecido.
  const ultimo = pontos.at(-1);
  if (inicio && ultimo) fechar(ultimo.t);
  return paradas;
}

/** Endereços de produção da API ISO 15143-3 a testar quando `DEERE_AEMP_URL` não está definido (não publicados pela Deere). */
const RAIZES_AEMP = ['https://partnerapi.deere.com/aemp', 'https://aemp.deere.com', 'https://partneraemp.deere.com'];

/** Uma página da frota: quantas máquinas vieram, litros acumulados, próxima página e o link de "liberar organização", se houver. */
export function lerFrota(xml: string): { equipamentos: number; litros: Map<string, number>; leituras: Map<string, LeituraDaFrota>; proxima: string | null; ligacaoPendente: string | null } {
  const limpo = semPrefixos(xml);
  return {
    equipamentos: (limpo.match(/<Equipment>/g) ?? []).length,
    litros: combustivelDaFrota(xml),
    leituras: leiturasDaFrota(xml),
    proxima: /<rel>\s*next\s*<\/rel>\s*<href>([^<]+)<\/href>/i.exec(limpo)?.[1]?.trim() ?? null,
    ligacaoPendente: /<rel>\s*connections\s*<\/rel>\s*<href>([^<]+)<\/href>/i.exec(limpo)?.[1]?.trim() ?? null,
  };
}

/** Tira prefixos de espaço de nomes (`<ns2:Equipment>` vira `<Equipment>`), que a resposta real pode trazer. */
function semPrefixos(xml: string): string {
  return xml.replace(/<(\/?)[A-Za-z][\w.-]*:/g, '<$1');
}

/** Lê o XML da frota (ISO 15143-3) e devolve litros acumulados por número de série. Só entra quem informa em litros. */
export function combustivelDaFrota(xmlBruto: string): Map<string, number> {
  return new Map([...leiturasDaFrota(xmlBruto)].map(([serie, l]) => [serie, l.litros]));
}

/** Como `combustivelDaFrota`, mas junto com as horas de motor acumuladas (`CumulativeOperatingHours`) da mesma leitura. */
export function leiturasDaFrota(xmlBruto: string): Map<string, LeituraDaFrota> {
  const xml = semPrefixos(xmlBruto);
  const saida = new Map<string, LeituraDaFrota>();
  for (const bloco of xml.match(/<Equipment>[\s\S]*?<\/Equipment>/g) ?? []) {
    // A Deere manda `<FuelUsed datetime="…">`: a tag leva atributo, então não dá para casar `<FuelUsed>` seco.
    const consumo = /<FuelUsed(?:\s[^>]*)?>[\s\S]*?<FuelConsumed(?:\s[^>]*)?>([^<]+)<\/FuelConsumed>[\s\S]*?<\/FuelUsed>/.exec(bloco)?.[1];
    const unidade = /<FuelUnits(?:\s[^>]*)?>([^<]+)<\/FuelUnits>/.exec(bloco)?.[1]?.trim().toLowerCase() ?? 'litre';
    const valor = Number(consumo);
    if (!Number.isFinite(valor) || !unidade.startsWith('lit')) continue;
    const horas = Number(/<CumulativeOperatingHours(?:\s[^>]*)?>\s*<Hour>([^<]+)<\/Hour>/.exec(bloco)?.[1]);
    const quando = (re: RegExp) => {
      const t = Date.parse(re.exec(bloco)?.[1] ?? '');
      return Number.isFinite(t) ? new Date(t) : null;
    };
    const leitura: LeituraDaFrota = {
      litros: valor,
      horasMotor: Number.isFinite(horas) ? horas : null,
      litrosEm: quando(/<FuelUsed[^>]*\sdatetime="([^"]+)"/),
      horasEm: quando(/<CumulativeOperatingHours[^>]*\sdatetime="([^"]+)"/),
    };
    for (const campo of ['SerialNumber', 'PIN', 'EquipmentID']) {
      const serie = new RegExp(`<${campo}>([^<]+)</${campo}>`).exec(bloco)?.[1]?.trim().toUpperCase();
      if (serie) saida.set(serie, leitura);
    }
  }
  return saida;
}

/**
 * Parte o caminho em trechos: um novo sempre que o sinal some por mais de 5 min ou a máquina "salta" mais de 500 m
 * (senão o mapa ligaria os dois pontos com uma reta que ela não percorreu). Descarta pontos a menos de 3 m do anterior.
 */
export function trechosDe(pontos: { t: number; lng: number; lat: number }[]): [number, number][][] {
  const metros = (a: { lng: number; lat: number }, b: { lng: number; lat: number }) => {
    const dLat = (b.lat - a.lat) * 111_320;
    const dLng = (b.lng - a.lng) * 111_320 * Math.cos((a.lat * Math.PI) / 180);
    return Math.hypot(dLat, dLng);
  };
  const trechos: [number, number][][] = [];
  let atual: [number, number][] = [];
  let anterior: { t: number; lng: number; lat: number } | null = null;
  for (const p of pontos) {
    if (anterior) {
      const d = metros(anterior, p);
      if (p.t - anterior.t > 5 * 60_000 || d > 500) {
        if (atual.length > 1) trechos.push(atual);
        atual = [];
      } else if (d < 3) continue;
    }
    atual.push([p.lng, p.lat]);
    anterior = p;
  }
  if (atual.length > 1) trechos.push(atual);
  return trechos;
}

/** O dia anterior a `dia` (AAAA-MM-DD). */
function diaAntes(dia: string): string {
  return new Date(Date.parse(`${dia}T12:00:00Z`) - 86_400_000).toISOString().slice(0, 10);
}

/** Litro e horas são do "mesmo momento" quando foram reportados com até 30 min de diferença (e as duas horas existem). */
const JANELA_CONTADORES_MS = 30 * 60_000;
function contadoresProximos(a: Date | null | undefined, b: Date | null | undefined): boolean {
  return !!a && !!b && Math.abs(a.getTime() - b.getTime()) <= JANELA_CONTADORES_MS;
}

/** "HH:MM" no horário da fazenda. */
function horaNaFazenda(quando: Date): string {
  return new Intl.DateTimeFormat('pt-BR', { timeZone: 'America/Sao_Paulo', hour: '2-digit', minute: '2-digit', hour12: false }).format(quando);
}

/** Montado uma vez: criar o formatador a cada chamada custava mais que a conta (é chamado milhares de vezes por minuto). */
const DIA_NA_FAZENDA = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' });
function hojeNaFazenda(): string {
  return DIA_NA_FAZENDA.format(new Date());
}

/** Quantos limites/consultas por talhão ou máquina correm ao mesmo tempo (a Deere limita as chamadas). */
const SIMULTANEAS = 5;

/**
 * Por quanto tempo vale a lista de operações de campo de um talhão. Operação só muda com máquina trabalhando no
 * talhão, e aí a John Deere avisa (`operacoesMudaram`). Com 60 s (como era), cada talhão era relido a cada minuto por
 * qualquer tela aberta: 143 talhões davam mais de 8 mil consultas por hora, quase metade de tudo o que ia à John Deere.
 */
export const OPERACOES_VALEM_MS = 12 * 60_000;
/**
 * De quanto em quanto tempo a posição da máquina é conferida na John Deere com alguém olhando: 30 s, andando ou
 * parada há pouco. É o ritmo em que a John Deere entrega posição nova (medido em 05/12/2026: lendo a cada 2 s, 14 de
 * cada 15 consultas voltavam o mesmo ponto). Chegou a ficar em 2 min no mesmo dia, por causa do teto do sandbox, e o
 * dono preferiu os 30 s. O canal ao vivo olha a cada 2 s e só lê o que está guardado aqui.
 */
export const POSICAO_ANDANDO_MS = 30_000;
/** Depois de uma escrita do Talhio na conta, a releitura do mapa espera isto (cada escrita nova adia de novo)... */
export const RELER_MAPA_DEPOIS_MS = 8_000;
/** ...mas sai no máximo isto depois da primeira escrita da sequência. */
export const RELER_MAPA_NO_MAXIMO_MS = 60_000;
/** Por quanto tempo um talhão que o Talhio tirou da conta é ignorado se a John Deere ainda o devolver na lista. */
const TIRADO_VALE_MS = 10 * 60_000;
/** Talhões ou larguras mudaram: os dias passados são refeitos depois deste tempo sem mudança nova (eram 15 s, e quem apagava talhões um a um disparava o recálculo no meio). */
export const REFAZER_DEPOIS_MS = 45_000;
/** Quanto um pedido do app espera pela PRIMEIRA leitura de uma máquina (posição, estado, horímetro) antes de seguir sem ela. */
export const PRIMEIRA_LEITURA_MS = 2_000;
/** Posição da máquina parada com rastro recente (parou agora, manobra, espera). */
export const POSICAO_PARADA_MS = 30_000;
/** Caminho de hoje (rastro por período) de máquina na tela: 30 s, como a posição. Nada se perde: cada leitura traz tudo desde a anterior. */
export const RASTRO_NA_TELA_MS = 30_000;
/** Motor ligado ou desligado (estado do aparelho) de máquina na tela: 30 s. */
export const ESTADO_NA_TELA_MS = 30_000;
/**
 * Por quanto tempo vale um "alguém está olhando esta fazenda" (`alguemOlhando`): o canal ao vivo avisa a cada 2 s e a
 * web a cada pedido (15 a 60 s). Passado isso sem aviso, a fazenda volta ao ritmo de quem não tem plateia.
 */
export const PRESENCA_VALE_MS = 90_000;
/**
 * Ritmo SEM PLATEIA (ninguém com o app aberto na fazenda, ou máquina fora da tela de quem está): só o bastante para o
 * histórico, os alertas e o relatório. O caminho do dia não perde nada (cada leitura do rastro traz tudo desde a
 * anterior); o que muda é de quanto em quanto tempo se pergunta.
 */
export const SEM_PLATEIA = {
  /** Posição de máquina trabalhando ou que parou há pouco. */
  posicaoMs: 2 * 60_000,
  /** Posição de máquina sem rastro novo (parada no pátio, desligada). */
  posicaoParadaMs: 5 * 60_000,
  /** Rastro de hoje: trabalhando / sem rastro há mais de 5 min / sem rastro há mais de 30 min. */
  rastroMs: 2 * 60_000,
  rastroParadaMs: 5 * 60_000,
  rastroSemSinalMs: 10 * 60_000,
  /** Motor ligado ou desligado (estado do aparelho). */
  estadoMs: 5 * 60_000,
  /** Horas com a chave ligada de ontem e hoje, e horímetro: este ritmo vale também COM plateia (mudam devagar; eram 2 e 5 min na tela). */
  ligadoMs: 10 * 60_000,
  horimetroMs: 15 * 60_000,
} as const;
/** Talhão com operação nos últimos dias (ou com máquina trabalhando em cima): as operações dele são relidas neste ritmo. */
export const OPERACOES_ATIVAS_VALEM_MS = OPERACOES_VALEM_MS;
/** Os outros talhões: só no aviso da John Deere e, por segurança, a cada 2 h e meia (cada um num momento próprio). */
export const OPERACOES_PARADAS_VALEM_MS = 150 * 60_000;
/** Operação que terminou há menos que isto faz do talhão um talhão "ativo". */
const OPERACAO_RECENTE_MS = 36 * 3_600_000;
/** Releituras por trás (quem pediu já recebeu a lista anterior) à John Deere ao mesmo tempo. Ver `FilaMansa`. */
const RELEITURAS_SIMULTANEAS = 2;

/** Um número entre 0 e 1, sempre o mesmo para o mesmo texto: espalha no tempo o que venceria tudo junto. */
function fracaoDe(texto: string): number {
  let h = 2166136261;
  for (let i = 0; i < texto.length; i++) h = Math.imul(h ^ texto.charCodeAt(i), 16777619);
  return (h >>> 0) / 4294967296;
}

/**
 * Fila para o que pode esperar: no máximo `simultaneas` tarefas por vez, as outras aguardam a vez. É por onde passam
 * as releituras feitas POR TRÁS (a tela já recebeu o valor anterior). Sem ela, vencido o prazo, as 143 listas de
 * operações de uma fazenda eram pedidas de uma vez: enchiam as 6 vagas do cliente da John Deere por vários segundos e
 * as consultas ao vivo (posição das máquinas) esperavam atrás delas.
 */
class FilaMansa {
  private ativas = 0;
  private readonly espera: (() => void)[] = [];
  constructor(private readonly simultaneas: number) {}

  async entrar<T>(tarefa: () => Promise<T>): Promise<T> {
    if (this.ativas >= this.simultaneas) await new Promise<void>((vez) => this.espera.push(vez));
    else this.ativas++;
    try {
      return await tarefa();
    } finally {
      const proxima = this.espera.shift();
      if (proxima) proxima(); // a vaga passa direto para a próxima
      else this.ativas--;
    }
  }
}
/** Máquina sem sinal há mais tempo que isto está desligada ou fora de área: a posição é conferida mais devagar. */
export const SEM_SINAL_MS = 30 * 60_000;
/** Sem rastro novo há mais que isto, a máquina não está trabalhando (o rastro só é gravado em serviço). */
export const SEM_RASTRO_MS = 5 * 60_000;
/**
 * Por quanto tempo valem os talhões (com os contornos), a lista de campos, as linhas de guia e as larguras tiradas
 * delas. Quase nunca mudam, e quando mudam a John Deere avisa (`mapaMudou`) ou foi o próprio Talhio que mexeu. Com
 * 10 min (como era), eram umas 220 consultas (contornos e linhas, talhão por talhão) a cada 10 min por fazenda.
 */
export const MAPA_VALE_MS = 6 * 3_600_000;
/**
 * Leitura por máquina que falha em seguida espera cada vez mais para tentar de novo: 20 s, 1 min, 5 min e daí em
 * diante 30 min. Deu certo uma vez, volta ao ritmo normal.
 */
export const RECUO_MS = [20_000, 60_000, 5 * 60_000, 30 * 60_000] as const;

/** Espera o resultado por `ms`; passado o prazo devolve `padrao` e deixa a conta terminar em segundo plano (os caches guardam o resultado). */
function ate<T>(promessa: Promise<T>, ms: number, padrao: T): Promise<T> {
  let relogio: NodeJS.Timeout;
  const prazo = new Promise<T>((ok) => {
    relogio = setTimeout(() => ok(padrao), ms);
    relogio.unref?.();
  });
  return Promise.race([promessa.catch(() => padrao), prazo]).finally(() => clearTimeout(relogio));
}

/** Teto de medições de manejo lidas por rodada (a primeira leitura de uma safra inteira se divide em várias). */
const MEDICOES_POR_RODADA = 150;

async function emLotes<T, R>(itens: T[], fn: (item: T) => Promise<R>): Promise<R[]> {
  const saida: R[] = [];
  for (let i = 0; i < itens.length; i += SIMULTANEAS) saida.push(...(await Promise.all(itens.slice(i, i + SIMULTANEAS).map(fn))));
  return saida;
}

/**
 * Provedor real da John Deere (Operations Center).
 * Pronto: máquinas, posição e estado, talhões com contorno, horímetro, área/horas/operador/andamento por talhão
 * (Field Operations), linhas AB e escrita de talhões, contornos e linhas. Ainda `pendente`: combustível e tempo parado
 * (export ponto a ponto) e o plano (Work Plans).
 * As formas das respostas seguem a documentação e ainda não foram conferidas no sandbox.
 */
/** Tipo de trabalho do Work Planner para cada operação do Talhio (adubação e pulverização são "Application"). */
/**
 * Campo do `workPlanAssignments` que leva os implementos da máquina. A especificação da Work Plans API não é pública;
 * o primeiro nome segue o padrão do campo da máquina (`equipmentMachineUri`) e o segundo é a alternativa. O plano
 * tenta um, depois o outro, e por fim vai sem implemento; o log `RECUSADA ... enviado:` mostra qual passou.
 */
const CAMPOS_DO_IMPLEMENTO = ['equipmentImplementUris', 'implementUris'] as const;

const TIPO_DE_TRABALHO = { plantio: 'dtiSeeding', pulverizacao: 'dtiApplication', adubacao: 'dtiApplication', colheita: 'dtiHarvest', preparo: 'dtiTillage' } as const;
/** Item do cadastro da fazenda na John Deere: variedade, defensivo, fertilizante, mistura ou operador. */
interface CadastroDeere {
  id?: string | number;
  erid?: string;
  name?: string;
  firstName?: string;
  lastName?: string;
  archived?: boolean;
  links?: { rel?: string; uri?: string }[];
}
/** Para comparar nomes escritos por pessoas: sem acento, sem caixa, espaços juntos. */
const nomeSimples = (texto: string) => texto.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();
/** O que procurar no cadastro para cada operação: o tipo do insumo, a lista e a unidade da dose. */
const PRODUTO_DA_OPERACAO = {
  pulverizacao: { listas: [['chemicals', 'CHEMICAL'], ['tankMixes', 'TANK_MIX']], unidade: 'l1ha-1', dominio: 'vrAppRateVolumeTarget' },
  adubacao: { listas: [['fertilizers', 'FERTILIZER'], ['dryBlends', 'DRY_BLEND']], unidade: 'kg1ha-1', dominio: 'vrAppRateMassTarget' },
} as const;

/**
 * Nome da cultura no cadastro da John Deere (`/cropTypes/{nome}`) para plano SEM `culturaDeere` (app antigo ou lista
 * padrão). `CORN_WET` está na documentação; `SOYBEANS` foi RECUSADO pela John Deere em 05/12 ("CROP_TYPE not found")
 * e fica só até a lista de `culturas()` abrir e mostrar o nome certo. Cultura fora daqui segue por extenso.
 */
const CULTURA_NA_DEERE: Record<string, string> = { soja: 'SOYBEANS', milho: 'CORN_WET' };

export class DeereProvedor implements ProvedorMaquinas {
  private readonly cliente: ClienteDeere;

  constructor(private readonly config: DeereConfig) {
    this.cliente = new ClienteDeere({
      baseUrl: config.baseUrl,
      obterToken: config.obterToken,
      http: config.http,
      esperar: config.esperar,
      registrar: config.logEnxuto ? undefined : config.registrar,
      aoChamar: config.aoChamar,
      chamadasPorHora: config.chamadasPorHora,
      aoApertar: (orgId, usadas, teto) => config.registrar?.(`fazenda ${orgId}: ${usadas} chamadas à John Deere na última hora, passou do teto de ${teto}. O ao vivo segue; o resto (passado, horas, operações) está esperando a vez`),
    });
  }

  /** Horímetro (Machine Engine Hours). O nível do tanque não vem dessa API. */
  async medicoes(orgId: string, maquinaId: string): Promise<MedicoesExternas> {
    const [horas, rastro] = await Promise.all([
      // O horímetro anda devagar: 5 min guardado. Só a última leitura (`lastKnown`) e só UMA página: sem isso a Deere
      // devolve o histórico inteiro, de 10 em 10, e são centenas de consultas por máquina.
      // Com teto na primeira leitura (ver `PRIMEIRA_LEITURA_MS`); depois dela, `guardado` entrega o valor anterior na hora.
      ate(this.guardado(`horas/${orgId}/${maquinaId}`, SEM_PLATEIA.horimetroMs, () => this.paginaDaMaquina<HorasDoMotorDeere>('horímetro', orgId, maquinaId, `/machines/${encodeURIComponent(maquinaId)}/engineHours?lastKnown=true`)), PRIMEIRA_LEITURA_MS, [] as HorasDoMotorDeere[]),
      this.ultimoRastro(orgId, maquinaId),
    ]);
    const medicoes = medicoesDe(horas, rastro);
    return { ...medicoes, combustivelSuspeito: medicoes.combustivelPct !== null && medicoes.combustivelPct >= 99.5 && tanqueTravado(this.caminhoDeHoje(orgId, maquinaId)) };
  }

  /**
   * Uma página de uma leitura POR MÁQUINA (estado do aparelho, horímetro), com recuo: se ela falha em seguida, as
   * próximas tentativas se espaçam (`RECUO_MS`) em vez de repetir no ritmo normal para sempre. Erro vira lista vazia.
   */
  private async paginaDaMaquina<T>(oQue: string, orgId: string, maquinaId: string, caminho: string): Promise<T[]> {
    const chave = `${oQue}/${orgId}/${maquinaId}`;
    if (this.semAcesso(orgId, maquinaId) || this.emRecuo(chave)) return [];
    try {
      const valores = (await this.cliente.obter<{ values?: T | T[] }>(orgId, caminho)).values;
      this.recuos.delete(chave);
      return valores === undefined ? [] : Array.isArray(valores) ? valores : [valores];
    } catch (erro) {
      if (!(erro instanceof DeereErro && erro.status === 403)) this.falhou(chave, `${oQue} da máquina ${maquinaId}`, erro);
      return [];
    }
  }

  /** Máquinas em que a John Deere negou os dados (403): ficam 15 min sem novas consultas, para não gastar a fila à toa. */
  private readonly negadas = new Map<string, number>();
  private semAcesso(orgId: string, maquinaId: string): boolean {
    const ate = this.negadas.get(`${orgId}/${maquinaId}`);
    return ate !== undefined && ate > Date.now();
  }

  /** Fazenda importada de arquivo (pasta do monitor): fica só no Talhio e completa o que a John Deere não tem. */
  private readonly importadas = new Map<string, FazendaImportada>();
  /** Endereço da API ISO 15143-3 que já respondeu neste servidor (testado primeiro nas próximas leituras). */
  private aempQueRespondeu: string | null = null;

  /**
   * Guarda os talhões e as linhas do arquivo para o mapa, SEM gravar nada na John Deere. Muita fazenda tem os
   * talhões no Operations Center só com o nome; o contorno e as linhas (inclusive curvas) estão na pasta do monitor.
   * Cada importação substitui a anterior. Para gravar na Deere existe `enviarFazendaParaDeere`, que ninguém chama sozinho.
   */
  async importarFazenda(orgId: string, fazenda: FazendaImportada, opcoes: { aoSubir?: boolean } = {}): Promise<void> {
    const anterior = this.importadas.get(orgId);
    this.importadas.set(orgId, fazenda);
    if (!opcoes.aoSubir && this.ultimos.has(`talhoes/${orgId}`)) {
      // Com a fazenda já em memória (importar de novo, apagar um talhão de arquivo): a lista guardada é refeita NO
      // LUGAR com a mesma regra de `listarTalhoes` (os da John Deere ficam; os do arquivo entram se não houver um de
      // lá com o mesmo nome), as linhas do arquivo antigo dão lugar às do novo, e a John Deere é relida por trás.
      await (this.config.diario?.refazer ?? this.config.diario?.limpar)?.call(this.config.diario, orgId).catch(() => undefined);
      this.agendarRefazerPeloCaminho(orgId);
      const linhas = this.ultimos.get(`linhas/${orgId}`) as LinhaExterna[] | undefined;
      if (linhas) {
        const antigas = new Set((anterior?.linhas ?? []).map((l) => l.id));
        const novas = [...linhas.filter((l) => !antigas.has(l.id)), ...fazenda.linhas];
        this.ultimos.set(`linhas/${orgId}`, novas);
        this.guardados.set(`linhas/${orgId}`, { ate: Date.now() + MAPA_VALE_MS, dado: Promise.resolve(novas), pronto: true });
        this.lembrar(orgId, `g:linhas/${orgId}`, novas);
      }
      this.talhoesMudaram(orgId, (lista) => {
        const daDeere = lista.filter((t) => !t.deArquivo);
        const nomes = new Set(daDeere.map((t) => t.nome.trim().toLowerCase()));
        return [...daDeere, ...fazenda.talhoes.filter((t) => !nomes.has(t.nome.trim().toLowerCase())).map((t) => ({ ...t, deArquivo: true }))];
      });
      return;
    }
    // Talhões novos mudam o "dentro ou fora" e os hectares dos dias já fechados: eles são refeitos na próxima busca.
    // Ao subir o servidor a fazenda só está sendo devolvida à memória, nada mudou.
    if (!opcoes.aoSubir) {
      await (this.config.diario?.refazer ?? this.config.diario?.limpar)?.call(this.config.diario, orgId).catch(() => undefined);
      this.agendarRefazerPeloCaminho(orgId);
      this.guardados.delete(`larguras/${orgId}`);
      this.ultimos.delete(`larguras/${orgId}`);
      this.config.memoria?.apagar(orgId, ['g:talhoes/', 'g:linhas/', 'g:larguras/']);
    }
    this.guardados.delete(`talhoes/${orgId}`);
    this.ultimos.delete(`talhoes/${orgId}`);
    // As linhas do arquivo entram na lista de linhas guardada.
    this.guardados.delete(`linhas/${orgId}`);
    this.ultimos.delete(`linhas/${orgId}`);
    // O trator que já estava dentro de um talhão recém-importado passa a contar nele na hora, não 30 pontos depois.
    this.refazerContasDeHoje(orgId);
  }

  private ehImportado(orgId: string, talhaoId: string): boolean {
    return this.importadas.get(orgId)?.talhoes.some((t) => t.id === talhaoId) ?? false;
  }

  /**
   * Cria no Operations Center os talhões (com cliente e fazenda), o contorno ativo e as linhas AB do arquivo.
   * Talhão que já existe pelo nome é reaproveitado e fica sem contorno novo. Linhas curvas não podem ser
   * enviadas (a API só aceita linha AB); ficam de fora. ESCREVE na conta da John Deere: só a pedido explícito.
   */
  async enviarFazendaParaDeere(orgId: string, fazenda: FazendaImportada): Promise<void> {
    const org = encodeURIComponent(await this.config.obterOrganizacao(orgId));
    const existentes = await this.cliente.listar<CampoDeere>(orgId, `/organizations/${org}/fields`);
    const idPorNome = new Map(existentes.filter((c) => !c.archived).map((c) => [(c.name ?? '').trim().toLowerCase(), String(c.id)]));
    const idNovo = new Map<string, string>();

    for (const talhao of fazenda.talhoes) {
      const chave = talhao.nome.trim().toLowerCase();
      let id = idPorNome.get(chave);
      if (!id) {
        id = (await this.cliente.criar(orgId, `/organizations/${org}/fields`, campoParaEnviar(talhao.nome, fazenda.cliente))) ?? undefined;
        if (!id) throw new Error(`A John Deere não devolveu o id do talhão ${talhao.nome}.`);
        await this.cliente.criar(orgId, `/organizations/${org}/fields/${encodeURIComponent(id)}/boundaries`, contornoParaEnviar(talhao.nome, talhao.contorno));
      }
      idNovo.set(talhao.id, id);
    }

    for (const linha of fazenda.linhas) {
      const campo = linha.talhaoId ? idNovo.get(linha.talhaoId) : undefined;
      if (!campo || linha.passadas) continue;
      await this.cliente.criar(orgId, `/organizations/${org}/fields/${encodeURIComponent(campo)}/guidanceLines`, linhaParaEnviar(linha.nome, linha.a, linha.b));
    }
    // Os talhões mudaram: a próxima leitura busca de novo na Deere em vez de devolver a lista guardada.
    this.guardados.delete(`talhoes/${orgId}`);
    this.ultimos.delete(`talhoes/${orgId}`);
  }

  /**
   * Cria UM talhão no Operations Center, com o contorno ativo, e devolve o id dele lá. Mesmo nome de um talhão que já
   * existe (não arquivado): reaproveita e não mexe no contorno. ESCREVE na conta da John Deere: só a pedido explícito.
   * O talhão vai para a organização principal da fazenda.
   */
  async enviarTalhao(orgId: string, talhao: { nome: string; contorno: [number, number][] }): Promise<string> {
    const org = encodeURIComponent(await this.config.obterOrganizacao(orgId));
    const existentes = await this.cliente.listar<CampoDeere>(orgId, `/organizations/${org}/fields`);
    const igual = existentes.find((c) => !c.archived && (c.name ?? '').trim().toLowerCase() === talhao.nome.trim().toLowerCase());
    if (igual) {
      // Já existe lá um talhão com esse nome: é reaproveitado. Se está sem contorno desenhado (comum nos talhões reais
      // das fazendas), recebe o do Talhio: sem contorno o monitor não avisa o operador ao chegar no talhão.
      const id = String(igual.id);
      const limites = await this.cliente.listar<LimiteDeere>(orgId, `/organizations/${org}/fields/${encodeURIComponent(id)}/boundaries`).catch(() => null);
      if (limites && !limites.some((l) => contornoDe(l).length >= 4)) {
        await this.cliente.criar(orgId, `/organizations/${org}/fields/${encodeURIComponent(id)}/boundaries`, contornoParaEnviar(talhao.nome, talhao.contorno));
        this.talhoesMudaram(orgId);
      }
      return id;
    }
    const cliente = await this.nomeDaFazenda(orgId).catch(() => 'Fazenda');
    const id = await this.cliente.criar(orgId, `/organizations/${org}/fields`, campoParaEnviar(talhao.nome, cliente));
    if (!id) throw new Error(`A John Deere não devolveu o id do talhão ${talhao.nome}.`);
    await this.cliente.criar(orgId, `/organizations/${org}/fields/${encodeURIComponent(id)}/boundaries`, contornoParaEnviar(talhao.nome, talhao.contorno));
    this.talhoesMudaram(orgId);
    return id;
  }

  /** Talhões que o Talhio acabou de tirar da conta (apagados ou arquivados), por "orgId/id", e até quando lembrar disso. */
  private readonly tiradosHaPouco = new Map<string, number>();
  private readonly relerMapaEm = new Map<string, { relogio: ReturnType<typeof setTimeout>; desde: number }>();

  /**
   * Depois de uma ESCRITA do próprio Talhio (apagar, arquivar, editar, criar, importar): a lista de talhões guardada é
   * corrigida NO LUGAR com `editar` (quem lê em seguida já vê o resultado, sem esperar ninguém) e a releitura da John
   * Deere fica para daqui a pouco, por trás, uma só para todas as escritas em sequência (`RELER_MAPA_DEPOIS_MS`).
   * Antes, cada escrita jogava a lista fora: o pedido seguinte (e todos os que precisam dos talhões) esperava a
   * releitura inteira da fazenda, e apagar vinte talhões em sequência deixava o app parado por minutos.
   */
  private talhoesMudaram(orgId: string, editar?: (lista: TalhaoExterno[]) => TalhaoExterno[]): void {
    const chave = `talhoes/${orgId}`;
    const atual = this.ultimos.get(chave) as TalhaoExterno[] | undefined;
    if (atual && editar) {
      const nova = editar(atual);
      this.ultimos.set(chave, nova);
      // A leitura em curso (se houver) deixa de ser a corrente: o resultado dela, de antes da escrita, é descartado.
      this.guardados.set(chave, { ate: Date.now() + MAPA_VALE_MS, dado: Promise.resolve(nova), pronto: true });
      this.lembrar(orgId, `g:${chave}`, nova);
    } else if (!atual) this.guardados.delete(chave);
    this.refazerContasDeHoje(orgId);
    this.relerMapaDepois(orgId);
  }

  /** Marca a releitura do mapa na John Deere para daqui a pouco, por trás. Escritas em sequência viram uma releitura só. */
  private relerMapaDepois(orgId: string): void {
    const marcada = this.relerMapaEm.get(orgId);
    if (marcada) clearTimeout(marcada.relogio);
    const desde = marcada?.desde ?? Date.now();
    // Cada escrita adia a releitura, mas não para sempre: no máximo `RELER_MAPA_NO_MAXIMO_MS` depois da primeira.
    const espera = Math.max(0, Math.min(RELER_MAPA_DEPOIS_MS, desde + RELER_MAPA_NO_MAXIMO_MS - Date.now()));
    const relogio = setTimeout(() => {
      this.relerMapaEm.delete(orgId);
      // Os valores de antes continuam servindo às telas enquanto a leitura nova não chega.
      for (const chave of [`talhoes/${orgId}`, `campos/${orgId}`, `linhas/${orgId}`, `larguras/${orgId}`, `resumo/${orgId}`]) this.guardados.delete(chave);
      void this.listarTalhoes(orgId).catch(() => undefined);
    }, espera);
    (relogio as { unref?: () => void }).unref?.();
    this.relerMapaEm.set(orgId, { relogio, desde });
  }

  /** O talhão saiu da conta (apagado ou arquivado): sai de tudo o que está guardado, na hora, e não volta com a releitura. */
  private talhaoSaiu(orgId: string, deereId: string): void {
    this.tiradosHaPouco.set(`${orgId}/${deereId}`, Date.now() + TIRADO_VALE_MS);
    const campos = this.ultimos.get(`campos/${orgId}`) as { id: string }[] | undefined;
    if (campos) {
      const semEle = campos.filter((c) => c.id !== deereId);
      this.ultimos.set(`campos/${orgId}`, semEle);
      this.guardados.set(`campos/${orgId}`, { ate: Date.now() + MAPA_VALE_MS, dado: Promise.resolve(semEle), pronto: true });
    }
    const linhas = this.ultimos.get(`linhas/${orgId}`) as LinhaExterna[] | undefined;
    if (linhas?.some((l) => l.talhaoId === deereId)) {
      const semAsDele = linhas.filter((l) => l.talhaoId !== deereId);
      this.ultimos.set(`linhas/${orgId}`, semAsDele);
      this.guardados.set(`linhas/${orgId}`, { ate: Date.now() + MAPA_VALE_MS, dado: Promise.resolve(semAsDele), pronto: true });
    }
    for (const mapa of [this.cacheOperacoes, this.ultimasOperacoes, this.orgDoCampo]) mapa.delete(`${orgId}/${deereId}`);
    this.config.memoria?.apagar(orgId, [`o:${deereId}`]);
    this.talhoesMudaram(orgId, (lista) => lista.filter((t) => t.id !== deereId));
  }

  /**
   * Talhão que o Talhio criou na conta, depois de editado no aplicativo: troca o nome (se mudou) e o desenho do
   * contorno. O contorno ATIVO do talhão é trocado no lugar (`PUT fields/{id}/boundaries/{contorno}`): a John Deere
   * recusa um segundo contorno com o mesmo nome no mesmo talhão ("Boundary name must be unique within the field",
   * visto na conta real em 23/11). Se trocar não der (recusa, ou o contorno não traz identificador), cria um
   * contorno novo com nome único, que passa a ser o ativo. Talhão sem contorno nenhum recebe um novo.
   * ESCREVE na conta da John Deere. O PUT do contorno NÃO foi conferido contra a Deere real.
   */
  async atualizarTalhao(orgId: string, deereId: string, talhao: { nome: string; contorno: [number, number][] }): Promise<void> {
    const org = encodeURIComponent(await this.config.obterOrganizacao(orgId));
    const campo = `/organizations/${org}/fields/${encodeURIComponent(deereId)}`;
    const atual = await this.cliente.obter<CampoDeere>(orgId, campo);
    if ((atual.name ?? '').trim() !== talhao.nome.trim()) {
      const cliente = await this.nomeDaFazenda(orgId).catch(() => 'Fazenda');
      await this.cliente.atualizar(orgId, campo, campoParaEnviar(talhao.nome, cliente));
    }
    const contornos = await this.cliente.listar<LimiteDeere>(orgId, `${campo}/boundaries`).catch(() => [] as LimiteDeere[]);
    const vivos = contornos.filter((c) => c.archived !== true);
    const ativo = vivos.find((c) => c.active === true) ?? vivos[0];
    const idDoAtivo = ativo ? (ativo.id ?? ativo.links?.find((l) => l.rel === 'self')?.uri?.split('/').filter(Boolean).pop()) : undefined;
    let trocado = false;
    if (ativo && idDoAtivo !== undefined) {
      try {
        // Mantém o nome que o contorno já tem lá: é o nome que a John Deere exige único dentro do talhão.
        await this.cliente.atualizar(orgId, `${campo}/boundaries/${encodeURIComponent(String(idDoAtivo))}`, contornoParaEnviar(ativo.name?.trim() || talhao.nome, talhao.contorno));
        trocado = true;
      } catch (erro) {
        if (!(erro instanceof DeereErro) || erro.status >= 500 || erro.status === 401) throw erro;
        this.config.registrar?.(`talhão ${deereId}: a John Deere não deixou trocar o contorno (HTTP ${erro.status}); criando um novo`);
      }
    }
    if (!trocado) {
      // Nome único: o do talhão, mais a data e a hora quando já existe contorno lá.
      const agora = new Date().toISOString().slice(0, 16).replace('T', ' ');
      await this.cliente.criar(orgId, `${campo}/boundaries`, contornoParaEnviar(vivos.length > 0 ? `${talhao.nome} ${agora}` : talhao.nome, talhao.contorno));
    }
    // O nome e o desenho novos já valem no que está guardado (a área exata vem com a releitura, por trás).
    this.talhoesMudaram(orgId, (lista) => lista.map((t) => (t.id === deereId ? { ...t, nome: talhao.nome, contorno: talhao.contorno } : t)));
  }

  /**
   * APAGA da conta um talhão (`DELETE fields/{id}`, 204). Não tem volta. 404 = já não existe lá, conta como feito.
   * Qualquer outra recusa sobe o erro, e quem chamou avisa que o talhão continua na John Deere. Conferido com a
   * documentação de Fields; NÃO testado na conta real.
   */
  async apagarTalhao(orgId: string, deereId: string): Promise<void> {
    const principal = await this.config.obterOrganizacao(orgId);
    const org = encodeURIComponent(principal);
    // Onde o talhão está de verdade (pode ser outra organização da conta), anotado antes de ele sair do que está guardado.
    const ondeEsta = encodeURIComponent(this.orgDoCampo.get(`${orgId}/${deereId}`) ?? principal);
    try {
      await this.cliente.apagar(orgId, `/organizations/${org}/fields/${encodeURIComponent(deereId)}`);
      this.config.registrar?.(`talhão ${deereId}: apagado da conta`);
    } catch (erro) {
      if (!(erro instanceof DeereErro) || erro.status !== 404) throw erro;
    }
    // Confere em vez de confiar, e só ESTE talhão (uma consulta; antes, quem chamava relia a fazenda inteira): se ele
    // ainda responde (é de outra organização da conta, ou a John Deere não apagou), o talhão continua lá e isto é erro.
    let continuaLa = false;
    try {
      await this.cliente.obter<CampoDeere>(orgId, `/organizations/${ondeEsta}/fields/${encodeURIComponent(deereId)}`);
      continuaLa = true;
    } catch {
      // 404 = saiu. Qualquer outra falha da conferência não desfaz o que o DELETE já disse.
    }
    if (continuaLa) throw new DeereErro('DEERE_ERRO', 'A John Deere não apagou este talhão.', 409, `/organizations/${ondeEsta}/fields/${deereId}`);
    this.talhaoSaiu(orgId, deereId);
  }

  /**
   * Arquiva ou desarquiva um talhão da conta (`PUT fields/{id}` com `archived`; o nome e a fazenda vão junto porque o
   * PUT pede o corpo inteiro). Arquivado some do mapa e das listas, e volta ao ser desarquivado, aqui ou no Operations
   * Center. NÃO testado na conta real.
   */
  async arquivarTalhao(orgId: string, deereId: string, arquivado = true): Promise<void> {
    const org = encodeURIComponent(await this.config.obterOrganizacao(orgId));
    const campo = `/organizations/${org}/fields/${encodeURIComponent(deereId)}`;
    const atual = await this.cliente.obter<CampoDeere>(orgId, campo);
    const cliente = await this.nomeDaFazenda(orgId).catch(() => 'Fazenda');
    await this.cliente.atualizar(orgId, campo, campoParaEnviar(atual.name?.trim() || `Talhão ${deereId}`, cliente, arquivado));
    this.config.registrar?.(`talhão ${deereId}: ${arquivado ? 'arquivado' : 'desarquivado'} na conta`);
    if (arquivado) this.talhaoSaiu(orgId, deereId);
    else {
      // Voltou: deixa de ser ignorado, e aparece com a releitura que vem por trás.
      this.tiradosHaPouco.delete(`${orgId}/${deereId}`);
      this.talhoesMudaram(orgId);
    }
  }

  /**
   * Área e horas da máquina no dia, a partir das operações de campo. A API informa o total da operação, não o
   * de cada dia: operação que atravessa dias é repartida pelo tempo (estimativa). Combustível e tempo parado
   * dependem do export ponto a ponto e por enquanto vêm zerados.
   */
  async atividadeNoDia(orgId: string, maquinaId: string, dia: string): Promise<AtividadeDiariaExterna> {
    const guardado = await this.config.armazem?.buscar(orgId, maquinaId, dia);
    if (guardado) return { horas: guardado.horas, areaHa: guardado.areaHa, combustivelL: guardado.combustivelL, paradoMin: guardado.paradoMin };
    // Sem export lido: as horas de motor ligado vêm direto da máquina (Hours of Operation), para hoje e para dias
    // passados. A área vem da estimativa pelas operações de campo, quando a Deere tem alguma.
    // Nenhuma das duas faz a tela esperar muito: o que não chega a tempo fica pronto, em memória, para o próximo pedido.
    const [estimado, ligado] = await Promise.all([
      ate(this.estimarDia(orgId, maquinaId, dia), 400, { horas: 0, areaHa: 0, combustivelL: 0, paradoMin: 0 }),
      ate(this.horasLigadoNoDia(orgId, maquinaId, dia), 1500, 0),
    ]);
    const atividade: AtividadeDiariaExterna = { ...estimado, horas: Math.max(estimado.horas, ligado) };
    // Hoje: a leitura de horas da Deere chega atrasada (ou não chega a tempo). O caminho já lido, em memória, é o piso:
    // a máquina não pode ter ficado ligada menos tempo do que o que ela andou e ficou parada com sinal.
    if (dia === hojeNaFazenda()) {
      const visto = horasPorEstado(this.caminhos.get(`${orgId}/${maquinaId}`)?.pontos ?? []);
      atividade.horas = Math.max(atividade.horas, Math.round((visto.trabalhandoH + visto.ociosoH + visto.transporteH) * 10) / 10);
    }
    // A estimativa acima só espera 400 ms pela Deere. A área das operações de campo já lida e guardada no banco
    // (mês a mês, inclusive meses antigos) entra quando ela não chegou a tempo ou a memória ainda está vazia.
    if (atividade.areaHa === 0 && dia !== hojeNaFazenda()) {
      const guardada = await this.config.areas?.buscar(orgId, maquinaId, dia).catch(() => null);
      if (guardada && guardada.areaHa > 0) {
        atividade.areaHa = Math.round(guardada.areaHa * 10) / 10;
        atividade.horas = Math.max(atividade.horas, Math.round(guardada.horas * 10) / 10);
      }
    }
    // Dia passado: o fechamento guardado (lido do caminho daquele dia) completa o que a Deere não informa.
    let temFechamento = false;
    if (dia !== hojeNaFazenda()) {
      const fechado = await this.config.diario?.buscar(orgId, maquinaId, dia).catch(() => null);
      if (fechado) {
        temFechamento = true;
        if (atividade.areaHa === 0) {
          atividade.areaHa = fechado.areaHa;
          atividade.areaForaDosTalhoesHa = fechado.areaForaHa;
        }
        if (atividade.paradoMin === 0) atividade.paradoMin = Math.round(fechado.ociosoH * 60);
        // Litros do fechamento vêm da estimativa pelo tanque: só entram com ela ligada, e depois do número do motor (abaixo).
        atividade.horas = Math.max(atividade.horas, Math.round((fechado.trabalhandoH + fechado.ociosoH + fechado.transporteH) * 10) / 10);
      }
    }
    // Sem litros no export: os que o motor informa (ISO 15143-3), de hoje ou de dia passado. Sem eles, fica zero
    // ("sem leitura" no relatório): não se inventa número de combustível.
    if (atividade.combustivelL === 0) {
      const lido = await ate(this.litrosDoDia(orgId, maquinaId, dia), 300, null);
      atividade.combustivelL = lido?.litros ?? 0;
      // Dia antigo (mês passado, ano passado): a Deere só informa as horas de chave ligada dos últimos 62 dias e o
      // caminho só existe desde que o Talhio acompanha a fazenda. As horas de motor e o tempo ocioso do Analisador da
      // Máquina (a mesma leitura dos litros) completam o que faltar, para o relatório de outros meses não vir zerado.
      if (dia !== hojeNaFazenda() && lido && !lido.estimado && (lido.horasMotor ?? 0) > 0) {
        if (lido.doMonitor) {
          // Leitura do Analisador da Máquina (trabalhando + marcha lenta + transporte, a conta do monitor e do
          // Operations Center): é ELA que vale como horas do dia, junto com os litros da mesma leitura. Antes entrava o
          // maior entre ela, a chave ligada (Hours of Operation) e o caminho, cada um arredondado a 0,1 h por dia: num
          // mês isso somou 411,5 h onde a John Deere mostra 408,91 h (trator 24, outubro de 2026).
          atividade.horas = Math.round((lido.horasMotor ?? 0) * 100) / 100;
          if (typeof lido.ociosoH === 'number') atividade.paradoMin = Math.min(Math.round(lido.ociosoH * 60), Math.round(atividade.horas * 60));
        } else {
          if (atividade.horas === 0) atividade.horas = Math.round((lido.horasMotor ?? 0) * 10) / 10;
          if (!temFechamento && atividade.paradoMin === 0 && (lido.ociosoH ?? 0) > 0) atividade.paradoMin = Math.round((lido.ociosoH ?? 0) * 60);
        }
      }
      if (lido?.estimado && atividade.combustivelL > 0) atividade.combustivelEstimado = true;
      if (lido?.desde && atividade.combustivelL > 0) atividade.combustivelDesde = lido.desde;
      // O litro e as horas de motor saíram das mesmas duas leituras da ISO: o L/h só usa esse par.
      if (!lido?.estimado && lido?.horasMotor !== undefined && atividade.combustivelL > 0) {
        atividade.combustivelComHorasL = atividade.combustivelL;
        atividade.horasMotorLeitura = lido.horasMotor;
      }
    }
    // Hoje: garante que o caminho do dia está sendo lido (não espera; o próximo pedido já encontra os pontos).
    if (dia === hojeNaFazenda()) void this.rastroDeHoje(orgId, maquinaId).catch(() => undefined);
    // Hoje, sem área informada pela Deere: estima pelo caminho dentro dos talhões (distância x largura da passada).
    if (dia === hojeNaFazenda() && atividade.areaHa === 0) {
      const area = await ate(this.areaPeloCaminho(orgId, maquinaId), 300, { totalHa: 0, dentroHa: 0, foraHa: 0 });
      atividade.areaHa = area.totalHa;
      atividade.areaForaDosTalhoesHa = area.foraHa;
    }
    // Hoje: tempo parado com o motor ligado, pelo caminho do dia.
    if (dia === hojeNaFazenda() && atividade.paradoMin === 0) {
      const pontos = this.caminhos.get(`${orgId}/${maquinaId}`)?.pontos;
      if (pontos?.length) atividade.paradoMin = Math.round(horasPorEstado(pontos).ociosoH * 60);
    }
    return atividade;
  }

  /**
   * Horas com a chave ligada em cada dia dos últimos 62 dias (Hours of Operation: `engineState` 1), por máquina.
   * O relatório de qualquer dia, semana ou mês sai daqui sem pedir de novo.
   *
   * São duas leituras: os 62 dias inteiros (várias páginas), relidos a cada 6 h, e só os ÚLTIMOS DIAS (uma página), a
   * cada 2 min. Ontem e hoje valem pela leitura curta (ou pela longa, se ela tiver mais); os mais antigos, pela longa. Antes, os 62 dias eram
   * relidos a cada 2 min por máquina, para saber de dias que não mudam mais. Enquanto atualiza, entrega a anterior.
   */
  private async ligadoPorDia(orgId: string, maquinaId: string): Promise<Map<string, number>> {
    const inicioDeHoje = Date.parse(`${hojeNaFazenda()}T00:00:00-03:00`);
    const [antigos, recentes] = await Promise.all([
      this.guardado(`ligado62/${orgId}/${maquinaId}`, 6 * 3_600_000, () => this.ligadoDesde(orgId, maquinaId, inicioDeHoje - 62 * 86_400_000)),
      // Começa em anteontem: o período que vinha ligado desde antes da meia-noite de ontem entra inteiro.
      this.guardado(`ligado/${orgId}/${maquinaId}`, SEM_PLATEIA.ligadoMs, () => this.ligadoDesde(orgId, maquinaId, inicioDeHoje - 2 * 86_400_000)),
    ]);
    const ontem = new Date(inicioDeHoje - 86_400_000 - 3 * 3_600_000 + 12 * 3_600_000).toISOString().slice(0, 10);
    // As horas de um dia só crescem conforme a máquina manda os períodos: entre as duas leituras, vale a maior.
    const porDia = new Map(antigos);
    for (const [dia, horas] of recentes) if (dia >= ontem) porDia.set(dia, Math.max(horas, porDia.get(dia) ?? 0));
    return porDia;
  }

  /** Horas com a chave ligada em cada dia, de `inicio` (o começo de um dia na fazenda) até agora. Falha vira mapa vazio. */
  private async ligadoDesde(orgId: string, maquinaId: string, inicio: number): Promise<Map<string, number>> {
    const porDia = new Map<string, number>();
    const recuo = `horas ligada/${orgId}/${maquinaId}`;
    if (this.semAcesso(orgId, maquinaId) || this.emRecuo(recuo)) return porDia;
    const agora = Date.now();
    const periodos = await this.cliente
      .listar<{ startDate?: string; endDate?: string; engineState?: number | string }>(
        orgId,
        `/machines/${encodeURIComponent(maquinaId)}/hoursOfOperation?startDate=${new Date(inicio).toISOString()}&endDate=${new Date(agora).toISOString()}&itemLimit=100`,
      )
      .then((lista) => {
        this.recuos.delete(recuo);
        return lista;
      })
      .catch((erro: unknown) => {
        if (!(erro instanceof DeereErro && erro.status === 403)) this.falhou(recuo, `horas com a chave ligada da máquina ${maquinaId}`, erro);
        return [];
      });
    const ms = new Map<string, number>();
    for (const p of periodos) {
      if (Number(p.engineState) !== 1) continue;
      let de = Math.max(inicio, Date.parse(p.startDate ?? ''));
      const fim = Math.min(agora, Date.parse(p.endDate ?? '') || agora);
      // Um período que atravessa a meia-noite é repartido entre os dias (no fuso da fazenda).
      while (Number.isFinite(de) && de < fim) {
        const dia = new Date(de - 3 * 3_600_000).toISOString().slice(0, 10);
        const viradaDoDia = Date.parse(`${dia}T00:00:00-03:00`) + 86_400_000;
        const ate = Math.min(fim, viradaDoDia);
        ms.set(dia, (ms.get(dia) ?? 0) + (ate - de));
        de = ate;
      }
    }
    for (const [dia, total] of ms) porDia.set(dia, Math.round((total / 3_600_000) * 10) / 10);
    return porDia;
  }

  /** Horas com a chave ligada no dia (0 se a máquina não ligou ou a Deere não informou). */
  private async horasLigadoNoDia(orgId: string, maquinaId: string, dia: string): Promise<number> {
    return (await this.ligadoPorDia(orgId, maquinaId)).get(dia) ?? 0;
  }

  private async estimarDia(orgId: string, maquinaId: string, dia: string): Promise<AtividadeDiariaExterna> {
    let horas = 0;
    let areaHa = 0;
    for (const { op } of await this.operacoesDaMaquina(orgId, maquinaId)) {
      const fatia = fatiaDoDia(op, dia);
      if (fatia.fracao <= 0) continue;
      horas += fatia.horas;
      areaHa += (await this.areaDaOperacao(orgId, op)) * fatia.fracao;
    }
    return { horas: Math.round(horas * 10) / 10, areaHa: Math.round(areaHa * 10) / 10, combustivelL: 0, paradoMin: 0 };
  }

  /** Máquinas da organização (Equipment API). O id da máquina é o `principalId`, usado em todas as outras consultas. */
  listarMaquinas(orgId: string): Promise<MaquinaExterna[]> {
    return this.guardado(`maquinas/${orgId}`, 5 * 60_000, () => this.buscarMaquinas(orgId));
  }

  private async buscarMaquinas(orgId: string): Promise<MaquinaExterna[]> {
    const raiz = (this.config.equipamentosUrl ?? 'https://equipmentapi.deere.com/isg').replace(/\/$/, '');
    const porOrganizacao = await Promise.all(
      (await this.organizacoes(orgId)).map((org) =>
        this.cliente.listar<EquipamentoDeere>(orgId, `${raiz}/equipment?organizationIds=${encodeURIComponent(org)}&categories=Machine&archived=false&itemLimit=100`, 'application/json'),
      ),
    );
    const vistas = new Map<string, MaquinaExterna>();
    for (const e of porOrganizacao.flat()) {
      const m = maquinaDe(e);
      if (!vistas.has(m.id)) vistas.set(m.id, m);
      // O plano de trabalho aponta a máquina pelo id do EQUIPAMENTO (o do endereço /equipment/{id}), não pelo principalId.
      if (e.id !== undefined) this.equipamentoDe.set(`${orgId}/${m.id}`, String(e.id));
    }
    this.lembrar(orgId, 'd:equipamentos', this.daFazenda(this.equipamentoDe, orgId));
    return [...vistas.values()];
  }

  /** Id do equipamento (Equipment API) de cada máquina, por "orgId/maquinaId". */
  private readonly equipamentoDe = new Map<string, string>();

  private readonly cacheRastro = new Map<string, { lidoEm: number; dado: Promise<PontoDeere | undefined> }>();
  /** Máquinas cujo último rastro já foi lido ao menos uma vez (mesmo sem haver nenhum): daí em diante ninguém espera a John Deere por ele. */
  private readonly rastrosLidos = new Set<string>();

  /** Leituras que estão falhando em seguida, por "o quê/orgId/maquinaId": quantas vezes e até quando esperar. */
  private readonly recuos = new Map<string, { falhas: number; ate: number }>();

  /** A leitura está de castigo (falhou há pouco)? */
  private emRecuo(chave: string): boolean {
    return (this.recuos.get(chave)?.ate ?? 0) > Date.now();
  }

  /** A leitura falhou: a próxima tentativa fica para depois, cada vez mais longe (`RECUO_MS`). Devolve a espera. */
  private falhou(chave: string, oQue: string, erro: unknown): number {
    const falhas = (this.recuos.get(chave)?.falhas ?? 0) + 1;
    const espera = RECUO_MS[Math.min(falhas, RECUO_MS.length) - 1]!;
    this.recuos.set(chave, { falhas, ate: Date.now() + espera });
    // Uma nota só, quando chega na espera longa: é o sinal de que a máquina não tem esse dado (ou o pedido está errado).
    if (falhas === RECUO_MS.length) this.config.registrar?.(`${oQue}: falhou ${falhas} vezes seguidas (${erro instanceof DeereErro ? `HTTP ${erro.status}` : erro instanceof Error ? erro.name : 'erro'}); agora só de ${Math.round(espera / 60_000)} em ${Math.round(espera / 60_000)} min, até dar certo`);
    return espera;
  }

  /** Fazendas com alguém olhando agora e, se quem olha disse, quais máquinas estão na tela (nulo = todas). */
  private readonly presenca = new Map<string, { ate: number; visiveis: Set<string> | null }>();

  /**
   * Alguém está com o app (ou a web) aberto nesta fazenda. Enquanto isso valer (`PRESENCA_VALE_MS`), as máquinas são
   * lidas no ritmo ao vivo; sem isso, no ritmo `SEM_PLATEIA`. `visiveis`: só estas máquinas estão na tela de quem
   * olha (as outras ficam no ritmo sem plateia); nulo ou ausente = todas. Vários avisos no mesmo período se somam.
   */
  alguemOlhando(orgId: string, visiveis?: string[] | null): void {
    const agora = Date.now();
    const atual = this.presenca.get(orgId);
    const valendo = atual && atual.ate > agora ? atual : null;
    // "Todas" ganha de qualquer lista; duas listas se juntam.
    const juntas = !visiveis || (valendo && valendo.visiveis === null) ? null : new Set([...(valendo?.visiveis ?? []), ...visiveis]);
    this.presenca.set(orgId, { ate: agora + PRESENCA_VALE_MS, visiveis: juntas });
  }

  /** Esta máquina está sendo vista por alguém agora? */
  private naTela(orgId: string, maquinaId: string): boolean {
    const p = this.presenca.get(orgId);
    return !!p && p.ate > Date.now() && (p.visiveis === null || p.visiveis.has(maquinaId));
  }

  /** De quanto em quanto tempo a posição desta máquina é conferida, pelo que se sabe dela AGORA (ver `ultimoRastro`). */
  private prazoDaPosicao(orgId: string, maquinaId: string): number {
    const chave = `${orgId}/${maquinaId}`;
    const idade = this.idadeDoSinal(chave);
    const semSinal = idade !== null && idade > SEM_SINAL_MS;
    const semRastro = idade !== null && idade > SEM_RASTRO_MS;
    const andando = this.andandoAgora(this.ultimosRastros.get(chave));
    if (!this.naTela(orgId, maquinaId)) return andando || !semRastro ? SEM_PLATEIA.posicaoMs : SEM_PLATEIA.posicaoParadaMs;
    return andando ? POSICAO_ANDANDO_MS : semSinal ? 60_000 : POSICAO_PARADA_MS;
  }

  /** A hora do último RASTRO (breadcrumb) que a John Deere devolveu de cada máquina; 0 = ela não tem rastro nenhum. */
  private readonly ultimoServico = new Map<string, number>();

  /**
   * Há quanto tempo a máquina gravou o último RASTRO, que é o sinal de que está em serviço (o rastro só é gravado com
   * ela trabalhando). Nulo = ainda não se sabe (nenhuma leitura terminou). É por esta idade que se decide o ritmo das
   * leituras, e NÃO pela da posição do modem: máquina parada no pátio com o modem dando sinal de tempos em tempos não
   * está em serviço, e contar esse sinal como "rastro recente" a mantinha no ritmo de máquina que acabou de parar.
   * Antes da primeira leitura (posição restaurada da memória durável), vale a idade da posição que se tem.
   */
  private idadeDoSinal(chave: string): number | null {
    const servico = this.ultimoServico.get(chave);
    if (servico !== undefined) return servico > 0 ? Date.now() - servico : Infinity;
    const ultimo = this.ultimosRastros.get(chave);
    if (!ultimo) return this.rastrosLidos.has(chave) ? Infinity : null;
    const visto = Date.parse(ultimo.eventTimestamp ?? ultimo.gpsFixTimestamp ?? ultimo.createTimestamp ?? '');
    return Number.isFinite(visto) ? Date.now() - visto : Infinity;
  }

  /** O ponto é de AGORA (menos de 5 min) e a máquina está andando? Velocidade de ponto velho não diz nada sobre agora. */
  private andandoAgora(ponto: PontoDeere | undefined): boolean {
    if (!ponto) return false;
    const visto = Date.parse(ponto.eventTimestamp ?? ponto.gpsFixTimestamp ?? ponto.createTimestamp ?? '');
    return Number.isFinite(visto) && Date.now() - visto <= SEM_RASTRO_MS && (velocidadeKmHDe(ponto.speed) ?? 0) >= 0.5;
  }

  /** Último rastro da máquina (posição, velocidade, nível do tanque). Guardado 30 s: posição e medições pedem o mesmo. */
  private ultimoRastro(orgId: string, maquinaId: string): Promise<PontoDeere | undefined> {
    const chave = `${orgId}/${maquinaId}`;
    const guardado = this.cacheRastro.get(chave);
    const anterior = this.ultimosRastros.get(chave);
    // Dentro do prazo: a mesma leitura. Mas quem já tem um valor (ou já sabe que não há) nunca espera a que está em curso.
    // O prazo é decidido AGORA, pelo que se sabe da máquina e por haver ou não alguém olhando: quando alguém abre o app,
    // a leitura feita no ritmo lento deixa de valer na hora (e não daqui a minutos).
    if (guardado && guardado.lidoEm + this.prazoDaPosicao(orgId, maquinaId) > Date.now()) return anterior || this.rastrosLidos.has(chave) ? Promise.resolve(anterior) : ate(guardado.dado, PRIMEIRA_LEITURA_MS, undefined);
    if (this.semAcesso(orgId, maquinaId) || this.emRecuo(`posicao/${chave}`)) return Promise.resolve(anterior);
    const id = encodeURIComponent(maquinaId);
    const dado = this.cliente
      .listar<PontoDeere>(orgId, `/machines/${id}/breadcrumbs?lastKnown=true`)
      .then(async (lista) => {
        // O rastro (breadcrumb) só é gravado com a máquina trabalhando. Se ele não existe ou está velho, a posição
        // periódica do modem (locationHistory) pode ser mais nova: fica a mais recente das duas.
        const rastro = lista[0];
        const idade = rastro?.eventTimestamp ? Date.now() - Date.parse(rastro.eventTimestamp) : Infinity;
        this.recuos.delete(`posicao/${chave}`);
        this.ultimoServico.set(chave, Number.isFinite(idade) ? Date.parse(rastro!.eventTimestamp!) : 0);
        if (rastro && idade < SEM_RASTRO_MS) return rastro;
        const periodica = (await this.cliente.listar<PontoDeere>(orgId, `/machines/${id}/locationHistory?lastKnown=true`).catch(() => [] as PontoDeere[]))[0];
        if (!rastro) return periodica;
        return periodica?.eventTimestamp && Date.parse(periodica.eventTimestamp) > Date.parse(rastro.eventTimestamp ?? '') ? periodica : rastro;
      })
      .catch((erro: unknown) => {
        if (erro instanceof DeereErro && erro.status === 403) this.negadas.set(chave, Date.now() + 15 * 60_000);
        else this.falhou(`posicao/${chave}`, `posição da máquina ${maquinaId}`, erro);
        // A leitura falhou: vale a posição que já se tinha (antes, a máquina sumia do mapa até a leitura seguinte).
        return this.ultimosRastros.get(chave);
      });
    // De quanto em quanto tempo a posição é conferida (`prazoDaPosicao`), com alguém olhando a máquina: a cada 30 s
    // (`POSICAO_ANDANDO_MS`, `POSICAO_PARADA_MS`); sem rastro há mais de 30 min (desligada no galpão): a cada 60 s.
    // Sem ninguém olhando (`SEM_PLATEIA`): a cada 2 min a que trabalha, a cada 5 min as outras.
    // "Andando" é sempre de ponto RECENTE. Olhando só a velocidade, a máquina cujo último rastro (de uma hora atrás, de
    // dias atrás) ficou gravado com 0,5 km/h ou mais era lida no ritmo de máquina andando para sempre, com as duas consultas.
    const entrada = { lidoEm: Date.now(), dado };
    this.cacheRastro.set(chave, entrada);
    void dado.then((ponto) => {
      this.rastrosLidos.add(chave);
      if (!ponto || ponto === anterior) return;
      this.ultimosRastros.set(chave, ponto);
      this.lembrar(orgId, `r:${maquinaId}`, ponto);
      // Cada posição nova já entra no caminho do dia: a linha no mapa acompanha o trator sem esperar a próxima leitura do período.
      const caminho = this.caminhos.get(chave);
      const t = Date.parse(ponto.eventTimestamp ?? ponto.gpsFixTimestamp ?? ponto.createTimestamp ?? '');
      const lat = Number(ponto.point?.lat ?? ponto.lat);
      const lng = Number(ponto.point?.lon ?? ponto.lon);
      // Só ponto DE HOJE e que não esteja no futuro: a última posição conhecida de uma máquina parada pode ser de
      // dias atrás (ou vir com o relógio adiantado), e no caminho de hoje ela virava o começo da próxima leitura do
      // rastro: um período que a John Deere recusa (400), para sempre.
      const inicioDeHoje = Date.parse(`${hojeNaFazenda()}T00:00:00-03:00`);
      if (caminho && caminho.dia === hojeNaFazenda() && Number.isFinite(t) && t >= inicioDeHoje && t <= Date.now() + 60_000 && Number.isFinite(lat) && Number.isFinite(lng) && t > (caminho.pontos.at(-1)?.t ?? 0)) {
        caminho.pontos.push({ t, lng, lat, kmh: velocidadeKmHDe(ponto.speed) ?? 0, estado: estadoBrutoDe(ponto), tanque: combustivelPctDe(ponto) });
      }
      // Começou a andar agora (ou voltou a dar sinal): a próxima leitura já vem no ritmo rápido.
      // Começou a andar, voltou a gravar rastro: o prazo da próxima leitura já sai do ponto novo (`prazoDaPosicao`).
    });
    // Já há um rastro anterior (ou já se sabe que a máquina não tem nenhum): entrega isso na hora e o novo fica pronto
    // para o próximo pedido. Só a primeira leitura de todas espera a John Deere. Antes, máquina sem rastro nenhum
    // fazia TODO pedido de máquinas esperar a consulta dela (até o prazo de 20 s, se a John Deere demorasse).
    // E mesmo essa primeira tem teto (2 s): máquina sem posição nenhuma guardada (a que nunca deu rastro, depois de um
    // reinício) fazia o pedido de máquinas esperar a consulta dela na fila da partida: 17 s num deploy. Passou do
    // teto, o pedido sai sem a posição dela e o próximo (o canal ao vivo, em 2 s) já a encontra.
    return anterior || this.rastrosLidos.has(chave) ? Promise.resolve(anterior) : ate(dado, PRIMEIRA_LEITURA_MS, undefined);
  }

  private readonly ultimosRastros = new Map<string, PontoDeere>();
  private readonly caminhoLembradoEm = new Map<string, number>();

  /** Copia um valor para a memória durável, se houver. Nunca atrapalha quem chama. */
  private lembrar(orgId: string, chave: string, valor: unknown): void {
    try {
      this.config.memoria?.gravar(orgId, chave, valor);
    } catch {
      // a memória durável é só um atalho para a partida: sem ela, tudo segue como sempre
    }
  }

  /** As entradas de um mapa de chave "orgId/algo" que são da fazenda, sem o prefixo. */
  private daFazenda<T>(mapa: Map<string, T>, orgId: string): [string, T][] {
    const prefixo = `${orgId}/`;
    return [...mapa].filter(([chave]) => chave.startsWith(prefixo)).map(([chave, valor]) => [chave.slice(prefixo.length), valor]);
  }

  /**
   * Ao subir a API: devolve à memória o ÚLTIMO valor conhecido da fazenda (talhões, máquinas, posição, operações e o
   * caminho de hoje), tirado da memória durável. Nada disso conta como leitura feita: o primeiro pedido de cada dado
   * recebe o valor restaurado NA HORA e a John Deere é relida por trás, como acontece com qualquer dado vencido.
   * Sem isto, os primeiros pedidos depois de um reinício esperavam a John Deere (de 10 a 25 s). O que já está em
   * memória nunca é trocado pelo restaurado. Devolve quantos itens restaurou.
   */
  async restaurar(orgId: string): Promise<number> {
    const memoria = this.config.memoria;
    if (!memoria) return 0;
    const tudo = await memoria.ler(orgId);
    const hoje = hojeNaFazenda();
    let restaurados = 0;
    const paraOMapa = <T>(mapa: Map<string, T>, entradas: unknown): void => {
      if (!Array.isArray(entradas)) return;
      for (const [chave, valor] of entradas as [string, T][]) if (typeof chave === 'string' && !mapa.has(`${orgId}/${chave}`)) mapa.set(`${orgId}/${chave}`, valor);
    };
    for (const [chave, valor] of tudo) {
      const tipo = chave.slice(0, 2);
      const resto = chave.slice(2);
      const daMaquinaOuTalhao = `${orgId}/${resto}`;
      if (valor === undefined || valor === null) continue;
      if (tipo === 'g:') {
        // Só chave desta fazenda, e só se nada foi lido ainda.
        if (resto.split('/')[1] !== orgId || this.ultimos.has(resto) || this.guardados.has(resto)) continue;
        this.ultimos.set(resto, valor);
      } else if (tipo === 'o:') {
        if (!Array.isArray(valor) || this.ultimasOperacoes.has(daMaquinaOuTalhao)) continue;
        this.ultimasOperacoes.set(daMaquinaOuTalhao, valor as OperacaoDeere[]);
      } else if (tipo === 'r:') {
        if (typeof valor !== 'object' || this.ultimosRastros.has(daMaquinaOuTalhao)) continue;
        this.ultimosRastros.set(daMaquinaOuTalhao, valor as PontoDeere);
      } else if (tipo === 'c:') {
        const caminho = desempacotarCaminho(valor);
        // Só o caminho de HOJE; o de ontem já foi (ou vai ser) fechado pela busca do passado.
        if (!caminho || caminho.dia !== hoje || this.caminhos.has(daMaquinaOuTalhao)) continue;
        this.caminhos.set(daMaquinaOuTalhao, { ...caminho, conferidoEm: 0, buscando: false });
      } else if (chave === 'd:orgDoCampo') paraOMapa(this.orgDoCampo, valor);
      else if (chave === 'd:equipamentos') paraOMapa(this.equipamentoDe, valor);
      else if (chave === 'd:apelidos') paraOMapa(this.apelidosDeMaquina, valor);
      else continue;
      restaurados++;
    }
    // As máquinas da lista restaurada que não vieram com posição são as que nunca deram rastro: já se sabe disso, e
    // o primeiro pedido não espera a John Deere por elas (a leitura de cada uma segue por trás).
    for (const m of (this.ultimos.get(`maquinas/${orgId}`) as MaquinaExterna[] | undefined) ?? []) if (tudo.has('g:maquinas/' + orgId) && !this.ultimosRastros.has(`${orgId}/${m.id}`)) this.rastrosLidos.add(`${orgId}/${m.id}`);
    if (restaurados) this.config.registrar?.(`fazenda ${orgId}: ${restaurados} item(ns) do último estado conhecido de volta à memória; a John Deere é relida por trás`);
    return restaurados;
  }

  /** Caminho do dia por máquina: pontos em ordem de hora. `ate` = até quando a John Deere já foi lida. */
  private readonly caminhos = new Map<string, { dia: string; pontos: PontoDoCaminho[]; lidoAte: number; conferidoEm: number; buscando: boolean }>();

  /**
   * Caminho que a máquina fez hoje (Breadcrumbs por período), como o rastro verde do Operations Center.
   * Nunca faz a tela esperar: devolve o que já está em memória e busca só o pedaço novo por trás (a cada 30 s).
   */
  async rastroDeHoje(orgId: string, maquinaId: string): Promise<[number, number][][]> {
    const dia = hojeNaFazenda();
    const chave = `${orgId}/${maquinaId}`;
    let c = this.caminhos.get(chave);
    if (!c || c.dia !== dia) {
      c = { dia, pontos: [], lidoAte: Date.parse(`${dia}T00:00:00-03:00`), conferidoEm: 0, buscando: false };
      this.caminhos.set(chave, c);
    }
    // O pedaço novo do caminho é lido a cada 30 s com a máquina na tela (`RASTRO_NA_TELA_MS`). Sem rastro novo há mais
    // de 5 min: a cada 1 min; sem sinal há mais de 30 min: a cada 5 min.
    const idade = this.idadeDoSinal(chave);
    const semSinal = idade !== null && idade > SEM_SINAL_MS;
    const semRastro = idade !== null && idade > SEM_RASTRO_MS;
    // Sem ninguém olhando a máquina, o caminho é lido mais devagar (nada se perde: cada leitura traz tudo desde a anterior).
    const intervalo = this.naTela(orgId, maquinaId) ? (semSinal ? 5 * 60_000 : semRastro ? 60_000 : RASTRO_NA_TELA_MS) : semSinal ? SEM_PLATEIA.rastroSemSinalMs : semRastro ? SEM_PLATEIA.rastroParadaMs : SEM_PLATEIA.rastroMs;
    if (!c.buscando && Date.now() - c.conferidoEm > intervalo && !this.semAcesso(orgId, maquinaId) && !this.emRecuo(`rastro/${chave}`)) {
      const atual = c;
      atual.buscando = true;
      const agora = Date.now();
      // O período pedido fica sempre dentro de hoje e termina agora (começo depois do fim a John Deere recusa).
      const desde = Math.min(Math.max(atual.lidoAte, Date.parse(`${dia}T00:00:00-03:00`)), agora - 1000);
      void this.cliente
        .listar<PontoDeere>(orgId, `/machines/${encodeURIComponent(maquinaId)}/breadcrumbs?startDate=${new Date(desde).toISOString()}&endDate=${new Date(agora).toISOString()}&itemLimit=100`)
        .then((lista) => {
          this.recuos.delete(`rastro/${chave}`);
          for (const p of lista) {
            const t = Date.parse(p.eventTimestamp ?? p.gpsFixTimestamp ?? p.createTimestamp ?? '');
            const lat = Number(p.point?.lat ?? p.lat);
            const lng = Number(p.point?.lon ?? p.lon);
            if (Number.isFinite(t) && Number.isFinite(lat) && Number.isFinite(lng) && t > atual.lidoAte - 1) atual.pontos.push({ t, lng, lat, kmh: velocidadeKmHDe(p.speed) ?? 0, estado: estadoBrutoDe(p), tanque: combustivelPctDe(p) });
          }
          atual.pontos.sort((a, b) => a.t - b.t);
          // Sem repetir o mesmo instante (as buscas se sobrepõem em 1 ponto).
          atual.pontos = atual.pontos.filter((p, i, todos) => i === 0 || p.t !== todos[i - 1]!.t);
          atual.lidoAte = atual.pontos.at(-1)?.t ?? atual.lidoAte;
          if (Date.now() - (this.caminhoLembradoEm.get(chave) ?? 0) >= CAMINHO_LEMBRADO_A_CADA_MS) {
            this.caminhoLembradoEm.set(chave, Date.now());
            this.lembrar(orgId, `c:${maquinaId}`, empacotarCaminho(atual.dia, atual.lidoAte, atual.pontos));
          }
          if (!this.config.registrar || this.config.logEnxuto) return;
          // Para calibrar: quantos pontos em cada estado que a Deere informa e a velocidade média de cada um.
          const porEstado = new Map<string, { n: number; soma: number }>();
          for (const p of atual.pontos) {
            const e = porEstado.get(p.estado) ?? { n: 0, soma: 0 };
            e.n++;
            e.soma += p.kmh;
            porEstado.set(p.estado, e);
          }
          const estados = [...porEstado].map(([estado, e]) => `${estado}: ${e.n} pts, ${(e.soma / e.n).toFixed(1)} km/h`).join('; ');
          this.config.registrar(`rastro de hoje da máquina ${maquinaId}: ${lista.length} ponto(s) novos, ${atual.pontos.length} no total; estado da máquina -> ${estados || 'sem pontos'}`);
        })
        .catch((erro) => {
          if (erro instanceof DeereErro && erro.status === 403) this.negadas.set(chave, Date.now() + 15 * 60_000);
          else this.falhou(`rastro/${chave}`, `rastro de hoje da máquina ${maquinaId}`, erro);
          if (!this.config.logEnxuto) this.config.registrar?.(`rastro de hoje da máquina ${maquinaId}: FALHOU (${erro instanceof Error ? erro.message : 'erro'})`);
        })
        .finally(() => {
          atual.buscando = false;
          atual.conferidoEm = Date.now();
        });
    }
    return trechosDe(c.pontos);
  }

  /**
   * Busca do passado: lê na John Deere o caminho de cada máquina em cada dia ainda não fechado (do mais recente
   * para o mais antigo, até `diasAtras`) e guarda o fechamento do dia: horas por estado, paradas, tempo por talhão
   * e hectares. Vai aos poucos: no máximo `limite` leituras por chamada, para não sobrecarregar a Deere nem o
   * servidor. Dia em que a máquina nem ligou é fechado zerado, sem consultar. Hoje nunca entra (ainda está aberto).
   */
  private readonly refazerEm = new Map<string, ReturnType<typeof setTimeout>>();
  private readonly refazendo = new Map<string, { comecou: boolean; deNovo: boolean }>();

  /**
   * Os talhões (ou uma largura) mudaram: daqui a 45 s (`REFAZER_DEPOIS_MS`), refaz as contas dos dias passados com o caminho GUARDADO. A
   * espera junta as mudanças em sequência (quem importa cem talhões dispara isto cem vezes) numa conta só.
   */
  private agendarRefazerPeloCaminho(orgId: string): void {
    if (!this.config.diario?.diasComCaminho) return;
    const marcado = this.refazerEm.get(orgId);
    if (marcado) clearTimeout(marcado);
    const relogio = setTimeout(() => {
      this.refazerEm.delete(orgId);
      void this.refazerPeloCaminho(orgId).catch((e) => this.config.registrar?.(`refazer pelo caminho guardado falhou: ${e instanceof Error ? e.message : String(e)}`));
    }, REFAZER_DEPOIS_MS);
    (relogio as { unref?: () => void }).unref?.();
    this.refazerEm.set(orgId, relogio);
  }

  /**
   * Refaz, para os dias que têm o caminho guardado (de qualquer idade, não só os 45 dias que a John Deere devolve), o
   * que depende dos TALHÕES e das larguras: tempo em cada talhão, hectares dentro e fora, hectares por turno e o chão
   * coberto. Não pede nada à John Deere. O que NÃO depende dos talhões (horas por estado, paradas, combustível, horas
   * de cada turno) fica como foi fechado com o caminho inteiro. Devolve quantos dias de máquina refez.
   *
   * São contas pesadas (centenas de dias, uma grade de cobertura por talhão em cada um), então:
   * - só roda se os talhões ou as larguras MUDARAM desde a última vez (`MarcaDoRefeito`, guardada por fazenda): subir
   *   a API de novo, ou um aviso da John Deere que não mudou nada, não refaz nada;
   * - mudou um talhão: só os dias cujo caminho passa perto dele (antes ou depois da mudança) são refeitos;
   * - as contas rodam numa thread à parte (`ThreadDeContas`, na vez `refazer`): a API continua atendendo enquanto isso;
   * - uma fazenda por vez no processo inteiro (`naFilaDoRefazer`).
   * Se a lista de talhões não pôde ser lida, nada é refeito (dá erro): refazer com a lista vazia apagaria o que
   * estava certo.
   */
  async refazerPeloCaminho(orgId: string): Promise<number> {
    const diario = this.config.diario;
    if (!diario?.diasComCaminho || !diario.caminhos) return 0;
    const emCurso = this.refazendo.get(orgId);
    if (emCurso) {
      // Mudou de novo enquanto refazia: termina esta e roda mais uma, com os talhões de agora. Se ainda está na fila
      // (não leu os talhões), a rodada que vem já pega a mudança.
      if (emCurso.comecou) emCurso.deNovo = true;
      return 0;
    }
    const estado = { comecou: false, deNovo: false };
    this.refazendo.set(orgId, estado);
    let refeitos = 0;
    try {
      refeitos = await naFilaDoRefazer(() => {
        estado.comecou = true;
        return this.refazerUmaFazenda(orgId, diario);
      });
    } finally {
      this.refazendo.delete(orgId);
    }
    if (estado.deNovo) return refeitos + (await this.refazerPeloCaminho(orgId));
    return refeitos;
  }

  /**
   * Quem faz as contas pesadas para estes talhões: a thread de contas do processo, com a vez de quem pede (ver
   * `VezNaThread`), ou a própria thread da API quando `contasNoProcesso` (testes).
   */
  private contasPara(talhoes: TalhaoExterno[], larguras: Map<string, number>, vez: VezNaThread): ContasDosDias {
    return this.config.contasNoProcesso ? new ContasNoProcesso((pedido) => fazerContas(pedido, talhoes, larguras)) : new ContasNaThread(talhoes, larguras, vez);
  }

  /** O trabalho de `refazerPeloCaminho` para uma fazenda. Sempre dentro da fila do processo. */
  private async refazerUmaFazenda(orgId: string, diario: ArmazemDeUso): Promise<number> {
    if (!diario.diasComCaminho || !diario.caminhos) return 0;
    // Os talhões e as larguras de AGORA: se há uma releitura em curso (mapa mudou), espera por ela. O valor de antes,
    // que as telas recebem enquanto isso, aqui daria a marca antiga e a mudança ficaria sem refazer.
    const talhoes = await this.fresco(`talhoes/${orgId}`, () => this.listarTalhoes(orgId));
    const [larguras, larguraPorMaquina] = await Promise.all([this.fresco(`larguras/${orgId}`, () => this.largurasDasPassadas(orgId)), this.largurasInformadas(orgId)]);
    const marca = marcaDoRefeito(talhoes, larguras, larguraPorMaquina);
    const anterior = (await diario.marcaDoRefeito?.(orgId).catch(() => null)) ?? null;
    if (anterior && anterior.versao === marca.versao && anterior.resumo === marca.resumo) return 0;
    // Nulo = todos os dias. Senão, só os que passam perto de um talhão que entrou, saiu ou mudou.
    const perto = oQueMudou(anterior, marca);
    // Quanto um talhão alcança além da caixa dele: meia largura do maior implemento, e uma folga.
    const margemM = Math.max(0, ...larguras.values(), ...larguraPorMaquina.values()) / 2 + 50;
    const dias = await diario.diasComCaminho(orgId);
    // Os fechamentos são lidos todos ANTES de gravar: cada gravação invalida a leitura em lote do armazém.
    const antigos = await Promise.all(dias.map((d) => diario.buscar(orgId, d.maquinaId, d.dia).catch(() => null)));
    const contas = this.contasPara(talhoes, larguras, 'refazer');
    let refeitos = 0;
    {
      for (const [i, { maquinaId, dia }] of dias.entries()) {
        const antigo = antigos[i];
        if (!antigo) continue;
        const [guardado] = await diario.caminhos(orgId, maquinaId, dia, dia);
        if (!guardado || guardado.trechos.length === 0) continue;
        if (perto && !passaPerto(guardado.trechos, perto, margemM)) continue;
        const doDia = await contas.guardado(guardado.trechos, larguraPorMaquina.get(maquinaId));
        const areaDoTurno = new Map(doDia.areaPorTurno);
        await diario.guardar(orgId, maquinaId, dia, {
          ...antigo,
          areaHa: doDia.areaHa,
          areaForaHa: doDia.areaForaHa,
          porTalhao: doDia.porTalhao,
          // As horas de cada turno ficam; só a área dele muda. Dia marcado para reler (turnos nulos) continua marcado.
          porTurno: antigo.porTurno ? antigo.porTurno.map((t) => ({ ...t, areaHa: areaDoTurno.get(t.turno) ?? t.areaHa })) : antigo.porTurno,
          cobertura: doDia.cobertura,
        });
        refeitos++;
      }
    }
    // As contas de hoje e o que estava guardado em memória também valem para os talhões de antes.
    this.refazerContasDeHoje(orgId);
    // Só agora, com todos os dias gravados: se a API cair no meio, a marca antiga fica e a próxima subida refaz.
    await diario.guardarMarcaDoRefeito?.(orgId, marca).catch((e) => this.config.registrar?.(`marca dos dias refeitos não foi gravada (a próxima subida refaz de novo): ${e instanceof Error ? e.message : String(e)}`));
    this.config.registrar?.(`talhões ou larguras mudaram: ${refeitos} de ${dias.length} dia(s) de máquina refeitos pelo caminho guardado${perto ? ' (só os que passam perto do que mudou)' : ''}, sem consultar a John Deere`);
    return refeitos;
  }

  /** A máquina cujo histórico alguém está olhando: a busca do passado começa por ela (vale 30 min depois do último pedido). */
  private readonly naFrente = new Map<string, { maquinaId: string; ate: number }>();
  /** Fazendas com uma busca do passado em andamento: duas ao mesmo tempo leriam os mesmos dias em dobro. */
  private readonly recuperando = new Set<string>();
  private readonly ultimoEmpurrao = new Map<string, number>();

  async recuperarPassado(orgId: string, limite = 8, diasAtras = 45): Promise<{ fechados: number; faltam: number }> {
    if (this.recuperando.has(orgId)) return { fechados: 0, faltam: 0 };
    this.recuperando.add(orgId);
    try {
      return await this.recuperar(orgId, limite, diasAtras);
    } finally {
      this.recuperando.delete(orgId);
    }
  }

  private async recuperar(orgId: string, limite: number, diasAtras: number): Promise<{ fechados: number; faltam: number }> {
    const diario = this.config.diario;
    if (!diario) return { fechados: 0, faltam: 0 };
    const incompletos = (await diario.incompletos?.(orgId).catch(() => new Set<string>())) ?? new Set<string>();
    const [maquinas, jaFechados, talhoes, larguras] = await Promise.all([
      this.listarMaquinas(orgId),
      diario.fechados(orgId),
      this.listarTalhoes(orgId).catch(() => [] as TalhaoExterno[]),
      this.largurasDasPassadas(orgId),
    ]);
    const larguraPorMaquina = await this.largurasInformadas(orgId);
    const contas = this.contasPara(talhoes, larguras, 'passado');
    const hoje = hojeNaFazenda();
    const inicioDeHoje = Date.parse(`${hoje}T00:00:00-03:00`);
    const dias = Array.from({ length: diasAtras }, (_, i) => new Date(inicioDeHoje - (i + 1) * 86_400_000 + 12 * 3_600_000 - 3 * 3_600_000).toISOString().slice(0, 10));
    let fechados = 0;
    let lidos = 0;
    let faltam = 0;
    // A ordem do trabalho: primeiro TODOS os dias da máquina que alguém está olhando (se houver), depois o resto, do
    // dia mais recente ao mais antigo. Sem isso, com seis máquinas, o histórico da que está na tela levava uma hora.
    const frente = this.naFrente.get(orgId);
    const preferida = frente && frente.ate > Date.now() ? maquinas.find((m) => m.id === frente.maquinaId) : undefined;
    const pares: [string, (typeof maquinas)[number]][] = [
      ...(preferida ? dias.map((dia): [string, (typeof maquinas)[number]] => [dia, preferida]) : []),
      ...dias.flatMap((dia) => maquinas.filter((m) => m !== preferida).map((m): [string, (typeof maquinas)[number]] => [dia, m])),
    ];
    {
      for (const [dia, m] of pares) {
        const completar = incompletos.has(`${m.id}|${dia}`);
        if (!m.telemetriaAtiva || (jaFechados.has(`${m.id}|${dia}`) && !completar) || this.semAcesso(orgId, m.id)) continue;
        if (lidos >= limite) {
          faltam++;
          continue;
        }
        const ligado = (await this.ligadoPorDia(orgId, m.id).catch(() => new Map<string, number>())).get(dia) ?? 0;
        let pontos: PontoDoCaminho[] = [];
        if (ligado > 0) {
          lidos++;
          try {
            pontos = await this.caminhoDoDia(orgId, m.id, dia);
          } catch (e) {
            if (e instanceof DeereErro && e.status === 403) this.negadas.set(`${orgId}/${m.id}`, Date.now() + 15 * 60_000);
            continue; // fica para a próxima rodada
          }
        }
        if (completar) {
          // Se a Deere não devolve mais o caminho inteiro desse dia, o fechamento antigo fica como está e só deixa de ser relido.
          const antigo = await diario.buscar(orgId, m.id, dia).catch(() => null);
          if (!antigo) continue;
          if (pontos.length < 2 || pontos.length < antigo.pontos * 0.9) {
            // O que veio do caminho é guardado mesmo assim (e marca o dia como lido, para não ser relido toda rodada).
            await diario.guardar(orgId, m.id, dia, { ...antigo, porTurno: antigo.porTurno ?? [], caminho: simplificarCaminho(pontos) });
            continue;
          }
        }
        const horas = horasPorEstado(pontos);
        // Hectares, tempo por talhão, turnos e cobertura são a parte pesada: vão para a thread de contas (dia sem
        // caminho não tem o que calcular e fica aqui mesmo).
        const pedido = { tipo: 'dia', pontos, largura: larguraPorMaquina.get(m.id) } as const;
        const doDia = pontos.length < 2 ? (fazerContas(pedido, talhoes, larguras) as ContasDoDia) : await contas.doDia(pontos, pedido.largura);
        await diario.guardar(orgId, m.id, dia, {
          ...horas,
          combustivelL: this.config.combustivelPeloTanque ? litrosPelaQuedaDoTanque(pontos, tanqueDa(m)) : null,
          areaHa: doDia.area.totalHa,
          areaForaHa: doDia.area.foraHa,
          paradas: paradasDe(pontos).length,
          porTalhao: doDia.porTalhao,
          pontos: pontos.length,
          porTurno: doDia.porTurno,
          cobertura: doDia.cobertura,
          caminho: simplificarCaminho(pontos),
        });
        fechados++;
      }
    }
    if (fechados || faltam) this.config.registrar?.(`busca do passado: ${fechados} dia(s) de máquina fechados agora (${lidos} lidos na Deere), faltam ${faltam}`);
    return { fechados, faltam };
  }

  /**
   * Por onde a máquina andou entre dois dias (inclusive), um item por dia com caminho: os dias fechados vêm do que
   * foi guardado; hoje vem do caminho em memória. É o "Histórico de Localização" do Operations Center, sem o limite
   * de 45 dias dele para o que o Talhio já guardou.
   */
  async caminhoNoPeriodo(orgId: string, maquinaId: string, de: string, ate: string): Promise<{ dia: string; trechos: TrechoDoCaminho[] }[]> {
    const hoje = hojeNaFazenda();
    const guardados = ((await this.config.diario?.caminhos?.(orgId, maquinaId, de, ate).catch(() => [])) ?? []).filter((d) => d.dia !== hoje && d.trechos.length > 0);
    this.passarNaFrente(orgId, maquinaId);
    if (hoje < de || hoje > ate) return guardados;
    void this.rastroDeHoje(orgId, maquinaId).catch(() => undefined);
    const emMemoria = this.caminhos.get(`${orgId}/${maquinaId}`);
    const deHoje = emMemoria?.dia === hoje ? simplificarCaminho(emMemoria.pontos) : [];
    return deHoje.length ? [...guardados, { dia: hoje, trechos: deHoje }] : guardados;
  }

  /**
   * Alguém abriu o histórico desta máquina: a busca do passado passa a começar por ela e roda já uma vez, por trás
   * (no máximo uma a cada 45 s por fazenda), em vez de esperar a rodada de 2 min. Com a tela aberta, os 45 dias da
   * máquina entram em poucos minutos.
   */
  private passarNaFrente(orgId: string, maquinaId: string): void {
    this.naFrente.set(orgId, { maquinaId, ate: Date.now() + 30 * 60_000 });
    if (!this.config.diario || Date.now() - (this.ultimoEmpurrao.get(orgId) ?? 0) < 45_000) return;
    this.ultimoEmpurrao.set(orgId, Date.now());
    void this.recuperarPassado(orgId).catch(() => undefined);
  }

  /** Caminho de uma máquina num dia inteiro. Lido em 4 janelas de 6 h: um dia de trabalho passa de 5 mil pontos, o teto de uma leitura. */
  private async caminhoDoDia(orgId: string, maquinaId: string, dia: string): Promise<PontoDoCaminho[]> {
    const inicio = Date.parse(`${dia}T00:00:00-03:00`);
    const pontos: PontoDoCaminho[] = [];
    for (let janela = 0; janela < 4; janela++) {
      const de = new Date(inicio + janela * 6 * 3_600_000).toISOString();
      const ate = new Date(inicio + (janela + 1) * 6 * 3_600_000 - 1).toISOString();
      const lista = await this.cliente.listar<PontoDeere>(orgId, `/machines/${encodeURIComponent(maquinaId)}/breadcrumbs?startDate=${de}&endDate=${ate}&itemLimit=100`);
      for (const p of lista) {
        const t = Date.parse(p.eventTimestamp ?? p.gpsFixTimestamp ?? p.createTimestamp ?? '');
        const lat = Number(p.point?.lat ?? p.lat);
        const lng = Number(p.point?.lon ?? p.lon);
        if (Number.isFinite(t) && Number.isFinite(lat) && Number.isFinite(lng)) pontos.push({ t, lng, lat, kmh: velocidadeKmHDe(p.speed) ?? 0, estado: estadoBrutoDe(p), tanque: combustivelPctDe(p) });
      }
    }
    pontos.sort((a, b) => a.t - b.t);
    return pontos.filter((p, i) => i === 0 || p.t !== pontos[i - 1]!.t);
  }

  /**
   * Hectares trabalhados hoje, estimados pelo caminho (ver `areasDoCaminho`): total, e quanto foi dentro e fora dos
   * talhões. É uma estimativa; serve enquanto a Deere não informa a área da operação.
   */
  private async areaPeloCaminho(orgId: string, maquinaId: string): Promise<AreaDoCaminho> {
    const pontos = this.caminhoDeHoje(orgId, maquinaId);
    if (pontos.length < 2) return { totalHa: 0, dentroHa: 0, foraHa: 0 };
    const guardada = this.areasPeloCaminho.get(`${orgId}/${maquinaId}`);
    // O caminho cresce a cada 2 s: refazer a conta a cada 30 pontos novos basta.
    if (guardada && pontos.length >= guardada.pontos && pontos.length - guardada.pontos < 30) return guardada.area;
    const [talhoes, larguras, larguraPorMaquina] = await Promise.all([this.listarTalhoes(orgId).catch(() => [] as TalhaoExterno[]), this.largurasDasPassadas(orgId), this.largurasInformadas(orgId)]);
    // Confere de novo depois da espera: enquanto as larguras não chegam (primeira leitura, uma consulta por talhão),
    // os pedidos de 2 em 2 s se acumulam aqui. Sem isto, quando elas chegavam, cada um fazia a mesma conta em fila na
    // thread da API (quase 200 contas de 15 ms seguidas: 3 s sem atender ninguém).
    const feita = this.areasPeloCaminho.get(`${orgId}/${maquinaId}`);
    if (feita && pontos.length >= feita.pontos && pontos.length - feita.pontos < 30) return feita.area;
    const area = areasDoCaminho(pontos, talhoes, larguras, larguraPorMaquina.get(maquinaId));
    this.areasPeloCaminho.set(`${orgId}/${maquinaId}`, { pontos: pontos.length, area });
    return area;
  }
  private readonly areasPeloCaminho = new Map<string, { pontos: number; area: AreaDoCaminho }>();
  private readonly coberturasDeHoje = new Map<string, { dia: string; pontos: number; largura: number | null; lista: CoberturaDoTalhao[] }>();
  private readonly turnosDeHoje = new Map<string, { dia: string; pontos: number; largura: number | null; lista: UsoDoTurno[] }>();

  /**
   * O dia de uma máquina separado por turno. Hoje sai do caminho em memória; dia passado, do fechamento guardado.
   * Nulo quando o dia foi fechado antes de o Talhio guardar os turnos (ou ainda não foi fechado): não é "zero hora".
   */
  async usoPorTurnoNoDia(orgId: string, maquinaId: string, dia: string): Promise<UsoDoTurno[] | null> {
    if (dia === hojeNaFazenda()) {
      const pontos = this.caminhoDeHoje(orgId, maquinaId);
      if (pontos.length < 2) return [];
      const [talhoes, larguras, larguraPorMaquina] = await Promise.all([this.listarTalhoes(orgId).catch(() => [] as TalhaoExterno[]), this.largurasDasPassadas(orgId), this.largurasInformadas(orgId)]);
      // Cada relatório de hoje pede isto para todas as máquinas: só refaz a conta quando o caminho cresceu 30 pontos ou mais.
      const chave = `${orgId}/${maquinaId}`;
      const largura = larguraPorMaquina.get(maquinaId) ?? null;
      const guardado = this.turnosDeHoje.get(chave);
      if (guardado && guardado.dia === dia && guardado.largura === largura && pontos.length >= guardado.pontos && pontos.length - guardado.pontos < 30) return guardado.lista;
      const lista = usoPorTurno(pontos, talhoes, larguras, largura);
      this.turnosDeHoje.set(chave, { dia, pontos: pontos.length, largura, lista });
      return lista;
    }
    const fechado = await this.config.diario?.buscar(orgId, maquinaId, dia).catch(() => null);
    return fechado?.porTurno ?? null;
  }

  /**
   * Quanto tempo a máquina ficou em cada talhão no dia (andando e parada). Hoje sai do caminho em memória; dia
   * passado, do fechamento guardado. Nulo quando o dia ainda não foi fechado: não é "não entrou em talhão nenhum".
   */
  async tempoPorTalhaoNoDia(orgId: string, maquinaId: string, dia: string): Promise<{ talhaoId: string | null; nome: string; andandoH: number; paradoH: number }[] | null> {
    if (dia === hojeNaFazenda()) {
      const pontos = this.caminhoDeHoje(orgId, maquinaId);
      if (pontos.length < 2) return [];
      const chave = `${orgId}/${maquinaId}`;
      const guardado = this.temposDeHoje.get(chave);
      // Cada relatório de hoje pede isto para todas as máquinas: só refaz a conta quando o caminho cresceu 30 pontos.
      if (guardado && guardado.dia === dia && pontos.length >= guardado.pontos && pontos.length - guardado.pontos < 30) return guardado.lista;
      const talhoes = await this.listarTalhoes(orgId).catch(() => [] as TalhaoExterno[]);
      // De novo depois da espera (ver `areaPeloCaminho`): quem esperou junto aproveita a conta de quem chegou primeiro.
      const feito = this.temposDeHoje.get(chave);
      if (feito && feito.dia === dia && pontos.length >= feito.pontos && pontos.length - feito.pontos < 30) return feito.lista;
      const lista = tempoNosTalhoes(pontos, talhoes);
      this.temposDeHoje.set(chave, { dia, pontos: pontos.length, lista });
      return lista;
    }
    const fechado = await this.config.diario?.buscar(orgId, maquinaId, dia).catch(() => null);
    return fechado?.porTalhao ?? null;
  }
  private readonly temposDeHoje = new Map<string, { dia: string; pontos: number; lista: { talhaoId: string | null; nome: string; andandoH: number; paradoH: number }[] }>();

  /**
   * O chão que cada máquina cobriu em cada talhão, dia a dia, entre `de` e `ate` (inclusive). Dias passados vêm do
   * fechamento guardado (só os fechados depois de o Talhio guardar a cobertura); hoje sai do caminho em memória.
   * `talhaoIds`: só esses talhões (o mapa do app pede um por vez; sem isso, todos).
   * `comRastro`: inclui a trilha dos talhões sem largura (`larguraM` 0), para desenho.
   */
  async coberturaNoPeriodo(orgId: string, de: string, ate: string, talhaoIds?: string[], comRastro = false): Promise<CoberturaGuardada[]> {
    // Sem `comRastro`, só o que tem ÁREA (largura conhecida): é o que relatório e porcentagens somam. Com ele vem
    // também a trilha fina dos talhões sem largura, que serve para o mapa DESENHAR por onde a máquina passou.
    const todas = await this.coberturasComRastro(orgId, de, ate, talhaoIds);
    return comRastro ? todas : todas.filter(temArea);
  }

  /** Contas de cobertura de hoje em andamento na thread, por máquina, quantidade de pontos e largura: quem pede junto espera a mesma. */
  private readonly coberturasEmCurso = new Map<string, Promise<CoberturaDoTalhao[]>>();
  /** Sobe a cada mudança de talhões ou de largura: a conta que estava em curso com os de antes não é guardada. */
  private readonly geracaoDeHoje = new Map<string, number>();

  /**
   * A cobertura de hoje de uma máquina, calculada na thread de contas (na vez `hoje`, à frente do passado) e guardada
   * para os próximos pedidos. A lista de pontos é copiada agora: o caminho continua crescendo enquanto a conta roda.
   */
  private coberturaDeHoje(orgId: string, chave: string, dia: string, pontos: PontoDoCaminho[], talhoes: TalhaoExterno[], larguras: Map<string, number>, largura: number | null): Promise<CoberturaDoTalhao[]> {
    const geracao = this.geracaoDeHoje.get(orgId) ?? 0;
    // UMA conta por máquina de cada vez: quem pede enquanto ela roda espera a mesma (e recebe a cobertura de poucos
    // segundos atrás; o pedido seguinte já vem com a nova). Antes a chave levava a quantidade de pontos: com a thread
    // ocupada, cada pedido de máquina andando abria uma conta nova atrás das outras, a fila só crescia e cada uma
    // segurava uma cópia do caminho (no teste de carga com 10 fazendas, 1,9 GB de memória e nenhuma resposta).
    const pedido = `${chave}|${dia}|${largura}|${geracao}`;
    const emCurso = this.coberturasEmCurso.get(pedido);
    if (emCurso) return emCurso;
    const quantos = pontos.length;
    const conta = this.contasPara(talhoes, larguras, 'hoje')
      .cobertura(pontos.slice(), largura, `${chave}|${dia}`)
      .then((lista) => {
        const guardada = this.coberturasDeHoje.get(chave);
        const maisNova = guardada && guardada.dia === dia && guardada.largura === largura && guardada.pontos > quantos;
        if (!maisNova && (this.geracaoDeHoje.get(orgId) ?? 0) === geracao) this.coberturasDeHoje.set(chave, { dia, pontos: quantos, largura, lista });
        return lista;
      })
      .finally(() => this.coberturasEmCurso.delete(pedido));
    this.coberturasEmCurso.set(pedido, conta);
    return conta;
  }

  private async coberturasComRastro(orgId: string, de: string, ate: string, talhaoIds?: string[]): Promise<CoberturaGuardada[]> {
    const guardadas = (await this.config.diario?.coberturas?.(orgId, de, ate, talhaoIds).catch(() => [] as CoberturaGuardada[])) ?? [];
    const hoje = hojeNaFazenda();
    if (hoje < de || hoje > ate) return guardadas;
    const [talhoes, larguras, larguraPorMaquina] = await Promise.all([this.listarTalhoes(orgId).catch(() => [] as TalhaoExterno[]), this.largurasDasPassadas(orgId), this.largurasInformadas(orgId)]);
    const deHoje: CoberturaGuardada[] = [];
    for (const chave of this.caminhos.keys()) {
      if (!chave.startsWith(`${orgId}/`)) continue;
      const maquinaId = chave.slice(orgId.length + 1);
      const pontos = this.caminhoDeHoje(orgId, maquinaId);
      if (pontos.length < 2) continue;
      // A grade custa para montar: só refaz quando o caminho cresceu 10 pontos ou mais (uns 20 s de máquina andando),
      // ou a largura mudou. É o que deixa a passada pintada acompanhar o trator no mapa.
      const largura = larguraPorMaquina.get(maquinaId) ?? null;
      const guardada = this.coberturasDeHoje.get(chave);
      const lista = guardada && guardada.dia === hoje && guardada.largura === largura && pontos.length - guardada.pontos < 10 && pontos.length >= guardada.pontos ? guardada.lista : await this.coberturaDeHoje(orgId, chave, hoje, pontos, talhoes, larguras, largura);
      for (const c of lista) if (!talhaoIds || talhaoIds.includes(c.talhaoId)) deHoje.push({ ...c, maquinaId, dia: hoje });
    }
    return [...guardadas.filter((c) => c.dia !== hoje), ...deHoje];
  }

  /**
   * Largura da passada em cada talhão, em metros, tirada das linhas que o talhão tem: área do talhão dividida pelo
   * comprimento somado das passadas. Talhão sem linhas não entra (vale a largura padrão).
   */
  private largurasDasPassadas(orgId: string): Promise<Map<string, number>> {
    return this.guardado(`larguras/${orgId}`, MAPA_VALE_MS, async () => {
      const larguras = new Map<string, number>();
      // Sempre com os talhões e as linhas de AGORA (ver `fresco`): esta conta fica guardada por horas.
      const [talhoes, linhas] = await Promise.all([this.fresco(`talhoes/${orgId}`, () => this.listarTalhoes(orgId)).catch(() => [] as TalhaoExterno[]), this.fresco(`linhas/${orgId}`, () => this.listarLinhas(orgId)).catch(() => [] as LinhaExterna[])]);
      for (const t of talhoes) {
        const metros = linhas.filter((l) => l.talhaoId === t.id).reduce((s, l) => s + (l.passadas ?? []).reduce((m, p) => m + comprimentoM(p), 0), 0);
        const largura = metros > 0 ? (t.areaHa * 10_000) / metros : 0;
        // Só vale largura plausível de implemento; fora disso as linhas não cobrem o talhão inteiro.
        if (largura >= 2 && largura <= 45) larguras.set(t.id, largura);
      }
      return larguras;
    });
  }

  /** Largura do implemento informada para cada máquina (vazio se ninguém informou). */
  private async largurasInformadas(orgId: string): Promise<Map<string, number>> {
    return (await this.config.obterLarguras?.(orgId).catch(() => new Map<string, number>())) ?? new Map<string, number>();
  }

  /**
   * A largura do implemento de alguma máquina mudou: os hectares de hoje são recalculados na próxima leitura e os
   * dias já fechados são refeitos pela busca do passado.
   */
  async larguraMudou(orgId: string): Promise<void> {
    for (const chave of [...this.areasPeloCaminho.keys()]) if (chave.startsWith(`${orgId}/`)) this.areasPeloCaminho.delete(chave);
    for (const chave of [...this.coberturasDeHoje.keys()]) if (chave.startsWith(`${orgId}/`)) this.coberturasDeHoje.delete(chave);
    for (const chave of [...this.turnosDeHoje.keys()]) if (chave.startsWith(`${orgId}/`)) this.turnosDeHoje.delete(chave);
    this.geracaoDeHoje.set(orgId, (this.geracaoDeHoje.get(orgId) ?? 0) + 1);
    await (this.config.diario?.refazer ?? this.config.diario?.limpar)?.call(this.config.diario, orgId).catch(() => undefined);
    this.agendarRefazerPeloCaminho(orgId);
  }

  /** Pontos do caminho de hoje já guardados (a mesma lista em memória: quem lê não deve alterar). */
  caminhoDeHoje(orgId: string, maquinaId: string): PontoDoCaminho[] {
    const c = this.caminhos.get(`${orgId}/${maquinaId}`);
    return c && c.dia === hojeNaFazenda() ? c.pontos : [];
  }

  /** Paradas de hoje (2 min ou mais), tiradas do caminho já guardado. */
  async paradasDeHoje(orgId: string, maquinaId: string): Promise<{ lng: number; lat: number; inicio: string; minutos: number }[]> {
    const c = this.caminhos.get(`${orgId}/${maquinaId}`);
    return c && c.dia === hojeNaFazenda() ? paradasDe(c.pontos) : [];
  }

  /**
   * Horas trabalhando, ocioso e em transporte hoje (pelo caminho do dia) e litros gastos hoje (ISO 15143-3).
   * Só máquina que deu sinal hoje tem o caminho lido; as outras devolvem nulo sem consultar a Deere.
   */
  async usoDeHoje(orgId: string, maquinaId: string): Promise<UsoDoDiaExterno | null> {
    const dia = hojeNaFazenda();
    const ultimo = this.ultimosRastros.get(`${orgId}/${maquinaId}`);
    const quando = Date.parse(ultimo?.eventTimestamp ?? ultimo?.gpsFixTimestamp ?? '');
    if (!Number.isFinite(quando) || quando < Date.parse(`${dia}T00:00:00-03:00`)) return null;
    await this.rastroDeHoje(orgId, maquinaId);
    const horas = horasPorEstado(this.caminhos.get(`${orgId}/${maquinaId}`)?.pontos ?? []);
    const lido = await ate(this.litrosDoDia(orgId, maquinaId, dia), 300, null);
    const combustivelL = lido?.litros ?? null;
    const area = await ate(this.areaPeloCaminho(orgId, maquinaId), 300, { totalHa: 0, dentroHa: 0, foraHa: 0 });
    return { ...horas, combustivelL, areaDentroHa: area.dentroHa, areaForaHa: area.foraHa };
  }

  /**
   * Litros que a máquina gastou no dia. Vem do MOTOR: combustível acumulado (ISO 15143-3, o número do monitor), última
   * leitura do dia menos a última do dia anterior. Sem as duas leituras, nulo (o relatório mostra "sem leitura").
   * A estimativa pela queda do tanque só entra se `combustivelPeloTanque` estiver ligado, e sai marcada como `estimado`
   * (o relatório avisa que aquele número não é o do motor).
   */
  private async litrosDoDia(orgId: string, maquinaId: string, dia: string): Promise<{ litros: number; estimado: boolean; desde?: string; horasMotor?: number; ociosoH?: number; doMonitor?: boolean } | null> {
    const armazem = this.config.combustivel;
    // Consumo importado do Operations Center: é o número do monitor, com as horas do mesmo dia. Vem antes da ISO e antes
    // de qualquer chamada à John Deere: só precisa do banco, e o relatório só espera 300 ms por este número.
    const importado = await armazem?.importado?.(orgId, maquinaId, dia).catch(() => null);
    if (importado) {
      const ociosoH = importado.horasOcioso;
      return { litros: Math.round(importado.litros * 10) / 10, estimado: false, doMonitor: true, ...(importado.horasMotor !== null ? { horasMotor: Math.round(importado.horasMotor * 100) / 100 } : {}), ...(typeof ociosoH === 'number' ? { ociosoH } : {}) };
    }
    const maquina = (await this.listarMaquinas(orgId).catch(() => [] as MaquinaExterna[])).find((m) => m.id === maquinaId);
    const hoje = dia === hojeNaFazenda();
    const serie = maquina?.numeroSerie?.trim().toUpperCase();
    if (serie && armazem) {
      const [antes, guardada, horasAntes, horasGuardada, temposAntes, temposDia] = await Promise.all([
        armazem.buscar(orgId, serie, diaAntes(dia)).catch(() => null),
        armazem.buscar(orgId, serie, dia).catch(() => null),
        armazem.buscarHoras?.(orgId, serie, diaAntes(dia)).catch(() => null) ?? null,
        armazem.buscarHoras?.(orgId, serie, dia).catch(() => null) ?? null,
        armazem.tempos?.(orgId, serie, diaAntes(dia)).catch(() => null) ?? null,
        armazem.tempos?.(orgId, serie, dia).catch(() => null) ?? null,
      ]);
      // Hoje, a leitura mais nova pode estar só na memória (a frota é relida a cada 30 min).
      const agora = hoje ? (await this.frota(orgId)).get(serie) : undefined;
      const fim = agora?.litros ?? guardada;
      const horasFim = agora ? agora.horasMotor : horasGuardada;
      const fimPerto = agora ? contadoresProximos(agora.litrosEm, agora.horasEm) : contadoresProximos(temposDia?.litrosEm, temposDia?.horasEm);
      // As horas de motor do mesmo intervalo, só quando o litro e as horas das duas pontas foram lidos em horas próximas:
      // a Deere atualiza cada contador quando a máquina reporta, e eles não chegam juntos.
      const horasEntre = (inicio: number | null | undefined, inicioPerto: boolean) =>
        horasFim !== null && horasFim !== undefined && inicio !== null && inicio !== undefined && horasFim >= inicio && fimPerto && inicioPerto ? { horasMotor: Math.round((horasFim - inicio) * 100) / 100 } : {};
      if (antes !== null && fim !== null && fim >= antes) return { litros: Math.round((fim - antes) * 10) / 10, estimado: false, ...horasEntre(horasAntes, contadoresProximos(temposAntes?.litrosEm, temposAntes?.horasEm)) };
      // Sem a de ontem (a API ainda não guardava), hoje parte da primeira leitura do dia: o que a máquina gastou antes
      // dela fica de fora, e o relatório avisa "a partir das HH:MM" (a hora do contador, não a da nossa leitura).
      if (antes === null && hoje && fim !== null) {
        const primeira = await armazem.primeira?.(orgId, serie, dia).catch(() => null);
        if (primeira && fim >= primeira.litros) {
          const desde = horaNaFazenda(temposDia?.primeiraLitrosEm ?? primeira.em);
          return { litros: Math.round((fim - primeira.litros) * 10) / 10, estimado: false, desde, ...horasEntre(primeira.horasMotor, contadoresProximos(temposDia?.primeiraLitrosEm, temposDia?.primeiraHorasEm)) };
        }
      }
    }
    if (!this.config.combustivelPeloTanque) return null;
    const peloTanque = hoje
      ? litrosPelaQuedaDoTanque(this.caminhoDeHoje(orgId, maquinaId), tanqueDa(maquina))
      : ((await this.config.diario?.buscar(orgId, maquinaId, dia).catch(() => null))?.combustivelL ?? null);
    return peloTanque === null ? null : { litros: peloTanque, estimado: true };
  }

  /** Litros acumulados por número de série (ISO 15143-3 `/Fleet`). A Deere guarda essa resposta por 1 h: lemos a cada 30 min. */
  private frota(orgId: string): Promise<Map<string, LeituraDaFrota>> {
    return this.guardado(`frota/${orgId}`, 30 * 60_000, async () => {
      const litros = new Map<string, LeituraDaFrota>();
      // A documentação da Deere só publica o endereço do sandbox. Com `DEERE_AEMP_URL` usamos só ele; sem, testamos os
      // candidatos (o que já respondeu antes vai primeiro) e o log diz qual funcionou.
      const candidatos = this.config.aempUrl ? [this.config.aempUrl] : [...new Set([this.aempQueRespondeu, ...RAIZES_AEMP].filter((r): r is string => !!r))];
      const falhas: string[] = [];
      for (const raiz of candidatos) {
        try {
          let proxima: string | null = `${raiz.replace(/\/$/, '')}/Fleet/1`;
          let equipamentos = 0;
          let semOrganizacao: string | null = null;
          for (let i = 0; proxima && i < 10; i++) {
            const xml: string = await this.cliente.texto(orgId, proxima, 'application/xml');
            const lido = lerFrota(xml);
            equipamentos += lido.equipamentos;
            semOrganizacao ??= lido.ligacaoPendente;
            for (const [serie, leitura] of lido.leituras) litros.set(serie, leitura);
            proxima = lido.proxima && lido.proxima !== proxima ? lido.proxima : null;
          }
          this.aempQueRespondeu = raiz;
          const aviso = semOrganizacao ? ` | a Deere pede para liberar a organização para o aplicativo: ${semOrganizacao}` : '';
          this.config.registrar?.(`combustível acumulado (ISO 15143-3, ${raiz}): ${equipamentos} máquina(s) na frota, ${litros.size} com combustível acumulado${aviso}`);
          // Guarda a leitura do dia: é dela que saem os litros exatos de cada dia.
          if (litros.size > 0) await this.config.combustivel?.guardar(orgId, hojeNaFazenda(), [...litros].map(([serie, l]) => ({ serie, litros: l.litros, horasMotor: l.horasMotor, litrosEm: l.litrosEm, horasEm: l.horasEm }))).catch(() => undefined);
          return litros;
        } catch (e) {
          falhas.push(`${raiz} → ${e instanceof DeereErro ? `resposta ${e.status}${e.detalhe ? ` "${e.detalhe}"` : ''}` : 'sem resposta'}`);
        }
      }
      this.config.registrar?.(`combustível acumulado (ISO 15143-3): não veio (${falhas.join('; ')})`);
      return litros;
    });
  }

  /** Posição e velocidade (Breadcrumbs, com Location History de reserva) e se o motor está ligado. Nulo se a máquina nunca reportou. */
  async ultimaPosicao(orgId: string, maquinaId: string): Promise<PosicaoExterna | null> {
    const id = encodeURIComponent(maquinaId);
    const [rastro, estados] = await Promise.all([
      this.ultimoRastro(orgId, maquinaId),
      // Só os relatórios das últimas 6 h e só UMA página: sem data, a Deere devolve 2 meses, de 10 em 10.
      // Motor ligado ou desligado: a cada 30 s; máquina sem sinal há mais de 30 min (ou que nunca deu sinal), a cada 5 min.
      ate(this.guardado(`estado/${orgId}/${maquinaId}`, !this.naTela(orgId, maquinaId) ? SEM_PLATEIA.estadoMs : (this.idadeDoSinal(`${orgId}/${maquinaId}`) ?? 0) > SEM_SINAL_MS ? 5 * 60_000 : ESTADO_NA_TELA_MS, () =>
        this.paginaDaMaquina<EstadoDoAparelhoDeere>('estado do aparelho', orgId, maquinaId, `/machines/${id}/deviceStateReports?startDate=${new Date(Math.floor(Date.now() / 60_000) * 60_000 - 6 * 3_600_000).toISOString()}&itemLimit=100`),
      ), PRIMEIRA_LEITURA_MS, [] as EstadoDoAparelhoDeere[]),
    ]);
    return posicaoDe(maquinaId, rastro ? [rastro] : [], estados);
  }

  /** Talhões não arquivados com o contorno ativo (Fields + Boundaries). Talhão sem contorno fica de fora. */
  listarTalhoes(orgId: string): Promise<TalhaoExterno[]> {
    return this.guardado(`talhoes/${orgId}`, MAPA_VALE_MS, async () => {
      const todos: TalhaoExterno[] = [];
      const importados = this.importadas.get(orgId)?.talhoes ?? [];
      try {
        for (const orgDeere of await this.organizacoes(orgId)) {
          const org = encodeURIComponent(orgDeere);
          // Os contornos vêm junto da lista (`embed=boundaries`, como a documentação da Deere indica).
          const campos = (await this.cliente.listar<CampoDeere>(orgId, `/organizations/${org}/fields?embed=boundaries&itemLimit=100`)).filter((c) => !c.archived);
          // Reserva: todos os contornos da organização numa lista só, buscada no máximo uma vez e só se algum talhão precisar.
          let daOrganizacao: Promise<Map<string, LimiteDeere[]>> | null = null;
          const contornosDaOrganizacao = () => (daOrganizacao ??= this.contornosPorCampo(orgId, org));
          const talhoes = await emLotes(campos, async (campo) => talhaoDe(campo, limiteAtivo(await this.limitesDoCampo(orgId, org, campo, contornosDaOrganizacao))));
          for (const t of talhoes) {
            if (!t) continue;
            this.orgDoCampo.set(`${orgId}/${t.id}`, orgDeere);
            todos.push(t);
          }
        }
      } catch (e) {
        // A Deere falhou, mas há talhões do arquivo: o mapa abre com eles em vez de ficar vazio.
        if (importados.length === 0) throw e;
      }
      // Talhões do arquivo importado entram junto. Se a Deere já desenha um com o mesmo nome, vale o dela.
      const nomes = new Set(todos.map((t) => t.nome.trim().toLowerCase()));
      for (const t of importados) if (!nomes.has(t.nome.trim().toLowerCase())) todos.push({ ...t, deArquivo: true });
      this.lembrar(orgId, 'd:orgDoCampo', this.daFazenda(this.orgDoCampo, orgId));
      // O que o Talhio acabou de apagar ou arquivar não volta, mesmo que a John Deere ainda o devolva por uns minutos.
      const agora = Date.now();
      for (const [chave, ate] of this.tiradosHaPouco) if (ate < agora) this.tiradosHaPouco.delete(chave);
      if (this.tiradosHaPouco.size > 0) return todos.filter((t) => !this.tiradosHaPouco.has(`${orgId}/${t.id}`));
      return todos;
    });
  }

  /**
   * Contornos de um talhão, tentando do mais barato ao mais caro até achar um com desenho:
   * 1. o que veio junto da lista de talhões; 2. a lista de contornos da organização (uma chamada para todos);
   * 3. os endereços que a própria Deere indica no talhão (links `activeBoundary` e `boundaries`: valem mesmo quando o talhão é de outra organização);
   * 4. o endereço montado, primeiro só os ativos e depois todos (`recordFilter=all`).
   * A resposta da Deere já traz os pontos (`multipolygons`); não existe `embed` para isso.
   */
  private async limitesDoCampo(orgId: string, org: string, campo: CampoDeere, daOrganizacao: () => Promise<Map<string, LimiteDeere[]>>): Promise<LimiteDeere[]> {
    const comDesenho = (l: LimiteDeere | undefined): l is LimiteDeere => contornoDe(l).length >= 4;
    const juntos = [campo.activeBoundary, ...(Array.isArray(campo.boundaries) ? campo.boundaries : (campo.boundaries?.values ?? []))].filter((l): l is LimiteDeere => !!l);
    if (juntos.some(comDesenho)) return juntos.filter(comDesenho);

    const id = String(campo.id);
    const link = (rel: string) => campo.links?.find((l) => l.rel === rel)?.uri?.replace(/\s+/g, '');
    const lista = link('boundaries');
    const ativo = link('activeBoundary');
    const montado = `/organizations/${org}/fields/${encodeURIComponent(id)}/boundaries`;
    const tentativas: (() => Promise<LimiteDeere[]>)[] = [
      async () => (await daOrganizacao()).get(id.toLowerCase()) ?? [],
      // O talhão diz qual é o contorno ativo dele (link `activeBoundary`): um pedido direto, sem lista.
      ...(ativo ? [async () => [await this.cliente.obter<LimiteDeere>(orgId, ativo)]] : []),
      ...(lista ? [() => this.cliente.listar<LimiteDeere>(orgId, lista)] : []),
      () => this.cliente.listar<LimiteDeere>(orgId, montado),
      () => this.cliente.listar<LimiteDeere>(orgId, `${montado}?recordFilter=all`),
      // Talhão sem contorno desenhado na Deere: ela gera um a partir da área trabalhada na operação mais recente.
      () => this.contornoPelaOperacao(orgId, org, id),
    ];
    for (const tentar of tentativas) {
      const limites = (await tentar().catch(() => [] as LimiteDeere[])).filter(comDesenho);
      if (limites.length > 0) return limites;
    }
    return [];
  }

  /**
   * Contorno gerado pela Deere em volta da área trabalhada (`GET /fieldOperations/{id}/boundary`), para talhão que
   * não tem contorno desenhado. Tenta as operações mais recentes primeiro. Só lê: nada é gravado na conta.
   * É aproximado: segue onde a máquina passou, não a divisa oficial do talhão.
   */
  private async contornoPelaOperacao(orgId: string, org: string, campoId: string): Promise<LimiteDeere[]> {
    const operacoes = await this.cliente.listar<OperacaoDeere>(orgId, `/organizations/${org}/fields/${encodeURIComponent(campoId)}/fieldOperations`).catch(() => [] as OperacaoDeere[]);
    const recentes = operacoes
      .filter((o) => o.id)
      .sort((a, b) => Date.parse(b.endDate ?? b.startDate ?? '') - Date.parse(a.endDate ?? a.startDate ?? ''))
      .slice(0, 3);
    for (const op of recentes) {
      const gerado = await this.cliente.obter<LimiteDeere>(orgId, `/fieldOperations/${encodeURIComponent(op.id)}/boundary`).catch(() => undefined);
      if (gerado && contornoDe(gerado).length >= 4) return [gerado];
    }
    return [];
  }

  /** Todos os contornos da organização, agrupados pelo talhão (o id sai do link `field` de cada contorno). */
  private async contornosPorCampo(orgId: string, org: string): Promise<Map<string, LimiteDeere[]>> {
    const porCampo = new Map<string, LimiteDeere[]>();
    const todos = await this.cliente.listar<LimiteDeere>(orgId, `/organizations/${org}/boundaries?itemLimit=100`).catch(() => [] as LimiteDeere[]);
    for (const limite of todos) {
      const campo = limite.links?.find((l) => l.rel === 'field')?.uri?.trim().split('/').pop()?.split('?')[0]?.toLowerCase();
      if (!campo) continue;
      porCampo.set(campo, [...(porCampo.get(campo) ?? []), limite]);
    }
    return porCampo;
  }

  /** Em qual organização da Deere cada talhão está (preenchido por `listarTalhoes`). */
  private readonly orgDoCampo = new Map<string, string>();

  /** Todas as organizações em uso; a principal vem primeiro. */
  private organizacoes(orgId: string): Promise<string[]> {
    return this.config.obterOrganizacoes ? this.config.obterOrganizacoes(orgId) : this.config.obterOrganizacao(orgId).then((o) => [o]);
  }

  /** Organização do talhão; na falta dele, a principal. */
  /**
   * Todos os talhões da John Deere (não arquivados), COM ou SEM contorno. As operações de campo são lidas por esta
   * lista: um talhão sem desenho não aparece no mapa, mas o trabalho feito nele conta no relatório.
   */
  private camposDaDeere(orgId: string): Promise<{ id: string }[]> {
    return this.guardado(`campos/${orgId}`, MAPA_VALE_MS, async () => {
      const todos: { id: string }[] = [];
      for (const orgDeere of await this.organizacoes(orgId)) {
        const campos = await this.cliente.listar<CampoDeere>(orgId, `/organizations/${encodeURIComponent(orgDeere)}/fields?embed=boundaries&itemLimit=100`);
        for (const c of campos) {
          if (c.archived || c.id === undefined || c.id === null) continue;
          const id = String(c.id);
          if (!this.orgDoCampo.has(`${orgId}/${id}`)) this.orgDoCampo.set(`${orgId}/${id}`, orgDeere);
          todos.push({ id });
        }
      }
      return todos;
    });
  }

  private async organizacaoDoTalhao(orgId: string, talhaoId: string): Promise<string> {
    await this.listarTalhoes(orgId).catch(() => undefined);
    return this.orgDoCampo.get(`${orgId}/${talhaoId}`) ?? (await this.config.obterOrganizacao(orgId));
  }

  private readonly guardados = new Map<string, { ate: number; dado: Promise<unknown>; pronto?: boolean }>();

  private ultimaFaxina = Date.now();

  /**
   * Tira da memória o que só cresce e não serve mais: consultas de período já vencidas (`PASSAGEIROS`), o caminho e as
   * contas de dias que já passaram (o de hoje fica; o de ontem já foi, ou vai ser, fechado pela busca do passado, que
   * lê da John Deere), recuos e recusas vencidos, e o excesso de áreas de operação. No máximo uma vez a cada 10 min.
   * Devolve quantos itens saíram.
   */
  faxina(agora = Date.now(), forcar = false): number {
    if (!forcar && agora - this.ultimaFaxina < FAXINA_A_CADA_MS) return 0;
    this.ultimaFaxina = agora;
    let fora = 0;
    for (const [chave, g] of this.guardados) {
      if (g.ate > agora - FAXINA_A_CADA_MS || !PASSAGEIROS.has(chave.split('/')[0] ?? '')) continue;
      this.guardados.delete(chave);
      this.ultimos.delete(chave);
      fora++;
    }
    const hoje = hojeNaFazenda();
    for (const [chave, c] of this.caminhos) {
      if (c.dia === hoje || c.buscando) continue;
      for (const mapa of [this.caminhos, this.areasPeloCaminho, this.coberturasDeHoje, this.turnosDeHoje, this.temposDeHoje, this.caminhoLembradoEm]) mapa.delete(chave);
      fora++;
    }
    for (const mapa of [this.coberturasDeHoje, this.turnosDeHoje, this.temposDeHoje]) for (const [chave, v] of mapa) if (v.dia !== hoje) mapa.delete(chave);
    for (const [chave, r] of this.recuos) if (r.ate < agora - 3_600_000) this.recuos.delete(chave);
    for (const [chave, ate] of this.negadas) if (ate < agora) this.negadas.delete(chave);
    for (const chave of this.cacheAreas.keys()) {
      if (this.cacheAreas.size <= AREAS_GUARDADAS) break;
      this.cacheAreas.delete(chave);
      fora++;
    }
    return fora;
  }

  /** O valor de uma consulta guardada sem aceitar o "de antes": se há leitura em curso, espera por ela (e falha com ela). */
  private async fresco<T>(chave: string, ler: () => Promise<T>): Promise<T> {
    const valor = await ler();
    const emCurso = this.guardados.get(chave);
    return emCurso ? ((await emCurso.dado) as T) : valor;
  }

  /** Guarda o resultado por um tempo e junta pedidos simultâneos: várias telas abertas juntas fazem uma consulta só. */
  private guardado<T>(chave: string, ttlMs: number, buscar: () => Promise<T>): Promise<T> {
    this.faxina();
    const g = this.guardados.get(chave);
    // Dentro do prazo. Se a leitura ainda está EM CURSO e já houve uma resposta boa, entrega a anterior: antes, só quem
    // disparava a releitura recebia a anterior, e todos os pedidos seguintes ficavam esperando a John Deere terminar
    // (a lista de talhões leva vários segundos). Era o que fazia um pedido do app levar 16 s de vez em quando.
    if (g && g.ate > Date.now()) return g.pronto || !this.ultimos.has(chave) ? (g.dado as Promise<T>) : Promise.resolve(this.ultimos.get(chave) as T);
    const entrada: { ate: number; dado: Promise<unknown>; pronto?: boolean } = { ate: Date.now() + ttlMs, dado: Promise.resolve() };
    const dado = buscar()
      .then((valor) => {
        entrada.pronto = true;
        // Só a leitura que ainda é a CORRENTE grava o resultado: a que começou antes de uma escrita local (um talhão
        // apagado, por exemplo) traria de volta o que acabou de sair.
        if (this.guardados.get(chave) !== entrada) return valor;
        this.ultimos.set(chave, valor);
        const [tipo, orgId] = chave.split('/');
        if (orgId && LEMBRADOS.has(tipo ?? '')) this.lembrar(orgId, `g:${chave}`, valor);
        return valor;
      })
      .catch((e) => {
        if (this.guardados.get(chave) === entrada) this.guardados.delete(chave);
        throw e;
      });
    entrada.dado = dado;
    this.guardados.set(chave, entrada);
    // Venceu, mas já houve uma resposta boa: entrega a anterior na hora e atualiza por trás. Só a primeira
    // consulta de todas espera a John Deere; daí em diante ninguém fica olhando para a tela carregando.
    if (this.ultimos.has(chave)) {
      dado.catch(() => undefined);
      return Promise.resolve(this.ultimos.get(chave) as T);
    }
    return dado;
  }

  /** Última resposta boa de cada consulta guardada (ver `guardado`). */
  private readonly ultimos = new Map<string, unknown>();

  /** Trocou de organização: nada do que estava guardado da fazenda vale mais. */
  esquecer(orgId: string): void {
    const dela = (chave: string) => chave.split('/').includes(orgId);
    for (const mapa of [this.guardados, this.ultimos, this.cacheRastro, this.ultimosRastros, this.caminhos, this.areasPeloCaminho, this.cacheOperacoes, this.ultimasOperacoes, this.orgDoCampo, this.apelidosDeMaquina]) {
      for (const chave of [...mapa.keys()]) if (dela(chave)) mapa.delete(chave);
    }
    this.naFrente.delete(orgId);
    this.ultimoEmpurrao.delete(orgId);
    this.config.memoria?.apagar(orgId);
  }

  /**
   * Talhão, contorno ou linha mudaram na John Deere: só o MAPA guardado é jogado fora (talhões, campos, larguras das
   * linhas e o andamento por talhão). O caminho que as máquinas fizeram hoje FICA: ele vive só na memória e, apagado,
   * o rastro some do mapa e o tempo no talhão recomeça do zero até a John Deere devolver o dia inteiro de novo.
   * Era o que acontecia a cada talhão criado ou editado pelo próprio Talhio (a John Deere avisa a mudança).
   */
  mapaMudou(orgId: string, opcoes: { semEsperar?: boolean } = {}): void {
    for (const chave of [`talhoes/${orgId}`, `campos/${orgId}`, `linhas/${orgId}`, `larguras/${orgId}`, `resumo/${orgId}`]) {
      this.guardados.delete(chave);
      // `semEsperar` (o aviso da John Deere, que chega a qualquer hora): o mapa de antes continua valendo para quem
      // pedir enquanto o novo é lido por trás. Sem isto, o primeiro pedido do app depois de cada aviso esperava a
      // releitura inteira (talhões e contornos, um a um: vários segundos).
      if (!opcoes.semEsperar) this.ultimos.delete(chave);
    }
    if (opcoes.semEsperar) void this.listarTalhoes(orgId).catch(() => undefined);
    if (opcoes.semEsperar) {
      // As operações também: a lista de antes serve enquanto a nova é lida (e a organização de cada talhão fica, senão
      // a leitura nova das operações iria à organização errada).
      this.operacoesMudaram(orgId);
    } else {
      for (const mapa of [this.cacheOperacoes, this.ultimasOperacoes, this.orgDoCampo]) {
        for (const chave of [...mapa.keys()]) if (chave.split('/').includes(orgId)) mapa.delete(chave);
      }
      this.config.memoria?.apagar(orgId, [`g:talhoes/`, `g:campos/`, `g:linhas/`, `g:larguras/`, `g:resumo/`, 'o:', 'd:orgDoCampo']);
    }
    this.refazerContasDeHoje(orgId);
    // E os dias passados: o talhão novo (ou de contorno novo) só entra neles se o caminho for relido. Nada é apagado:
    // cada dia continua valendo como estava até a releitura dele chegar.
    void this.config.diario?.refazer?.(orgId).catch(() => undefined);
    this.agendarRefazerPeloCaminho(orgId);
  }

  /** Os talhões mudaram: hectares, cobertura e turnos de HOJE são refeitos com o caminho que já está guardado. */
  private refazerContasDeHoje(orgId: string): void {
    this.geracaoDeHoje.set(orgId, (this.geracaoDeHoje.get(orgId) ?? 0) + 1);
    for (const mapa of [this.areasPeloCaminho, this.coberturasDeHoje, this.turnosDeHoje, this.temposDeHoje]) {
      for (const chave of [...mapa.keys()]) if (chave.startsWith(`${orgId}/`)) mapa.delete(chave);
    }
  }

  /**
   * Deixa pronto o que as telas pedem ao abrir (talhões, máquinas, posição, medições e andamento), para o
   * primeiro acesso não esperar a John Deere. Chamado ao subir o servidor e a cada rodada de sincronização.
   */
  /**
   * Consumo de combustível e horas de motor por dia (Machine Measurements, o mesmo número do Operations Center), de
   * `desde` a `ate` (AAAA-MM-DD, horário de Brasília). Sem `startDate` em hora local a Deere desloca a janela, então
   * as datas vão sem fuso e com `utcOffSet=-03`: os baldes diários caem nos dias de Brasília.
   * A Deere só devolve baldes diários para períodos de mais de 1 dia e menos de 31: o pedido é ajustado.
   */
  async consumoDiario(orgId: string, maquinaId: string, desde: string, ate: string): Promise<ConsumoDoDia[]> {
    const id = encodeURIComponent(maquinaId);
    const dias = Math.round((Date.parse(`${ate}T12:00:00Z`) - Date.parse(`${desde}T12:00:00Z`)) / 86_400_000) + 1;
    if (!Number.isFinite(dias) || dias < 1 || dias > 30) throw new Error('consumoDiario: o período precisa ter de 1 a 30 dias');
    // Um dia só devolve baldes de hora: começa um dia antes e descarta.
    const inicio = dias < 2 ? diaAntes(desde) : desde;
    let ids = this.idsMedicao.get(maquinaId);
    if (!ids) {
      // Os ids das medições mudam por modelo: descobre uma vez por máquina (balde agregado, resposta pequena).
      const lista = await this.cliente.obterCompleto<unknown>(orgId, `/machines/${id}/machineMeasurements?embed=measurementDefinition&startDate=${diaAntes(ate)}T00:00:00.000&endDate=${ate}T23:59:59.999&utcOffSet=-03&interval=aggregated`);
      const achados = acharIdsDeMedicao(lista);
      if (!achados.combustivel || !achados.utilizacao) return [];
      ids = { combustivel: achados.combustivel, utilizacao: achados.utilizacao };
      this.idsMedicao.set(maquinaId, ids);
    }
    const resposta = await this.cliente.obterCompleto<unknown>(
      orgId,
      `/machines/${id}/machineMeasurements?embed=measurementDefinition&measurementDefinitionId=${ids.combustivel},${ids.utilizacao}&startDate=${inicio}T00:00:00.000&endDate=${ate}T23:59:59.999&utcOffSet=-03`,
    );
    return lerConsumoDiario(resposta, -3).filter((c) => c.dia >= desde && c.dia <= ate);
  }

  /**
   * "Todos os dados" da máquina no período (de a ate, AAAA-MM-DD, horário de Brasília, até 30 dias): todas as medições
   * que o Analisador da Máquina mostra, agregadas no período inteiro (`interval=aggregated`, que bate com os totais
   * do Operations Center). Fica 1 min em memória (hoje) ou 1 h (dia passado): a resposta tem uns 250 KB.
   */
  analiseDaMaquina(orgId: string, maquinaId: string, de: string, ate: string): Promise<AnaliseDaMaquina> {
    const dias = Math.round((Date.parse(`${ate}T12:00:00Z`) - Date.parse(`${de}T12:00:00Z`)) / 86_400_000) + 1;
    if (!Number.isFinite(dias) || dias < 1 || dias > 30) return Promise.reject(new Error('analiseDaMaquina: o período precisa ter de 1 a 30 dias'));
    const passado = ate < hojeNaFazenda();
    return this.guardado(`analise/${orgId}/${maquinaId}/${de}/${ate}`, passado ? 3_600_000 : 60_000, async () => {
      const id = encodeURIComponent(maquinaId);
      const resposta = await this.cliente.obterCompleto<unknown>(
        orgId,
        `/machines/${id}/machineMeasurements?embed=measurementDefinition&startDate=${de}T00:00:00.000&endDate=${ate}T23:59:59.999&utcOffSet=-03&interval=aggregated`,
      );
      return lerAnaliseDaMaquina(maquinaId, de, ate, resposta);
    });
  }

  /**
   * Alertas que a máquina registrou entre `desde` e `ate` (a Deere aceita até 7 dias por consulta): falhas de
   * diagnóstico (DTC), cerca eletrônica e manutenção. Do mais antigo para o mais novo.
   */
  async alertasDaMaquina(orgId: string, maquinaId: string, desde: Date, ate: Date = new Date()): Promise<AlertaDaMaquina[]> {
    const id = encodeURIComponent(maquinaId);
    const limite = ate.getTime() - 7 * 86_400_000;
    const inicio = new Date(Math.max(desde.getTime(), limite));
    const brutos = await this.cliente.listar<unknown>(orgId, `/machines/${id}/alerts?startDate=${inicio.toISOString()}&endDate=${ate.toISOString()}&itemLimit=100`);
    return lerAlertas(brutos);
  }

  /** Ids das medições de combustível e utilização, por máquina (descobertos na primeira consulta). */
  private readonly idsMedicao = new Map<string, { combustivel: string; utilizacao: string }>();

  async aquecer(orgId: string): Promise<void> {
    const [maquinas] = await Promise.all([this.listarMaquinas(orgId), this.listarTalhoes(orgId).catch(() => [])]);
    await emLotes(maquinas, (m) => Promise.all([this.ultimaPosicao(orgId, m.id), this.medicoes(orgId, m.id)]).catch(() => undefined));
    // Horas de motor ligado dos últimos 2 meses: o relatório abre com os números prontos, sem esperar a Deere.
    await emLotes(maquinas, (m) => this.ligadoPorDia(orgId, m.id).catch(() => undefined));
    // Caminho de hoje de cada máquina: dele saem a área e o tempo parado do relatório. Sem isto, depois de reiniciar o
    // servidor esses números ficavam em zero até alguém abrir o mapa.
    await emLotes(maquinas, (m) => this.rastroDeHoje(orgId, m.id).catch(() => undefined));
    await this.guardado(`resumo/${orgId}`, 2 * 60_000, () => this.calcularResumo(orgId)).catch(() => undefined);
    // Combustível acumulado do motor: relido a cada 30 min mesmo sem ninguém no app, para o dia fechar com a leitura certa.
    if (this.config.combustivel) await this.frota(orgId).catch(() => undefined);
  }
  async atividadeDoDia(orgId: string, maquinaId: string): Promise<AtividadeExterna> {
    const dia = hojeNaFazenda();
    const { horas, areaHa } = await this.atividadeNoDia(orgId, maquinaId, dia);
    const doDia = (await ate(this.operacoesDaMaquina(orgId, maquinaId), 400, [])).filter(({ op }) => fatiaDoDia(op, dia).fracao > 0);
    const ultima = doDia.sort((a, b) => Date.parse(b.op.endDate ?? '') - Date.parse(a.op.endDate ?? ''))[0];
    return { horas, areaHa, operador: ultima ? operadorDaOperacao(ultima.op, maquinaId) : null };
  }

  /** Só o nome da fazenda: barato e guardado por 30 min (o relatório não precisa do andamento por talhão). */
  nomeDaFazenda(orgId: string): Promise<string> {
    return this.guardado(`nome/${orgId}`, 30 * 60_000, async () => {
      const org = await this.config.obterOrganizacao(orgId);
      const dados = await this.cliente.obter<{ name?: string }>(orgId, `/organizations/${encodeURIComponent(org)}`).catch(() => ({}) as { name?: string });
      return dados.name ?? 'Fazenda';
    });
  }

  /** Nome da organização e, por talhão, a operação mais recente (últimos 3 dias) com o quanto da área já foi feito. */
  resumoDaFazenda(orgId: string): Promise<ResumoFazendaExterno> {
    const completo = this.guardado(`resumo/${orgId}`, 2 * 60_000, () => this.calcularResumo(orgId));
    // O andamento por talhão é lento na primeira vez (muitas consultas). A tela não espera: devolve vazio e,
    // quando o cálculo termina, a próxima abertura já vem pronta do cache.
    const vazio = new Promise<ResumoFazendaExterno>((ok) => setTimeout(() => ok({ nome: '', operacoesPorTalhao: {}, percentualPorTalhao: {}, operacaoAtual: null }), 500).unref?.());
    return Promise.race([completo, vazio]);
  }

  private async calcularResumo(orgId: string): Promise<ResumoFazendaExterno> {
    const org = await this.config.obterOrganizacao(orgId);
    const dados = await this.cliente.obter<{ name?: string }>(orgId, `/organizations/${encodeURIComponent(org)}`).catch(() => ({}) as { name?: string });
    const talhoes = await this.listarTalhoes(orgId);
    const corte = Date.now() - 3 * 86_400_000;
    const operacoesPorTalhao: ResumoFazendaExterno['operacoesPorTalhao'] = {};
    const percentualPorTalhao: ResumoFazendaExterno['percentualPorTalhao'] = {};
    let atual: { nome: string; percentual: number; quando: number } | null = null;
    for (const talhao of talhoes) {
      const recente = (await this.operacoesDoTalhao(orgId, talhao.id))
        .map((op) => ({ op, tipo: operacaoDe(op.fieldOperationType), fim: Date.parse(op.endDate ?? '') }))
        .filter((o) => o.tipo && o.fim >= corte)
        .sort((a, b) => b.fim - a.fim)[0];
      if (!recente?.tipo) continue;
      const pct = talhao.areaHa > 0 ? Math.min(100, Math.round(((await this.areaDaOperacao(orgId, recente.op)) / talhao.areaHa) * 100)) : 0;
      operacoesPorTalhao[talhao.id] = recente.tipo;
      percentualPorTalhao[talhao.id] = pct;
      if (!atual || recente.fim > atual.quando) atual = { nome: `${ROTULO[recente.tipo]} · ${talhao.nome}`, percentual: pct, quando: recente.fim };
    }
    return { nome: dados.name ?? 'Fazenda', operacoesPorTalhao, percentualPorTalhao, operacaoAtual: atual ? { nome: atual.nome, percentual: atual.percentual } : null };
  }

  /** Linhas de guia de todos os talhões: retas (AB) e curvas (com o traçado, `embed=shapes`). Pivô não é lido. */
  listarLinhas(orgId: string): Promise<LinhaExterna[]> {
    // É uma consulta por talhão (128 numa fazenda de 143): fica guardada como o resto do mapa (`MAPA_VALE_MS`) e é
    // relida quando a John Deere avisa de linha nova (`mapaMudou`) ou o Talhio envia uma (`enviarLinha`). Antes, cada
    // abertura da tela de linhas e cada conta de larguras lia tudo de novo.
    return this.guardado(`linhas/${orgId}`, MAPA_VALE_MS, async () => {
      // Só os talhões que existem na Deere são consultados lá; os do arquivo já trazem as linhas deles.
      const talhoes = (await this.fresco(`talhoes/${orgId}`, () => this.listarTalhoes(orgId))).filter((t) => !this.ehImportado(orgId, t.id));
      const doArquivo = this.importadas.get(orgId)?.linhas ?? [];
      const porTalhao = await emLotes(talhoes, async (t) => {
        const org = encodeURIComponent(await this.organizacaoDoTalhao(orgId, t.id));
        const linhas = await this.cliente.listar<LinhaDeere>(orgId, `/organizations/${org}/fields/${encodeURIComponent(t.id)}/guidanceLines?embed=shapes`).catch(() => []);
        return linhas.map((l) => linhaDe(l, t.id)).filter((l): l is LinhaExterna => l !== null);
      });
      return [...porTalhao.flat(), ...doArquivo];
    });
  }

  /** As linhas (e as larguras tiradas delas) guardadas não valem mais: a próxima leitura vai à John Deere. */
  private linhasMudaram(orgId: string): void {
    for (const chave of [`linhas/${orgId}`, `larguras/${orgId}`]) {
      this.guardados.delete(chave);
      this.ultimos.delete(chave);
    }
    this.config.memoria?.apagar(orgId, ['g:linhas/', 'g:larguras/']);
  }
  /** Envia uma linha AB para o talhão (o id do talhão do Talhio é o id do campo na Deere). A API não aceita linhas curvas nem linhas sem talhão. */
  async enviarLinha(orgId: string, linha: LinhaExterna, _chave: string): Promise<void> {
    if (!linha.talhaoId) throw new Error('A John Deere só recebe linha dentro de um talhão. Escolha o talhão da linha.');
    if (linha.passadas) throw new Error('A John Deere só recebe linha reta (AB). Linha curva não pode ser enviada.');
    const org = encodeURIComponent(await this.organizacaoDoTalhao(orgId, linha.talhaoId));
    await this.cliente.criar(orgId, `/organizations/${org}/fields/${encodeURIComponent(linha.talhaoId)}/guidanceLines`, linhaParaEnviar(linha.nome, linha.a, linha.b));
    this.linhasMudaram(orgId);
  }
  /**
   * Procura pelo NOME um item do cadastro da fazenda na John Deere (`/organizations/{org}/{lista}`) e devolve o
   * endereço dele. Só vale quando há exatamente UM com aquele nome (sem contar os arquivados): o nome inteiro igual
   * ou, na falta, um só que comece pelo nome escrito ("João" acha "João Silva"). `falhou` = a lista não pôde ser lida.
   * Só LÊ: nada é criado na conta.
   */
  private async noCadastro(orgId: string, org: string, lista: string, nome: string): Promise<{ uri: string | null; falhou: boolean }> {
    const base = this.config.baseUrl.replace(/\/$/, '');
    let itens: CadastroDeere[];
    try {
      itens = await this.guardado(`cadastro/${orgId}/${org}/${lista}`, 2 * 60_000, () => this.cliente.listar<CadastroDeere>(orgId, `/organizations/${org}/${lista}`));
    } catch (erro) {
      this.config.registrar?.(`cadastro ${lista} da organização ${org}: não abriu (${erro instanceof DeereErro ? `HTTP ${erro.status} ${erro.detalhe ?? ''}`.trim() : erro instanceof Error ? erro.name : 'erro'})`);
      return { uri: null, falhou: true };
    }
    const procurado = nomeSimples(nome);
    const comNome = itens.filter((i) => i.archived !== true).map((i) => ({ item: i, nome: nomeSimples(i.name ?? [i.firstName, i.lastName].filter(Boolean).join(' ')) }));
    const iguais = comNome.filter((i) => i.nome === procurado);
    const achados = iguais.length > 0 ? iguais : comNome.filter((i) => i.nome.startsWith(`${procurado} `));
    // Para conferir o envio do plano pelo log. Nomes de produto aparecem (até 12); de operador, só a contagem.
    const nomes = lista === 'operators' ? '' : `; lá tem: ${comNome.slice(0, 12).map((i) => `"${i.item.name ?? ''}"`).join(', ') || 'nada'}${comNome.length > 12 ? ` e mais ${comNome.length - 12}` : ''}`;
    this.config.registrar?.(`cadastro ${lista} da organização ${org}: ${comNome.length} item(ns) em uso; ${lista === 'operators' ? 'o operador da escala' : `"${nome.trim()}"`} -> ${achados.length === 1 ? 'um par' : achados.length === 0 ? 'sem par' : `${achados.length} pares (nome repetido)`}${achados.length === 1 ? '' : nomes}`);
    if (achados.length !== 1) return { uri: null, falhou: false };
    const item = achados[0]!.item;
    const proprio = item.links?.find((l) => l.rel === 'self')?.uri;
    const id = item.id ?? item.erid;
    return { uri: proprio ?? (id !== undefined ? `${base}/organizations/${org}/${lista}/${encodeURIComponent(String(id))}` : null), falhou: false };
  }

  /**
   * Os implementos do cadastro de equipamentos da fazenda na John Deere (a mesma Equipment API das máquinas, com
   * `categories=Implement`), de todas as organizações ligadas, sem repetir. Guardados 5 min. Só leitura: é para o
   * cadastro de implementos do Talhio TRAZER de lá em vez de digitar. A largura de trabalho não vem nessa leitura.
   */
  implementosExternos(orgId: string): Promise<ImplementoExterno[]> {
    return this.guardado(`implementos/${orgId}`, 5 * 60_000, async () => {
      const raiz = (this.config.equipamentosUrl ?? 'https://equipmentapi.deere.com/isg').replace(/\/$/, '');
      const porOrganizacao = await Promise.all(
        (await this.organizacoes(orgId)).map((org) =>
          this.cliente.listar<EquipamentoDeere>(orgId, `${raiz}/equipment?organizationIds=${encodeURIComponent(org)}&categories=Implement&archived=false&itemLimit=100`, 'application/json'),
        ),
      );
      const vistos = new Map<string, ImplementoExterno>();
      const texto = (v: { name?: string } | string | undefined) => (typeof v === 'string' ? v : v?.name)?.trim() || null;
      for (const e of porOrganizacao.flat()) {
        if (e.id === undefined) continue;
        const id = String(e.id);
        const modelo = texto(e.model);
        if (!vistos.has(id)) vistos.set(id, { id, nome: e.name?.trim() || modelo || `Implemento ${id}`, tipo: texto(e.type) ?? texto(e.equipmentType), modelo });
      }
      return [...vistos.values()];
    });
  }

  /**
   * Cria um implemento no cadastro de equipamentos da fazenda na John Deere (`POST /organizations/{org}/equipment`,
   * tipo `Implement`). A Deere pede marca, tipo e modelo do cadastro de referência dela; enquanto o Talhio não lista
   * esse cadastro, copia os três de um implemento da MESMA operação que a fazenda já tem lá (uma plantadeira nova
   * sai com a marca/tipo/modelo de uma plantadeira que já existe, e o dono ajusta o modelo no Operations Center).
   * Devolve o id de lá, ou nulo se não deu para criar (sem implemento parecido, sem permissão de escrita no
   * Equipment `eq2`, recusa). O motivo vai para o log; quem chama segue com o cadastro só no Talhio.
   */
  async criarImplemento(orgId: string, dados: NovoImplementoExterno): Promise<string | null> {
    const raiz = (this.config.equipamentosUrl ?? 'https://equipmentapi.deere.com/isg').replace(/\/$/, '');
    const org = await this.config.obterOrganizacao(orgId);
    const tipoDaOperacao = { plantio: /planter|seeder|drill/i, pulverizacao: /sprayer|boom/i, adubacao: /spreader|fertiliz/i, colheita: /platform|header|draper|corn ?head/i, preparo: /tillage|disk|disc|harrow|plow|plough|ripper|cultivator/i }[dados.operacao];
    const id = (v: unknown): string | null => {
      const x = (v as { id?: unknown } | null | undefined)?.id;
      return typeof x === 'string' || typeof x === 'number' ? String(x) : null;
    };
    const nome = (v: unknown): string => String((v as { name?: unknown } | null | undefined)?.name ?? '');
    try {
      const existentes = await this.cliente.listar<Record<string, unknown>>(orgId, `${raiz}/equipment?organizationIds=${encodeURIComponent(org)}&categories=Implement&archived=false&itemLimit=100`, 'application/json');
      const parecido = existentes.find((e) => tipoDaOperacao.test(`${nome(e.type)} ${nome(e.equipmentType)} ${nome(e.model)}`) && Number.isFinite(Number(id(e.model))));
      if (!parecido) {
        this.config.registrar?.(`implemento "${dados.nome}" (${dados.operacao}): não criado na John Deere, a fazenda não tem lá um implemento dessa operação para copiar marca, tipo e modelo`);
        return null;
      }
      // Formato da documentação (e conferido na conta da Mangueira em 07/12): `@type`, nome (até 30 letras, único na
      // organização) e só o MODELO; marca e tipo saem dele. Número de série não é exigido.
      const criado = await this.cliente.criar(
        orgId,
        `/organizations/${encodeURIComponent(org)}/equipment`,
        { '@type': 'Implement', name: dados.nome.trim().slice(0, 30), model: { '@type': 'EquipmentModel', id: Number(id(parecido.model)) } },
        { base: raiz },
      );
      this.config.registrar?.(`implemento "${dados.nome}" criado na John Deere${criado ? ` (${criado})` : ' (sem id na resposta)'}`);
      this.guardados.delete(`implementos/${orgId}`);
      return criado;
    } catch (erro) {
      this.config.registrar?.(`implemento "${dados.nome}": a John Deere recusou criar (${erro instanceof DeereErro ? `HTTP ${erro.status} ${erro.detalhe ?? ''}`.trim() : erro instanceof Error ? erro.message : 'erro'})`);
      return null;
    }
  }

  /**
   * Os nomes de variedades, defensivos/caldas e fertilizantes/misturas em uso no cadastro da fazenda na John Deere
   * (as mesmas listas em que `enviarPlano` procura o par pelo nome; guardadas 2 min). É para o plano ESCOLHER o nome
   * de lá em vez de digitar: nome igual ao do cadastro é o que vai como dado no plano. Lista que não abre (sem a API
   * liberada, fora do ar) vem vazia. Só leitura.
   */
  async insumos(orgId: string): Promise<InsumosExternos> {
    const org = encodeURIComponent(await this.config.obterOrganizacao(orgId));
    const nomes = async (...listas: string[]) => {
      const lidas = await Promise.all(listas.map((lista) => this.guardado(`cadastro/${orgId}/${org}/${lista}`, 2 * 60_000, () => this.cliente.listar<CadastroDeere>(orgId, `/organizations/${org}/${lista}`)).catch(() => [] as CadastroDeere[])));
      return [...new Set(lidas.flat().filter((i) => i.archived !== true).map((i) => i.name?.trim() ?? '').filter(Boolean))].sort((a, b) => a.localeCompare(b, 'pt-BR'));
    };
    const [variedades, defensivos, fertilizantes] = await Promise.all([nomes('varieties'), nomes('chemicals', 'tankMixes'), nomes('fertilizers', 'dryBlends')]);
    return { variedades, defensivos, fertilizantes };
  }

  /**
   * As culturas do cadastro da John Deere (Crop Types API, escopo `ag1`): a lista geral (`GET /cropTypes`, 216 em
   * 12/2026) com o nome em português (`Accept-Language`) e, marcadas como ativas, as da organização da fazenda
   * (`GET /organizations/{org}/cropTypes`). O `nome` (ex.: `CORN_WET`) é o que vai no plano. Guardada por um dia; as
   * ativas, por 10 min. Sem a API liberada para o aplicativo a John Deere responde 403: devolve nulo (por 5 min, para
   * não insistir) e quem chama usa a lista padrão. Só leitura.
   */
  async culturas(orgId: string): Promise<CulturaExterna[] | null> {
    type Tipo = { name?: string; translatedName?: string };
    const idioma = { 'Accept-Language': 'pt-BR' };
    let todas: Tipo[];
    try {
      todas = await this.guardado(`culturas/${orgId}`, 24 * 60 * 60_000, () => this.cliente.listar<Tipo>(orgId, '/cropTypes?itemLimit=100', undefined, idioma));
    } catch (erro) {
      const agora = Date.now();
      if ((this.culturasFalharam.get(orgId) ?? 0) < agora - 5 * 60_000) {
        this.culturasFalharam.set(orgId, agora);
        this.config.registrar?.(`culturas (Crop Types): a lista não abriu (${erro instanceof DeereErro ? `HTTP ${erro.status} ${erro.detalhe ?? ''}`.trim() : erro instanceof Error ? erro.name : 'erro'}); o plano usa a lista padrão do Talhio`);
      }
      return null;
    }
    const org = encodeURIComponent(await this.config.obterOrganizacao(orgId));
    const ativas = await this.guardado(`culturas-ativas/${orgId}/${org}`, 10 * 60_000, () => this.cliente.listar<Tipo>(orgId, `/organizations/${org}/cropTypes?itemLimit=100`, undefined, idioma)).catch(() => [] as Tipo[]);
    const emUso = new Set(ativas.map((c) => c.name).filter(Boolean));
    const vistas = new Set<string>();
    const lista: CulturaExterna[] = [];
    for (const c of todas) {
      const nome = c.name?.trim();
      if (!nome || vistas.has(nome)) continue;
      vistas.add(nome);
      // Sem tradução, o nome técnico vira texto legível: "CORN_WET" -> "Corn wet".
      const legivel = nome.replace(/_/g, ' ').toLowerCase().replace(/^./, (l) => l.toUpperCase());
      lista.push({ nome, rotulo: c.translatedName?.trim() || legivel, ativa: emUso.has(nome) });
    }
    return lista.sort((a, b) => Number(b.ativa) - Number(a.ativa) || a.rotulo.localeCompare(b.rotulo, 'pt-BR'));
  }
  /** Quando a lista de culturas falhou pela última vez, por fazenda (para o log não repetir a cada pedido). */
  private readonly culturasFalharam = new Map<string, number>();

  /**
   * Cria o plano no Work Planner do Operations Center (Work Plans API, `POST /organizations/{org}/workPlans`, escopo
   * `work2`). De lá a fazenda o transfere ao monitor Geração 4 ou G5, e o operador confirma ao chegar no talhão.
   * Vai o talhão, o tipo de operação, o ano, as máquinas, a linha de guia (se houver UMA com o mesmo nome no talhão) e
   * as instruções por extenso. Como dado do plano vão: a cultura (plantio e colheita, só soja e milho por enquanto);
   * no plantio, a variedade e a taxa de sementes; na pulverização e na adubação, o produto e a dose; e o operador de
   * cada máquina. Variedade, produto e operador são procurados pelo NOME no cadastro da fazenda na John Deere
   * (`noCadastro`: só entra o que tem um par único lá; nada é criado). Variedade sem par: a taxa vai com a variedade
   * em "escolher depois" (`EMBED_ALL`). O que não tem par segue por extenso e o aviso diz qual foi.
   * `chave` é o `erid` (GUID): repetir devolve 409 e conta como já enviado.
   * Recusa em etapas, para o plano chegar o mais completo possível: 400 com esses dados tenta sem eles (mantendo
   * a cultura, as máquinas e a linha); recusado de novo (ou 403: licença de transferência, id que ela não aceita),
   * tenta só com talhão, operação e cultura. A cultura nunca sai: plantio sem ela é sempre recusado. O aviso diz o
   * que ficou de fora e o motivo de cada recusa vai para o log.
   */
  async enviarPlano(orgId: string, plano: PlanoExterno, chave: string): Promise<PlanoEnviado> {
    const org = encodeURIComponent(await this.organizacaoDoTalhao(orgId, plano.talhaoId));
    const base = this.config.baseUrl.replace(/\/$/, '');
    const campo = `${base}/organizations/${org}/fields/${encodeURIComponent(plano.talhaoId)}`;
    const tipo = { representationDomainId: 'dtOperationClass', instanceDomainId: TIPO_DE_TRABALHO[plano.operacao] };

    await this.listarMaquinas(orgId).catch(() => undefined);
    const raizDosEquipamentos = (this.config.equipamentosUrl ?? 'https://equipmentapi.deere.com/isg').replace(/\/$/, '');
    const maquinas = plano.maquinaIds.flatMap((id) => {
      const equipamento = this.equipamentoDe.get(`${orgId}/${id}`);
      return equipamento ? [`${raizDosEquipamentos}/equipment/${encodeURIComponent(equipamento)}`] : [];
    });

    // A linha de guia do plano: a que já existe no talhão de lá com o mesmo nome ou, se o plano traz os pontos e ela
    // ainda não está lá, criada agora (linha feita quando o talhão só existia no Talhio nunca tinha sido enviada).
    let linha: string | null = null;
    let semLinha: string | null = null;
    const nomeDaLinha = (plano.linha?.nome ?? plano.linhaNome)?.trim();
    if (nomeDaLinha) {
      const caminhoDasLinhas = `/organizations/${org}/fields/${encodeURIComponent(plano.talhaoId)}/guidanceLines`;
      const ler = () => this.cliente.listar<LinhaDeere>(orgId, caminhoDasLinhas).catch(() => [] as LinhaDeere[]);
      const comONome = (lista: LinhaDeere[]) => lista.filter((l) => l.archived !== true && l.id !== undefined && l.name?.trim() === nomeDaLinha);
      let iguais = comONome(await ler());
      let id: string | null = null;
      if (iguais.length === 0 && plano.linha) {
        try {
          id = await this.cliente.criar(orgId, caminhoDasLinhas, linhaParaEnviar(nomeDaLinha, plano.linha.a, plano.linha.b));
          this.linhasMudaram(orgId);
          this.config.registrar?.(`plano ${chave}, talhão ${plano.talhaoId}: linha AB "${nomeDaLinha}" criada na John Deere${id ? ` (${id})` : ''}`);
          if (!id) iguais = comONome(await ler());
        } catch (erro) {
          this.config.registrar?.(`plano ${chave}, talhão ${plano.talhaoId}: linha AB "${nomeDaLinha}" RECUSADA pela John Deere (${erro instanceof DeereErro ? `HTTP ${erro.status} ${erro.detalhe ?? ''}`.trim() : erro instanceof Error ? erro.message : 'erro'})`);
          semLinha = `A John Deere não aceitou criar a linha AB "${nomeDaLinha}" neste talhão, então o plano foi sem ela.`;
        }
      }
      if (!id && iguais.length > 0) {
        // Nome repetido lá: com os pontos, a que começa mais perto do ponto A; sem eles, a última da lista.
        const alvo = plano.linha?.a;
        const distancia = (l: LinhaDeere) => (alvo && l.aPoint?.lat !== undefined && l.aPoint?.lon !== undefined ? Math.hypot(Number(l.aPoint.lon) - alvo[0], Number(l.aPoint.lat) - alvo[1]) : Number.POSITIVE_INFINITY);
        const escolhida = alvo ? [...iguais].sort((x, y) => distancia(x) - distancia(y))[0]! : iguais.at(-1)!;
        id = String(escolhida.id);
      }
      if (id) linha = `${campo}/guidanceLines/${encodeURIComponent(id)}`;
      else semLinha ??= `O talhão não tem na John Deere uma linha AB chamada "${nomeDaLinha}", então o plano foi sem linha.`;
    }

    // Nomes escritos no plano que não acharam par no cadastro da fazenda (ficam só por extenso) e listas que não abriram.
    const semPar: string[] = [];
    let cadastroFalhou = false;
    const procurar = async (lista: string, nome: string) => {
      const achado = await this.noCadastro(orgId, org, lista, nome);
      cadastroFalhou ||= achado.falhou;
      return achado.uri;
    };

    // A cultura escolhida da lista da John Deere vai pelo nome técnico de lá; sem ele (app antigo, lista padrão), a tabela do Talhio.
    const cultura = plano.operacao === 'plantio' || plano.operacao === 'colheita' ? plano.culturaDeere?.trim() || CULTURA_NA_DEERE[plano.cultura.trim().toLowerCase()] : undefined;
    const insumos: unknown[] = [];
    /** O que a primeira tentativa leva como dado, em palavras, para dizer o que ficou de fora se a John Deere recusar. */
    const levados: string[] = cultura ? ['cultura'] : [];
    if (plano.operacao === 'plantio') {
      const taxa = plano.sementesPorHa && plano.sementesPorHa > 0 ? { operationPrescription: { fixedRate: { valueAsDouble: plano.sementesPorHa, unit: 'seeds1ha-1', vrDomainId: 'vrSeedRateSeedsTarget' } } } : null;
      const variedade = plano.variedade.trim() ? await procurar('varieties', plano.variedade) : null;
      if (plano.variedade.trim() && !variedade) semPar.push(`variedade "${plano.variedade.trim()}"`);
      // Variedade do cadastro vai pelo endereço dela; sem ela, a taxa vai com a variedade em "escolher depois".
      if (variedade) insumos.push({ operationProduct: { inputUri: variedade, inputType: 'VARIETY', varietySelectionMode: 'USER_DEFINED' }, ...(taxa ?? {}) });
      else if (taxa) insumos.push({ operationProduct: { inputUri: null, inputType: 'VARIETY', varietySelectionMode: 'EMBED_ALL' }, ...taxa });
      if (variedade) levados.push('variedade');
      if (taxa) levados.push('taxa de sementes');
    }
    // Preparo do solo: não leva cultura nem produto; a profundidade, se informada, vai como dado (como no exemplo da documentação).
    if (plano.operacao === 'preparo' && plano.profundidadeCm && plano.profundidadeCm > 0) {
      insumos.push({ operationPrescription: { fixedRate: { valueAsDouble: plano.profundidadeCm, unit: 'cm', vrDomainId: 'vrTillageDepthTarget' } } });
      levados.push('profundidade');
    }
    const produto = plano.operacao === 'pulverizacao' || plano.operacao === 'adubacao' ? PRODUTO_DA_OPERACAO[plano.operacao] : null;
    if (produto && plano.produto?.trim()) {
      let achado: { uri: string; tipo: string } | null = null;
      for (const [lista, tipoDoInsumo] of produto.listas) {
        const uri = await procurar(lista, plano.produto);
        if (uri) {
          achado = { uri, tipo: tipoDoInsumo };
          break;
        }
      }
      if (achado) {
        insumos.push({
          operationProduct: { inputUri: achado.uri, inputType: achado.tipo, varietySelectionMode: 'NONE' },
          ...(plano.doseProduto && plano.doseProduto > 0 ? { operationPrescription: { fixedRate: { valueAsDouble: plano.doseProduto, unit: produto.unidade, vrDomainId: produto.dominio } } } : {}),
        });
        levados.push(plano.doseProduto && plano.doseProduto > 0 ? 'produto e dose' : 'produto');
      } else semPar.push(`produto "${plano.produto.trim()}"`);
    }
    if (cultura) insumos.push({ operationProduct: { inputUri: `${base}/cropTypes/${encodeURIComponent(cultura)}`, inputType: 'CROP', varietySelectionMode: 'NONE' } });

    // Operador de cada máquina, pelo nome que está na escala: só entra o que existe no cadastro de operadores.
    const operadorDe = new Map<string, string>();
    for (const id of plano.maquinaIds) {
      const nome = plano.operadores?.[id]?.trim();
      const equipamento = this.equipamentoDe.get(`${orgId}/${id}`);
      if (!nome || !equipamento) continue;
      const uri = await procurar('operators', nome);
      if (uri) operadorDe.set(`${raizDosEquipamentos}/equipment/${encodeURIComponent(equipamento)}`, uri);
      else if (!semPar.includes(`operador "${nome}"`)) semPar.push(`operador "${nome}"`);
    }
    const temOperador = operadorDe.size > 0;
    if (temOperador) levados.push('operador');
    // Implemento de cada máquina: só vai o que existe no cadastro de equipamentos da John Deere (tem id de lá).
    // O nome do campo no `workPlanAssignments` sai de CAMPOS_DO_IMPLEMENTO; se a John Deere recusar, a tentativa seguinte
    // vai sem ele e o motivo (que traz o nome certo do campo) fica no log.
    const implementoDe = new Map<string, string[]>();
    const semImplemento: string[] = [];
    for (const id of plano.maquinaIds) {
      const implemento = plano.implementos?.[id];
      const equipamento = this.equipamentoDe.get(`${orgId}/${id}`);
      if (!implemento || !equipamento) continue;
      if (implemento.id) implementoDe.set(`${raizDosEquipamentos}/equipment/${encodeURIComponent(equipamento)}`, [`${raizDosEquipamentos}/equipment/${encodeURIComponent(implemento.id)}`]);
      else semImplemento.push(`"${implemento.nome}"`);
    }
    const temImplementos = implementoDe.size > 0;
    if (temImplementos) levados.push('implemento');
    const avisoImplemento = semImplemento.length > 0 ? `Não está na John Deere (e não foi possível criar): implemento ${semImplemento.join(', ')}. O operador escolhe no monitor.` : null;
    const semCadastro = cadastroFalhou
      ? 'Não foi possível ler o cadastro de produtos e operadores da John Deere: variedade, produto e operador foram só por extenso nas instruções.'
      : semPar.length > 0
        ? `Sem par no cadastro da John Deere desta fazenda (não existe lá ou o nome se repete): ${semPar.join(', ')}. ${semPar.length > 1 ? 'Foram' : 'Foi'} só por extenso nas instruções.`
        : null;

    // A cultura fica em TODA tentativa: plantio sem exatamente uma cultura é recusado ("Crop inputs should be 1").
    const soCultura = cultura ? [insumos[insumos.length - 1]] : [];
    const corpo = (comInsumos: boolean, comMaquinas: boolean, comLinha: boolean, campoDoImplemento: string | null = null) => ({
      erid: chave,
      location: { fieldUri: campo },
      workType: tipo,
      year: plano.ano ?? new Date().getFullYear(),
      operations: [{ operationType: tipo, operationInputs: comInsumos ? insumos : soCultura }],
      workPlanAssignments: comMaquinas ? maquinas.map((uri) => ({ equipmentMachineUri: uri, ...(comInsumos && operadorDe.has(uri) ? { operatorUri: operadorDe.get(uri) } : {}), ...(campoDoImplemento && implementoDe.has(uri) ? { [campoDoImplemento]: implementoDe.get(uri) } : {}) })) : [],
      ...(comLinha && linha
        ? { guidanceSettings: { preferenceSettings: { includeLatestFieldOperation: 'NONE', preferenceMode: 'USER_SELECTED', entityType: 'GUIDANCE_LINE', entityUri: linha }, includeGuidance: [{ entityType: 'GUIDANCE_LINE', entityUri: linha }] } }
        : {}),
      workOrder: (plano.ordemDeServico ?? '').slice(0, 255),
      instructions: (plano.instrucoes ?? '').slice(0, 255),
    });
    // "Dados" = o que a primeira tentativa leva a mais que a segunda: variedade, produto, taxa e operador (a cultura fica).
    const temInsumos = insumos.length > soCultura.length || temOperador;
    const temMaquinas = maquinas.length > 0;
    const temLinha = linha !== null;
    const semMaquina = plano.maquinaIds.length > maquinas.length ? 'Uma das máquinas não foi encontrada no cadastro de equipamentos da John Deere e ficou fora do plano.' : null;
    const tirados = levados.filter((dado) => dado !== 'cultura');
    const semInsumos = `A John Deere não aceitou como dado do plano: ${tirados.join(', ')}. Ficou tudo por extenso nas instruções.`;
    const recusou = (oQue: string) => `A John Deere não aceitou ${oQue} neste plano: complete no Work Planner do Operations Center.`;
    const juntar = (...avisos: (string | null)[]) => avisos.filter(Boolean).join(' ') || null;
    const fixos = [semCadastro, semMaquina, semLinha, avisoImplemento];
    const semImplementos = 'A John Deere não aceitou o implemento como dado do plano: o operador escolhe no monitor.';

    // Do mais completo ao mais simples. Cada tentativa só existe se tira alguma coisa da anterior. Máquina e linha de
    // guia saem uma de cada vez: a recusa de uma não tira a outra do plano, e o log mostra qual das duas não passou.
    const tentativas: { comInsumos: boolean; comMaquinas: boolean; comLinha: boolean; campoDoImplemento: string | null; aviso: string | null }[] = [
      ...(temMaquinas && temImplementos
        ? CAMPOS_DO_IMPLEMENTO.map((campo) => ({ comInsumos: true, comMaquinas: true, comLinha: temLinha, campoDoImplemento: campo as string | null, aviso: juntar(...fixos) }))
        : [{ comInsumos: true, comMaquinas: temMaquinas, comLinha: temLinha, campoDoImplemento: null, aviso: juntar(...fixos) }]),
      // Recusa do implemento sozinha não derruba variedade, produto, taxa e operador.
      ...(temMaquinas && temImplementos ? [{ comInsumos: true, comMaquinas: true, comLinha: temLinha, campoDoImplemento: null, aviso: juntar(semImplementos, ...fixos) }] : []),
      ...(temInsumos ? [{ comInsumos: false, comMaquinas: temMaquinas, comLinha: temLinha, campoDoImplemento: null, aviso: juntar(semInsumos, temImplementos ? semImplementos : null, ...fixos) }] : []),
      ...(temMaquinas && temLinha
        ? [
            { comInsumos: false, comMaquinas: true, comLinha: false, campoDoImplemento: null, aviso: juntar(temInsumos ? semInsumos : null, ...fixos, recusou('a linha de guia')) },
            { comInsumos: false, comMaquinas: false, comLinha: true, campoDoImplemento: null, aviso: juntar(temInsumos ? semInsumos : null, ...fixos, recusou('a máquina')) },
          ]
        : []),
      ...(temMaquinas || temLinha
        ? [{ comInsumos: false, comMaquinas: false, comLinha: false, campoDoImplemento: null, aviso: juntar(temInsumos ? semInsumos : null, ...fixos, `${recusou([temMaquinas ? 'a máquina' : null, temLinha ? 'a linha de guia' : null].filter(Boolean).join(' e '))} Ele foi criado só com o talhão e a operação.`) }]
        : []),
    ];
    for (const [i, tentativa] of tentativas.entries()) {
      const resultado = { id: chave, comMaquinas: tentativa.comMaquinas, comLinha: tentativa.comLinha, comInsumos: tentativa.comInsumos && (insumos.length > 0 || temOperador), aviso: tentativa.aviso };
      const enviado = corpo(tentativa.comInsumos, tentativa.comMaquinas, tentativa.comLinha, tentativa.campoDoImplemento);
      const levava = [tentativa.comInsumos ? levados.join(', ') : cultura ? 'cultura' : null, tentativa.comMaquinas ? 'a máquina' : null, tentativa.campoDoImplemento ? `o implemento (${tentativa.campoDoImplemento})` : null, tentativa.comLinha ? 'a linha de guia' : null].filter(Boolean).join(' + ') || 'só talhão e operação';
      const etapa = `plano ${chave}, talhão ${plano.talhaoId}: tentativa ${i + 1} de ${tentativas.length} (${levava})`;
      try {
        await this.cliente.criar(orgId, `/organizations/${org}/workPlans`, enviado);
        this.config.registrar?.(`${etapa} ACEITA pela John Deere`);
        return resultado;
      } catch (erro) {
        // O mesmo erid já está na organização: o plano foi criado num envio anterior (não sabemos com o quê).
        if (erro instanceof DeereErro && erro.status === 409) return { ...resultado, aviso: i === 0 ? null : resultado.aviso };
        const ultima = i === tentativas.length - 1;
        // O motivo de CADA recusa fica no log (o da última sobe com o erro): é o que diz qual dado a John Deere não aceitou.
        if (erro instanceof DeereErro) {
          // Sem instruções nem ordem de serviço (texto da fazenda): só o que a John Deere valida.
          const dados = JSON.stringify({ workType: enviado.workType.instanceDomainId, year: enviado.year, operationInputs: enviado.operations[0]!.operationInputs, workPlanAssignments: enviado.workPlanAssignments, guidanceSettings: 'guidanceSettings' in enviado }).slice(0, 900);
          this.config.registrar?.(`${etapa} RECUSADA, HTTP ${erro.status} ${erro.detalhe ?? '(sem motivo no corpo)'} | enviado: ${dados}`);
        }
        if (ultima || !(erro instanceof DeereErro) || (erro.status !== 400 && erro.status !== 403)) throw erro;
        // 403 é permissão ou licença de transferência da máquina: tirar variedade e taxa não resolve, vai direto ao mais simples.
        if (erro.status === 403 && temInsumos && (temMaquinas || temLinha) && i === 0) for (let k = tentativas.length - 1; k > 0; k--) if (tentativas[k]!.comMaquinas === temMaquinas && tentativas[k]!.comLinha === temLinha) tentativas.splice(k, 1);
      }
    }
    throw new Error('envio do plano sem tentativa');
  }

  /**
   * Apaga do Work Planner um plano que o Talhio criou (`DELETE /organizations/{org}/workPlans/{erid}`). Quem chama só
   * passa o `erid` de plano enviado pelo próprio Talhio e ainda não executado. Plano que já não está lá não é erro.
   */
  async apagarPlano(orgId: string, talhaoId: string, planoId: string): Promise<void> {
    const org = encodeURIComponent(await this.organizacaoDoTalhao(orgId, talhaoId));
    try {
      await this.cliente.apagar(orgId, `/organizations/${org}/workPlans/${encodeURIComponent(planoId)}`);
    } catch (erro) {
      if (!(erro instanceof DeereErro && erro.status === 404)) throw erro;
    }
  }

  /** Situação do plano no Work Planner. Nulo = a John Deere não o encontrou (foi apagado lá). */
  async situacaoDoPlano(orgId: string, talhaoId: string, planoId: string): Promise<SituacaoDoPlano | null> {
    const org = encodeURIComponent(await this.organizacaoDoTalhao(orgId, talhaoId));
    try {
      const plano = await this.cliente.obter<{ workStatus?: string }>(orgId, `/organizations/${org}/workPlans/${encodeURIComponent(planoId)}`);
      return plano.workStatus === 'IN_PROGRESS' || plano.workStatus === 'COMPLETED' ? plano.workStatus : 'PLANNED';
    } catch (erro) {
      if (erro instanceof DeereErro && erro.status === 404) return null;
      throw erro;
    }
  }

  // --- Sincronização: export ponto a ponto das operações recentes ---

  /** Raiz do export: a mesma da API, trocando /platform por /isg. */
  private get baseExport(): string {
    return this.config.baseUrl.replace(/\/platform\/?$/, '/isg');
  }

  private readonly pedidosEmAberto = new Map<string, string>();

  /**
   * Pede (ou confere) o export de cada operação dos últimos `diasAtras` dias que ainda não foi lida ou mudou,
   * lê o shapefile e guarda os totais por máquina e dia. Roda em segundo plano; o app só lê o que está guardado.
   * O export é assíncrono: o que não terminar fica para a próxima rodada.
   */
  async sincronizar(orgId: string, diasAtras = 14): Promise<ResultadoSincronizacao> {
    const armazem = this.config.armazem;
    const r: ResultadoSincronizacao = { lidas: 0, esperando: 0, falhas: 0 };
    if (!armazem) return r;
    const lidas = await armazem.versoes(orgId);
    const corte = Date.now() - diasAtras * 86_400_000;
    // Todos os talhões da Deere, inclusive os sem contorno: o trabalho feito neles também conta.
    const talhoes = await this.camposDaDeere(orgId);
    // A lista de operações de cada talhão vale `OPERACOES_VALEM_MS`; o aviso da John Deere de operação nova ou
    // alterada (`operacoesMudaram`) a vence antes. Reler todas a cada rodada eram 143 consultas a cada 2 min por fazenda.
    const todas = (await emLotes(talhoes, (t) => this.operacoesDoTalhao(orgId, t.id))).flat();
    const recentes = todas.filter((op) => Date.parse(op.endDate ?? op.startDate ?? '') >= corte);
    const pendentes = recentes.filter((op) => lidas.get(op.id) !== versaoDe(op));
    const maisNova = todas.map((op) => Date.parse(op.endDate ?? op.startDate ?? '')).filter(Number.isFinite).sort((a, b) => b - a)[0];
    this.config.registrar?.(
      `operações de campo: ${talhoes.length} talhão(ões) consultados, ${todas.length} operação(ões) no total, ${recentes.length} nos últimos ${diasAtras} dias, ${pendentes.length} para ler; a mais recente é de ${maisNova ? new Date(maisNova).toISOString() : 'nenhuma'}`,
    );
    for (const op of pendentes) {
      try {
        const dias = await this.exportar(orgId, op);
        if (!dias) {
          r.esperando++;
          continue;
        }
        await armazem.guardar(orgId, op.id, versaoDe(op), dias);
        r.lidas++;
      } catch {
        r.falhas++;
      }
    }
    return r;
  }

  /** Um passo do export da operação: pede, confere e, se pronto, baixa e lê. Nulo = ainda não terminou. */
  private async exportar(orgId: string, op: OperacaoDeere): Promise<DiaDeMaquina[] | null> {
    const base = `${this.baseExport}/operations/${encodeURIComponent(op.id)}/operationsExportRequests`;
    const chave = `${orgId}/${op.id}/${versaoDe(op)}`;
    let pedido = this.pedidosEmAberto.get(chave);
    if (!pedido) {
      const novo = await this.cliente.criar(
        orgId,
        `/operations/${encodeURIComponent(op.id)}/operationsExportRequests`,
        { exportSettings: { format: 'SHAPEFILE', shapeType: 'Point', resolution: 'OneHertz' } },
        { base: this.baseExport, cabecalhos: { 'Content-Type': 'application/json', 'Accept-UOM-System': 'METRIC' } },
      );
      if (!novo) throw new Error('A John Deere não devolveu o id do pedido de export.');
      pedido = novo;
      this.pedidosEmAberto.set(chave, pedido);
    }
    const estado = await this.cliente.obter<{ requestStatus?: string; files?: { presignedUri?: string }[] }>(orgId, `${base}/${encodeURIComponent(pedido)}`);
    const situacao = (estado.requestStatus ?? '').toUpperCase();
    if (situacao === 'FAILURE' || situacao === 'FAILED') {
      this.pedidosEmAberto.delete(chave);
      throw new Error('O export da John Deere falhou.');
    }
    if (situacao !== 'SUCCESSFUL') return null;
    this.pedidosEmAberto.delete(chave);

    const unica = op.fieldOperationMachines?.length === 1 ? String(op.fieldOperationMachines[0]!.machineId) : null;
    const somados = new Map<string, DiaDeMaquina>();
    for (const arquivo of estado.files ?? []) {
      if (!arquivo.presignedUri) continue;
      const zip = await this.cliente.baixar(arquivo.presignedUri);
      // Até conferirmos as colunas com um export real: o log traz o que cada uma contém (combustível incluído).
      this.config.registrar?.(`export da operação ${op.id}: ${resumoDoExport(zip)}`);
      for (const d of lerExportacao(zip, unica)) {
        // O arquivo pode trazer o id que a operação usa; fica o id da nossa lista de máquinas.
        d.maquinaId = this.apelidosDeMaquina.get(`${orgId}/${d.maquinaId}`) ?? d.maquinaId;
        const k = `${d.maquinaId}|${d.dia}`;
        const a = somados.get(k);
        if (!a) somados.set(k, { ...d });
        else {
          a.horas += d.horas;
          a.areaHa += d.areaHa;
          a.combustivelL += d.combustivelL;
          a.paradoMin += d.paradoMin;
        }
      }
    }
    // A área ponto a ponto soma sobreposição: ajusta ao total oficial da operação, mantendo a divisão entre dias.
    const oficial = await this.areaDaOperacao(orgId, op);
    const bruta = [...somados.values()].reduce((t, d) => t + d.areaHa, 0);
    for (const d of somados.values()) {
      if (oficial > 0 && bruta > 0) d.areaHa = (d.areaHa / bruta) * oficial;
      d.areaHa = Math.round(d.areaHa * 100) / 100;
    }
    return [...somados.values()];
  }

  // --- Operações de campo, com cache curto para não estourar o limite de chamadas da Deere ---

  private readonly cacheOperacoes = new Map<string, { lidoEm: number; dados: Promise<OperacaoDeere[]>; pronto?: boolean }>();
  private readonly cacheAreas = new Map<string, Promise<number>>();
  private readonly releituras = new FilaMansa(RELEITURAS_SIMULTANEAS);

  /** Última lista boa de cada talhão: enquanto a nova é buscada, quem pede recebe esta, sem esperar a Deere. */
  private readonly ultimasOperacoes = new Map<string, OperacaoDeere[]>();

  /**
   * A John Deere avisou de operação de campo nova ou alterada: as listas guardadas da fazenda vencem agora (a próxima
   * leitura de cada talhão vai à John Deere; quem pede nesse meio-tempo recebe a lista anterior, sem esperar).
   */
  operacoesMudaram(orgId: string, talhaoIds?: string[]): void {
    // O aviso disse quais talhões: só esses. Não disse: os talhões ATIVOS (com operação recente ou máquina trabalhando
    // em cima), que é onde uma operação muda; os outros ficam para a releitura de segurança (`OPERACOES_PARADAS_VALEM_MS`).
    if (talhaoIds) {
      for (const id of talhaoIds) {
        const guardado = this.cacheOperacoes.get(`${orgId}/${id}`);
        if (guardado) guardado.lidoEm = 0;
      }
      return;
    }
    for (const [chave, guardado] of this.cacheOperacoes) if (chave.startsWith(`${orgId}/`) && this.talhaoAtivo(orgId, chave.slice(orgId.length + 1))) guardado.lidoEm = 0;
  }

  /** Caixa de cada talhão ([menor lng, menor lat, maior lng, maior lat]), por lista de talhões (feita uma vez por lista). */
  private readonly caixasDosTalhoes = new WeakMap<TalhaoExterno[], Map<string, [number, number, number, number]>>();

  /**
   * O talhão está em uso? Tem operação que terminou (ou começou) nas últimas 36 h, ou há uma máquina com rastro
   * recente (menos de 30 min) dentro da caixa dele. É nesses que uma operação de campo nasce ou muda.
   */
  private talhaoAtivo(orgId: string, talhaoId: string): boolean {
    const chave = `${orgId}/${talhaoId}`;
    const agora = Date.now();
    const recente = (this.ultimasOperacoes.get(chave) ?? []).some((op) => agora - Date.parse(op.endDate ?? op.startDate ?? '') < OPERACAO_RECENTE_MS);
    if (recente) return true;
    const talhoes = this.ultimos.get(`talhoes/${orgId}`) as TalhaoExterno[] | undefined;
    if (!talhoes) return false;
    let caixas = this.caixasDosTalhoes.get(talhoes);
    if (!caixas) {
      caixas = new Map();
      for (const t of talhoes) {
        let [minLng, minLat, maxLng, maxLat] = [Infinity, Infinity, -Infinity, -Infinity];
        for (const [lng, lat] of t.contorno) {
          if (lng < minLng) minLng = lng;
          if (lng > maxLng) maxLng = lng;
          if (lat < minLat) minLat = lat;
          if (lat > maxLat) maxLat = lat;
        }
        caixas.set(t.id, [minLng, minLat, maxLng, maxLat]);
      }
      this.caixasDosTalhoes.set(talhoes, caixas);
    }
    const caixa = caixas.get(talhaoId);
    if (!caixa) return false;
    const prefixo = `${orgId}/`;
    for (const [maquina, servico] of this.ultimoServico) {
      if (!maquina.startsWith(prefixo) || servico <= 0 || agora - servico > SEM_SINAL_MS) continue;
      const ponto = this.ultimosRastros.get(maquina);
      const lng = Number(ponto?.point?.lon ?? ponto?.lon);
      const lat = Number(ponto?.point?.lat ?? ponto?.lat);
      if (lng >= caixa[0] && lng <= caixa[2] && lat >= caixa[1] && lat <= caixa[3]) return true;
    }
    return false;
  }

  /** Por quanto tempo vale a lista de operações deste talhão, pelo que se sabe AGORA (cada talhão com o seu desvio, de 80% a 120%). */
  private prazoDasOperacoes(orgId: string, talhaoId: string): number {
    return (this.talhaoAtivo(orgId, talhaoId) ? OPERACOES_ATIVAS_VALEM_MS : OPERACOES_PARADAS_VALEM_MS) * (0.8 + 0.4 * fracaoDe(`${orgId}/${talhaoId}`));
  }

  private operacoesDoTalhao(orgId: string, talhaoId: string): Promise<OperacaoDeere[]> {
    if (this.ehImportado(orgId, talhaoId)) return Promise.resolve([]); // talhão do arquivo: a Deere não o conhece
    const chave = `${orgId}/${talhaoId}`;
    const guardado = this.cacheOperacoes.get(chave);
    const antiga = this.ultimasOperacoes.get(chave);
    // Leitura em curso e já há uma lista: entrega a que há (como em `guardado`).
    if (guardado && guardado.lidoEm + this.prazoDasOperacoes(orgId, talhaoId) > Date.now()) return guardado.pronto || !antiga ? guardado.dados : Promise.resolve(antiga);
    // O prazo é decidido na hora de olhar (`prazoDasOperacoes`): 12 min no talhão em uso, 2 h e meia nos outros (eram
    // 12 min em todos: mil consultas por hora numa fazenda de 143 talhões, quase todas de talhão onde nada acontece).
    // Fora do prazo, quem manda reler é o aviso da John Deere (`operacoesMudaram`). Cada talhão vence num momento
    // próprio, e a releitura por trás (já há lista para entregar) entra na fila mansa.
    const entrada: { lidoEm: number; dados: Promise<OperacaoDeere[]>; pronto?: boolean } = { lidoEm: Date.now(), dados: Promise.resolve([]) };
    const ler = () => this.organizacaoDoTalhao(orgId, talhaoId).then((org) => this.cliente.listar<OperacaoDeere>(orgId, `/organizations/${encodeURIComponent(org)}/fields/${encodeURIComponent(talhaoId)}/fieldOperations`));
    const dados = (antiga ? this.releituras.entrar(ler) : ler())
      .catch((e) => {
        if (e instanceof DeereErro && e.status === 404) return [] as OperacaoDeere[]; // talhão sem operações
        this.cacheOperacoes.delete(chave);
        throw e;
      })
      .then((lista) => this.comMaquinasConhecidas(orgId, lista))
      .then((lista) => {
        entrada.pronto = true;
        this.ultimasOperacoes.set(chave, lista);
        this.lembrar(orgId, `o:${talhaoId}`, lista);
        return lista;
      });
    entrada.dados = dados;
    this.cacheOperacoes.set(chave, entrada);
    if (antiga) {
      dados.catch(() => undefined); // a atualização falhar não derruba quem recebeu a lista antiga
      return Promise.resolve(antiga);
    }
    return dados;
  }

  /** Id que a operação usa para a máquina -> id da máquina na nossa lista, quando os dois diferem (casados pelo chassi). */
  private readonly apelidosDeMaquina = new Map<string, string>();

  /**
   * A operação identifica a máquina por `machineId` e pelo chassi (`vin`). Se o `machineId` não é de nenhuma máquina
   * da nossa lista mas o chassi é, troca pelo id da lista: assim área, horas e operador caem na máquina certa.
   */
  private async comMaquinasConhecidas(orgId: string, operacoes: OperacaoDeere[]): Promise<OperacaoDeere[]> {
    const maquinas = await this.listarMaquinas(orgId).catch(() => [] as MaquinaExterna[]);
    const ids = new Set(maquinas.map((m) => m.id));
    const porChassi = new Map(maquinas.flatMap((m) => (m.numeroSerie ? [[m.numeroSerie.trim().toUpperCase(), m.id] as const] : [])));
    for (const op of operacoes) {
      for (const m of op.fieldOperationMachines ?? []) {
        const original = String(m.machineId);
        if (ids.has(original)) continue;
        const conhecida = m.vin ? porChassi.get(m.vin.trim().toUpperCase()) : undefined;
        if (!conhecida) continue;
        if (this.apelidosDeMaquina.get(`${orgId}/${original}`) !== conhecida) {
          this.apelidosDeMaquina.set(`${orgId}/${original}`, conhecida);
          this.lembrar(orgId, 'd:apelidos', this.daFazenda(this.apelidosDeMaquina, orgId));
        }
        m.machineId = conhecida;
      }
    }
    return operacoes;
  }

  /** Operações em que a máquina trabalhou (em todos os talhões). */
  private async operacoesDaMaquina(orgId: string, maquinaId: string): Promise<{ op: OperacaoDeere; talhaoId: string }[]> {
    return (await this.operacoesDaFazenda(orgId)).filter(({ op }) => op.fieldOperationMachines?.some((m) => String(m.machineId) === maquinaId));
  }

  /**
   * As operações de todos os talhões da fazenda, numa lista só. Quem pede enquanto ela é montada recebe a MESMA
   * (uma por fazenda de cada vez): o painel pede isto para cada máquina a cada 2 s, e antes cada pedido percorria os
   * 143 talhões por conta própria. Enquanto a primeira leitura das operações não chegava, esses pedidos se
   * acumulavam aos milhares, cada um segurando a sua lista (no teste de carga com 20 fazendas subindo juntas, 2 GB).
   */
  private operacoesDaFazenda(orgId: string): Promise<{ op: OperacaoDeere; talhaoId: string }[]> {
    const emCurso = this.operacoesDaFazendaEmCurso.get(orgId);
    if (emCurso) return emCurso;
    const lista = this.camposDaDeere(orgId)
      .then((talhoes) => emLotes(talhoes, async (t) => (await this.operacoesDoTalhao(orgId, t.id)).map((op) => ({ op, talhaoId: t.id }))))
      .then((listas) => listas.flat())
      .finally(() => this.operacoesDaFazendaEmCurso.delete(orgId));
    this.operacoesDaFazendaEmCurso.set(orgId, lista);
    return lista;
  }
  private readonly operacoesDaFazendaEmCurso = new Map<string, Promise<{ op: OperacaoDeere; talhaoId: string }[]>>();

  /**
   * Área e horas de cada máquina em cada dia de `de` a `ate` (AAAA-MM-DD, horário de Brasília), pelas operações de
   * campo de todos os talhões. A mesma conta de `estimarDia` (a área da operação repartida pelos dias em que ela
   * correu), mas ESPERA a John Deere: é para o serviço que grava o mês inteiro no banco, não para a tela.
   */
  async areaDasOperacoes(orgId: string, de: string, ate: string): Promise<AreaDoDia[]> {
    const talhoes = await this.camposDaDeere(orgId);
    const operacoes = (await emLotes(talhoes, (t) => this.operacoesDoTalhao(orgId, t.id).catch(() => [] as OperacaoDeere[]))).flat();
    const inicio = inicioDoDia(de);
    const fim = inicioDoDia(ate) + 86_400_000;
    const diaDe = (ms: number) => new Date(ms - 3 * 3_600_000).toISOString().slice(0, 10);
    const noPeriodo = operacoes.filter((op) => {
      const ini = Date.parse(op.startDate ?? '');
      const termino = Date.parse(op.endDate ?? op.startDate ?? '');
      return Number.isFinite(ini) && Number.isFinite(termino) && termino >= inicio && ini < fim && (op.fieldOperationMachines?.length ?? 0) > 0;
    });
    const areas = await emLotes(noPeriodo, (op) => this.areaDaOperacao(orgId, op).catch(() => 0));
    const soma = new Map<string, AreaDoDia>();
    noPeriodo.forEach((op, i) => {
      const area = areas[i] ?? 0;
      const maquinas = [...new Set((op.fieldOperationMachines ?? []).map((m) => (m.machineId === undefined || m.machineId === null ? '' : String(m.machineId))).filter((id) => id))];
      const ini = Math.max(inicio, Date.parse(op.startDate ?? ''));
      const termino = Math.min(fim - 1, Date.parse(op.endDate ?? op.startDate ?? ''));
      for (let dia = diaDe(ini); dia <= diaDe(termino); dia = diaDe(inicioDoDia(dia) + 86_400_000 + 3_600_000)) {
        const fatia = fatiaDoDia(op, dia);
        if (fatia.fracao <= 0) continue;
        for (const maquinaId of maquinas) {
          const chave = `${maquinaId}|${dia}`;
          const atual = soma.get(chave) ?? { maquinaId, dia, areaHa: 0, horas: 0 };
          atual.areaHa += area * fatia.fracao;
          atual.horas += fatia.horas;
          soma.set(chave, atual);
        }
      }
    });
    return [...soma.values()]
      .map((a) => ({ ...a, areaHa: Math.round(a.areaHa * 100) / 100, horas: Math.round(a.horas * 100) / 100 }))
      .filter((a) => a.areaHa > 0 || a.horas > 0)
      .sort((a, b) => a.dia.localeCompare(b.dia) || a.maquinaId.localeCompare(b.maquinaId));
  }

  /** Hectares trabalhados na operação (medição "Result"); 0 se a Deere não informar. Fica guardado: operação encerrada não muda. */
  private areaDaOperacao(orgId: string, op: OperacaoDeere): Promise<number> {
    const guardado = this.cacheAreas.get(op.id);
    if (guardado) return guardado;
    const id = encodeURIComponent(op.id);
    const area = this.cliente
      .listar<unknown>(orgId, `/fieldOperations/${id}/measurementTypes`)
      .then(async (lista) => {
        const nome = medicaoEscolhida(lista);
        if (!nome) return 0;
        return areaDaMedicao(await this.cliente.obter<MedicaoDeOperacaoDeere>(orgId, `/fieldOperations/${id}/measurementTypes/${encodeURIComponent(nome)}`)) ?? 0;
      })
      .catch(() => {
        this.cacheAreas.delete(op.id);
        return 0;
      });
    this.cacheAreas.set(op.id, area);
    return area;
  }

  /**
   * Manejos do caderno de campo lidos das operações de campo (plantio, aplicação, colheita, preparo) que começaram a
   * partir de `desde` (AAAA-MM-DD). Usa as MESMAS listas de operações por talhão que o resto do provedor já lê e guarda
   * (nenhuma lista nova); a única chamada a mais é UMA medição por operação nova ou mudada (`modifiedTime` diferente do
   * que está em `jaLidos`), no máximo `MEDICOES_POR_RODADA` por vez: o que sobra fica para a próxima rodada. Operação
   * cuja medição falhou (fora 404) não volta, para ser tentada de novo. `existentes` são todas as operações do período
   * que a John Deere ainda tem: quem guarda apaga as outras (operação apagada ou juntada lá).
   */
  async manejosDasOperacoes(orgId: string, desde: string, jaLidos: Map<string, string | null>): Promise<{ manejos: ManejoDaOperacao[]; existentes: string[]; medicoesLidas: number; falhas: number; faltam: number }> {
    const inicio = inicioDoDia(desde);
    const doPeriodo = (await this.operacoesDaFazenda(orgId))
      .map(({ op, talhaoId }) => ({ op: op as unknown as OperacaoComProdutosDeere, talhaoId }))
      .filter(({ op }) => {
        const ini = Date.parse(op.startDate ?? '');
        return Number.isFinite(ini) && ini >= inicio && tipoDoManejo(op) !== null;
      });
    const novas = doPeriodo.filter(({ op }) => !jaLidos.has(op.id) || jaLidos.get(op.id) !== (op.modifiedTime ?? null));
    const agora = novas.slice(0, MEDICOES_POR_RODADA);
    let medicoesLidas = 0;
    let falhas = 0;
    const lidos = await emLotes(agora, async ({ op, talhaoId }) => {
      const nome = MEDICAO_DO_MANEJO[tipoDoManejo(op)!];
      let medicao: MedicaoDoManejoDeere | null = null;
      if (nome) {
        try {
          medicoesLidas++;
          // Métrico sempre (a fazenda pode estar em acres); colheita em massa (sacas saem de kg, não de bushels).
          const cabecalhos: Record<string, string> = { 'Accept-UOM-System': 'METRIC', ...(nome.startsWith('Harvest') ? { 'Accept-Yield-Preference': 'MASS' } : {}) };
          medicao = await this.cliente.obter<MedicaoDoManejoDeere>(orgId, `/fieldOperations/${encodeURIComponent(op.id)}/measurementTypes/${nome}`, cabecalhos);
        } catch (erro) {
          if (!(erro instanceof DeereErro && erro.status === 404)) {
            falhas++;
            this.config.registrar?.(`[Deere] manejo da operação ${op.id}: medição ${nome} falhou (${erro instanceof Error ? erro.message : String(erro)}); tenta na próxima rodada`);
            return null;
          }
        }
      }
      return manejoDaOperacao(op, talhaoId, medicao);
    });
    return {
      manejos: lidos.filter((m): m is ManejoDaOperacao => m !== null),
      existentes: doPeriodo.map(({ op }) => op.id),
      medicoesLidas,
      falhas,
      faltam: Math.max(0, novas.length - agora.length),
    };
  }

  private pendente(api: string): Promise<never> {
    return Promise.reject(
      new Error(`DeereProvedor: ${api} ainda não implementada (${this.config.baseUrl}). Use DEERE_PROVEDOR=fake.`),
    );
  }
}
