import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { IaAnthropic } from './modelo-ia.js';

type Corpo = { thinking?: object; output_config?: object; tool_choice?: { type: string }; messages: { role: string; content: unknown }[] };
type Resposta = { texto?: string; ferramenta?: boolean; cai?: 'conexao' | 'sobrecarga' };

/** Um fornecedor de mentira que fala o mesmo protocolo em fluxo, para testar o cliente de verdade. */
async function fornecedor(responder: (corpo: Corpo, n: number) => Resposta) {
  const pedidos: Corpo[] = [];
  const servidor: Server = createServer((req, res) => {
    let bruto = '';
    req.on('data', (d) => (bruto += d));
    req.on('end', () => {
      const corpo = JSON.parse(bruto) as Corpo;
      pedidos.push(corpo);
      const r = responder(corpo, pedidos.length);
      const evento = (type: string, dados: object) => res.write(`event: ${type}\ndata: ${JSON.stringify({ type, ...dados })}\n\n`);
      res.writeHead(200, { 'content-type': 'text/event-stream' });
      evento('message_start', { message: { id: 'm', type: 'message', role: 'assistant', model: 'x', content: [], stop_reason: null, stop_sequence: null, usage: { input_tokens: 1, output_tokens: 1 } } });
      if (r.texto) {
        evento('content_block_start', { index: 0, content_block: { type: 'text', text: '' } });
        evento('content_block_delta', { index: 0, delta: { type: 'text_delta', text: r.texto } });
      }
      if (r.cai === 'conexao') return void setTimeout(() => res.destroy(), 30);
      if (r.cai === 'sobrecarga') {
        evento('error', { error: { type: 'overloaded_error', message: 'Overloaded' } });
        return void res.end();
      }
      if (r.ferramenta) {
        evento('content_block_start', { index: 0, content_block: { type: 'tool_use', id: `t${pedidos.length}`, name: 'consultar_relatorio', input: {} } });
        evento('content_block_delta', { index: 0, delta: { type: 'input_json_delta', partial_json: '{"periodo":"mes"}' } });
      }
      evento('content_block_stop', { index: 0 });
      evento('message_delta', { delta: { stop_reason: r.ferramenta ? 'tool_use' : 'end_turn', stop_sequence: null }, usage: { output_tokens: 5 } });
      evento('message_stop', {});
      res.end();
    });
  });
  await new Promise<void>((ok) => servidor.listen(0, '127.0.0.1', ok));
  vi.stubEnv('ANTHROPIC_BASE_URL', `http://127.0.0.1:${(servidor.address() as AddressInfo).port}`);
  return { pedidos, ia: new IaAnthropic('chave-de-teste', 'modelo-de-teste'), fechar: () => new Promise((ok) => servidor.close(ok)) };
}

const CONVERSA = [{ papel: 'usuario' as const, texto: 'O que ajustar?' }];
const FERRAMENTAS = { consultarRelatorio: async () => ({ ok: true }) };

describe('IaAnthropic: a pergunta não termina em erro à toa', () => {
  afterEach(() => vi.unstubAllEnvs());

  it('modelo que só pede consultas é obrigado a responder com o que tem', async () => {
    const f = await fornecedor((corpo) => (corpo.tool_choice?.type === 'none' ? { texto: 'Resposta com o que veio.' } : { ferramenta: true }));
    expect(await f.ia.transmitir('Regras.', CONVERSA, FERRAMENTAS, () => undefined)).toBe('Resposta com o que veio.');
    expect(f.pedidos).toHaveLength(9);
    expect(JSON.stringify(f.pedidos.at(-1)!.messages.at(-1))).toContain('Acabaram as consultas');
    expect(f.pedidos.slice(0, -1).every((p) => p.tool_choice === undefined)).toBe(true);
    await f.fechar();
  });

  it.each(['conexao', 'sobrecarga'] as const)('resposta que cai no meio (%s) é pedida de novo, sem repetir texto na tela', async (cai) => {
    const f = await fornecedor((_corpo, n) => (n === 1 ? { texto: 'Come', cai } : { texto: 'Resposta inteira.' }));
    const trechos: string[] = [];
    expect(await f.ia.transmitir('Regras.', CONVERSA, FERRAMENTAS, (t) => trechos.push(t))).toBe('Resposta inteira.');
    expect(trechos.join('')).toBe('Come');
    expect(f.pedidos).toHaveLength(2);
    await f.fechar();
  });

  it('caiu duas vezes seguidas: aí sim é erro', async () => {
    const f = await fornecedor(() => ({ texto: 'Come', cai: 'sobrecarga' }));
    await expect(f.ia.responder('Regras.', CONVERSA, FERRAMENTAS)).rejects.toThrow();
    expect(f.pedidos).toHaveLength(2);
    await f.fechar();
  });

  it.each([
    ['medium', undefined, undefined],
    ['low', undefined, { effort: 'low' }],
    ['none', { type: 'disabled' }, undefined],
  ] as const)('raciocínio %s vai no pedido; o padrão não manda nada', async (raciocinio, thinking, output_config) => {
    const f = await fornecedor(() => ({ texto: 'Certo.' }));
    await new IaAnthropic('chave-de-teste', 'modelo-de-teste', raciocinio).responder('Regras.', CONVERSA);
    expect(f.pedidos[0]!.thinking).toEqual(thinking);
    expect(f.pedidos[0]!.output_config).toEqual(output_config);
    await f.fechar();
  });
});
