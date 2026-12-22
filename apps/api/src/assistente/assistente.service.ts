import { appendFile, mkdir } from 'node:fs/promises';
import { BadGatewayException, HttpException, Inject, Injectable, Logger, NotFoundException, Optional, ServiceUnavailableException } from '@nestjs/common';
import { DiaSchema, PeriodoSchema, type Conversa, type PaginaDeConversas, type Mensagem, type Resposta } from '@talhio/shared';
import { z } from 'zod';
import { ConsumoDeereRepository, type ConsumoDoMes } from '../integracoes/deere/consumo-deere.repository.js';
import { MaquinasService } from '../maquinas/maquinas.service.js';
import { PainelService } from '../painel/painel.service.js';
import { RelatoriosEnvioService } from '../relatorios/relatorios-envio.service.js';
import { RegistrosService } from '../registros/registros.service.js';
import { RelatoriosService } from '../relatorios/relatorios.service.js';
import { diaLocal } from '../shared/dia.js';
import { continuacaoDa, escreverAbertura, pedidoDeAbertura } from './abertura.js';
import { consultasPrevias } from './consulta-previa.js';
import { TalhoesService } from '../talhoes/talhoes.service.js';
import { ConversasRepository, type Dono } from './conversas.repository.js';
import { calcular, ContaInvalida, ehConstante } from './calculo.js';
import { EscalaService } from '../escala/escala.service.js';
import { resolverAtalhos } from './atalhos.js';
import { comVariacoes, conferirResposta, existeNasFontes } from './conferencia.js';
import { CortaSugestoes, MARCA_DOS_DADOS, montarInstrucoes, separarSugestoes } from './instrucoes.js';
import { IaIndisponivel, IaNaoConfigurada, MODELO_IA, type Ferramentas, type ModeloIa, type MotivoDaFalha } from './modelo-ia.js';

/** Quantas mensagens anteriores vão para o modelo. O histórico inteiro continua guardado. */
const MEMORIA_DA_CONVERSA = 20;

/** O que mostrar no app para cada falha. Quem usa é o administrador, então dizemos o que conferir. */
const MENSAGEM_DA_FALHA: Record<MotivoDaFalha, string> = {
  chave: 'A chave da IA foi recusada. Confira a chave do fornecedor de IA no servidor.',
  credito: 'A conta da IA está sem crédito. Adicione crédito no console do fornecedor de IA.',
  modelo: 'O modelo de IA configurado não existe ou não está liberado para esta conta. Confira o nome do modelo no servidor.',
  limite: 'A IA está recebendo perguntas demais agora. Tente de novo em um minuto.',
  outro: 'O assistente não respondeu agora. Tente de novo em instantes.',
};

/**
 * O detalhe da falha fica só no servidor: no terminal e em .dados/assistente-falhas.log.
 * A mensagem do fornecedor não traz a chave nem a pergunta.
 */
function anotarFalha(erro: unknown, agora: Date) {
  const linha = `[assistente] ${agora.toISOString()} A IA não respondeu: ${erro instanceof Error ? erro.message : String(erro)}`;
  console.warn(linha);
  if (process.env.NODE_ENV === 'test') return;
  void mkdir('.dados', { recursive: true })
    .then(() => appendFile('.dados/assistente-falhas.log', `${linha}\n`))
    .catch(() => undefined);
}

const PedidoDeConta = z.object({ expressao: z.string().min(1).max(300), descricao: z.string().max(200).optional().default(''), unidade: z.string().max(12).optional() });

/** O que a pessoa vê quando a resposta do modelo traz número que o servidor não consegue confirmar, mesmo na segunda tentativa. */
/** Abre a resposta de reserva: quando nada do que o modelo escreveu conferiu, vai o resumo do dia, que o servidor monta. */
export const SO_O_CONFIRMADO = 'O que está confirmado nos dados de hoje:';

/**
 * Fica só com as linhas que conferem. A resposta nunca é trocada por um "não vou mostrar": o que tem fonte aparece,
 * a linha com número sem fonte sai. Título que ficou sem nada embaixo e tabela que ficou sem linhas também saem.
 */
export function soOQueConfere(texto: string, conferir: (texto: string) => string[]): string {
  const aceitas: string[] = [];
  for (const linha of texto.split('\n')) {
    if (conferir([...aceitas, linha].join('\n')).length === 0) aceitas.push(linha);
  }
  const ehTitulo = (l: string) => l.trim().startsWith('## ');
  const ehMoldura = (l: string) => /^\s*\|/.test(l) && !/\d/.test(l.replace(/\*\*/g, ''));
  const limpas = aceitas.filter((linha, i) => {
    const proxima = aceitas.slice(i + 1).find((l) => l.trim() !== '');
    if (ehTitulo(linha)) return proxima !== undefined && !ehTitulo(proxima);
    return true;
  });
  // Tabela só com cabeçalho e separador (todas as linhas de dados caíram) não diz nada.
  const comDados = limpas.some((l) => /^\s*\|/.test(l) && !ehMoldura(l));
  return (comDados ? limpas : limpas.filter((l) => !/^\s*\|/.test(l))).join('\n').replace(/\n{3,}/g, '\n\n').trim();
}

/**
 * As linhas que a conferência recusa, com o número de cada uma (a partir de 1). Cada linha é conferida junto com as
 * que já passaram antes dela (título e cabeçalho da tabela dão o contexto), como em `soOQueConfere`.
 */
export function linhasQueNaoConferem(texto: string, conferir: (texto: string) => string[]): { n: number; linha: string }[] {
  const aceitas: string[] = [];
  const ruins: { n: number; linha: string }[] = [];
  texto.split('\n').forEach((linha, i) => {
    if (conferir([...aceitas, linha].join('\n')).length === 0) aceitas.push(linha);
    else ruins.push({ n: i + 1, linha });
  });
  return ruins;
}

/**
 * Troca as linhas recusadas pelas que o modelo reescreveu ("3: texto novo"; "3:" sem nada tira a linha). Linha que o
 * modelo não devolveu fica como estava (e a conferência final decide). Devolve null se a resposta não tem nenhuma linha
 * no formato.
 */
export function remendar(texto: string, correcao: string, ruins: { n: number }[]): string | null {
  const permitidas = new Set(ruins.map((r) => r.n));
  const novas = new Map<number, string>();
  for (const linha of correcao.split('\n')) {
    const achado = /^\s*(\d+)\s*:\s?(.*)$/.exec(linha);
    if (achado && permitidas.has(Number(achado[1]))) novas.set(Number(achado[1]), achado[2].trimEnd());
  }
  if (novas.size === 0) return null;
  const linhas = texto.split('\n').flatMap((linha, i) => {
    const nova = novas.get(i + 1);
    if (nova === undefined) return [linha];
    return nova.trim() ? [nova] : [];
  });
  return linhas.join('\n').replace(/\n{3,}/g, '\n\n').trim();
}

/** Acima disso, reescrever linha a linha não compensa: vai a resposta inteira de novo. */
const LINHAS_PARA_REMENDAR = 8;

/** Quantos tópicos recusados podem simplesmente sair da resposta, sem pedir outra ao modelo. */
const TOPICOS_QUE_PODEM_SAIR = 2;

/**
 * Dá para só tirar o que foi recusado? Sim quando são poucos tópicos ("- ...") e sobra a maior parte da resposta: o
 * resto já está conferido e na tela, e pedir a correção custava vários segundos por causa de um detalhe.
 */
function daParaSoTirar(texto: string, ruins: { linha: string }[]): boolean {
  if (ruins.length === 0 || ruins.length > TOPICOS_QUE_PODEM_SAIR || !ruins.every((r) => /^\s*[-•*]\s/.test(r.linha))) return false;
  const escritas = texto.split('\n').filter((l) => l.trim() !== '').length;
  return escritas - ruins.length > ruins.length;
}

/** A continuação sem as linhas que o modelo copiou do começo que já está na tela. */
function semRepetir(texto: string, abertura: string): string {
  const jaEscritas = new Set(abertura.split('\n').map((l) => l.trim()).filter(Boolean));
  return texto.split('\n').filter((l) => /^\|[\s:|-]+\|$/.test(l.trim()) || !jaEscritas.has(l.trim())).join('\n').replace(/\n{3,}/g, '\n\n').trim();
}

/** Tem conteúdo de verdade, e não só moldura ou sobra de pontuação? */
const temConteudo = (texto: string) => texto.replace(/[^\p{L}\d]/gu, '').length >= 12;

/**
 * Deixa a resposta sair para o app linha a linha, e só linha conferida. Recebe o texto como o modelo escreve; cada linha
 * completa é conferida junto com as que já saíram. A que não confere fica de fora e as seguintes continuam saindo: o
 * texto final, com ela corrigida ou sem ela, substitui o da tela quando a resposta termina.
 */
class PortaDeLinhas {
  /** O começo de uma linha que ainda não terminou. */
  private resto = '';
  /** O que já saiu para o app. */
  private enviado = '';

  constructor(
    private readonly conferir: (texto: string) => string[],
    private readonly aoTrecho: (trecho: string) => void,
  ) {}

  empurrar(trecho: string): void {
    const linhas = (this.resto + trecho).split('\n');
    this.resto = linhas.pop() ?? '';
    for (const linha of linhas) if (this.conferir(this.enviado + linha).length === 0) this.soltar(`${linha}\n`);
  }

  /** O modelo pediu uma consulta e vai escrever de novo: a linha pela metade era rascunho. */
  novaRodada(): void {
    this.resto = '';
  }

  /** Fim: `final` é o texto conferido que fica valendo. Sai o que faltava dele, se o que já saiu é o começo dele. */
  terminar(final: string): void {
    if (!final.startsWith(this.enviado)) return;
    // Em pedaços de linha, para a tela ir preenchendo em vez de mudar de uma vez.
    for (const pedaco of final.slice(this.enviado.length).match(/[^\n]*\n?/g) ?? []) if (pedaco) this.soltar(pedaco);
  }

  private soltar(pedaco: string): void {
    this.enviado += pedaco;
    this.aoTrecho(pedaco);
  }
}

/** A pergunta pede para ENVIAR (enviar, mandar, compartilhar, encaminhar, disparar)? Sem isso a IA não envia nada. */
export const PEDE_ENVIO = /\b(envi|mand|compartilh|encaminh|dispar)[a-zçãáéêíóõú]*/i;

const naoEncontrada = () => new NotFoundException({ codigo: 'CONVERSA_NAO_ENCONTRADA', mensagem: 'Essa conversa não existe mais.' });

/**
 * O relatório como vai ao modelo: sem o desenho dos talhões trabalhados (contorno e miniatura são coordenadas e bits
 * para a tela, não dado para a conversa, e inchariam a pergunta).
 */
function semDesenhos<R extends { talhoesTrabalhados?: { contorno: unknown; miniatura: unknown }[]; coberturaDosTalhoes?: { cobertaHa: number }[] }>(relatorio: R) {
  // Fazenda com centenas de talhões: a cobertura talhão a talhão sozinha passava de tudo o mais que vai ao modelo.
  // Ficam os de mais área coberta, e o modelo sabe quantos ficaram de fora.
  const cobertura = relatorio.coberturaDosTalhoes ?? [];
  const maiores = cobertura.length > TALHOES_NA_COBERTURA ? [...cobertura].sort((a, b) => b.cobertaHa - a.cobertaHa).slice(0, TALHOES_NA_COBERTURA) : cobertura;
  return {
    ...relatorio,
    talhoesTrabalhados: (relatorio.talhoesTrabalhados ?? []).map(({ contorno: _contorno, miniatura: _miniatura, ...resto }) => resto),
    coberturaDosTalhoes: maiores as NonNullable<R['coberturaDosTalhoes']>,
    coberturaDosTalhoesOmitidos: cobertura.length - maiores.length,
  };
}

/** Até quantos talhões a lista inteira vai nos DADOS de toda pergunta. Acima disso vai o resumo, e a lista é consultada. */
export const TALHOES_NOS_DADOS = 40;
/** Quantos talhões a cobertura de um relatório leva ao modelo. */
const TALHOES_NA_COBERTURA = 40;
/** Quantos talhões uma consulta devolve. */
const TALHOES_POR_CONSULTA = 60;
const semAcento = (texto: string) => texto.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();

@Injectable()
export class AssistenteService {
  private readonly log = new Logger('Assistente');

  constructor(
    @Inject(MODELO_IA) private readonly ia: ModeloIa,
    @Inject(ConversasRepository) private readonly conversas: ConversasRepository,
    @Inject(PainelService) private readonly painel: PainelService,
    @Inject(MaquinasService) private readonly maquinas: MaquinasService,
    @Inject(TalhoesService) private readonly talhoes: TalhoesService,
    @Inject(RelatoriosService) private readonly relatorios: RelatoriosService,
    @Inject(ConsumoDeereRepository) private readonly consumo: ConsumoDeereRepository,
    @Inject(EscalaService) private readonly escala: EscalaService,
    // Opcional: sem ele (módulos de teste), a IA só consulta.
    @Optional() @Inject(RelatoriosEnvioService) private readonly envio?: RelatoriosEnvioService,
    // Opcional: sem ele, a IA não tem a consulta dos registros de campo.
    @Optional() @Inject(RegistrosService) private readonly registros?: RegistrosService,
  ) {}

  /**
   * Responde à pergunta dentro da conversa (ou começa uma). O histórico vem do banco, não do app:
   * quem pergunta não consegue inventar falas anteriores do assistente.
   */
  responder(dono: Dono, conversaId: string | null, texto: string, agora = new Date()): Promise<Resposta> {
    return this.executar(dono, conversaId, texto, agora);
  }

  /**
   * Igual a `responder`, mas `aoTrecho` recebe o texto enquanto o modelo escreve, LINHA A LINHA: cada linha só sai
   * depois de conferida (todo número com fonte, na máquina, na medida e no período certos). A linha que não confere não
   * sai; o texto final, com ela corrigida ou sem ela, substitui o que estava na tela.
   */
  responderEmFluxo(dono: Dono, conversaId: string | null, texto: string, aoTrecho: (trecho: string) => void, agora = new Date()): Promise<Resposta> {
    return this.executar(dono, conversaId, texto, agora, aoTrecho);
  }

  private async executar(dono: Dono, conversaId: string | null, texto: string, agora: Date, aoTrecho?: (trecho: string) => void): Promise<Resposta> {
    // Só as últimas mensagens vão ao modelo, e só elas são lidas do banco.
    const anterior = conversaId ? await this.conversas.buscar(dono, conversaId, { limite: MEMORIA_DA_CONVERSA }) : null;
    if (conversaId && !anterior) throw naoEncontrada();

    const conversa: Mensagem[] = [...(anterior?.mensagens ?? []), { papel: 'usuario', texto }];
    // O tempo de cada etapa vai para o log: é por ele que se acha onde uma resposta lenta gastou o tempo.
    const inicio = Date.now();
    const retrato = comVariacoes(await this.retratoDaFazenda(dono.orgId, agora));
    const instrucoes = montarInstrucoes(retrato, agora);
    const etapas = [`retrato ${Date.now() - inicio} ms (${Object.entries(retrato).map(([parte, valor]) => `${parte} ${Math.round(JSON.stringify(valor ?? null).length / 1000)}`).join(', ')} mil caracteres)`];
    let marco = Date.now();
    const etapa = (nome: string) => {
      etapas.push(`${nome} ${Date.now() - marco} ms`);
      marco = Date.now();
    };

    let resposta: { texto: string; sugestoes: string[]; atalhos?: string[] };
    try {
      // Tudo que as consultas devolvem fica anotado: é contra isso (e o retrato) que os números da resposta são conferidos.
      const consultas: unknown[] = [];
      // As contas que o servidor fez nesta resposta. Cada operando tem que existir nos dados, numa conta anterior ou no
      // que a pessoa escreveu: assim o resultado é exato e não nasce de número inventado.
      const calculos: { valor: number; unidade: string | null }[] = [];
      const perguntas = conversa.filter((m) => m.papel === 'usuario').map((m) => m.texto);
      const fazerConta = (pedido: unknown) => {
        const lido = PedidoDeConta.safeParse(pedido);
        if (!lido.success) return { erro: 'Pedido inválido: informe expressao (só números, + - * / e parênteses) e descricao.' };
        try {
          const { resultado, operandos } = calcular(lido.data.expressao);
          const semFonte = operandos.filter((n) => !ehConstante(n) && !existeNasFontes(n, { dados: [retrato, ...consultas], textos: perguntas, hoje: diaLocal(agora), calculos }));
          if (semFonte.length > 0) return { erro: `Estes números da expressão não estão nos DADOS, nas consultas nem na pergunta: ${semFonte.join(', ')}. Consulte primeiro e use os números como vieram.` };
          const valor = Math.round(resultado * 100) / 100;
          calculos.push({ valor, unidade: lido.data.unidade?.trim() || null });
          return { descricao: lido.data.descricao, expressao: lido.data.expressao, resultado: valor, unidade: lido.data.unidade ?? '' };
        } catch (e) {
          return { erro: e instanceof ContaInvalida ? e.message : 'Não consegui fazer essa conta.' };
        }
      };
      // O que as pessoas escreveram nos registros de campo: é texto livre, então vale como o que o usuário escreve
      // (basta o número existir), e não como dado calculado.
      const anotacoes: string[] = [];
      const ferramentas: Ferramentas = { ...this.ferramentasDa(dono.orgId, agora, (resultado) => consultas.push(resultado), fazerConta, (texto) => anotacoes.push(texto)), ...this.envioDa(dono, texto, agora, (resultado) => consultas.push(resultado)) };
      // "Como foi novembro?", "e o mês?", "e ontem?" pedem UM relatório: o servidor busca JÁ, em vez de esperar o modelo
      // pedir (uma volta inteira ao modelo a menos). O resultado entra nas consultas (conferência) e vai ao modelo depois
      // dos DADOS. Na dúvida (`consultaPrevia` null), o modelo escolhe a consulta, como sempre.
      let previa = '';
      const hoje = diaLocal(agora);
      // Pedido de envio ao WhatsApp é uma ação: o começo pronto não ajuda.
      const pedidoDoComeco = PEDE_ENVIO.test(texto) ? null : pedidoDeAbertura(texto, hoje);
      // Pergunta sobre o ano, ou "o que ajustar/economizar", pede também o histórico mensal: os dois são lidos juntos.
      const provaveis = pedidoDoComeco && Array.isArray(pedidoDoComeco.fonte) ? pedidoDoComeco.fonte : consultasPrevias(texto, hoje);
      const achadas: unknown[] = [];
      if (provaveis.length > 0) {
        const lidas = await Promise.all(
          provaveis.map(async (c, i) => {
            try {
              const resultado = c.ferramenta === 'consultar_relatorio' ? await ferramentas.consultarRelatorio(c.pedido) : await ferramentas.consultarHistoricoMensal?.(c.pedido);
              achadas[i] = resultado;
              return resultado ? `\n\nCONSULTA JÁ FEITA NESTA RESPOSTA, ${c.ferramenta} ${JSON.stringify(c.pedido)} (${c.rotulo}). Se a pergunta é sobre esse período, use estes números direto, sem consultar de novo:\n${JSON.stringify(resultado)}` : '';
            } catch {
              return ''; // Sem a consulta prévia, o modelo pede sozinho, como sempre.
            }
          }),
        );
        previa = lidas.join('');
        etapa(`consulta prévia (${provaveis.map((c) => c.rotulo).join(' + ')})`);
      }
      // O começo da resposta (números e tabela) sai AGORA, escrito pelo servidor; o modelo escreve só a continuação.
      const abertura = pedidoDoComeco && escreverAbertura(pedidoDoComeco, { hoje: retrato.relatorioDeHoje, semana: retrato.relatorioDosUltimos7Dias, consultas: achadas }, hoje);
      if (abertura) {
        previa += continuacaoDa(abertura, pedidoDoComeco!.tipo);
        for (const pedaco of `${abertura}\n\n`.match(/[^\n]*\n?/g) ?? []) if (pedaco) aoTrecho?.(pedaco);
        etapas.push(`números na tela em ${Date.now() - inicio} ms (${pedidoDoComeco!.tipo})`);
      }
      // Com os números já na tela, a pergunta está respondida mesmo sem a análise (menos em "o que melhorar", que É a análise).
      const respondida = !!abertura && pedidoDoComeco!.tipo !== 'melhorar';
      const instrucoesDaResposta = instrucoes + previa;
      // As regras (sem os DADOS) e o que a pessoa escreveu: ali basta o número existir. Nos dados, ele tem que estar no lugar certo.
      const regras = instrucoes.slice(0, instrucoes.indexOf(MARCA_DOS_DADOS));
      // Pergunta de continuação não repete a máquina nem o dia: o que a conversa vinha dizendo serve de contexto.
      const contexto = (anterior?.mensagens ?? []).slice(-4).map((m) => m.texto).join('\n');
      const conferir = (escrito: string) =>
        conferirResposta(escrito, { dados: [retrato, ...consultas], textos: [regras, ...perguntas, ...anotacoes], pergunta: texto, contexto, ditoPelaPessoa: perguntas.slice(-2), hoje: diaLocal(agora), calculos });

      // Em fluxo, cada linha completa é conferida e sai na hora; a que não confere fecha a porta.
      const porta = aoTrecho ? new PortaDeLinhas(conferir, aoTrecho) : null;
      const gerar = async (): Promise<typeof resposta> => {
        if (!porta || !this.ia.transmitir) return separarSugestoes(await this.ia.responder(instrucoesDaResposta, conversa, ferramentas));
        let corte = new CortaSugestoes();
        const bruto = await this.ia.transmitir(
          instrucoesDaResposta,
          conversa,
          ferramentas,
          (t) => porta.empurrar(corte.empurrar(t)),
          () => {
            corte = new CortaSugestoes();
            porta.novaRodada();
          },
        );
        porta.empurrar(corte.terminar());
        return separarSugestoes(bruto);
      };
      try {
        resposta = await gerar();
      } catch (e) {
        // Os números já estão na tela: uma falha passageira do modelo não os transforma em erro.
        if (!respondida || !(e instanceof IaIndisponivel) || (e.motivo !== 'outro' && e.motivo !== 'limite')) throw e;
        anotarFalha(e, agora);
        etapas.push('o modelo falhou: ficou só o começo');
        resposta = { texto: '', sugestoes: [] };
      }
      etapa('1ª resposta');
      if (abertura) resposta.texto = semRepetir(resposta.texto, abertura);
      if (!resposta.texto && !respondida) throw new Error('Resposta vazia');
      let semFonte = conferir(resposta.texto);
      if (semFonte.length > 0) {
        // Com o motivo de cada recusa: é por ele que se vê se o modelo errou ou se a conferência foi rígida demais.
        etapas.push(`a conferência recusou ${semFonte.length} número(s): ${semFonte.slice(0, 6).join(' | ')}`);
        const ruins = linhasQueNaoConferem(resposta.texto, conferir);
        const sobrou = soOQueConfere(resposta.texto, conferir);
        // Números já respondidos pelo servidor, ou só um ou dois tópicos recusados: fica o que confere, na hora.
        if (respondida || (abertura && temConteudo(sobrou) && ruins.length <= TOPICOS_QUE_PODEM_SAIR) || daParaSoTirar(resposta.texto, ruins)) {
          etapas.push(`${ruins.length} linha(s) tirada(s), sem 2ª resposta`);
          resposta = { ...resposta, texto: temConteudo(sobrou) ? sobrou : '' };
          semFonte = [];
        }
      }
      if (semFonte.length > 0) {
        const ruins = linhasQueNaoConferem(resposta.texto, conferir);
        // Poucas linhas com problema: o modelo reescreve SÓ elas (uns poucos tokens, em vez da resposta inteira de novo, que
        // custava uns 15 s). Muitas, ou nenhuma linha sozinha com culpa: a resposta inteira de novo, como antes.
        const remendo = ruins.length > 0 && ruins.length <= LINHAS_PARA_REMENDAR;
        // A primeira resposta não é mostrada nem guardada enquanto não conferir.
        const aviso = remendo
          ? `[Conferência automática] A resposta acima NÃO foi mostrada. Os números destas linhas não conferem com os DADOS nem com as consultas (${semFonte.slice(0, 12).join('; ')}):\n${ruins.map((r) => `${r.n}: ${r.linha}`).join('\n')}\nReescreva SÓ essas linhas, com números que vierem dos DADOS ou das consultas (consulte ou use calcular se precisar; conta de cabeça não vale), cada número na linha que cita a máquina e o período dele. Número da fazenda inteira: escreva "a fazenda" ou "no total" na linha. Mantenha a forma da linha (linha de tabela continua linha de tabela, com as mesmas colunas; sem dado, "—"). Responda apenas com as linhas, uma por linha, no formato "número: texto novo". Para tirar uma linha, escreva "número:" sem nada. Não escreva mais nada.`
          : `[Conferência automática] A resposta acima NÃO foi mostrada. Estes números não conferem com os DADOS nem com as consultas: ${semFonte.slice(0, 12).join('; ')}. Responda de novo à minha última pergunta. Consulte o que faltar e use só números que vierem dos DADOS ou das consultas, escritos como vieram (pode arredondar), cada um na frase (ou na linha da tabela) que cita a máquina e o período a que ele pertence. Número da fazenda inteira: escreva "a fazenda" ou "no total" na mesma frase. Conta só com a ferramenta calcular, nunca de cabeça. O que não tiver, diga em uma frase que não tem. Não mencione esta conferência.`;
        const pedido = [...conversa, { papel: 'assistente' as const, texto: resposta.texto }, { papel: 'usuario' as const, texto: aviso }];
        let segunda: typeof resposta;
        if (remendo) {
          const correcao = await this.ia.responder(instrucoesDaResposta, pedido, ferramentas);
          const remendado = remendar(resposta.texto, correcao, ruins);
          etapas.push(`remendo de ${ruins.length} linha(s)${remendado === null ? ' sem nenhuma linha no formato' : ''}`);
          segunda = { ...resposta, texto: remendado ?? '' };
        } else {
          segunda = separarSugestoes(await this.ia.responder(instrucoesDaResposta, pedido, ferramentas));
        }
        etapa('2ª resposta');
        semFonte = segunda.texto ? conferir(segunda.texto) : semFonte;
        if (segunda.texto && semFonte.length === 0) resposta = segunda;
        else {
          anotarFalha(new Error(`resposta cortada pela conferência; números sem fonte: ${semFonte.join('; ')}`), agora);
          // Nunca devolve "não vou mostrar": fica o que conferiu (da segunda resposta ou, se dela não sobrou nada, da
          // primeira). Se nenhuma linha das duas tem fonte, vai o resumo de hoje, que o servidor monta dos mesmos dados.
          const sobra = [segunda.texto, resposta.texto].map((t) => (t ? soOQueConfere(t, conferir) : '')).find(temConteudo);
          resposta = { texto: sobra ?? (abertura ? '' : `${SO_O_CONFIRMADO} ${retrato.relatorioDeHoje.resumo}`), sugestoes: sobra ? segunda.sugestoes : [] };
        }
      }
      // O que ainda não saiu (o fim da resposta, ou ela inteira quando não houve fluxo). Se parte de uma resposta
      // recusada já saiu, nada mais é mandado: o texto final substitui o da tela quando a resposta termina.
      porta?.terminar(resposta.texto);
      if (abertura) resposta.texto = `${abertura}\n\n${resposta.texto}`.trim();
      this.log.log(`pergunta respondida em ${Date.now() - inicio} ms: ${etapas.join('; ')}`);
    } catch (erro) {
      this.log.warn(`pergunta falhou em ${Date.now() - inicio} ms: ${etapas.join('; ')}`);
      // Nada é gravado quando a IA falha: "tentar de novo" não duplica a pergunta.
      if (erro instanceof IaNaoConfigurada) {
        throw new ServiceUnavailableException({ codigo: 'IA_NAO_CONFIGURADA', mensagem: 'O assistente ainda não foi ligado neste servidor (falta a chave da IA).' });
      }
      const motivo = erro instanceof IaIndisponivel ? erro.motivo : 'outro';
      anotarFalha(erro, agora);
      // No "outro" o código do fornecedor vai junto: é a pista para quem administra o servidor.
      const pista = motivo === 'outro' && erro instanceof IaIndisponivel ? ` (erro ${erro.status ?? 'de conexão'})` : '';
      throw new BadGatewayException({ codigo: `IA_${motivo.toUpperCase()}`, mensagem: MENSAGEM_DA_FALHA[motivo] + pista });
    }

    // O modelo só escolhe identificadores; rótulo e rota saem da lista fixa do servidor.
    const atalhos = resolverAtalhos(resposta.atalhos ?? [], retrato.maquinas, dono.papel !== 'leitura');
    const id = await this.conversas.guardarTroca(dono, conversaId, texto, resposta.texto, atalhos);
    return { conversaId: id, texto: resposta.texto, sugestoes: resposta.sugestoes, atalhos };
  }

  /**
   * A única AÇÃO da IA: enviar o PDF de um relatório ao grupo do WhatsApp da fazenda (pedido do granjeiro, 23/11).
   * Travas, todas no servidor: (1) só existe o envio configurado; (2) só o administrador envia; (3) a PERGUNTA desta
   * vez tem que pedir o envio (o modelo não envia por conta própria nem por causa de fala antiga da conversa);
   * (4) o mesmo relatório sai uma vez só por resposta, mesmo que o modelo responda de novo depois da conferência.
   */
  private envioDa(dono: Dono, pergunta: string, agora: Date, anotar: (resultado: unknown) => void): Pick<Ferramentas, 'enviarRelatorioAoGrupo'> {
    const envio = this.envio;
    if (!envio) return {};
    const Pedido = z.object({ periodo: PeriodoSchema, data: DiaSchema.optional(), de: DiaSchema.optional(), maquinas: z.array(z.string().min(1).max(100)).min(1).max(50).optional() });
    const enviados = new Map<string, Promise<unknown>>();
    return {
      enviarRelatorioAoGrupo: async (pedido) => {
        const lido = Pedido.safeParse(pedido);
        if (!lido.success) return { erro: 'Pedido inválido: informe periodo (dia, semana, mes ou intervalo) e, se quiser, data no formato AAAA-MM-DD, de (primeiro dia, só no intervalo) e maquinas (lista de ids).' };
        if (dono.papel !== 'admin') return { erro: 'Só o administrador da fazenda envia relatório ao grupo. Nada foi enviado.' };
        if (!PEDE_ENVIO.test(pergunta)) return { erro: 'A pessoa não pediu, nesta pergunta, para enviar. Nada foi enviado. Pergunte se ela quer que você envie.' };
        const { periodo, maquinas, de } = lido.data;
        // Dia futuro vale hoje, como na consulta: o relatório enviado é o mesmo que a tela mostraria.
        const data = lido.data.data && lido.data.data <= diaLocal(agora) ? lido.data.data : undefined;
        const chave = `${periodo}/${de ?? ''}/${data ?? 'hoje'}/${[...(maquinas ?? [])].sort().join(',')}`;
        let feito = enviados.get(chave);
        if (!feito) {
          feito = envio
            .enviarAoGrupo(dono.orgId, periodo, data, maquinas, de)
            .then((r) => ({ enviado: true, grupo: r.grupoNome, periodo, data: data ?? diaLocal(agora) }))
            .catch((e: unknown) => {
              // O motivo que as telas mostram (WhatsApp não conectado, sem grupo, envio falhou), para a IA repetir.
              const corpo = e instanceof HttpException ? e.getResponse() : null;
              const mensagem = corpo && typeof corpo === 'object' && typeof (corpo as { mensagem?: unknown }).mensagem === 'string' ? (corpo as { mensagem: string }).mensagem : 'Não consegui enviar o relatório ao grupo agora.';
              return { erro: `${mensagem} Nada foi enviado.` };
            });
          enviados.set(chave, feito);
        }
        const resultado = await feito;
        anotar(resultado);
        return resultado;
      },
    };
  }

  /** O que o modelo pode buscar sozinho. Sempre da organização de quem perguntou, nunca de outra. */
  private ferramentasDa(orgId: string, agora: Date, anotar: (resultado: unknown) => void = () => undefined, fazerConta?: (pedido: unknown) => unknown, anotarTexto: (texto: string) => void = () => undefined): Ferramentas {
    const Pedido = z.object({ periodo: PeriodoSchema, data: DiaSchema.optional(), de: DiaSchema.optional(), maquinas: z.array(z.string().min(1).max(100)).min(1).max(50).optional() });
    const PedidoDeRegistros = z.object({ de: DiaSchema, ate: DiaSchema.optional(), talhao: z.string().min(1).max(100).optional() });
    const PedidoDeHistorico = z.object({ meses: z.number().int().min(1).max(24).optional() });
    const PedidoDeAnalise = z.object({ maquina: z.string().min(1).max(100), de: DiaSchema, ate: DiaSchema.optional() });
    const PedidoDePassagens = z.object({ de: DiaSchema, ate: DiaSchema.optional(), maquinas: z.array(z.string().min(1).max(100)).min(1).max(50).optional(), talhao: z.string().min(1).max(100).optional() });
    // Par { valor, anterior } sai com diferença e variação prontas; e todo resultado é anotado para a conferência.
    const entregar = async (resultado: Promise<unknown>) => {
      const pronto = comVariacoes(await resultado);
      anotar(pronto);
      return pronto;
    };
    const consultas: Required<Omit<Ferramentas, 'calcular' | 'enviarRelatorioAoGrupo' | 'consultarRegistrosDeCampo' | 'consultarTalhoes'>> = {
      consultarRelatorio: async (pedido) => {
        const lido = Pedido.safeParse(pedido);
        if (!lido.success) return { erro: 'Pedido inválido: informe periodo (dia, semana, mes ou intervalo) e, se quiser, data no formato AAAA-MM-DD, de (primeiro dia, só no intervalo) e maquinas (lista de ids).' };
        return semDesenhos(await this.relatorios.montar(orgId, lido.data.periodo, lido.data.data, agora, lido.data.maquinas, lido.data.de, true));
      },
      consultarHistoricoMensal: async (pedido) => {
        const lido = PedidoDeHistorico.safeParse(pedido ?? {});
        if (!lido.success) return { erro: 'Pedido inválido: informe meses como um número inteiro de 1 a 24.' };
        return this.historicoMensal(orgId, lido.data.meses ?? 6, agora);
      },
      consultarAnaliseDaMaquina: async (pedido) => {
        const lido = PedidoDeAnalise.safeParse(pedido);
        if (!lido.success) return { erro: 'Pedido inválido: informe maquina (id) e de (AAAA-MM-DD); ate é opcional.' };
        const analise = await this.maquinas.analise(orgId, lido.data.maquina, lido.data.de, lido.data.ate ?? lido.data.de, agora);
        // Com o NOME da máquina (é por ele que a conferência sabe de quem é cada número) e sem os ids das medições.
        const maquina = (await this.maquinas.listar(orgId, agora)).find((m) => m.id === analise.maquinaId)?.nome ?? analise.maquinaId;
        const base = { maquina, de: analise.de, ate: analise.ate };
        if (analise.grupos.length === 0) return { ...base, medicoes: [], aviso: 'A máquina não tem medições nesse período (sem telemetria ou não reportou).' };
        return { ...base, medicoes: analise.grupos.flatMap((g) => g.itens.map(({ id: _id, nome, ...item }) => ({ grupo: g.nome, medicao: nome, ...item }))) };
      },
      consultarPassagensNosTalhoes: async (pedido) => {
        const lido = PedidoDePassagens.safeParse(pedido);
        if (!lido.success) return { erro: 'Pedido inválido: informe de (AAAA-MM-DD); ate, maquinas (lista de ids) e talhao (nome) são opcionais.' };
        return this.maquinas.passagensNosTalhoes(orgId, lido.data.de, lido.data.ate ?? lido.data.de, { maquinaIds: lido.data.maquinas, talhao: lido.data.talhao }, agora);
      },
    };
    const PedidoDeTalhoes = z.object({ nome: z.string().max(100).optional() });
    const talhoesDaFazenda = async (pedido: unknown) => {
      const lido = PedidoDeTalhoes.safeParse(pedido ?? {});
      if (!lido.success) return { erro: 'Pedido inválido: nome (parte do nome do talhão) é opcional.' };
      const todos = await this.talhoes.listar(orgId);
      const procurado = semAcento(lido.data.nome ?? '');
      const achados = (procurado ? todos.filter((t) => semAcento(t.nome).includes(procurado)) : todos).sort((a, b) => b.areaHa - a.areaHa);
      const talhoes = achados.slice(0, TALHOES_POR_CONSULTA).map(({ contorno: _contorno, ...resto }) => resto);
      if (procurado && achados.length === 0) return { talhoes: [], talhoesNaFazenda: todos.length, aviso: `Nenhum talhão da fazenda tem "${lido.data.nome}" no nome.` };
      return { talhoes, encontrados: achados.length, talhoesNaFazenda: todos.length, ...(achados.length > talhoes.length ? { aviso: `Vieram os ${talhoes.length} maiores de ${achados.length}. Consulte pelo nome para ver um talhão que não está aqui.` } : {}) };
    };
    return {
      consultarTalhoes: (pedido) => entregar(talhoesDaFazenda(pedido)),
      consultarPassagensNosTalhoes: (pedido) => entregar(consultas.consultarPassagensNosTalhoes(pedido)),
      consultarRelatorio: (pedido) => entregar(consultas.consultarRelatorio(pedido)),
      consultarHistoricoMensal: (pedido) => entregar(consultas.consultarHistoricoMensal(pedido)),
      consultarAnaliseDaMaquina: (pedido) => entregar(consultas.consultarAnaliseDaMaquina(pedido)),
      ...(this.registros
        ? {
            consultarRegistrosDeCampo: async (pedido: unknown) => {
              const lido = PedidoDeRegistros.safeParse(pedido);
              if (!lido.success) return { erro: 'Pedido inválido: informe de (AAAA-MM-DD); ate (AAAA-MM-DD) e talhao (nome) são opcionais.' };
              const resultado = await this.registros!.paraAIa(orgId, lido.data.de, lido.data.ate ?? diaLocal(agora), lido.data.talhao);
              // Vai para a conferência como TEXTO (o que alguém escreveu), não como número calculado pelo sistema.
              anotarTexto(JSON.stringify(resultado));
              return resultado;
            },
          }
        : {}),
      ...(fazerConta ? { calcular: async (pedido: unknown) => fazerConta(pedido) } : {}),
    };
  }

  /**
   * Um mês por linha, dos últimos `meses` meses (contando o atual), com o total do período já somado. Cada mês é o
   * MESMO relatório da aba Relatórios (área, horas, litros, consumo, tempo parado, cada máquina), então o número que a
   * IA diz é o que a tela mostra. O detalhe do motor (trabalhando, ocioso, transporte) vem dos dias guardados do
   * Analisador da Máquina. Toda soma é feita aqui; o modelo só lê.
   */
  async historicoMensal(orgId: string, meses: number, agora = new Date()) {
    const hoje = diaLocal(agora);
    const lista: { mes: string; ultimoDia: string }[] = [];
    for (let n = meses - 1; n >= 0; n--) {
      const primeiro = new Date(`${hoje.slice(0, 7)}-01T12:00:00Z`);
      primeiro.setUTCMonth(primeiro.getUTCMonth() - n);
      const ultimo = new Date(primeiro);
      ultimo.setUTCMonth(ultimo.getUTCMonth() + 1, 0);
      const fim = ultimo.toISOString().slice(0, 10);
      lista.push({ mes: fim.slice(0, 7), ultimoDia: fim > hoje ? hoje : fim });
    }
    const desde = `${lista[0]!.mes}-01`;
    const casas = (valor: number, n = 1) => Math.round(valor * 10 ** n) / 10 ** n;

    // Três meses de cada vez: cada relatório de mês lê centenas de dias de máquina.
    const relatorios: Awaited<ReturnType<RelatoriosService['montar']>>[] = [];
    for (let i = 0; i < lista.length; i += 3) relatorios.push(...(await Promise.all(lista.slice(i, i + 3).map((m) => this.totaisDoMes(orgId, m.ultimoDia, agora)))));
    const doMotor = new Map<string, ConsumoDoMes[]>();
    for (const linha of await this.consumo.porMes(orgId, desde).catch(() => [] as ConsumoDoMes[])) doMotor.set(linha.mes, [...(doMotor.get(linha.mes) ?? []), linha]);
    const somaDoMotor = (linhas: ConsumoDoMes[], campo: 'litrosTrabalhando' | 'litrosOcioso' | 'litrosTransporte' | 'horasTrabalhando' | 'horasOcioso' | 'horasTransporte') => casas(linhas.reduce((soma, l) => soma + l[campo], 0));

    const porMes = lista.map(({ mes }, i) => {
      const r = relatorios[i]!;
      const motor = doMotor.get(mes) ?? [];
      return {
        mes,
        // O mês atual ainda está em andamento: comparar com um mês fechado exige dizer isso.
        emAndamento: mes === hoje.slice(0, 7),
        de: r.inicio,
        ate: r.fim,
        areaHa: r.indicadores.areaHa.valor,
        areaForaDosTalhoesHa: r.indicadores.areaForaDosTalhoesHa,
        horas: r.indicadores.horas.valor,
        litros: r.indicadores.litros.valor,
        consumoLPorHora: r.indicadores.consumoLPorHora.valor,
        consumoLPorHa: r.indicadores.consumoLPorHa.valor,
        paradoMin: r.indicadores.paradoMin.valor,
        litrosEstimados: r.combustivelEstimado,
        // Só quando o Analisador da Máquina tem o mês guardado; nulo = sem esse detalhe.
        motorPorEstado:
          motor.length > 0
            ? {
                litrosTrabalhando: somaDoMotor(motor, 'litrosTrabalhando'),
                litrosOcioso: somaDoMotor(motor, 'litrosOcioso'),
                litrosTransporte: somaDoMotor(motor, 'litrosTransporte'),
                horasTrabalhando: somaDoMotor(motor, 'horasTrabalhando'),
                horasOcioso: somaDoMotor(motor, 'horasOcioso'),
                horasTransporte: somaDoMotor(motor, 'horasTransporte'),
              }
            : null,
        porMaquina: r.porMaquina.map((m) => ({ maquinaId: m.maquinaId, nome: m.nome, areaHa: m.areaHa, horas: m.horas, litros: m.litros, consumoLPorHora: m.consumoLPorHora, consumoLPorHa: m.consumoLPorHa, paradoMin: m.paradoMin })),
      };
    });

    // Total do período somado aqui, para o modelo não somar doze números. Litros: só os meses com leitura.
    const comLitros = porMes.filter((m) => m.litros !== null);
    return {
      desde,
      ate: hoje,
      fonte: 'Os mesmos relatórios mensais da aba Relatórios, um por mês',
      total: {
        meses: porMes.length,
        areaHa: casas(porMes.reduce((soma, m) => soma + m.areaHa, 0)),
        areaForaDosTalhoesHa: casas(porMes.reduce((soma, m) => soma + m.areaForaDosTalhoesHa, 0)),
        horas: casas(porMes.reduce((soma, m) => soma + m.horas, 0)),
        paradoMin: porMes.reduce((soma, m) => soma + m.paradoMin, 0),
        litros: comLitros.length > 0 ? comLitros.reduce((soma, m) => soma + (m.litros ?? 0), 0) : null,
        mesesSemLeituraDeCombustivel: porMes.filter((m) => m.litros === null).map((m) => m.mes),
        mesesSemArea: porMes.filter((m) => m.areaHa === 0).map((m) => m.mes),
      },
      meses: porMes,
    };
  }

  /**
   * Os totais de um mês. Mês já fechado quase não muda: fica guardado 10 min, para a pergunta seguinte sobre o ano (ou o
   * "tentar de novo") não reler doze meses. O mês atual e o que terminou há poucos dias são lidos sempre.
   */
  private totaisDoMes(orgId: string, ultimoDia: string, agora: Date): ReturnType<RelatoriosService['montar']> {
    const ler = () => this.relatorios.montar(orgId, 'mes', ultimoDia, agora, undefined, undefined, 'totais');
    if (agora.getTime() - Date.parse(`${ultimoDia}T12:00:00Z`) < 7 * 86_400_000) return ler();
    for (const [k, v] of this.mesesFechados) if (v.ate <= Date.now()) this.mesesFechados.delete(k);
    const chave = `${orgId}|${ultimoDia}`;
    const guardado = this.mesesFechados.get(chave);
    if (guardado) return guardado.totais;
    const totais = ler().catch((e) => {
      this.mesesFechados.delete(chave);
      throw e;
    });
    this.mesesFechados.set(chave, { ate: Date.now() + 10 * 60_000, totais });
    return totais;
  }

  private readonly mesesFechados = new Map<string, { ate: number; totais: ReturnType<RelatoriosService['montar']> }>();

  listarConversas(dono: Dono, pular = 0): Promise<PaginaDeConversas> {
    return this.conversas.listar(dono, pular);
  }

  async abrirConversa(dono: Dono, id: string, trecho: { limite: number; antes?: number } = { limite: 30 }): Promise<Conversa> {
    const conversa = await this.conversas.buscar(dono, id, trecho);
    if (!conversa) throw naoEncontrada();
    return conversa;
  }

  async apagarConversa(dono: Dono, id: string): Promise<void> {
    if (!(await this.conversas.apagar(dono, id))) throw naoEncontrada();
  }

  /**
   * Tudo que o assistente pode saber, só da organização de quem pergunta, já calculado pelos
   * outros serviços. Sem contornos nem coordenadas: não ajudam a responder e só gastam contexto.
   */
  private retratoDaFazenda(orgId: string, agora: Date) {
    // O retrato é o mesmo para perguntas seguidas: guardado 30 s, e quem pergunta junto divide a mesma montagem.
    // Assim a pergunta vai direto ao modelo, sem refazer painel, máquinas, talhões e dois relatórios a cada vez.
    const guardado = this.retratos.get(orgId);
    if (guardado && guardado.ate > Date.now()) return guardado.retrato;
    const retrato = this.montarRetrato(orgId, agora).catch((e) => {
      this.retratos.delete(orgId);
      throw e;
    });
    this.retratos.set(orgId, { ate: Date.now() + 30_000, retrato });
    return retrato;
  }

  private readonly retratos = new Map<string, { ate: number; retrato: ReturnType<AssistenteService['montarRetrato']> }>();

  private async montarRetrato(orgId: string, agora: Date) {
    const [painel, maquinas, talhoes, dia, semana, escala] = await Promise.all([
      this.painel.montar(orgId),
      this.maquinas.listar(orgId, agora),
      this.talhoes.listar(orgId),
      // Sem os desenhos dos talhões: `semDesenhos` os jogaria fora logo abaixo.
      this.relatorios.montar(orgId, 'dia', undefined, agora, undefined, undefined, true),
      this.relatorios.montar(orgId, 'semana', undefined, agora, undefined, undefined, true),
      // A escala não pode derrubar a resposta: sem ela, a IA só fica sem saber quem está em cada turno.
      this.escala.deHoje(orgId, agora).catch(() => null),
    ]);
    return {
      fazenda: painel.fazendaNome,
      operacaoEmAndamento: painel.operacaoAtual,
      maquinas: maquinas.map(({ posicao: _posicao, numeroSerie: _serie, ...resto }) => resto),
      // Lista inteira só em fazenda pequena. Na grande (centenas de talhões) ela pesava em TODA pergunta, mesmo nas
      // que não falam de talhão: vai o resumo, e o modelo busca o talhão com `consultar_talhoes`.
      talhoes:
        talhoes.length <= TALHOES_NOS_DADOS
          ? talhoes.map(({ contorno: _contorno, ...resto }) => resto)
          : {
              quantidade: talhoes.length,
              areaTotalHa: Math.round(talhoes.reduce((soma, t) => soma + t.areaHa, 0) * 10) / 10,
              emOperacao: talhoes.filter((t) => t.operacao !== null).slice(0, TALHOES_NOS_DADOS).map(({ contorno: _contorno, ...resto }) => resto),
              comoVerOsOutros: 'consultar_talhoes',
            },
      // Quem opera cada máquina hoje, por turno ("definida": false = sugestão ainda não confirmada pelo administrador).
      escalaDeHoje: (escala?.itens ?? []).filter((i) => i.operador).map((i) => ({ maquinaNome: i.maquinaNome, turno: i.turno, operador: i.operador, tarefa: i.tarefa, talhao: i.talhaoNome, definida: i.definida, enviada: i.enviadaEm !== null })),
      relatorioDeHoje: semDesenhos(dia),
      relatorioDosUltimos7Dias: semDesenhos(semana),
    };
  }
}
