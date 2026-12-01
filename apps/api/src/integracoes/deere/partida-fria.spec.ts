import { DeereProvedor, desempacotarCaminho, empacotarCaminho, type MemoriaDoProvedor } from '@talhio/deere';
import RedisMock from 'ioredis-mock';
import { MemoriaDeereRedis } from './memoria-deere.js';
import { SincronizacaoDeereService } from './sincronizacao-deere.service.js';

const BASE = 'https://deere.teste';
const assentar = (ms = 20) => new Promise((r) => setTimeout(r, ms));
const anel = (lat: number, lon: number, lado = 0.01) => [
  { lat, lon },
  { lat, lon: lon + lado },
  { lat: lat + lado, lon: lon + lado },
  { lat: lat + lado, lon },
  { lat, lon },
];
const campo = (id: string, nome: string) => ({ id, name: nome, boundaries: [{ active: true, multipolygons: [{ rings: [{ type: 'exterior', points: anel(-31, -52) }] }] }] });

/** Memória durável de mentira: um mapa por fazenda, como o Redis guardaria (cópia de cada valor). */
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

/**
 * Uma John Deere de mentira. `travada`: nenhuma resposta chega até `soltar()` (é a John Deere lenta dos primeiros
 * segundos depois de subir). `nomeDoTalhao` muda o que ela devolve, para ver a leitura nova chegar.
 */
function deere(memoria: MemoriaDoProvedor | undefined, estado: { travada: boolean; nomeDoTalhao: string }) {
  const pedidos: string[] = [];
  const esperando: (() => void)[] = [];
  const agora = Date.now();
  const http = (async (url: string) => {
    pedidos.push(url);
    if (estado.travada) await new Promise<void>((ok) => esperando.push(ok));
    let values: unknown[] = [];
    if (url.includes('/equipment?')) values = [{ id: 55, principalId: 'm1', name: 'Trator 1', type: { name: 'Tractor' }, telematicsCapable: true }];
    else if (url.includes('fields?embed=boundaries')) values = [campo('T1', estado.nomeDoTalhao)];
    else if (url.includes('/fieldOperations')) values = [{ id: 'op1', fieldOperationType: 'seeding', startDate: new Date(agora - 3_600_000).toISOString(), endDate: new Date(agora - 60_000).toISOString(), fieldOperationMachines: [{ machineId: 'm1' }] }];
    else if (url.includes('/breadcrumbs?lastKnown')) values = [{ eventTimestamp: new Date(agora - 30_000).toISOString(), point: { lat: -30.995, lon: -51.995 }, speed: { valueAsDouble: 8, unit: 'km1hr-1' } }];
    else if (url.includes('/breadcrumbs?startDate=')) values = Array.from({ length: 12 }, (_, i) => ({ eventTimestamp: new Date(agora - 10 * 60_000 + i * 20_000).toISOString(), point: { lat: -30.999 + i * 0.0005, lon: -51.995 }, speed: { valueAsDouble: 8, unit: 'km1hr-1' }, fuelLevel: i % 2 ? { valueAsDouble: 60 } : undefined }));
    return new Response(JSON.stringify({ values }), { status: 200 });
  }) as unknown as typeof fetch;
  const provedor = new DeereProvedor({ clientId: 'a', clientSecret: 'b', baseUrl: BASE, obterToken: async () => 'tok', obterOrganizacao: async () => '111', http, esperar: async () => undefined, memoria, armazem: { versoes: async () => new Map(), guardar: async () => undefined, buscar: async () => null } });
  const soltar = () => {
    estado.travada = false;
    for (const ok of esperando.splice(0)) ok();
  };
  return { provedor, pedidos, soltar };
}

/** Resolve com 'esperando' se a promessa não terminar logo: é o pedido do app pendurado na John Deere. */
const logo = <T>(p: Promise<T>) => Promise.race([p, assentar(60).then(() => 'esperando' as const)]);

/** Deixa a primeira API "no ar" por um tempo: lê o que as telas pedem, e tudo vai parar na memória durável. */
async function primeiraSubida(memoria: MemoriaDoProvedor) {
  const a = deere(memoria, { travada: false, nomeDoTalhao: 'Sulco' });
  await a.provedor.aquecer('org');
  await a.provedor.sincronizar('org');
  await a.provedor.ultimaPosicao('org', 'm1');
  await a.provedor.rastroDeHoje('org', 'm1');
  while (a.provedor.caminhoDeHoje('org', 'm1').length < 12) await assentar();
  await assentar();
  return a;
}

describe('C. partida fria', () => {
  it('sem a memória durável, o primeiro pedido depois de subir espera a John Deere', async () => {
    const b = deere(undefined, { travada: true, nomeDoTalhao: 'Sulco' });
    expect(await b.provedor.restaurar('org')).toBe(0);
    expect(await logo(b.provedor.listarTalhoes('org'))).toBe('esperando');
    expect(await logo(b.provedor.listarMaquinas('org'))).toBe('esperando');
    b.soltar();
  });

  it('com ela, a API recém-subida responde na hora com o último estado e relê a John Deere por trás', async () => {
    const { memoria, dados } = memoriaDeTeste();
    const a = await primeiraSubida(memoria);
    const antes = { talhoes: await a.provedor.listarTalhoes('org'), maquinas: await a.provedor.listarMaquinas('org'), posicao: await a.provedor.ultimaPosicao('org', 'm1'), caminho: a.provedor.caminhoDeHoje('org', 'm1') };
    expect(antes.talhoes.map((t) => t.nome)).toEqual(['Sulco']);
    expect(antes.posicao).not.toBeNull();
    expect([...dados.get('org')!.keys()].sort()).toEqual(expect.arrayContaining(['c:m1', 'd:equipamentos', 'd:orgDoCampo', 'g:maquinas/org', 'g:talhoes/org', 'o:T1', 'r:m1']));

    // A API reinicia. A John Deere está lenta (nenhuma resposta chega) e, lá, o talhão mudou de nome.
    const estado = { travada: true, nomeDoTalhao: 'Sulco novo' };
    const b = deere(memoria, estado);
    expect(await b.provedor.restaurar('org')).toBeGreaterThan(5);
    expect(b.pedidos).toEqual([]); // restaurar não consulta a John Deere

    // Os primeiros pedidos saem na hora, com o que a API anterior tinha.
    expect(await logo(b.provedor.listarTalhoes('org'))).toEqual(antes.talhoes);
    expect(await logo(b.provedor.listarMaquinas('org'))).toEqual(antes.maquinas);
    expect(await logo(b.provedor.ultimaPosicao('org', 'm1'))).toEqual(antes.posicao);
    expect(b.provedor.caminhoDeHoje('org', 'm1')).toEqual(antes.caminho.map((p) => ({ ...p, tanque: p.tanque ?? null })));
    expect((await logo(b.provedor.rastroDeHoje('org', 'm1')) as [number, number][][]).flat()).toHaveLength(antes.caminho.length);
    const resumo = await logo(b.provedor.resumoDaFazenda('org'));
    expect(resumo).not.toBe('esperando');
    // E cada um deles já disparou a leitura nova, por trás.
    expect(b.pedidos.some((u) => u.includes('fields?embed=boundaries'))).toBe(true);
    expect(b.pedidos.some((u) => u.includes('/equipment?'))).toBe(true);
    // O caminho de hoje continua de onde parou, sem reler o dia inteiro.
    const doRastro = b.pedidos.find((u) => u.includes('/breadcrumbs?startDate='))!;
    expect(Date.parse(decodeURIComponent(/startDate=([^&]+)/.exec(doRastro)![1]!))).toBe(antes.caminho.at(-1)!.t);

    // A John Deere responde: o valor novo toma o lugar do restaurado.
    b.soltar();
    await assentar(50);
    expect((await b.provedor.listarTalhoes('org')).map((t) => t.nome)).toEqual(['Sulco novo']);
  });

  it('o restaurado nunca troca o que já foi lido, e o caminho de ontem não volta', async () => {
    const { memoria, dados } = memoriaDeTeste();
    await primeiraSubida(memoria);
    const b = deere(memoria, { travada: false, nomeDoTalhao: 'Lido agora' });
    expect((await b.provedor.listarTalhoes('org')).map((t) => t.nome)).toEqual(['Lido agora']);
    await b.provedor.restaurar('org');
    expect((await b.provedor.listarTalhoes('org')).map((t) => t.nome)).toEqual(['Lido agora']);

    // Caminho guardado ontem: fica de fora (o dia de ontem é fechado pela busca do passado).
    const guardado = desempacotarCaminho(dados.get('org')!.get('c:m1'))!;
    dados.get('org')!.set('c:m1', empacotarCaminho('2020-01-01', guardado.lidoAte, guardado.pontos));
    const c = deere(memoria, { travada: true, nomeDoTalhao: 'Sulco' });
    await c.provedor.restaurar('org');
    expect(c.provedor.caminhoDeHoje('org', 'm1')).toEqual([]);
    c.soltar();
  });

  it('trocar de organização apaga tudo o que estava guardado; mapa mudado apaga os talhões e as operações', async () => {
    const { memoria, dados } = memoriaDeTeste();
    const a = await primeiraSubida(memoria);
    a.provedor.mapaMudou('org');
    const sobrou = [...dados.get('org')!.keys()];
    expect(sobrou.filter((c) => c.startsWith('g:talhoes/') || c.startsWith('o:') || c === 'd:orgDoCampo')).toEqual([]);
    expect(sobrou).toEqual(expect.arrayContaining(['c:m1', 'g:maquinas/org', 'r:m1']));
    a.provedor.esquecer('org');
    expect(dados.has('org')).toBe(false);
    // Outra fazenda não recebe nada desta.
    const b = deere(memoria, { travada: true, nomeDoTalhao: 'Sulco' });
    expect(await b.provedor.restaurar('outra')).toBe(0);
    b.soltar();
  });

  it('o caminho de hoje vai e volta inteiro pelo formato compacto', () => {
    const pontos = [
      { t: 1_800_000_000_000, lng: -52.1234567, lat: -31.7654321, kmh: 7.5, estado: 'working', tanque: 61 },
      { t: 1_800_000_005_000, lng: -52.1234, lat: -31.7654, kmh: 0, estado: '?', tanque: null },
    ];
    expect(desempacotarCaminho(structuredClone(empacotarCaminho('2026-12-01', 123, pontos)))).toEqual({ dia: '2026-12-01', lidoAte: 123, pontos });
    expect(desempacotarCaminho({ dia: '2026-12-01', lidoAte: 1, numeros: [1, 2, 3], estados: ['?'] })).toBeNull();
    expect(desempacotarCaminho(null)).toBeNull();
  });
});

describe('C. memória da John Deere no Redis', () => {
  it('guarda por fazenda, devolve com Map e Float64Array inteiros, e apaga por começo de chave ou tudo', async () => {
    const redis = new RedisMock();
    const memoria = new MemoriaDeereRedis(redis as never);
    const larguras = new Map([['t1', 12.5]]);
    const caminho = empacotarCaminho('2026-12-01', 5, [{ t: 1, lng: -52, lat: -31, kmh: 8, estado: '?', tanque: 40 }]);
    memoria.gravar('org-a', 'g:larguras/org-a', larguras);
    memoria.gravar('org-a', 'g:talhoes/org-a', [{ id: 't1', nome: 'Antigo' }]);
    memoria.gravar('org-a', 'g:talhoes/org-a', [{ id: 't1', nome: 'Sulco' }]); // só o último vai
    memoria.gravar('org-a', 'c:m1', caminho);
    memoria.gravar('org-a', 'o:t1', [{ id: 'op1' }]);
    memoria.gravar('org-b', 'r:m9', { lat: 1 });
    // Ainda não foi ao Redis: vai de tempos em tempos, tudo junto.
    expect(await redis.hlen('deere:mem:org-a')).toBe(0);
    await memoria.descarregar();
    expect(await redis.hlen('deere:mem:org-a')).toBe(4);
    expect(await redis.ttl('deere:mem:org-a')).toBeGreaterThan(86_400);

    const lido = await new MemoriaDeereRedis(redis as never).ler('org-a');
    expect(lido.get('g:larguras/org-a')).toEqual(larguras);
    expect(lido.get('g:talhoes/org-a')).toEqual([{ id: 't1', nome: 'Sulco' }]);
    expect(desempacotarCaminho(lido.get('c:m1'))).toEqual(desempacotarCaminho(caminho));
    expect([...(await memoria.ler('org-b')).keys()]).toEqual(['r:m9']);
    expect((await memoria.ler('org-c')).size).toBe(0);

    memoria.apagar('org-a', ['g:talhoes/', 'o:']);
    await assentar();
    expect([...(await memoria.ler('org-a')).keys()].sort()).toEqual(['c:m1', 'g:larguras/org-a']);
    memoria.apagar('org-a');
    await assentar();
    expect((await memoria.ler('org-a')).size).toBe(0);
    expect((await memoria.ler('org-b')).size).toBe(1);
  });

  it('valor estragado no Redis é ignorado, e o Redis fora do ar não derruba nem trava quem usa', async () => {
    const redis = new RedisMock();
    await redis.hset('deere:mem:org', 'g:talhoes/org', 'isto não é base64 de v8', 'r:m1', Buffer.from('lixo').toString('base64'));
    expect((await new MemoriaDeereRedis(redis as never).ler('org')).size).toBe(0);

    const avisos: string[] = [];
    const quebrado = { on: () => undefined, hgetall: async () => Promise.reject(new Error('ECONNREFUSED')), multi: () => ({ hset: () => ({ expire: () => ({ exec: async () => Promise.reject(new Error('ECONNREFUSED')) }) }) }), del: async () => Promise.reject(new Error('ECONNREFUSED')), hkeys: async () => Promise.reject(new Error('ECONNREFUSED')), quit: async () => 'OK' };
    const memoria = new MemoriaDeereRedis(quebrado as never, (l) => avisos.push(l));
    expect((await memoria.ler('org')).size).toBe(0);
    memoria.gravar('org', 'r:m1', { lat: 1 });
    await memoria.descarregar();
    memoria.apagar('org');
    memoria.apagar('org', ['o:']);
    await assentar();
    await memoria.fechar();
    // Um aviso só, não um por chamada.
    expect(avisos).toHaveLength(1);
    expect(avisos[0]).toContain('ECONNREFUSED');
  });
});

describe('C. ao subir a API', () => {
  it('o último estado de cada fazenda volta à memória antes da primeira rodada, e uma falha não impede a subida', async () => {
    const ordem: string[] = [];
    const provedor = {
      restaurar: async (orgId: string) => {
        ordem.push(`restaurar ${orgId}`);
        if (orgId === 'org-b') throw new Error('Redis fora do ar');
        return 7;
      },
      aquecer: async (orgId: string) => void ordem.push(`aquecer ${orgId}`),
      sincronizar: async () => ({ lidas: 0, esperando: 0, falhas: 0 }),
    };
    const repo = { fazendasProntas: async () => ['org-a', 'org-b'] };
    const servico = new SincronizacaoDeereService({ deereProvedor: 'deere' } as never, provedor as never, repo as never, { ativarAviso: async () => ({ avisos: [] }) } as never);
    await servico.onApplicationBootstrap();
    servico.onApplicationShutdown();
    await assentar();
    expect(ordem.slice(0, 2)).toEqual(['restaurar org-a', 'restaurar org-b']);
    expect(ordem).toContain('aquecer org-a');
  });
});
