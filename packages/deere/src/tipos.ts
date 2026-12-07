/**
 * Tipos "externos": o formato que este pacote entrega ao backend.
 * A tradução para os tipos do contrato (@talhio/shared) é feita no backend,
 * em apps/api/src/integracoes/deere.
 */
export interface MaquinaExterna {
  id: string;
  nome: string;
  categoria: 'tractor' | 'sprayer' | 'combine';
  implemento: string | null;
  /** false quando a máquina não tem modem ou assinatura de telemetria. */
  telemetriaAtiva: boolean;
  modelo: string | null;
  numeroSerie: string | null;
  ano: number | null;
}

/** Últimas medições da máquina. No provedor real, vêm das medições do motor (Machine Measurements). */
export interface MedicoesExternas {
  /** Nível do tanque, de 0 a 100. */
  combustivelPct: number | null;
  /** Horas totais do motor. */
  horimetro: number | null;
  /** Tanque marcando cheio há muito tempo de trabalho: leitura não confiável. */
  combustivelSuspeito?: boolean;
}

/** Uso do dia pela máquina (horas por estado e litros gastos). */
export interface UsoDoDiaExterno {
  trabalhandoH: number;
  ociosoH: number;
  transporteH: number;
  combustivelL: number | null;
  /** Hectares cobertos hoje dentro de talhões com contorno, e fora de todos. */
  areaDentroHa: number;
  areaForaHa: number;
}

export interface PosicaoExterna {
  maquinaId: string;
  lat: number;
  lng: number;
  /** ISO 8601 */
  registradaEm: string;
  velocidadeKmH: number;
  motorLigado: boolean;
  /** Desde quando está parada (ISO 8601), se estiver. */
  paradaDesde: string | null;
}

export interface TalhaoExterno {
  id: string;
  nome: string;
  areaHa: number;
  cultura: string | null;
  /** Anel externo: [lng, lat][] */
  contorno: [number, number][];
  /** Veio de arquivo importado (KML, pasta do monitor): só existe no Talhio, não na conta do fornecedor. */
  deArquivo?: boolean;
}

export interface PlanoExterno {
  talhaoId: string;
  maquinaIds: string[];
  operacao: 'plantio' | 'pulverizacao' | 'adubacao' | 'colheita' | 'preparo';
  cultura: string;
  /** Nome técnico da cultura no cadastro do fornecedor, quando foi escolhida da lista de lá; vence o nome escrito. */
  culturaDeere?: string | null;
  variedade: string;
  sementesPorHa?: number;
  /** Nome do defensivo ou fertilizante, como foi escrito no plano, e a dose (L/ha na pulverização, kg/ha na adubação). */
  produto?: string;
  doseProduto?: number;
  /** Preparo do solo: profundidade de trabalho, em cm. */
  profundidadeCm?: number;
  /** Operador de cada máquina (id da máquina -> nome), como está gravado na escala do dia em que o plano começa. */
  operadores?: Record<string, string>;
  /** Ano do plano no Work Planner (o do dia em que começa). Sem ele, o ano de hoje. */
  ano?: number;
  /** Recado ao operador (até 255 caracteres): tudo por extenso (cultura, variedade, taxa, dose, operador), mesmo o que também vai como dado. */
  instrucoes?: string;
  /** Agrupa no Work Planner os planos de vários talhões que são o mesmo trabalho (até 255 caracteres). */
  ordemDeServico?: string;
  /** Nome da linha AB do talhão: se existir uma linha com esse nome no talhão da John Deere, ela vai no plano. */
  linhaNome?: string | null;
  /**
   * A linha AB reta que o plano deve levar, com os pontos ([lng, lat]). Se o talhão da John Deere ainda não tem uma
   * linha com esse nome (linha criada quando o talhão só existia no Talhio, ou a padrão da fazenda), ela é criada lá
   * antes do plano. Com `linha`, `linhaNome` é ignorado.
   */
  linha?: { nome: string; a: [number, number]; b: [number, number] } | null;
  /**
   * O implemento de cada máquina do plano (id da máquina -> implemento). `id` é o do implemento no cadastro de
   * equipamentos do fornecedor; nulo = ele não está lá (não foi possível criar), e vai só pelo nome nas instruções.
   */
  implementos?: Record<string, { id: string | null; nome: string }>;
}

/** O que o Talhio manda para CRIAR um implemento no cadastro de equipamentos do fornecedor. */
export interface NovoImplementoExterno {
  nome: string;
  /** O que o implemento faz (ajuda a escolher o tipo no cadastro de referência do fornecedor). */
  operacao: 'plantio' | 'pulverizacao' | 'adubacao' | 'colheita' | 'preparo';
}

/** Uma cultura do cadastro do fornecedor: nome técnico, nome para mostrar e se está em uso na fazenda. */
export interface CulturaExterna {
  nome: string;
  rotulo: string;
  ativa: boolean;
}

/** Implemento do cadastro de equipamentos do fornecedor (plataforma, plantadeira, grade...). Só o que identifica. */
export interface ImplementoExterno {
  id: string;
  nome: string;
  /** Tipo como o fornecedor escreve (ex.: "Platform", "Planter"). Nulo = não informado. */
  tipo: string | null;
  modelo: string | null;
}

/** Os nomes que o cadastro de insumos do fornecedor tem em uso na fazenda (sem os arquivados), para o plano escolher em vez de digitar. */
export interface InsumosExternos {
  variedades: string[];
  /** Defensivos e caldas (pulverização). */
  defensivos: string[];
  /** Fertilizantes e misturas secas (adubação). */
  fertilizantes: string[];
}

/** Como ficou o plano criado no Work Planner da John Deere. */
export interface PlanoEnviado {
  /** O `erid` do plano na organização (a mesma chave de idempotência do envio). */
  id: string;
  /** As máquinas e a linha de guia entraram no plano? Falso = a John Deere recusou com elas e aceitou sem. */
  comMaquinas: boolean;
  comLinha: boolean;
  /** Cultura, variedade, produto, taxa e operador entraram como dado do plano? Ausente = o fornecedor não manda isso. */
  comInsumos?: boolean;
  /** O que ficou de fora e por quê, em português, para mostrar a quem enviou. Nulo = foi tudo. */
  aviso: string | null;
}

/** Situação de um plano no Work Planner: planejado, em execução na máquina ou concluído. */
export type SituacaoDoPlano = 'PLANNED' | 'IN_PROGRESS' | 'COMPLETED';

/** O que a máquina fez hoje. No provedor real, vem das operações de campo e da escala. */
export interface AtividadeExterna {
  horas: number;
  areaHa: number;
  operador: string | null;
}

/** Totais de uma máquina num dia. No provedor real: operações de campo, horas de operação e trajeto. */
export interface AtividadeDiariaExterna {
  horas: number;
  areaHa: number;
  combustivelL: number;
  /** Verdadeiro quando os litros são ESTIMADOS pela queda do nível do tanque (não é o número do motor). */
  combustivelEstimado?: boolean;
  /** "HH:MM" (horário da fazenda) quando os litros do dia contam só a partir dessa leitura: o que veio antes ficou de fora. */
  combustivelDesde?: string;
  /** Litros que têm as horas de motor da MESMA leitura (ISO 15143-3), e essas horas: o L/h sai só desse par. */
  combustivelComHorasL?: number;
  horasMotorLeitura?: number;
  /** Minutos com o motor ligado e a máquina parada. */
  paradoMin: number;
  /** Da área do dia, quanto foi fora de todos os talhões (quando a área vem do caminho da máquina). */
  areaForaDosTalhoesHa?: number;
}

export interface ResumoFazendaExterno {
  nome: string;
  /** Operação em andamento por talhão. */
  /** A operação em curso no talhão: só as quatro que o mapa e o painel conhecem (preparo do solo é só de plano). */
  operacoesPorTalhao: Record<string, Exclude<PlanoExterno['operacao'], 'preparo'>>;
  /** Quanto da operação já foi feito em cada talhão, de 0 a 100. No provedor real, vem da área trabalhada das operações de campo. */
  percentualPorTalhao: Record<string, number>;
  operacaoAtual: { nome: string; percentual: number } | null;
}

/** Linha de guia (linha AB) como vem de fora. */
export interface LinhaExterna {
  id: string;
  nome: string;
  talhaoId: string | null;
  /** [lng, lat] */
  a: [number, number];
  b: [number, number];
  /** Linha padrão da fazenda, reaproveitável entre talhões. */
  padrao: boolean;
  /** Linha curva: cada passada já vem pronta, ponto a ponto ([lng, lat][]). Ausente na reta AB. */
  passadas?: [number, number][][];
}

export interface ResultadoSincronizacao {
  /** Operações lidas e guardadas agora. */
  lidas: number;
  /** Operações cujo export ainda não terminou (ficam para a próxima rodada). */
  esperando: number;
  /** Operações que falharam. */
  falhas: number;
}
