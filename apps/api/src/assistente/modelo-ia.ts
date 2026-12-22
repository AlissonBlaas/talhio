import Anthropic from '@anthropic-ai/sdk';
import { Logger } from '@nestjs/common';
import type { Mensagem } from '@talhio/shared';

import { MARCA_DO_MOMENTO } from './instrucoes.js';

/** Token do modelo de IA. Trocar de fornecedor é trocar a classe registrada neste token. */
export const MODELO_IA = Symbol('MODELO_IA');

export class IaNaoConfigurada extends Error {}
/** Por que a IA não respondeu, em termos que dá para explicar a quem administra o servidor. */
export type MotivoDaFalha = 'chave' | 'credito' | 'modelo' | 'limite' | 'outro';

export class IaIndisponivel extends Error {
  constructor(
    mensagem: string,
    readonly motivo: MotivoDaFalha = 'outro',
    readonly status?: number,
  ) {
    super(mensagem);
  }
}

/** O que o modelo pode consultar durante a resposta. Cada ferramenta já vem presa à organização de quem perguntou. */
export interface Ferramentas {
  /** Relatório de um dia, de 7 dias ou de um mês (`data` = AAAA-MM-DD), da fazenda ou só de algumas máquinas. Devolve o relatório ou `{ erro }`. */
  consultarRelatorio(pedido: unknown): Promise<unknown>;
  /** Combustível e horas de motor por mês e por máquina, dos últimos `meses` meses. Devolve o histórico ou `{ erro }`. */
  consultarHistoricoMensal?(pedido: unknown): Promise<unknown>;
  /** Todas as medições do Analisador da Máquina de uma máquina num período de até 30 dias. Devolve a análise ou `{ erro }`. */
  consultarAnaliseDaMaquina?(pedido: unknown): Promise<unknown>;
  /** Em que talhões cada máquina esteve, dia a dia, num período de até 45 dias. Devolve as passagens ou `{ erro }`. */
  consultarPassagensNosTalhoes?(pedido: unknown): Promise<unknown>;
  /** O que as pessoas da fazenda anotaram no campo (registros com lugar), num período. Devolve os registros ou `{ erro }`. */
  consultarRegistrosDeCampo?(pedido: unknown): Promise<unknown>;
  /** Os talhões da fazenda (nome, área, cultura, andamento), todos ou só os de nome parecido. Para fazenda grande, em que a lista não vai nos DADOS. */
  consultarTalhoes?(pedido: unknown): Promise<unknown>;
  /** Faz uma conta (+ - * /) com números que já vieram dos dados ou da pergunta. Devolve o resultado ou `{ erro }`. */
  calcular?(pedido: unknown): Promise<unknown>;
  /** ENVIA o PDF de um relatório ao grupo do WhatsApp da fazenda. É a única ferramenta que age; só existe quando quem pergunta pode enviar. Devolve `{ enviado, grupo }` ou `{ erro }`. */
  enviarRelatorioAoGrupo?(pedido: unknown): Promise<unknown>;
}

export interface ModeloIa {
  /** Responde à conversa seguindo as instruções. Só texto. As ferramentas, se houver, deixam o modelo buscar mais dados. */
  responder(instrucoes: string, conversa: Mensagem[], ferramentas?: Ferramentas): Promise<string>;
  /** Como `responder`, mas entrega cada pedaço do texto assim que o modelo o escreve. Devolve o texto inteiro. */
  /** `aoNovaRodada`: o modelo vai escrever de novo depois de uma consulta; o texto que veio antes era rascunho. */
  transmitir?(instrucoes: string, conversa: Mensagem[], ferramentas: Ferramentas | undefined, aoTrecho: (texto: string) => void, aoNovaRodada?: () => void): Promise<string>;
}

const FERRAMENTA_RELATORIO = {
  name: 'consultar_relatorio',
  description:
    'Busca o relatório calculado pelo sistema de qualquer dia, de 7 dias ou de um mês da fazenda (de qualquer época, inclusive meses e anos anteriores): área, horas, consumo, tempo parado, a máquina que mais parou, o resultado de cada máquina e a série dia a dia, sempre comparado com o período anterior. Use quando a pergunta for sobre outro período que não "hoje" ou "últimos 7 dias" (um dia específico, o mês, mês passado). Com `maquinas`, o relatório (e a série dia a dia) conta só essas máquinas.',
  input_schema: {
    type: 'object' as const,
    properties: {
      periodo: { type: 'string', enum: ['dia', 'semana', 'mes', 'intervalo'], description: 'dia = um dia; semana = os 7 dias que terminam em `data`; mes = o mês de calendário que contém `data`; intervalo = período livre, do dia `de` ao dia `data` (até 184 dias), para pedidos como "de 1 a 20 de novembro" ou "de outubro até hoje".' },
      data: { type: 'string', description: 'Dia de referência no formato AAAA-MM-DD (no intervalo, o ÚLTIMO dia). Sem ela vale hoje. Datas futuras valem hoje.' },
      de: { type: 'string', description: 'Só no intervalo, e obrigatório nele: o PRIMEIRO dia, no formato AAAA-MM-DD.' },
      maquinas: { type: 'array', items: { type: 'string' }, description: 'Opcional: ids das máquinas (campo "id" de cada máquina nos DADOS). Sem ele, a fazenda inteira.' },
    },
    required: ['periodo'],
  },
};

const FERRAMENTA_HISTORICO = {
  name: 'consultar_historico_mensal',
  description:
    'Busca, de uma vez, um resumo de cada mês dos últimos meses e o TOTAL do período já somado: área trabalhada (ha), área fora dos talhões, horas, litros, consumo (L/h e L/ha), tempo parado, o detalhe do motor (trabalhando, ocioso, transporte) e o resultado de cada máquina em cada mês. São os mesmos números da aba Relatórios. É OBRIGATÓRIA para qualquer pergunta sobre o ano, sobre vários meses, sobre "até agora", para comparar meses ou achar o melhor/pior mês. Use o campo "total" para o total do período; não some os meses por conta própria.',
  input_schema: {
    type: 'object' as const,
    properties: {
      meses: { type: 'integer', minimum: 1, maximum: 24, description: 'Quantos meses para trás, contando o mês atual. Padrão: 6. Para "este ano", use o número do mês atual (ex.: em novembro, 11).' },
    },
    required: [],
  },
};

const FERRAMENTA_ANALISE = {
  name: 'consultar_analise_da_maquina',
  description:
    'Busca todas as medições que o Analisador da Máquina da John Deere tem de UMA máquina num período de até 30 dias (de qualquer época): combustível e horas por estado, consumo médio, carga do motor, rotação, velocidade, temperaturas e o que mais a máquina informar. Use para perguntas detalhadas sobre uma máquina (carga do motor, marcha lenta, velocidade média, temperatura).',
  input_schema: {
    type: 'object' as const,
    properties: {
      maquina: { type: 'string', description: 'Id da máquina (campo "id" da máquina nos DADOS).' },
      de: { type: 'string', description: 'Primeiro dia, AAAA-MM-DD.' },
      ate: { type: 'string', description: 'Último dia, AAAA-MM-DD (no máximo 30 dias depois de `de`). Sem ele vale o mesmo dia de `de`.' },
    },
    required: ['maquina', 'de'],
  },
};

const FERRAMENTA_PASSAGENS = {
  name: 'consultar_passagens_nos_talhoes',
  description:
    'Diz em que talhões cada máquina esteve, DIA A DIA, num período de até 45 dias: para cada dia, a máquina, o talhão, as horas andando dentro dele e os minutos parada nele. Vem do caminho real da máquina. Use para "que dia o trator 24 passou no talhão X", "em que talhões o trator esteve ontem", "quais máquinas passaram no talhão X este mês", "quando foi a última vez que alguém entrou no talhão X". "Fora dos talhões" é o tempo fora de qualquer contorno cadastrado. Dia que não aparece = ninguém ficou 3 min ou mais em talhão nenhum (ou o dia ainda não foi lido: veja diasDeMaquinaSemLeitura).',
  input_schema: {
    type: 'object' as const,
    properties: {
      de: { type: 'string', description: 'Primeiro dia, AAAA-MM-DD.' },
      ate: { type: 'string', description: 'Último dia, AAAA-MM-DD (no máximo 45 dias depois de `de`). Sem ele vale o mesmo dia de `de`.' },
      maquinas: { type: 'array', items: { type: 'string' }, description: 'Opcional: ids das máquinas (campo "id" nos DADOS). Sem ele, todas.' },
      talhao: { type: 'string', description: 'Opcional: nome (ou parte do nome) do talhão, para trazer só as passagens nele.' },
    },
    required: ['de'],
  },
};

const FERRAMENTA_REGISTROS = {
  name: 'consultar_registros_de_campo',
  description:
    'Traz os REGISTROS DE CAMPO: o que as pessoas da fazenda anotaram no aplicativo ao ver algo na lavoura (planta daninha, inseto ou praga, doença, fitotoxidade, outra observação), com o dia, a hora, o talhão onde estavam e quem registrou. Use para "o que foi anotado no talhão X", "teve registro de daninha este mês", "o que o fulano viu na semana passada", "me lembra do que anotaram em novembro". O texto de cada registro é o que a pessoa escreveu: repita como está, sem interpretar nem completar.',
  input_schema: {
    type: 'object' as const,
    properties: {
      de: { type: 'string', description: 'Primeiro dia, AAAA-MM-DD.' },
      ate: { type: 'string', description: 'Último dia, AAAA-MM-DD. Sem ele vale hoje.' },
      talhao: { type: 'string', description: 'Opcional: nome (ou parte do nome) do talhão, para trazer só os registros feitos nele.' },
    },
    required: ['de'],
  },
};

const FERRAMENTA_TALHOES = {
  name: 'consultar_talhoes',
  description:
    'Traz os TALHÕES da fazenda como estão agora: nome, área em hectares, cultura, operação em andamento e quanto dela já foi feito, grupo e de onde o talhão veio. Use quando os DADOS trazem só o resumo dos talhões (fazenda com muitos) e a pergunta é sobre um talhão, um grupo ou a lista. Com `nome`, só os talhões cujo nome contém esse texto; sem ele, os maiores. Devolve no máximo 60 e diz quantos existem.',
  input_schema: {
    type: 'object' as const,
    properties: {
      nome: { type: 'string', description: 'Opcional: nome ou parte do nome do talhão (ex.: "Potreiro 72"). Maiúsculas e acentos não importam.' },
    },
    required: [] as string[],
  },
};

const FERRAMENTA_CALCULAR = {
  name: 'calcular',
  description:
    'Faz uma conta no servidor e devolve o resultado exato. Use SEMPRE que precisar de um número que não vem pronto: somar máquinas ou dias, diferença, média, percentual de um total, custo (litros x preço que a pessoa informou), quanto falta, ritmo por hora. Os números da expressão têm que ter vindo dos DADOS, de uma consulta, de outra conta ou do que a pessoa escreveu; pode usar também contagens pequenas (até 31) e os fatores 60, 100 e 1000. Pode chamar várias vezes.',
  input_schema: {
    type: 'object' as const,
    properties: {
      expressao: { type: 'string', description: 'A conta, só com números, + - * / e parênteses. Decimal com ponto. Ex.: "(3900 + 3450) / 2" ou "357.5 * 6.2".' },
      descricao: { type: 'string', description: 'O que a conta é, em poucas palavras. Ex.: "média de litros das duas máquinas em outubro".' },
      unidade: { type: 'string', description: 'Unidade do resultado: "L", "h", "ha", "L/h", "L/ha", "%", "R$", "min", "km/h" ou vazio.' },
    },
    required: ['expressao', 'descricao'],
  },
};

const FERRAMENTA_ENVIAR = {
  name: 'enviar_relatorio_ao_grupo',
  description:
    'ENVIA o relatório em PDF, com o resumo, ao grupo do WhatsApp da fazenda. Use SÓ quando a pessoa pedir, nesta pergunta, para enviar, mandar ou compartilhar o relatório no WhatsApp ou no grupo. Nunca envie por conta própria nem para "adiantar". Uma chamada por relatório. Devolve { enviado: true, grupo } ou { erro } com o motivo (WhatsApp não conectado, grupo não escolhido, só o administrador envia).',
  input_schema: {
    type: 'object' as const,
    properties: {
      periodo: { type: 'string', enum: ['dia', 'semana', 'mes', 'intervalo'], description: 'dia = um dia; semana = os 7 dias que terminam em `data`; mes = o mês de calendário que contém `data`; intervalo = do dia `de` ao dia `data` (até 184 dias). Sem a pessoa dizer, é o dia.' },
      data: { type: 'string', description: 'Dia de referência no formato AAAA-MM-DD (no intervalo, o último dia). Sem ela vale hoje.' },
      de: { type: 'string', description: 'Só no intervalo, e obrigatório nele: o primeiro dia, no formato AAAA-MM-DD.' },
      maquinas: { type: 'array', items: { type: 'string' }, description: 'Opcional: ids das máquinas, se a pessoa pediu o relatório só de algumas. Sem ele, a fazenda inteira.' },
    },
    required: ['periodo'],
  },
};

/** As ferramentas que o servidor oferece nesta resposta e quem atende cada uma. Servem a qualquer fornecedor. */
export function ferramentasOferecidas(ferramentas: Ferramentas) {
  const lista: { definicao: typeof FERRAMENTA_RELATORIO | typeof FERRAMENTA_HISTORICO | typeof FERRAMENTA_ANALISE | typeof FERRAMENTA_PASSAGENS | typeof FERRAMENTA_REGISTROS | typeof FERRAMENTA_TALHOES | typeof FERRAMENTA_CALCULAR | typeof FERRAMENTA_ENVIAR; atender: (pedido: unknown) => Promise<unknown> }[] = [
    { definicao: FERRAMENTA_RELATORIO, atender: (p) => ferramentas.consultarRelatorio(p) },
  ];
  if (ferramentas.consultarHistoricoMensal) lista.push({ definicao: FERRAMENTA_HISTORICO, atender: (p) => ferramentas.consultarHistoricoMensal!(p) });
  if (ferramentas.consultarAnaliseDaMaquina) lista.push({ definicao: FERRAMENTA_ANALISE, atender: (p) => ferramentas.consultarAnaliseDaMaquina!(p) });
  if (ferramentas.consultarPassagensNosTalhoes) lista.push({ definicao: FERRAMENTA_PASSAGENS, atender: (p) => ferramentas.consultarPassagensNosTalhoes!(p) });
  if (ferramentas.consultarRegistrosDeCampo) lista.push({ definicao: FERRAMENTA_REGISTROS, atender: (p) => ferramentas.consultarRegistrosDeCampo!(p) });
  if (ferramentas.consultarTalhoes) lista.push({ definicao: FERRAMENTA_TALHOES, atender: (p) => ferramentas.consultarTalhoes!(p) });
  if (ferramentas.calcular) lista.push({ definicao: FERRAMENTA_CALCULAR, atender: (p) => ferramentas.calcular!(p) });
  if (ferramentas.enviarRelatorioAoGrupo) lista.push({ definicao: FERRAMENTA_ENVIAR, atender: (p) => ferramentas.enviarRelatorioAoGrupo!(p) });
  return lista;
}

/** Atende uma consulta do modelo. Erro vira resposta para ele ("não consegui esse dado"), não derruba a conversa. */
export async function atenderConsulta(oferecidas: ReturnType<typeof ferramentasOferecidas>, nome: string, pedido: unknown): Promise<{ escrito: string; etapa: string }> {
  const comeco = Date.now();
  const ferramenta = oferecidas.find((f) => f.definicao.name === nome);
  let resultado: unknown;
  if (!ferramenta) resultado = { erro: 'Ferramenta desconhecida.' };
  else {
    try {
      resultado = await ferramenta.atender(pedido);
    } catch (e) {
      resultado = { erro: `Não foi possível buscar esse dado agora${e instanceof Error && e.message ? `: ${e.message.slice(0, 200)}` : '.'}` };
    }
  }
  const escrito = JSON.stringify(resultado);
  return { escrito, etapa: `${nome} ${Date.now() - comeco} ms (${Math.round(escrito.length / 1000)} mil caracteres)` };
}

/** Quantas vezes o modelo pode pedir dados antes de responder. */
export const RODADAS_DE_CONSULTA = 8;
/** Depois deste tempo consultando, o modelo responde com o que já tem, em vez de pedir mais dados. */
export const TEMPO_DE_CONSULTA_MS = 60_000;
/** Vai junto do último resultado quando não há mais consultas. */
export const RESPONDA_AGORA = '[Sistema] Acabaram as consultas desta resposta. Responda agora à pergunta com os números que já vieram; o que faltar, diga em uma frase que não tem.';
/** O prazo do cliente só vale até a resposta começar; este é o teto de um pedido inteiro, para conexão que parou no meio. */
export const TETO_DO_PEDIDO_MS = 150_000;

/**
 * A resposta começou e caiu no meio (conexão perdida, fornecedor sobrecarregado). O cliente da Anthropic só tenta de
 * novo sozinho ANTES de a resposta começar; daí em diante o erro subia e a pessoa tinha que refazer a pergunta.
 */
export function caiuNoMeio(erro: unknown): boolean {
  if (erro instanceof Anthropic.APIUserAbortError || erro instanceof Anthropic.APIConnectionTimeoutError) return false;
  if (erro instanceof Anthropic.APIError) return erro.status === undefined;
  return erro instanceof Anthropic.AnthropicError;
}

/** Sem chave configurada: toda pergunta falha com um erro claro. */
export class IaDesligada implements ModeloIa {
  responder(): Promise<string> {
    return Promise.reject(new IaNaoConfigurada());
  }

  transmitir(): Promise<string> {
    return Promise.reject(new IaNaoConfigurada());
  }
}

export const LIMITE_DE_SAIDA = 16_000;

/**
 * As instruções em dois blocos para o cache do modelo: o FIXO (regras e guia do aplicativo, iguais para toda fazenda)
 * e o DO MOMENTO (hora e DADOS). Cada um leva uma marca de cache: o fixo é reaproveitado por qualquer pergunta feita
 * nos minutos seguintes, e o do momento pelas rodadas seguintes da MESMA pergunta (cada consulta do modelo é um
 * pedido novo, que sem isso releria tudo). Sem a marca do momento no texto (teste, uso antigo), vai um bloco só.
 */
export function blocosDasInstrucoes(instrucoes: string): Anthropic.TextBlockParam[] {
  const corte = instrucoes.lastIndexOf(`\n\n${MARCA_DO_MOMENTO}`);
  const partes = corte > 0 ? [instrucoes.slice(0, corte), instrucoes.slice(corte + 2)] : [instrucoes];
  // O fixo vale por 1 h: é igual para toda fazenda e toda pergunta, e com 5 min a primeira pergunta depois de uma pausa
  // regravava tudo (mais lenta). O do momento muda a cada pergunta: 5 min bastam.
  return partes.map((text, i) => ({ type: 'text' as const, text, cache_control: partes.length > 1 && i === 0 ? { type: 'ephemeral' as const, ttl: '1h' as const } : { type: 'ephemeral' as const } }));
}

export type RaciocinioDaIa = 'none' | 'low' | 'medium' | 'high';

/** Claude, pela API da Anthropic. A chave fica só no servidor (apps/api/.env). */
export class IaAnthropic implements ModeloIa {
  private readonly cliente: Anthropic;
  private readonly log = new Logger('IA');

  constructor(
    chave: string,
    private readonly modelo: string,
    /** Quanto o modelo pensa antes de escrever. "medium" é o padrão dele; "none" desliga. */
    private readonly raciocinio: RaciocinioDaIa = 'medium',
  ) {
    // O prazo vale até o modelo COMEÇAR a responder (todo pedido vai em fluxo, ver `pedir`), não para a resposta inteira.
    this.cliente = new Anthropic({ apiKey: chave, timeout: 45_000, maxRetries: 1 });
  }

  async responder(instrucoes: string, conversa: Mensagem[], ferramentas?: Ferramentas): Promise<string> {
    return this.executar(instrucoes, conversa, ferramentas);
  }

  transmitir(instrucoes: string, conversa: Mensagem[], ferramentas: Ferramentas | undefined, aoTrecho: (texto: string) => void, aoNovaRodada?: () => void): Promise<string> {
    return this.executar(instrucoes, conversa, ferramentas, aoTrecho, aoNovaRodada);
  }

  /** Com `aoTrecho` cada pedaço da resposta sai na hora; sem ele, o texto é entregue inteiro no fim. */
  private async executar(instrucoes: string, conversa: Mensagem[], ferramentas?: Ferramentas, aoTrecho?: (texto: string) => void, aoNovaRodada?: () => void): Promise<string> {
    const etapas: string[] = [];
    const inicio = Date.now();
    try {
      const mensagens: Anthropic.MessageParam[] = conversa.map((m) => ({ role: m.papel === 'usuario' ? ('user' as const) : ('assistant' as const), content: m.texto }));
      let texto = '';
      const oferecidas = ferramentas ? ferramentasOferecidas(ferramentas) : [];
      const system = blocosDasInstrucoes(instrucoes);
      // Uma resposta que já apareceu na tela e caiu no meio é refeita calada: o texto final substitui o da tela.
      let calado = false;
      const pedir = async (encerrar = false): Promise<Anthropic.Message> => {
        for (let tentativa = 1; ; tentativa++) {
          const antes = texto;
          try {
            return await pedirUmaVez(encerrar);
          } catch (e) {
            if (tentativa > 1 || !caiuNoMeio(e)) throw e;
            etapas.push(`a resposta caiu no meio (${e instanceof Error ? e.message.slice(0, 120) : String(e)}), pedida de novo`);
            if (texto !== antes) calado = true;
            texto = antes;
          }
        }
      };
      const pedirUmaVez = async (encerrar: boolean): Promise<Anthropic.Message> => {
        const comeco = Date.now();
        // SEMPRE em fluxo, mesmo quando ninguém acompanha o texto: num pedido sem fluxo o prazo do cliente valia para a
        // resposta inteira, e uma resposta comprida (um mês, com tabela) estourava.
        const fluxo = this.cliente.messages.stream({
          model: this.modelo,
          // O raciocínio do modelo conta neste limite: com pouco espaço a resposta saía cortada ou vazia.
          max_tokens: LIMITE_DE_SAIDA,
          // No padrão nada é enviado: um modelo mais antigo em ANTHROPIC_MODELO pode recusar o parâmetro.
          ...(this.raciocinio === 'none' ? { thinking: { type: 'disabled' as const } } : this.raciocinio === 'medium' ? {} : { output_config: { effort: this.raciocinio } }),
          system,
          messages: mensagens,
          ...(oferecidas.length ? { tools: oferecidas.map((f) => f.definicao), ...(encerrar ? { tool_choice: { type: 'none' as const } } : {}) } : {}),
        });
        fluxo.on('text', (trecho) => {
          texto += trecho;
          if (!calado) aoTrecho?.(trecho);
        });
        const teto = setTimeout(() => fluxo.abort(), TETO_DO_PEDIDO_MS);
        const resposta = await fluxo.finalMessage().finally(() => clearTimeout(teto));
        const uso = resposta.usage;
        etapas.push(`modelo ${Date.now() - comeco} ms (entrada ${uso.input_tokens} + cache lido ${uso.cache_read_input_tokens ?? 0} + cache gravado ${uso.cache_creation_input_tokens ?? 0}, saída ${uso.output_tokens})`);
        return resposta;
      };
      const atender = async (pedido: Anthropic.ToolUseBlock): Promise<string> => {
        const { escrito, etapa } = await atenderConsulta(oferecidas, pedido.name, pedido.input);
        etapas.push(etapa);
        return escrito;
      };
      let resposta = await pedir();
      // O modelo pede um relatório, o servidor busca (já preso à organização) e devolve o resultado.
      for (let rodada = 0; ferramentas && resposta.stop_reason === 'tool_use' && rodada < RODADAS_DE_CONSULTA; rodada++) {
        const pedidos = resposta.content.filter((b): b is Anthropic.ToolUseBlock => b.type === 'tool_use');
        const resultados: Anthropic.ToolResultBlockParam[] = await Promise.all(
          pedidos.map(async (pedido) => ({
            type: 'tool_result' as const,
            tool_use_id: pedido.id,
            content: await atender(pedido),
          })),
        );
        // A marca de cache anda com a conversa: a rodada seguinte relê do cache tudo até este resultado (um relatório
        // de mês é grande). A marca da rodada anterior sai, porque o modelo aceita poucas por pedido.
        for (const m of mensagens) if (Array.isArray(m.content)) for (const bloco of m.content) if (bloco.type === 'tool_result') delete bloco.cache_control;
        const ultimo = resultados[resultados.length - 1];
        if (ultimo) ultimo.cache_control = { type: 'ephemeral' };
        // Última consulta permitida (por quantidade ou por tempo): o próximo pedido tem que ser a resposta. Antes o modelo
        // podia gastar a última rodada pedindo mais uma conta, e a pergunta terminava em erro, sem texto nenhum.
        const encerrar = rodada + 1 >= RODADAS_DE_CONSULTA || Date.now() - inicio > TEMPO_DE_CONSULTA_MS;
        if (encerrar) etapas.push('sem mais consultas');
        mensagens.push({ role: 'assistant', content: resposta.content }, { role: 'user', content: encerrar ? [...resultados, { type: 'text', text: RESPONDA_AGORA }] : resultados });
        aoNovaRodada?.();
        resposta = await pedir(encerrar);
      }
      // Vale só o texto da ÚLTIMA rodada. O que o modelo escreveu antes de pedir uma consulta ou uma conta é rascunho
      // (muitas vezes com conta de cabeça): somado à resposta, fazia a conferência recusar números e pedir outra resposta
      // inteira (9/12: 51 s numa pergunta sobre novembro).
      const final = resposta.content.map((bloco) => (bloco.type === 'text' ? bloco.text : '')).join('').trim();
      if (texto.trim().length > final.length) etapas.push(`rascunho antes das consultas descartado (${texto.trim().length - final.length} caracteres)`);
      this.log.log(`resposta em ${Date.now() - inicio} ms: ${etapas.join('; ')}`);
      if (!final || resposta.stop_reason === 'max_tokens') {
        // Resposta pela metade não vai para o usuário: melhor pedir de novo do que mostrar texto cortado.
        throw new Error(`resposta ${final ? 'cortada' : 'vazia'} (parou por ${resposta.stop_reason}; ${resposta.usage.output_tokens} tokens de saída)`);
      }
      return final;
    } catch (erro) {
      if (etapas.length) this.log.warn(`falhou depois de ${Date.now() - inicio} ms: ${etapas.join('; ')}`);
      const status = erro instanceof Anthropic.APIError ? erro.status : undefined;
      const detalhe = erro instanceof Error ? erro.message : String(erro);
      const motivo: MotivoDaFalha =
        status === 401 || status === 403 ? 'chave' : /credit balance|billing/i.test(detalhe) ? 'credito' : status === 404 ? 'modelo' : status === 429 ? 'limite' : 'outro';
      const causa = erro instanceof Error && erro.cause instanceof Error ? ` | causa: ${erro.cause.message}` : '';
      throw new IaIndisponivel(`${motivo}; HTTP ${status ?? 'sem resposta'}; modelo ${this.modelo}: ${detalhe.slice(0, 300)}${causa.slice(0, 200)}`, motivo, status);
    }
  }
}
