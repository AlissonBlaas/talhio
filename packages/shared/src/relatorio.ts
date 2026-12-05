import { z } from 'zod';

import { OperacaoDoPlanoSchema } from './planos';
import { OperacaoSchema } from './talhoes';

/**
 * `intervalo` = período livre, do dia `de` ao dia `data` (os dois inclusive), comparado com a mesma quantidade de dias
 * logo antes. App antigo valida com a lista fechada de três, mas só recebe `intervalo` quem pede.
 */
export const PeriodoSchema = z.enum(['dia', 'semana', 'mes', 'intervalo']);
export type Periodo = z.infer<typeof PeriodoSchema>;
/** Maior período livre aceito, em dias (cerca de 6 meses: uma safra do plantio à colheita). */
export const DIAS_MAXIMOS_DO_INTERVALO = 184;

/**
 * No app, o período livre anda junto com os outros como UMA data: "AAAA-MM-DD~AAAA-MM-DD" (de~até). Isto separa as
 * duas pontas; nulo quando o texto é uma data só (ou nada).
 */
export function pontasDoIntervalo(data: string | null | undefined): { de: string; ate: string } | null {
  const partes = /^(\d{4}-\d{2}-\d{2})~(\d{4}-\d{2}-\d{2})$/.exec(data ?? '');
  return partes ? { de: partes[1]!, ate: partes[2]! } : null;
}
/** O que vai no endereço para escolher o dia (ou o período livre): `data=...` e, no período livre, `de=...` também. */
export function consultaDaData(data: string | null | undefined): string[] {
  const pontas = pontasDoIntervalo(data);
  if (pontas) return [`de=${pontas.de}`, `data=${pontas.ate}`];
  return data ? [`data=${data}`] : [];
}

/** Um número do período e o mesmo número no período anterior (o dia antes, os 7 dias antes ou o mês antes). */
const ComparadoSchema = z.object({ valor: z.number(), anterior: z.number() });

/** Dia de referência de um relatório: AAAA-MM-DD. Sem ele, vale hoje. */
export const DiaSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use a data no formato AAAA-MM-DD.');

/** Os campos de um plano em "planejado e realizado", sem a operação. */
const CAMPOS_DO_ANDAMENTO = {
  planoId: z.string(),
  cultura: z.string().nullable(),
  talhoes: z.array(z.string()),
  dataInicio: z.string(),
  planejadaHa: z.number(),
  feitaHa: z.number().nullable(),
  feitoPct: z.number().nullable(),
  faltamHa: z.number().nullable(),
  diasTrabalhados: z.number().int().nonnegative(),
  /** Primeiro e último dia com passada das máquinas do plano nos talhões dele. */
  primeiroDia: z.string().nullable(),
  ultimoDia: z.string().nullable(),
  /** Hectares novos por dia trabalhado, em média. */
  ritmoDiarioHa: z.number().nullable(),
  previsaoDeTermino: z.string().nullable(),
};

export const RelatorioSchema = z.object({
  periodo: PeriodoSchema,
  /** Nome da fazenda, para o cabeçalho do PDF e dos textos. */
  fazendaNome: z.string(),
  /** Quando o relatório foi pedido só para algumas máquinas: quais. Nulo = a fazenda inteira. */
  soMaquinas: z.array(z.object({ maquinaId: z.string(), nome: z.string() })).nullable().default(null),
  /** Primeiro e último dia do período, no formato AAAA-MM-DD (dia: os dois são iguais). */
  inicio: z.string(),
  fim: z.string(),
  /** Primeiro e último dia do período anterior, usado na comparação. */
  anteriorInicio: z.string(),
  anteriorFim: z.string(),
  /** Texto pronto para ler. Os números dele saem dos indicadores abaixo, calculados no servidor. */
  resumo: z.string(),
  /**
   * O que vale olhar primeiro: até três frases escolhidas e escritas pelo servidor, só com números do próprio
   * relatório (marcha lenta, repasse, turno, mudança contra o período anterior, andamento do plano). `tipo` é texto
   * livre de propósito: tipo novo não quebra app antigo. Vazio quando nada passa dos cortes.
   */
  destaques: z.array(z.object({ tipo: z.string(), tom: z.enum(['atencao', 'bom', 'info']).catch('info'), texto: z.string() })).default([]),
  indicadores: z.object({
    areaHa: ComparadoSchema,
    /** Da área trabalhada, quanto foi fora de todos os talhões com contorno (o resto foi dentro). */
    areaForaDosTalhoesHa: z.number().nonnegative().default(0),
    horas: ComparadoSchema,
    /** Litros de combustível por hectare. Nulo quando não houve área trabalhada. */
    consumoLPorHa: z.object({ valor: z.number().nullable(), anterior: z.number().nullable() }),
    /**
     * Litros de combustível por hora de máquina. Existe sempre que há leitura de combustível, mesmo quando a área
     * não cobre o trabalho todo (ela só é medida dentro dos talhões com contorno). Nulo sem leitura de combustível.
     */
    consumoLPorHora: z.object({ valor: z.number().nullable(), anterior: z.number().nullable() }).default({ valor: null, anterior: null }),
    paradoMin: ComparadoSchema,
    /** Combustível usado no período, em litros. Nulo sem leitura de combustível (não é zero litro). */
    litros: z.object({ valor: z.number().nullable(), anterior: z.number().nullable() }).default({ valor: null, anterior: null }),
    /**
     * Diesel gasto com o motor ligado e a máquina parada (marcha lenta), como o motor informa. Só existe nos dias em
     * que a máquina separa o consumo por estado; `parteDoConsumoPct` é a fatia desses mesmos dias. Nulos sem essa leitura.
     */
    marchaLenta: z
      .object({ litrosOciosos: z.number().nullable(), horasOciosas: z.number().nullable(), parteDoConsumoPct: z.number().nullable(), litrosOciososAnterior: z.number().nullable().default(null) })
      .default({ litrosOciosos: null, horasOciosas: null, parteDoConsumoPct: null, litrosOciososAnterior: null }),
    /** Hectares por hora de máquina. Nulo sem área ou sem horas. */
    rendimento: z.object({ valor: z.number().nullable(), anterior: z.number().nullable() }).default({ valor: null, anterior: null }),
    /**
     * Custo do diesel em reais, pelo preço por litro que a fazenda informou (`precoDoDiesel`). Tudo nulo sem o preço
     * ou sem leitura de combustível. `porHectare` segue a mesma regra do L/ha; `marchaLenta` é o custo do diesel gasto parado.
     */
    custo: z.object({ diesel: z.number().nullable(), porHectare: z.number().nullable(), marchaLenta: z.number().nullable() }).default({ diesel: null, porHectare: null, marchaLenta: null }),
  }),
  /** Preço do litro de diesel informado pela fazenda (R$), usado nos custos. Nulo = ainda não informado. */
  precoDoDiesel: z.number().nullable().default(null),
  /**
   * true quando algum litro do período é ESTIMADO pela queda do nível do tanque, e não lido do motor. Tela, PDF, texto
   * do WhatsApp e IA avisam: o número pode diferir do monitor.
   */
  combustivelEstimado: z.boolean().default(false),
  /** "HH:MM" quando os litros contam só a partir dessa leitura (o que veio antes ficou de fora). Nulo quando o dia está inteiro. */
  combustivelDesde: z.string().nullable().default(null),
  /** Um ponto por dia do período, para o gráfico de evolução. */
  porDia: z.array(z.object({ dia: z.string(), areaHa: z.number(), horas: z.number(), paradoMin: z.number(), litros: z.number().nullable().default(null) })),
  /** A máquina que mais ficou parada no período, se alguma ficou. */
  maiorParada: z.object({ maquinaId: z.string(), maquinaNome: z.string(), minutos: z.number(), talhaoNome: z.string().nullable() }).nullable(),
  /** Da que mais fez área para a que menos fez. */
  porMaquina: z.array(
    z.object({
      maquinaId: z.string(),
      nome: z.string(),
      areaHa: z.number(),
      horas: z.number(),
      /** Litros gastos no período; nulo = sem leitura de combustível (não é zero litro). */
      litros: z.number().nullable().default(null),
      /** Litros por hectare e por hora de máquina da própria máquina; nulos sem leitura de combustível. */
      consumoLPorHa: z.number().nullable().default(null),
      consumoLPorHora: z.number().nullable().default(null),
      /** true quando os litros desta máquina são ESTIMADOS pela queda do nível do tanque (não é o número do motor). */
      litrosEstimados: z.boolean().default(false),
      /** Minutos com o motor ligado e a máquina parada. */
      paradoMin: z.number().default(0),
      /** Diesel e horas em marcha lenta (motor ligado, máquina parada), como o motor informa; nulos sem essa leitura. */
      litrosOciosos: z.number().nullable().default(null),
      horasOciosas: z.number().nullable().default(null),
      /** Da leitura por estado desta máquina, quanto do diesel foi em marcha lenta. */
      parteOciosaPct: z.number().nullable().default(null),
      /** Hectares por hora de máquina; nulo sem área ou sem horas. */
      rendimento: z.number().nullable().default(null),
      /** R$ de diesel por hectare (L/ha x preço informado); nulo sem preço ou sem L/ha. */
      custoPorHectare: z.number().nullable().default(null),
      /** true na máquina que merece atenção (a que mais ficou parada). */
      destaque: z.boolean(),
    }),
  ),
  /**
   * Área do período dividida pela operação do plano que valia para cada máquina em cada dia (o plano mais recente
   * que já tinha começado e inclui a máquina). `operacao` nula = área de máquina sem plano. Vazio se não há plano algum.
   */
  porOperacao: z
    .array(
      z.object({
        operacao: OperacaoSchema.nullable(),
        /**
         * A operação de verdade do plano. Existe porque `operacao` é lista fechada em app antigo: operação nova
         * (preparo do solo) vem com `operacao` nula e o valor aqui. Ausente em API antiga: vale `operacao`.
         */
        tipo: OperacaoDoPlanoSchema.nullable().optional(),
        areaHa: z.number().nonnegative(),
        /** Diesel das máquinas nos dias dessa operação. Nulo se algum desses dias ficou sem leitura de combustível. */
        litros: z.number().nullable().default(null),
        consumoLPorHa: z.number().nullable().default(null),
        /** R$ de diesel por hectare da operação; nulo sem preço ou sem L/ha. */
        custoPorHectare: z.number().nullable().default(null),
      }),
    )
    .default([]),
  /**
   * O mesmo período visto por operador, pela escala: cada dia de máquina vai para quem estava escalado nela. Só entram
   * os dias em que a máquina teve UM operador (dia todo, ou os turnos com a mesma pessoa): o dado da máquina é do dia
   * inteiro, e dividir entre duas pessoas seria estimativa. Vazio sem escala no período. Quem mais fez horas primeiro.
   */
  porOperador: z
    .array(
      z.object({
        operador: z.string(),
        /** Dias de máquina atribuídos a ele (a mesma pessoa em duas máquinas no dia conta dois). */
        dias: z.number().int().nonnegative(),
        /** Nomes das máquinas que ele operou no período. */
        maquinas: z.array(z.string()),
        areaHa: z.number(),
        horas: z.number(),
        litros: z.number().nullable(),
        consumoLPorHa: z.number().nullable(),
        consumoLPorHora: z.number().nullable(),
        paradoMin: z.number(),
        rendimento: z.number().nullable(),
        litrosOciosos: z.number().nullable(),
        parteOciosaPct: z.number().nullable(),
      }),
    )
    .default([]),
  /**
   * O período separado por turno (manhã das 5h ao meio-dia, tarde até as 18h, noite no resto), somando as máquinas:
   * horas em cada estado e hectares, pelo caminho das máquinas. Só entram os dias de máquina que têm essa separação
   * guardada (`diasDeMaquina`); o Talhio passou a guardar em 19/11/2026. Vazio sem nenhum.
   */
  porTurno: z
    .array(
      z.object({
        turno: z.enum(['manha', 'tarde', 'noite']),
        diasDeMaquina: z.number().int().positive(),
        trabalhandoH: z.number(),
        ociosoH: z.number(),
        transporteH: z.number(),
        areaHa: z.number(),
        /** Hectares por hora TRABALHANDO no turno; nulo sem área ou sem hora. */
        rendimento: z.number().nullable(),
        /** Do tempo com a máquina ligada no turno, quanto foi parada. */
        parteOciosaPct: z.number().nullable(),
      }),
    )
    .default([]),
  /**
   * Cobertura de cada talhão no período, pela geometria: o caminho das máquinas em ritmo de serviço, alargado pela
   * largura do implemento (a informada para a máquina ou a das linhas do talhão; sem largura o talhão não entra).
   * `cobertaHa` é a união de todos os dias e máquinas; `semPassadaHa` é o resto do talhão; `repassadaHa` é o chão que
   * a MESMA máquina cobriu de novo no MESMO dia, em outra passada. O Talhio não sabe se o implemento estava baixado:
   * manobra dentro do talhão conta como chão coberto. Só entram os dias com a cobertura guardada. Vazio sem nenhum.
   */
  coberturaDosTalhoes: z
    .array(
      z.object({
        talhaoId: z.string(),
        nome: z.string(),
        areaHa: z.number(),
        cobertaHa: z.number(),
        cobertaPct: z.number(),
        semPassadaHa: z.number(),
        repassadaHa: z.number(),
        /** O repassado como parte do chão coberto. */
        repassadaPct: z.number().nullable(),
        diasDeMaquina: z.number().int().positive(),
      }),
    )
    .default([]),
  /**
   * Os talhões em que as máquinas do relatório estiveram no período, com o desenho de cada um: o contorno e, quando
   * há cobertura guardada, o chão por onde elas passaram trabalhando. `horas` = tempo andando dentro do talhão;
   * `paradoMin` = parada dentro dele. `cobertaHa`/`cobertaPct` nulos = sem cobertura (falta a largura do implemento
   * da máquina ou as linhas do talhão): não é zero. A miniatura é uma grade com o canto sudoeste em (`lng0`, `lat0`),
   * um bit por célula, linha a linha a partir do sul, em base64. Vazio quando o servidor não tem o caminho.
   */
  talhoesTrabalhados: z
    .array(
      z.object({
        talhaoId: z.string(),
        nome: z.string(),
        areaHa: z.number(),
        horas: z.number(),
        paradoMin: z.number(),
        maquinas: z.array(z.string()),
        cobertaHa: z.number().nullable(),
        cobertaPct: z.number().nullable(),
        /** Contorno do talhão, [lng, lat], já simplificado para desenho. */
        contorno: z.array(z.tuple([z.number(), z.number()])),
        miniatura: z.object({ lng0: z.number(), lat0: z.number(), lngPorCelula: z.number(), latPorCelula: z.number(), colunas: z.number().int().positive(), linhas: z.number().int().positive(), mapa: z.string() }).nullable(),
      }),
    )
    .default([]),
  /**
   * Planejado contra realizado: cada plano começado até o fim do período (e há no máximo 90 dias), com a área dos
   * talhões dele (`planejadaHa`) e o chão que as máquinas DELE cobriram nesses talhões desde o início do plano até o
   * fim do período (`feitaHa`, pela mesma geometria de `coberturaDosTalhoes`). Trabalho feito depois de um plano mais
   * novo para a mesma máquina e talhão conta para o mais novo. `feitaHa` nulo = sem cobertura guardada para o plano
   * (não começou, ou falta a largura do implemento): não é zero. `previsaoDeTermino` só existe no período que inclui
   * hoje: é a conta do que falta dividido pelo ritmo médio dos dias trabalhados, supondo trabalho todo dia.
   */
  andamentoDosPlanos: z.array(z.object({ ...CAMPOS_DO_ANDAMENTO, operacao: z.enum(['plantio', 'pulverizacao', 'adubacao', 'colheita']) })).default([]),
  /** O mesmo, para os planos de preparo do solo: campo à parte porque app antigo valida a operação com a lista fechada. */
  andamentoDoPreparo: z.array(z.object({ ...CAMPOS_DO_ANDAMENTO, operacao: z.literal('preparo') })).default([]),
  /** Dias de máquina com trabalho que ficaram fora de `porOperador`: sem ninguém escalado, ou com mais de um operador no dia. */
  foraDosOperadores: z.object({ diasSemEscala: z.number().int().nonnegative(), diasDivididos: z.number().int().nonnegative() }).default({ diasSemEscala: 0, diasDivididos: 0 }),
});
export type Relatorio = z.infer<typeof RelatorioSchema>;

/** `?maquinas=id1,id2` nas rotas do relatório: só essas máquinas entram na conta. */
export const FiltroDeMaquinasSchema = z
  .string()
  .max(5000)
  .transform((texto) => [...new Set(texto.split(',').map((id) => id.trim()).filter(Boolean))])
  .pipe(z.array(z.string().max(100).regex(/^[\w-]+$/, 'Identificador inválido')).min(1).max(50));
