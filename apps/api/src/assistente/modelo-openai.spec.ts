import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { carregarConfig } from '../core/config.js';
import { criarModeloIa } from './ia.module.js';
import { MARCA_DO_MOMENTO } from './instrucoes.js';
import { IaAnthropic, IaDesligada } from './modelo-ia.js';
import { IaOpenAi } from './modelo-openai.js';

type Item = { type?: string; role?: string; phase?: string; content?: unknown; call_id?: string; output?: string };
type Corpo = { store: boolean; tool_choice?: string; tools?: { name: string; strict: boolean }[]; input: Item[]; reasoning: { effort: string } };
type Resposta = { texto?: string; comentario?: string; pede?: object; cai?: 'conexao' | 'servidor'; http?: { status: number; code: string }; cortada?: boolean };

/** Uma OpenAI de mentira que fala o mesmo protocolo em fluxo, para testar o cliente de verdade. */
async function fornecedor(responder: (corpo: Corpo, n: number) => Resposta) {
  const pedidos: Corpo[] = [];
  const servidor: Server = createServer((req, res) => {
    let bruto = '';
    req.on('data', (d) => (bruto += d));
    req.on('end', () => {
      const corpo = JSON.parse(bruto) as Corpo;
      pedidos.push(corpo);
      const r = responder(corpo, pedidos.length);
      if (r.http) {
        res.writeHead(r.http.status, { 'content-type': 'application/json', 'x-should-retry': 'false' });
        return void res.end(JSON.stringify({ error: { message: 'recusado', code: r.http.code, type: r.http.code } }));
      }
      const evento = (type: string, dados: object) => res.write(`event: ${type}\ndata: ${JSON.stringify({ type, ...dados })}\n\n`);
      res.writeHead(200, { 'content-type': 'text/event-stream' });
      const output: object[] = [{ type: 'reasoning', id: 'rs', summary: [], encrypted_content: 'cifrado' }];
      for (const [phase, text] of [['commentary', r.comentario], ['final_answer', r.texto]] as const) {
        if (!text) continue;
        const item = { type: 'message', id: phase, role: 'assistant', status: 'completed', phase, content: [{ type: 'output_text', text, annotations: [] }] };
        evento('response.output_item.added', { output_index: output.length, item: { ...item, content: [] } });
        evento('response.output_text.delta', { item_id: phase, delta: text });
        output.push(item);
      }
      if (r.cai === 'conexao') return void setTimeout(() => res.destroy(), 30);
      if (r.pede) output.push({ type: 'function_call', id: 'fc', call_id: `c${pedidos.length}`, name: 'consultar_relatorio', arguments: JSON.stringify(r.pede), status: 'completed' });
      const usage = { input_tokens: 100, input_tokens_details: { cached_tokens: 60, cache_write_tokens: 30 }, output_tokens: 5, output_tokens_details: { reasoning_tokens: 2 }, total_tokens: 105 };
      const status = r.cai === 'servidor' ? 'failed' : r.cortada ? 'incomplete' : 'completed';
      evento(`response.${status}`, { response: { id: 'r', status, output, usage, error: r.cai ? { code: 'server_error', message: 'caiu' } : null, incomplete_details: r.cortada ? { reason: 'max_output_tokens' } : null } });
      res.end();
    });
  });
  await new Promise<void>((ok) => servidor.listen(0, '127.0.0.1', ok));
  vi.stubEnv('OPENAI_BASE_URL', `http://127.0.0.1:${(servidor.address() as AddressInfo).port}/v1`);
  return { pedidos, ia: new IaOpenAi('chave-de-teste', 'modelo-de-teste', 'low'), fechar: () => new Promise((ok) => servidor.close(ok)) };
}

const CONVERSA = [{ papel: 'usuario' as const, texto: 'Como foi hoje?' }];

describe('IaOpenAi', () => {
  afterEach(() => vi.unstubAllEnvs());

  it('consulta, devolve o resultado com o raciocínio junto e responde só com o texto final', async () => {
    const f = await fornecedor((_c, n) => (n === 1 ? { comentario: 'Vou ver.', pede: { periodo: 'dia', data: '', maquinas: [] } } : { comentario: 'Pronto.', texto: 'Foram 10 ha.' }));
    const consultarRelatorio = vi.fn(async () => ({ areaHa: 10 }));
    const trechos: string[] = [];
    const novaRodada = vi.fn();
    expect(await f.ia.transmitir(`Regras.\n\n${MARCA_DO_MOMENTO} 10h`, CONVERSA, { consultarRelatorio }, (t) => trechos.push(t), novaRodada)).toBe('Foram 10 ha.');
    expect(trechos).toEqual(['Foram 10 ha.']);
    expect(novaRodada).toHaveBeenCalledTimes(1);
    // Opcional que veio vazio não chega ao serviço.
    expect(consultarRelatorio).toHaveBeenCalledWith({ periodo: 'dia' });
    const [primeiro, segundo] = f.pedidos as [Corpo, Corpo];
    expect(primeiro.store).toBe(false);
    expect(primeiro.tools![0]).toMatchObject({ name: 'consultar_relatorio', strict: false });
    expect(primeiro.input[0]).toMatchObject({ role: 'developer', content: [{ text: 'Regras.', prompt_cache_breakpoint: { mode: 'explicit' } }, { text: `${MARCA_DO_MOMENTO} 10h` }] });
    expect(segundo.input.slice(2).map((i) => i.type)).toEqual(['reasoning', 'message', 'function_call', 'function_call_output']);
    expect(segundo.input[3]!.phase).toBe('commentary');
    expect(segundo.input.at(-1)).toMatchObject({ call_id: 'c1', output: '{"areaHa":10}' });
    await f.fechar();
  });

  it('modelo que só pede consultas é obrigado a responder com o que tem', async () => {
    const f = await fornecedor((c) => (c.tool_choice === 'none' ? { texto: 'Resposta com o que veio.' } : { pede: { periodo: 'mes' } }));
    expect(await f.ia.responder('Regras.', CONVERSA, { consultarRelatorio: async () => ({ ok: true }) })).toBe('Resposta com o que veio.');
    expect(f.pedidos).toHaveLength(9);
    expect(JSON.stringify(f.pedidos.at(-1)!.input.at(-1))).toContain('Acabaram as consultas');
    await f.fechar();
  });

  it.each(['conexao', 'servidor'] as const)('resposta que cai no meio (%s) é pedida de novo, sem repetir texto na tela', async (cai) => {
    const f = await fornecedor((_c, n) => (n === 1 ? { texto: 'Come', cai } : { texto: 'Resposta inteira.' }));
    const trechos: string[] = [];
    expect(await f.ia.transmitir('Regras.', CONVERSA, undefined, (t) => trechos.push(t))).toBe('Resposta inteira.');
    expect(trechos.join('')).toBe('Come');
    expect(f.pedidos).toHaveLength(2);
    await f.fechar();
  });

  it('resposta cortada no limite é erro, não texto pela metade', async () => {
    const f = await fornecedor(() => ({ texto: 'Meia', cortada: true }));
    await expect(f.ia.responder('Regras.', CONVERSA)).rejects.toMatchObject({ motivo: 'outro' });
    await f.fechar();
  });

  it.each([
    [401, 'invalid_api_key', 'chave'],
    [429, 'insufficient_quota', 'credito'],
    [429, 'rate_limit_exceeded', 'limite'],
    [404, 'model_not_found', 'modelo'],
  ] as const)('HTTP %i %s vira o motivo "%s"', async (status, code, motivo) => {
    const f = await fornecedor(() => ({ http: { status, code } }));
    await expect(f.ia.responder('Regras.', CONVERSA)).rejects.toMatchObject({ motivo, status });
    await f.fechar();
  });
});

describe('escolha do fornecedor', () => {
  const chaves = { NODE_ENV: 'test', ANTHROPIC_API_KEY: 'a'.repeat(30), OPENAI_API_KEY: 'o'.repeat(30) };

  it('sem mexer em nada continua o Claude, mesmo com a chave da OpenAI presente', () => {
    expect(criarModeloIa(carregarConfig(chaves))).toBeInstanceOf(IaAnthropic);
  });

  it('IA_FORNECEDOR=openai troca; sem a chave dela, fica desligada', () => {
    expect(criarModeloIa(carregarConfig({ ...chaves, IA_FORNECEDOR: 'openai' }))).toBeInstanceOf(IaOpenAi);
    expect(criarModeloIa(carregarConfig({ ...chaves, OPENAI_API_KEY: undefined, IA_FORNECEDOR: 'openai' }))).toBeInstanceOf(IaDesligada);
  });
});
