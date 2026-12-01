import { EventEmitter } from 'node:events';
import { DeereProvedor, type LinhaExterna, type MemoriaDoProvedor } from '@talhio/deere';
import RedisMock from 'ioredis-mock';
import { manterConexoesParaOProxy, registrarRejeicoesSoltas } from '../../configurar-app.js';
import { aparar } from '../../core/aparar.js';
import { SaudeController } from '../../saude/saude.controller.js';
import { MemoriaDeereRedis, desembalar, embalar } from './memoria-deere.js';

const BASE = 'https://deere.teste';
const assentar = (ms = 20) => new Promise((r) => setTimeout(r, ms));
const anel = (lat: number, lon: number, lado = 0.01) => [
  { lat, lon },
  { lat, lon: lon + lado },
  { lat: lat + lado, lon: lon + lado },
  { lat: lat + lado, lon },
  { lat, lon },
];

function deere(extras: Partial<ConstructorParameters<typeof DeereProvedor>[0]> = {}, estado = { travada: false }) {
  const pedidos: string[] = [];
  const soltar: (() => void)[] = [];
  const http = (async (url: string) => {
    pedidos.push(url);
    if (estado.travada) await new Promise<void>((ok) => soltar.push(ok));
    let values: unknown[] = [];
    if (url.includes('/equipment?')) values = [{ principalId: 'm1', name: 'm1', type: { name: 'Tractor' }, telematicsCapable: true }];
    else if (url.includes('fields?embed=boundaries')) values = ['T1', 'T2'].map((id, i) => ({ id, name: `Talhão ${id}`, boundaries: [{ active: true, multipolygons: [{ rings: [{ type: 'exterior', points: anel(-31, -52 + i * 0.02) }] }] }] }));
    else if (url.includes('/guidanceLines')) values = [{ id: `l-${/fields\/([^/]+)/.exec(url)![1]}`, name: 'AB 1', '@type': 'ABLine', aPoint: { lat: -31, lon: -52 }, bPoint: { lat: -30.99, lon: -52 } }];
    return new Response(JSON.stringify({ values }), { status: 200 });
  }) as unknown as typeof fetch;
  const provedor = new DeereProvedor({ clientId: 'a', clientSecret: 'b', baseUrl: BASE, obterToken: async () => 'tok', obterOrganizacao: async () => '111', http, esperar: async () => undefined, ...extras });
  return { provedor, pedidos, soltar: () => soltar.splice(0).forEach((ok) => ok()) };
}

function memoriaDeTeste() {
  const dados = new Map<string, Map<string, unknown>>();
  const memoria: MemoriaDoProvedor = {
    ler: async (orgId) => new Map(dados.get(orgId) ?? []),
    gravar: (orgId, chave, valor) => void (dados.get(orgId) ?? dados.set(orgId, new Map()).get(orgId)!).set(chave, structuredClone(valor)),
    apagar: (orgId, comecos) => {
      if (!comecos) return void dados.delete(orgId);
      for (const chave of [...(dados.get(orgId)?.keys() ?? [])]) if (comecos.some((c) => chave.startsWith(c))) dados.get(orgId)!.delete(chave);
    },
  };
  return { memoria, dados };
}
const logo = <T>(p: Promise<T>) => Promise.race([p, assentar(60).then(() => 'esperando' as const)]);

describe('2. linhas de guia na partida', () => {
  it('as linhas vão para a memória durável: depois de reiniciar, o primeiro pedido sai na hora e a John Deere é relida por trás', async () => {
    const { memoria, dados } = memoriaDeTeste();
    const a = deere({ memoria });
    const antes = await a.provedor.listarLinhas('org');
    expect(antes.length).toBeGreaterThan(0);
    expect([...dados.get('org')!.keys()]).toContain('g:linhas/org');

    // Sem a memória: espera a John Deere (era o caso de GET /v1/linhas depois de cada deploy).
    const semMemoria = deere({}, { travada: true });
    expect(await logo(semMemoria.provedor.listarLinhas('org'))).toBe('esperando');
    semMemoria.soltar();

    const estado = { travada: true };
    const b = deere({ memoria }, estado);
    await b.provedor.restaurar('org');
    expect(await logo(b.provedor.listarLinhas('org'))).toEqual(antes);
    await assentar();
    expect(b.pedidos.some((u) => u.includes('fields?embed=boundaries'))).toBe(true); // a releitura começou
    b.soltar();
    estado.travada = false;
    // Aviso de mapa mudado apaga as linhas guardadas (a próxima subida não mostra linha velha).
    a.provedor.mapaMudou('org');
    expect([...dados.get('org')!.keys()].filter((c) => c.startsWith('g:linhas/'))).toEqual([]);
  });

  it('no Redis, valor grande vai comprimido e volta igual; o que foi gravado sem comprimir continua sendo lido', async () => {
    // 128 talhões: duas retas AB em cada e, em 20 deles, uma linha curva de 30 passadas de 60 pontos.
    const linhas: LinhaExterna[] = [];
    for (let t = 0; t < 128; t++) {
      for (let k = 0; k < 2; k++) linhas.push({ id: `ab-${t}-${k}`, nome: `AB ${k}`, talhaoId: `talhao-${t}`, a: [-52 + t * 0.001, -31], b: [-52 + t * 0.001, -30.99], padrao: false });
      if (t < 20) linhas.push({ id: `curva-${t}`, nome: 'Curva', talhaoId: `talhao-${t}`, a: [-52, -31], b: [-52, -30.99], padrao: false, passadas: Array.from({ length: 30 }, (_, p) => Array.from({ length: 60 }, (_, i): [number, number] => [-52 + p * 0.00012 + Math.sin(i / 9) * 0.0001, -31 + i * 0.00015])) });
    }
    const embalado = await embalar(linhas);
    const semComprimir = Buffer.from((await import('node:v8')).serialize(linhas)).toString('base64');
    console.log(`linhas de guia de exemplo (128 talhões, 20 curvas): ${Math.round(semComprimir.length / 1024)} KB sem comprimir, ${Math.round(embalado.length / 1024)} KB no Redis`);
    expect(embalado.length).toBeLessThan(semComprimir.length * 0.6);
    expect(await desembalar(embalado)).toEqual(linhas);
    expect(await desembalar(semComprimir)).toEqual(linhas);
    // Pequeno: fica como era. E Map e Float64Array continuam inteiros depois de comprimidos.
    expect(await desembalar(await embalar({ a: 1 }))).toEqual({ a: 1 });
    const grande = { mapa: new Map([['x', 1]]), numeros: new Float64Array(20_000).fill(1.5) };
    expect(await desembalar(await embalar(grande))).toEqual(grande);

    const redis = new RedisMock();
    const informado: string[] = [];
    const memoria = new MemoriaDeereRedis(redis as never, () => undefined, 10_000, (l) => informado.push(l));
    memoria.gravar('org', 'g:linhas/org', linhas);
    await memoria.descarregar();
    expect((await redis.hget('deere:mem:org', 'g:linhas/org'))!.length).toBe(embalado.length);
    expect((await new MemoriaDeereRedis(redis as never).ler('org')).get('g:linhas/org')).toEqual(linhas);
    // Na segunda descarga, o tamanho de verdade da fazenda no Redis vai para o log, uma vez.
    memoria.gravar('org', 'r:m1', { lat: 1 });
    await memoria.descarregar();
    memoria.gravar('org', 'r:m1', { lat: 2 });
    await memoria.descarregar();
    expect(informado).toHaveLength(1);
    expect(informado[0]).toMatch(/fazenda org: 2 campos, \d+ KB \(os maiores: g:linhas \d+ KB/);
  });
});

describe('4. o que só crescia na memória', () => {
  it('faxina: consultas de período vencidas, caminho e contas de dias passados e recuos velhos saem; o de hoje fica', async () => {
    const { provedor } = deere();
    const interno = provedor as unknown as { guardados: Map<string, unknown>; ultimos: Map<string, unknown>; caminhos: Map<string, { dia: string; pontos: unknown[]; lidoAte: number; conferidoEm: number; buscando: boolean }>; coberturasDeHoje: Map<string, unknown>; areasPeloCaminho: Map<string, unknown>; recuos: Map<string, { falhas: number; ate: number }> };
    await provedor.listarTalhoes('org');
    // Trinta análises de períodos diferentes (cada uma é uma chave nova).
    for (let d = 1; d <= 30; d++) await provedor.analiseDaMaquina('org', 'm1', `2026-10-${String(d).padStart(2, '0')}`, `2026-10-${String(d).padStart(2, '0')}`);
    expect([...interno.guardados.keys()].filter((c) => c.startsWith('analise/'))).toHaveLength(30);
    await provedor.rastroDeHoje('org', 'm1');
    await assentar();
    interno.caminhos.set('org/m-ontem', { dia: '2020-01-01', pontos: [{}], lidoAte: 0, conferidoEm: 0, buscando: false });
    interno.coberturasDeHoje.set('org/m-ontem', { dia: '2020-01-01', pontos: 1, largura: null, lista: [] });
    interno.areasPeloCaminho.set('org/m-ontem', { pontos: 1, area: {} });
    interno.recuos.set('rastro/org/m9', { falhas: 4, ate: Date.now() - 2 * 3_600_000 });
    interno.recuos.set('rastro/org/m8', { falhas: 4, ate: Date.now() + 4 * 3_600_000 });

    // Dentro do intervalo, a faxina não roda (está no caminho de toda consulta).
    expect(provedor.faxina()).toBe(0);
    const fora = provedor.faxina(Date.now() + 3 * 3_600_000, true);
    expect(fora).toBeGreaterThanOrEqual(31);
    expect([...interno.guardados.keys()].filter((c) => c.startsWith('analise/'))).toEqual([]);
    expect([...interno.ultimos.keys()].filter((c) => c.startsWith('analise/'))).toEqual([]);
    expect(interno.caminhos.has('org/m-ontem')).toBe(false);
    expect(interno.coberturasDeHoje.has('org/m-ontem')).toBe(false);
    expect(interno.areasPeloCaminho.has('org/m-ontem')).toBe(false);
    expect([...interno.recuos.keys()]).toEqual(['rastro/org/m8']);
    // O que é por fazenda ou por máquina e ainda serve, fica: os talhões e o caminho de hoje.
    expect(interno.ultimos.has('talhoes/org')).toBe(true);
    expect(interno.caminhos.has('org/m1')).toBe(true);
    expect((await provedor.listarTalhoes('org')).length).toBe(2);
  });

  it('aparar: só mexe quando passa do teto; tira os vencidos e, se preciso, os mais antigos', () => {
    const mapa = new Map<string, { ate: number }>();
    for (let i = 0; i < 10; i++) mapa.set(`a${i}`, { ate: i < 6 ? 50 : 500 });
    aparar(mapa, 10, 100);
    expect(mapa.size).toBe(10); // no teto: nada a fazer
    mapa.set('nova', { ate: 500 });
    aparar(mapa, 10, 100);
    expect([...mapa.keys()]).toEqual(['a6', 'a7', 'a8', 'a9', 'nova']);
    aparar(mapa, 2, 100);
    expect([...mapa.keys()]).toEqual(['a9', 'nova']);
  });
});

describe('3. robustez (pela documentação do NestJS)', () => {
  it('prontidão: 200 com o banco respondendo; 503 com o banco fora ou lento; o Redis só é informado', async () => {
    const banco = (responde: () => Promise<void>) => ({ db: {} as never, fechar: async () => undefined, responde });
    const tudoCerto = await new SaudeController(banco(async () => undefined), { ping: async () => true } as never).pronta();
    expect(tudoCerto).toMatchObject({ ok: true, banco: 'ok', redis: 'ok' });
    expect(await new SaudeController(banco(async () => undefined), null).pronta()).toMatchObject({ ok: true, redis: 'sem' });
    // Redis fora não tira a API do ar.
    expect(await new SaudeController(banco(async () => undefined), { ping: async () => false } as never).pronta()).toMatchObject({ ok: true, redis: 'fora' });
    await expect(new SaudeController(banco(async () => Promise.reject(new Error('ECONNREFUSED'))), null).pronta()).rejects.toMatchObject({ status: 503, response: { ok: false, banco: 'fora' } });
    // Banco que não responde: 503 em 2 s, sem pendurar o verificador.
    const inicio = Date.now();
    await expect(new SaudeController(banco(() => new Promise(() => undefined)), null).pronta()).rejects.toMatchObject({ status: 503 });
    expect(Date.now() - inicio).toBeLessThan(3_000);
    // "Viva" continua sem olhar dependência nenhuma.
    expect(new SaudeController(banco(async () => Promise.reject(new Error('x'))), null).verificar()).toMatchObject({ ok: true });
  });

  it('promessa rejeitada sem tratamento vira linha de log em vez de derrubar a API', () => {
    const processo = new EventEmitter();
    const linhas: string[] = [];
    registrarRejeicoesSoltas(processo as never, (l) => linhas.push(l));
    processo.emit('unhandledRejection', new Error('leitura por trás falhou'));
    processo.emit('unhandledRejection', 'texto solto');
    expect(linhas[0]).toContain('promessa rejeitada sem tratamento: Error: leitura por trás falhou');
    expect(linhas[1]).toBe('promessa rejeitada sem tratamento: texto solto');
  });

  it('atrás do proxy, a conexão parada dura mais que os 60 s do balanceador', () => {
    const servidor = { keepAliveTimeout: 5_000, headersTimeout: 60_000 };
    manterConexoesParaOProxy(servidor);
    expect(servidor.keepAliveTimeout).toBe(65_000);
    expect(servidor.headersTimeout).toBeGreaterThan(servidor.keepAliveTimeout);
  });
});
