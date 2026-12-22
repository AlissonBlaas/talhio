import { Logger } from '@nestjs/common';
import type { Mensagem } from '@talhio/shared';
import OpenAI from 'openai';

import {
  atenderConsulta,
  blocosDasInstrucoes,
  ferramentasOferecidas,
  IaIndisponivel,
  LIMITE_DE_SAIDA,
  RESPONDA_AGORA,
  RODADAS_DE_CONSULTA,
  TEMPO_DE_CONSULTA_MS,
  TETO_DO_PEDIDO_MS,
  type Ferramentas,
  type ModeloIa,
  type MotivoDaFalha,
} from './modelo-ia.js';

type Resposta = OpenAI.Responses.Response;
type Item = OpenAI.Responses.ResponseInputItem;

/** A resposta começou e não terminou (conexão perdida ou falha do lado da OpenAI): vale pedir de novo uma vez. */
class CaiuNoMeio extends Error {}

/** Parâmetro opcional que o modelo mandou vazio (null, "" ou []) é o mesmo que não mandar. */
function semVazios(argumentos: string): unknown {
  let lido: unknown;
  try {
    lido = JSON.parse(argumentos || '{}');
  } catch {
    return {}; // A ferramenta responde que o pedido é inválido, e o modelo corrige.
  }
  if (typeof lido !== 'object' || lido === null || Array.isArray(lido)) return lido;
  return Object.fromEntries(Object.entries(lido).filter(([, v]) => v !== null && v !== '' && !(Array.isArray(v) && v.length === 0)));
}

/** O texto que vale como resposta: sem o comentário ("vou consultar...") que o modelo marca à parte. */
function textoFinal(resposta: Resposta): string {
  return resposta.output
    .flatMap((item) => (item.type === 'message' && item.phase !== 'commentary' ? item.content : []))
    .map((parte) => (parte.type === 'output_text' ? parte.text : ''))
    .join('')
    .trim();
}

function motivoDe(status: number | undefined, codigo: string, detalhe: string): MotivoDaFalha {
  if (/insufficient_quota|billing/i.test(`${codigo} ${detalhe}`)) return 'credito';
  if (status === 401 || status === 403) return 'chave';
  if (status === 404 || codigo === 'model_not_found') return 'modelo';
  if (status === 429 || codigo === 'rate_limit_exceeded') return 'limite';
  return 'outro';
}

/**
 * GPT, pela Responses API da OpenAI (GPT-5.6 ou mais novo, por causa das marcas de cache). Mesmo comportamento do
 * `IaAnthropic`: mesmas ferramentas, mesmos limites, mesma linha no log. Nada fica guardado na conta (`store: false`);
 * o raciocínio volta cifrado e segue junto para a rodada seguinte.
 */
export class IaOpenAi implements ModeloIa {
  private readonly cliente: OpenAI;
  private readonly log = new Logger('IA');

  constructor(
    chave: string,
    private readonly modelo: string,
    private readonly raciocinio: 'none' | 'low' | 'medium' | 'high' = 'low',
  ) {
    this.cliente = new OpenAI({ apiKey: chave, timeout: 45_000, maxRetries: 1 });
  }

  responder(instrucoes: string, conversa: Mensagem[], ferramentas?: Ferramentas): Promise<string> {
    return this.executar(instrucoes, conversa, ferramentas);
  }

  transmitir(instrucoes: string, conversa: Mensagem[], ferramentas: Ferramentas | undefined, aoTrecho: (texto: string) => void, aoNovaRodada?: () => void): Promise<string> {
    return this.executar(instrucoes, conversa, ferramentas, aoTrecho, aoNovaRodada);
  }

  private async executar(instrucoes: string, conversa: Mensagem[], ferramentas?: Ferramentas, aoTrecho?: (texto: string) => void, aoNovaRodada?: () => void): Promise<string> {
    const etapas: string[] = [];
    const inicio = Date.now();
    try {
      const oferecidas = ferramentas ? ferramentasOferecidas(ferramentas) : [];
      const tools: OpenAI.Responses.FunctionTool[] = oferecidas.map(({ definicao }) => ({
        type: 'function',
        name: definicao.name,
        description: definicao.description,
        parameters: definicao.input_schema,
        strict: false, // Os parâmetros opcionais continuam opcionais; quem confere o pedido é o serviço.
      }));
      // Mesmos blocos do Claude: o fixo e o do momento, cada um com a sua marca de cache.
      const entrada: Item[] = [
        { role: 'developer', content: blocosDasInstrucoes(instrucoes).map(({ text }) => ({ type: 'input_text' as const, text, prompt_cache_breakpoint: { mode: 'explicit' as const } })) },
        ...conversa.map((m) => ({ role: m.papel === 'usuario' ? ('user' as const) : ('assistant' as const), content: m.texto })),
      ];
      let mostrado = false;
      // Uma resposta que já apareceu na tela e caiu no meio é refeita calada: o texto final substitui o da tela.
      let calado = false;

      const pedirUmaVez = async (encerrar: boolean): Promise<Resposta> => {
        const comeco = Date.now();
        const controle = new AbortController();
        const teto = setTimeout(() => controle.abort(), TETO_DO_PEDIDO_MS);
        let primeiroTexto: number | null = null;
        let comentario = false;
        let fim: Resposta | null = null;
        try {
          const fluxo = await this.cliente.responses.create(
            {
              model: this.modelo,
              input: entrada,
              stream: true,
              store: false,
              include: ['reasoning.encrypted_content'],
              reasoning: { effort: this.raciocinio },
              max_output_tokens: LIMITE_DE_SAIDA,
              ...(tools.length ? { tools, tool_choice: encerrar ? ('none' as const) : ('auto' as const) } : {}),
            },
            { signal: controle.signal },
          );
          try {
            for await (const evento of fluxo) {
              if (evento.type === 'response.output_item.added') comentario = evento.item.type === 'message' && evento.item.phase === 'commentary';
              else if (evento.type === 'response.output_text.delta' && !comentario) {
                primeiroTexto ??= Date.now() - comeco;
                if (aoTrecho && !calado) {
                  mostrado = true;
                  aoTrecho(evento.delta);
                }
              } else if (evento.type === 'response.completed' || evento.type === 'response.incomplete' || evento.type === 'response.failed') fim = evento.response;
            }
          } catch (e) {
            if (controle.signal.aborted) throw e;
            const codigo = e instanceof OpenAI.APIError ? String(e.code ?? '') : '';
            const detalhe = e instanceof Error ? e.message : String(e);
            // Limite e crédito não melhoram pedindo de novo na mesma hora.
            if (motivoDe(undefined, codigo, detalhe) !== 'outro') throw e;
            throw new CaiuNoMeio(detalhe);
          }
        } finally {
          clearTimeout(teto);
        }
        if (controle.signal.aborted) throw new Error(`passou de ${TETO_DO_PEDIDO_MS / 1000} s`);
        if (!fim) throw new CaiuNoMeio('o fluxo terminou sem a resposta');
        if (fim.status === 'failed') {
          const { code, message } = fim.error ?? { code: 'server_error', message: 'sem detalhe' };
          if (code === 'server_error') throw new CaiuNoMeio(message);
          throw new IaIndisponivel(`modelo ${this.modelo}: ${code}: ${message.slice(0, 300)}`, motivoDe(undefined, code, message));
        }
        const uso = fim.usage;
        if (uso) {
          const lido = uso.input_tokens_details?.cached_tokens ?? 0;
          const gravado = uso.input_tokens_details?.cache_write_tokens ?? 0;
          etapas.push(
            `modelo ${Date.now() - comeco} ms (entrada ${Math.max(0, uso.input_tokens - lido - gravado)} + cache lido ${lido} + cache gravado ${gravado}, saída ${uso.output_tokens}, raciocínio ${uso.output_tokens_details?.reasoning_tokens ?? 0}${primeiroTexto === null ? '' : `, texto começou em ${primeiroTexto} ms`})`,
          );
        }
        return fim;
      };

      const pedir = async (encerrar = false): Promise<Resposta> => {
        for (let tentativa = 1; ; tentativa++) {
          try {
            return await pedirUmaVez(encerrar);
          } catch (e) {
            if (tentativa > 1 || !(e instanceof CaiuNoMeio)) throw e;
            etapas.push(`a resposta caiu no meio (${e.message.slice(0, 120)}), pedida de novo`);
            if (mostrado) calado = true;
          }
        }
      };

      let resposta = await pedir();
      for (let rodada = 0; rodada < RODADAS_DE_CONSULTA; rodada++) {
        const pedidos = resposta.status === 'completed' ? resposta.output.filter((i) => i.type === 'function_call') : [];
        if (pedidos.length === 0) break;
        const resultados = await Promise.all(
          pedidos.map(async (pedido): Promise<Item> => {
            const { escrito, etapa } = await atenderConsulta(oferecidas, pedido.name, semVazios(pedido.arguments));
            etapas.push(etapa);
            return { type: 'function_call_output', call_id: pedido.call_id, output: escrito };
          }),
        );
        const encerrar = rodada + 1 >= RODADAS_DE_CONSULTA || Date.now() - inicio > TEMPO_DE_CONSULTA_MS;
        if (encerrar) etapas.push('sem mais consultas');
        // Tudo que o modelo devolveu (raciocínio cifrado incluído) volta como veio, na mesma ordem.
        entrada.push(...(resposta.output as Item[]), ...resultados, ...(encerrar ? [{ role: 'user' as const, content: RESPONDA_AGORA }] : []));
        // O texto antes da consulta era rascunho: a tela recomeça.
        aoNovaRodada?.();
        resposta = await pedir(encerrar);
      }
      const final = textoFinal(resposta);
      this.log.log(`resposta em ${Date.now() - inicio} ms (${this.modelo}, raciocínio ${this.raciocinio}): ${etapas.join('; ')}`);
      if (!final || resposta.status !== 'completed') {
        throw new Error(`resposta ${final ? 'cortada' : 'vazia'} (${resposta.incomplete_details?.reason ?? resposta.status}; ${resposta.usage?.output_tokens ?? '?'} tokens de saída)`);
      }
      return final;
    } catch (erro) {
      if (etapas.length) this.log.warn(`falhou depois de ${Date.now() - inicio} ms (${this.modelo}): ${etapas.join('; ')}`);
      if (erro instanceof IaIndisponivel) throw erro;
      const status = erro instanceof OpenAI.APIError ? erro.status : undefined;
      const codigo = erro instanceof OpenAI.APIError ? String(erro.code ?? '') : '';
      const detalhe = erro instanceof Error ? erro.message : String(erro);
      const motivo = motivoDe(status, codigo, detalhe);
      throw new IaIndisponivel(`${motivo}; HTTP ${status ?? 'sem resposta'}; modelo ${this.modelo}: ${detalhe.slice(0, 300)}`, motivo, status);
    }
  }
}
