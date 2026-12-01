import { Test } from '@nestjs/testing';
import { DeereProvedor, REFAZER_DEPOIS_MS, RELER_MAPA_DEPOIS_MS } from '@talhio/deere';
import { criarBancoDeTeste } from '../banco/banco-de-teste.js';
import { BANCO } from '../banco/banco.module.js';
import { PROVEDOR_MAQUINAS } from '../integracoes/deere/deere.tokens.js';
import { TalhoesRepository } from './talhoes.repository.js';
import { ApagarTalhoesSchema } from './talhoes.controller.js';
import { TalhoesService } from './talhoes.service.js';

const BASE = 'https://deere.teste';
const TALHOES = 130;
const DEMORA_MS = 300;
const anel = (lat: number, lon: number, lado = 0.005) => [
  { lat, lon },
  { lat, lon: lon + lado },
  { lat: lat + lado, lon: lon + lado },
  { lat: lat + lado, lon },
  { lat, lon },
];

/**
 * A John Deere de mentira do caso de produção: 130 talhões, cada resposta em 300 ms, e os contornos vêm talhão por
 * talhão (não embutidos na lista): reler a fazenda inteira são 130 consultas. Apagar tira o talhão de verdade.
 */
async function fazenda() {
  const vivos = new Set(Array.from({ length: TALHOES }, (_, i) => `F${i}`));
  const pedidos: { quando: number; rota: string }[] = [];
  const http = (async (url: string, init?: RequestInit) => {
    const metodo = init?.method ?? 'GET';
    pedidos.push({ quando: Date.now(), rota: `${metodo} ${url.replace(BASE, '').split('?')[0]}` });
    await new Promise((r) => setTimeout(r, DEMORA_MS));
    const doTalhao = /\/organizations\/111\/fields\/(F\d+)(\/boundaries)?$/.exec(url.split('?')[0]!);
    if (metodo === 'DELETE' && doTalhao) return new Response(null, { status: vivos.delete(doTalhao[1]!) ? 204 : 404 });
    let corpo: unknown = { values: [] };
    if (url.includes('/equipment?')) corpo = { values: [{ principalId: 'm1', name: 'Trator', type: { name: 'Tractor' }, telematicsCapable: true }] };
    else if (url.includes('/organizations/111/fields?')) corpo = { values: [...vivos].map((id) => ({ id, name: `Talhão ${id}` })) };
    else if (doTalhao?.[2]) corpo = { values: [{ active: true, area: { valueAsDouble: 25, unit: 'ha' }, multipolygons: [{ rings: [{ type: 'exterior', points: anel(-31, -52 + Number(doTalhao[1]!.slice(1)) * 0.01) }] }] }] };
    else if (doTalhao) return vivos.has(doTalhao[1]!) ? new Response(JSON.stringify({ id: doTalhao[1], name: `Talhão ${doTalhao[1]}` }), { status: 200 }) : new Response('{}', { status: 404 });
    else if (url.endsWith('/organizations/111')) corpo = { name: 'Fazenda' };
    return new Response(JSON.stringify(corpo), { status: 200 });
  }) as unknown as typeof fetch;
  const refeitos: number[] = [];
  const diario = { buscar: async () => null, fechados: async () => new Set<string>(), guardar: async () => undefined, caminhos: async () => [], diasComCaminho: async () => (refeitos.push(Date.now()), []), refazer: async () => undefined };
  const provedor = new DeereProvedor({ clientId: 'a', clientSecret: 'b', baseUrl: BASE, obterToken: async () => 'tok', obterOrganizacao: async () => '111', http, diario });
  const modulo = await Test.createTestingModule({ providers: [TalhoesService, TalhoesRepository, { provide: BANCO, useValue: await criarBancoDeTeste('org') }, { provide: PROVEDOR_MAQUINAS, useValue: provedor }] }).compile();
  return { servico: modulo.get(TalhoesService), provedor, pedidos, vivos, refeitos };
}
const cronometrar = async <T>(fn: () => Promise<T>) => {
  const inicio = Date.now();
  const valor = await fn();
  return { ms: Date.now() - inicio, valor };
};

describe('apagar talhões em sequência (o caso de produção de 02/12)', () => {
  it('20 exclusões seguidas: cada uma em menos de 2 s, quem lê junto não espera e já vê a lista sem os apagados, e a fazenda é relida uma vez só, depois', async () => {
    const f = await fazenda();
    // A fazenda já está em uso: o mapa foi lido uma vez (130 contornos, um a um).
    expect((await f.servico.listar('org')).length).toBe(TALHOES);
    const leituraInicial = f.pedidos.length;
    expect(leituraInicial).toBeGreaterThan(TALHOES);

    const tempos: number[] = [];
    const leituras: number[] = [];
    for (let i = 0; i < 20; i++) {
      // Enquanto o talhão é apagado, as outras telas pedem os talhões (andamento, painel e rastros passam por aqui).
      const [apagar, lendo] = await Promise.all([cronometrar(() => f.servico.apagar('org', `F${i}`, true)), cronometrar(() => f.servico.listar('org'))]);
      expect(apagar.valor).toEqual({ naDeere: 'arquivado' });
      tempos.push(apagar.ms);
      leituras.push(lendo.ms);
      // Quem lê logo depois já não vê o talhão apagado (nem os anteriores), sem esperar a John Deere.
      const depois = await cronometrar(() => f.servico.listar('org'));
      leituras.push(depois.ms);
      expect(depois.valor.length).toBe(TALHOES - i - 1);
      expect(depois.valor.some((t) => t.id === `F${i}`)).toBe(false);
    }
    console.log(`20 exclusões com a John Deere a ${DEMORA_MS} ms: DELETE média ${Math.round(tempos.reduce((s, v) => s + v, 0) / 20)} ms, pior ${Math.max(...tempos)} ms; leitura concorrente pior ${Math.max(...leituras)} ms`);
    expect(Math.max(...tempos)).toBeLessThan(2_000);
    expect(Math.max(...leituras)).toBeLessThan(1_000);
    expect(f.vivos.size).toBe(TALHOES - 20);

    // Durante as 20 exclusões só foram à John Deere o DELETE e a conferência de cada talhão: nenhuma releitura da fazenda.
    const durante = f.pedidos.slice(leituraInicial).map((p) => p.rota);
    expect(durante.filter((r) => r.startsWith('DELETE '))).toHaveLength(20);
    expect(durante.filter((r) => r.endsWith('/boundaries'))).toEqual([]);
    expect(durante.filter((r) => r === 'GET /organizations/111/fields')).toEqual([]);
    // E nenhum recálculo dos dias passados no meio (ele espera 45 s sem mudança nova).
    expect(f.refeitos).toEqual([]);
    expect(REFAZER_DEPOIS_MS).toBeGreaterThanOrEqual(45_000);

    // Depois de um tempo sem escrita, a fazenda é relida UMA vez, por trás; e os apagados não voltam.
    await new Promise((r) => setTimeout(r, RELER_MAPA_DEPOIS_MS + 1_500));
    const relendo = await cronometrar(() => f.servico.listar('org'));
    expect(relendo.ms).toBeLessThan(1_000);
    expect(f.pedidos.slice(leituraInicial).filter((p) => p.rota === 'GET /organizations/111/fields')).toHaveLength(1);
    while (f.pedidos.at(-1)!.quando > Date.now() - 1_000) await new Promise((r) => setTimeout(r, 300));
    expect((await f.servico.listar('org')).length).toBe(TALHOES - 20);
  }, 120_000);

  it('em lote: POST /talhoes/apagar apaga os que dá e diz o que houve com cada um', async () => {
    const f = await fazenda();
    await f.servico.listar('org');
    const { ms, valor } = await cronometrar(() => f.servico.apagarVarios('org', ['F1', 'F2', 'nao-existe', 'F2'], true));
    expect(valor.resultados).toEqual([
      { id: 'F1', apagado: true, naDeere: 'arquivado' },
      { id: 'F2', apagado: true, naDeere: 'arquivado' },
      { id: 'nao-existe', apagado: false, codigo: 'TALHAO_NAO_ENCONTRADO', mensagem: 'Talhão não encontrado.' },
    ]);
    expect(ms).toBeLessThan(4_000);
    expect((await f.servico.listar('org')).length).toBe(TALHOES - 2);
    expect(ApagarTalhoesSchema.safeParse({ ids: ['F1'], naDeere: true }).success).toBe(true);
    expect(ApagarTalhoesSchema.safeParse({ ids: [] }).success).toBe(false);
    expect(ApagarTalhoesSchema.safeParse({ ids: ['../x'] }).success).toBe(false);
  }, 60_000);

  it('talhão que a John Deere diz ter apagado mas continua lá (é de outra organização da conta): erro, e ele NÃO some da lista', async () => {
    const f = await fazenda();
    await f.servico.listar('org');
    // A John Deere responde 404 ao DELETE (não acha o talhão na organização principal), mas ele existe.
    const apagarDeVerdade = f.vivos.delete.bind(f.vivos);
    f.vivos.delete = () => false;
    await expect(f.servico.apagar('org', 'F5', true)).rejects.toMatchObject({ response: { codigo: 'TALHAO_NAO_APAGADO' } });
    expect((await f.servico.listar('org')).some((t) => t.id === 'F5')).toBe(true);
    f.vivos.delete = apagarDeVerdade;
  }, 60_000);
});
