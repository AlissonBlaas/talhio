import {
  ARQUIVO_DA_THREAD,
  ContasNaThread,
  DeereProvedor,
  OPERACOES_PARADAS_VALEM_MS,
  OPERACOES_VALEM_MS,
  SEM_SINAL_MS,
  ThreadDeContas,
  fazerContas,
  type ChamadaDeere,
  type TalhaoExterno,
} from '@talhio/deere';
import { pedidoVaiParaOLog } from '../../configurar-app.js';
import { carregarConfig } from '../../core/config.js';
import { CHAMADA_LENTA_MS, ResumoDasChamadas, rotaSemIds } from './resumo-das-chamadas.js';
import { SincronizacaoDeereService } from './sincronizacao-deere.service.js';

const BASE = 'https://deere.teste';
const anel = (lat: number, lon: number, lado = 0.01) => [
  { lat, lon },
  { lat, lon: lon + lado },
  { lat: lat + lado, lon: lon + lado },
  { lat: lat + lado, lon },
  { lat, lon },
];
const campo = (id: string, lat: number, lon: number) => ({ id, name: `Talhão ${id}`, boundaries: [{ active: true, multipolygons: [{ rings: [{ type: 'exterior', points: anel(lat, lon) }] }] }] });

/** Uma John Deere de mentira: 3 talhões, 2 máquinas, e a contagem de cada rota pedida. */
function deere(extras: Partial<ConstructorParameters<typeof DeereProvedor>[0]> = {}, rastro: (maquina: string) => unknown[] = () => []) {
  const pedidos: string[] = [];
  const http = (async (url: string) => {
    pedidos.push(url);
    let values: unknown[] = [];
    if (url.includes('/equipment?')) values = ['m1', 'm2'].map((id) => ({ principalId: id, name: id, type: { name: 'Tractor' }, telematicsCapable: true }));
    else if (url.includes('fields?embed=boundaries')) values = [campo('T1', -31, -52), campo('T2', -31, -51.98), campo('T3', -31, -51.96)];
    else if (url.includes('/breadcrumbs?lastKnown') || url.includes('/locationHistory?lastKnown')) values = rastro(/machines\/([^/]+)\//.exec(url)?.[1] ?? '');
    return new Response(JSON.stringify({ values }), { status: 200 });
  }) as unknown as typeof fetch;
  const provedor = new DeereProvedor({ clientId: 'a', clientSecret: 'b', baseUrl: BASE, obterToken: async () => 'tok', obterOrganizacao: async () => '111', http, esperar: async () => undefined, ...extras });
  const quantas = (trecho: string) => pedidos.filter((u) => u.includes(trecho)).length;
  // Como se houvesse alguém com o app aberto (o ritmo ao vivo); o ritmo sem plateia é testado em plateia-e-teto.spec.ts.
  const posicao = provedor.ultimaPosicao.bind(provedor);
  provedor.ultimaPosicao = (orgId, maquinaId) => {
    provedor.alguemOlhando(orgId);
    return posicao(orgId, maquinaId);
  };
  return { provedor, pedidos, quantas };
}

const armazem = { versoes: async () => new Map<string, string>(), guardar: async () => undefined, buscar: async () => null };
const assentar = () => new Promise((r) => setTimeout(r, 20));

describe('A. chamadas à John Deere', () => {
  afterEach(() => vi.restoreAllMocks());

  it('as operações de cada talhão são lidas uma vez e valem o prazo delas (2 h e meia no talhão parado), por mais rodadas e telas que peçam', async () => {
    const { provedor, quantas } = deere({ armazem });
    let agora = Date.now();
    vi.spyOn(Date, 'now').mockImplementation(() => agora);

    await provedor.sincronizar('org');
    expect(quantas('/fieldOperations')).toBe(3);
    // Quatro rodadas de sincronização (uma a cada 2 min), o painel e o resumo no meio: nenhuma consulta nova.
    for (let i = 0; i < 4; i++) {
      agora += 2 * 60_000;
      await provedor.sincronizar('org');
      await provedor.atividadeDoDia('org', 'm1');
      await provedor.resumoDaFazenda('org');
      await provedor.areaDasOperacoes('org', '2026-11-01', '2026-11-30');
    }
    await assentar();
    expect(quantas('/fieldOperations')).toBe(3);

    // Venceu: uma leitura nova por talhão (quem pede recebe a anterior na hora e a nova vem por trás).
    agora += OPERACOES_PARADAS_VALEM_MS * 1.2 + 1000; // cada talhão vence entre 80% e 120% do prazo
    await provedor.sincronizar('org');
    await assentar();
    expect(quantas('/fieldOperations')).toBe(6);
    expect(OPERACOES_VALEM_MS).toBeGreaterThanOrEqual(10 * 60_000);
    expect(OPERACOES_VALEM_MS).toBeLessThanOrEqual(15 * 60_000);
  });

  it('o aviso de operação nova vence as listas na hora, só as da fazenda avisada', async () => {
    const { provedor, quantas } = deere({ armazem });
    await provedor.sincronizar('org');
    await provedor.sincronizar('outra');
    expect(quantas('/fieldOperations')).toBe(6);
    provedor.operacoesMudaram('org', ['T1', 'T2', 'T3']);
    await provedor.sincronizar('org');
    await provedor.sincronizar('outra');
    await assentar();
    expect(quantas('/fieldOperations')).toBe(9);
  });

  it('o aviso (rota aberta) relê as operações no máximo uma vez a cada 5 min', async () => {
    const releituras: string[] = [];
    const provedor = { operacoesMudaram: (orgId: string) => void releituras.push(orgId) };
    const repo = { fazendasProntas: async () => ['org-a', 'org-b'] };
    const servico = new SincronizacaoDeereService({ deereProvedor: 'deere' } as never, provedor as never, repo as never, { ativarAviso: async () => ({ avisos: [] }) } as never);
    const t0 = 1_800_000_000_000;
    await servico.avisado(false, t0, true);
    expect(releituras).toEqual(['org-a', 'org-b']);
    // Cem avisos em seguida: nada.
    for (let i = 1; i <= 100; i++) await servico.avisado(false, t0 + i * 1000, true);
    expect(releituras).toHaveLength(2);
    await servico.avisado(false, t0 + 5 * 60_000, true);
    expect(releituras).toHaveLength(4);
    // Aviso de outro tipo (export pronto) não relê as operações.
    await servico.avisado(false, t0 + 20 * 60_000, false);
    expect(releituras).toHaveLength(4);
  });

  it('máquina sem sinal há mais de 30 min: a posição é conferida a cada 60 s, não a cada 12 s', async () => {
    let agora = Date.now();
    const visto = { m1: agora - 2 * SEM_SINAL_MS, m2: agora - 60_000 };
    const ponto = (m: string) => [{ eventTimestamp: new Date(visto[m as 'm1' | 'm2']).toISOString(), point: { lat: -31, lon: -52 }, speed: { valueAsDouble: 0, unit: 'km1hr-1' } }];
    const { provedor, quantas } = deere({}, ponto);
    vi.spyOn(Date, 'now').mockImplementation(() => agora);
    const ler = async () => {
      await Promise.all([provedor.ultimaPosicao('org', 'm1'), provedor.ultimaPosicao('org', 'm2')]);
      await assentar();
    };
    await ler();
    const [m1, m2] = [quantas('/machines/m1/breadcrumbs?lastKnown'), quantas('/machines/m2/breadcrumbs?lastKnown')];
    expect([m1, m2]).toEqual([1, 1]);
    // 13 s depois: a máquina com sinal recente (parada) é relida; a que não dá sinal, ainda não.
    agora += 13_000;
    await ler(); // dispara a leitura nova da m2 (e já conhece a idade do sinal da m1)
    agora += 13_000;
    await ler();
    agora += 13_000;
    await ler();
    expect(quantas('/machines/m2/breadcrumbs?lastKnown')).toBeGreaterThanOrEqual(m2 + 3);
    expect(quantas('/machines/m1/breadcrumbs?lastKnown')).toBeLessThanOrEqual(m1 + 1);
    const m1Antes = quantas('/machines/m1/breadcrumbs?lastKnown');
    // Passado 1 min, a máquina sem sinal é conferida de novo.
    agora += 61_000;
    await ler();
    expect(quantas('/machines/m1/breadcrumbs?lastKnown')).toBe(m1Antes + 1);
    // Voltou a dar sinal: a leitura seguinte já vem no ritmo normal (12 s).
    visto.m1 = agora;
    agora += 61_000;
    await ler();
    visto.m1 = agora;
    const comSinal = quantas('/machines/m1/breadcrumbs?lastKnown');
    agora += 13_000;
    await ler();
    expect(quantas('/machines/m1/breadcrumbs?lastKnown')).toBe(comSinal + 1);
  });
});

describe('D. log enxuto', () => {
  it('a rota perde os ids para somar as chamadas iguais', () => {
    expect(rotaSemIds('/organizations/123456/fields/0a1b2c3d-1111-2222-3333-444455556666/fieldOperations')).toBe('/organizations/{id}/fields/{id}/fieldOperations');
    expect(rotaSemIds('/machines/987654/breadcrumbs')).toBe('/machines/{id}/breadcrumbs');
    expect(rotaSemIds('/equipment')).toBe('/equipment');
  });

  it('registra na hora só a chamada que falhou ou demorou; o resto sai no resumo, por rota', () => {
    const linhas: string[] = [];
    const avisos: string[] = [];
    const resumo = new ResumoDasChamadas((l) => linhas.push(l), (l) => avisos.push(l), 0);
    const chamada = (rota: string, status: number | null, ms = 120): ChamadaDeere => ({ metodo: 'GET', rota, status, ms });
    for (let i = 0; i < 40; i++) resumo.anotar(chamada(`/organizations/111/fields/T${i}/fieldOperations`, i % 10 === 0 ? 404 : 200));
    for (let i = 0; i < 20; i++) resumo.anotar(chamada('/machines/900/breadcrumbs', 200));
    expect(linhas).toEqual([]);
    expect(avisos).toEqual([]); // 404 é "sem dado", não falha
    resumo.anotar(chamada('/machines/900/locationHistory', 500));
    resumo.anotar(chamada('/machines/901/locationHistory', null, 20_000));
    resumo.anotar(chamada('/organizations/111/fields', 200, CHAMADA_LENTA_MS + 1));
    expect(avisos).toEqual(['GET /machines/900/locationHistory -> 500 em 120 ms', 'GET /machines/901/locationHistory -> SEM RESPOSTA em 20000 ms', `GET /organizations/111/fields -> 200 em ${CHAMADA_LENTA_MS + 1} ms (lenta)`]);

    resumo.fechar(10 * 60_000);
    expect(linhas).toHaveLength(1);
    expect(linhas[0]).toContain('63 chamada(s) à John Deere em 10 min (378 por hora): 2 com falha, 1 lenta(s), 4 sem dado (404)');
    expect(linhas[0]).toContain('GET /organizations/{id}/fields/{id}/fieldOperations 40; GET /machines/{id}/breadcrumbs 20; GET /machines/{id}/locationHistory 2');
    // Período sem chamada: sem linha. E a contagem recomeçou.
    resumo.fechar(20 * 60_000);
    expect(linhas).toHaveLength(1);
    resumo.anotar(chamada('/equipment', 200));
    resumo.fechar(30 * 60_000);
    expect(linhas[1]).toContain('1 chamada(s) à John Deere em 10 min');
  });

  it('com a John Deere fora do ar, as linhas de falha têm teto e o resumo diz quantas ficaram de fora', () => {
    const linhas: string[] = [];
    const avisos: string[] = [];
    const resumo = new ResumoDasChamadas((l) => linhas.push(l), (l) => avisos.push(l), 0);
    for (let i = 0; i < 500; i++) resumo.anotar({ metodo: 'GET', rota: '/machines/900/breadcrumbs', status: 503, ms: 50 });
    expect(avisos).toHaveLength(30);
    resumo.fechar(10 * 60_000);
    expect(linhas[0]).toContain('500 com falha');
    expect(linhas[0]).toContain('470 linha(s) de falha ou lentidão não registradas');
  });

  it('log enxuto: o provedor não recebe a linha por chamada, e cada chamada sai em números; o detalhe continua existindo', async () => {
    const notas: string[] = [];
    const chamadas: ChamadaDeere[] = [];
    const enxuto = deere({ registrar: (l) => notas.push(l), logEnxuto: true, aoChamar: (c) => chamadas.push(c) });
    await enxuto.provedor.listarTalhoes('org');
    expect(notas.filter((l) => l.startsWith('GET '))).toEqual([]);
    expect(chamadas.length).toBe(enxuto.pedidos.length);
    expect(chamadas[0]).toMatchObject({ metodo: 'GET', rota: '/organizations/111/fields', status: 200 });
    expect(JSON.stringify(chamadas)).not.toContain('tok');

    const detalhes: string[] = [];
    const detalhado = deere({ registrar: (l) => detalhes.push(l) });
    await detalhado.provedor.listarTalhoes('org');
    expect(detalhes.filter((l) => l.startsWith('GET ')).length).toBe(detalhado.pedidos.length);
  });

  it('o padrão é o log enxuto; LOG_DEERE_DETALHE=1 religa o detalhe', () => {
    expect(carregarConfig({ NODE_ENV: 'test' })).toMatchObject({ logDeere: true, logDeereDetalhe: false });
    expect(carregarConfig({ NODE_ENV: 'test', LOG_DEERE_DETALHE: '1' })).toMatchObject({ logDeere: true, logDeereDetalhe: true });
    expect(carregarConfig({ NODE_ENV: 'test', LOG_DEERE: '0' })).toMatchObject({ logDeere: false });
  });

  it('o log de pedidos não registra OPTIONS nem a conferência de saúde', () => {
    expect(pedidoVaiParaOLog('GET', '/v1/maquinas')).toBe(true);
    expect(pedidoVaiParaOLog('OPTIONS', '/v1/maquinas')).toBe(false);
    expect(pedidoVaiParaOLog('GET', '/v1/saude')).toBe(false);
  });
});

const M = 111_320;
/** Talhão quadrado de `lado` metros com `vertices` pontos no contorno, na casa `i`. */
function talhaoGrande(i: number, lado: number, vertices: number): TalhaoExterno {
  const mLng = M * Math.cos((-31.5 * Math.PI) / 180);
  const cx = i * (lado + 40);
  const cantos: [number, number][] = [[0, 0], [lado, 0], [lado, lado], [0, lado]];
  const contorno: [number, number][] = [];
  for (let l = 0; l < 4; l++) {
    const [ax, ay] = cantos[l]!;
    const [bx, by] = cantos[(l + 1) % 4]!;
    for (let k = 0; k < vertices / 4; k++) contorno.push([-52 + (cx + ax + ((bx - ax) * k) / (vertices / 4)) / mLng, -31.5 + (ay + ((by - ay) * k) / (vertices / 4)) / M]);
  }
  contorno.push(contorno[0]!);
  return { id: `t${i}`, nome: `Talhão ${i}`, cultura: null, areaHa: (lado * lado) / 10_000, contorno };
}
/** Passadas de 8 km/h dentro do talhão da casa `i`, um ponto a cada 5 s. */
function passadas(i: number, lado: number, quantos: number, t0: number) {
  const mLng = M * Math.cos((-31.5 * Math.PI) / 180);
  const passo = (8 / 3.6) * 5;
  const pontos: { t: number; lng: number; lat: number; kmh: number; estado: string }[] = [];
  let x = 20;
  let y = 20;
  let dir = 1;
  for (let k = 0; k < quantos; k++) {
    pontos.push({ t: t0 + k * 5000, lng: -52 + (i * (lado + 40) + x) / mLng, lat: -31.5 + y / M, kmh: 8, estado: '?' });
    y += dir * passo;
    if (y > lado - 20 || y < 20) {
      dir = -dir;
      y += dir * passo;
      x += 12;
    }
  }
  return pontos;
}

describe('B. contas pesadas na thread', () => {
  const dia = (n: number) => new Date(Date.now() - 3 * 3_600_000 - n * 86_400_000).toISOString().slice(0, 10);

  /** Fazenda com um talhão da John Deere e uma máquina que andou dentro dele ontem e hoje. */
  function fazenda(contasNoProcesso: boolean) {
    const ontem = dia(1);
    const guardados = new Map<string, unknown>();
    const diario = {
      buscar: async (_o: string, m: string, d: string) => (guardados.get(`${m}|${d}`) as never) ?? null,
      fechados: async () => new Set(guardados.keys()),
      guardar: async (_o: string, m: string, d: string, uso: unknown) => void guardados.set(`${m}|${d}`, uso),
    };
    const passo = 100 / M;
    const pontosDe = (inicio: number, n: number) => Array.from({ length: n }, (_, i) => ({ eventTimestamp: new Date(inicio + i * 20_000).toISOString(), point: { lat: -30.999 + i * passo, lon: -51.995 }, speed: { valueAsDouble: 12, unit: 'km1hr-1' } }));
    const http = (async (url: string) => {
      let values: unknown[] = [];
      if (url.includes('/equipment?')) values = [{ principalId: 'm1', name: 'Trator', type: { name: 'Tractor' }, telematicsCapable: true }];
      else if (url.includes('fields?embed=boundaries')) values = [campo('T1', -31, -52)];
      else if (url.includes('/hoursOfOperation')) values = [{ startDate: `${ontem}T12:00:00.000Z`, endDate: `${ontem}T14:00:00.000Z`, engineState: 1 }];
      else if (url.includes('/breadcrumbs?startDate=') && url.includes(`startDate=${ontem}T09`)) values = pontosDe(Date.parse(`${ontem}T12:00:00.000Z`), 11);
      else if (url.includes('/breadcrumbs?startDate=') && !url.includes(`startDate=${ontem}`) && !url.includes(`startDate=${dia(2)}`) && !url.includes(`startDate=${dia(3)}`)) values = pontosDe(Date.now() - 10 * 60_000, 25);
      return new Response(JSON.stringify({ values }), { status: 200 });
    }) as unknown as typeof fetch;
    const provedor = new DeereProvedor({ clientId: 'a', clientSecret: 'b', baseUrl: BASE, obterToken: async () => 'tok', obterOrganizacao: async () => '111', http, esperar: async () => undefined, diario, obterLarguras: async () => new Map([['m1', 12]]), contasNoProcesso });
    return { provedor, guardados };
  }

  it('busca do passado: o que a thread grava é idêntico ao das contas no processo', async () => {
    const naThread = fazenda(false);
    const noProcesso = fazenda(true);
    expect(await naThread.provedor.recuperarPassado('org', 8, 3)).toEqual({ fechados: 3, faltam: 0 });
    expect(await noProcesso.provedor.recuperarPassado('org', 8, 3)).toEqual({ fechados: 3, faltam: 0 });
    expect([...naThread.guardados]).toEqual([...noProcesso.guardados]);
    const ontem = naThread.guardados.get(`m1|${dia(1)}`) as { areaHa: number; cobertura: { cobertas: number; larguraM: number }[]; porTurno: unknown[] };
    expect(ontem.areaHa).toBeGreaterThan(0);
    expect(ontem.cobertura[0]).toMatchObject({ larguraM: 12 });
    expect(ontem.cobertura[0]!.cobertas).toBeGreaterThan(0);
    expect(ontem.porTurno.length).toBeGreaterThan(0);
  });

  it('cobertura de hoje: sai da thread, igual à do processo, e pedidos simultâneos fazem uma conta só', async () => {
    const hoje = dia(0);
    const ler = async (contasNoProcesso: boolean) => {
      const { provedor } = fazenda(contasNoProcesso);
      await provedor.rastroDeHoje('org', 'm1');
      while (provedor.caminhoDeHoje('org', 'm1').length < 25) await assentar();
      const contas = vi.spyOn(ThreadDeContas.prototype, 'pedir');
      const [a, b, c] = await Promise.all([provedor.coberturaNoPeriodo('org', hoje, hoje), provedor.coberturaNoPeriodo('org', hoje, hoje), provedor.coberturaNoPeriodo('org', hoje, hoje)]);
      const pedidas = contas.mock.calls.length;
      // Sem ponto novo: a guardada serve, sem conta nova.
      const d = await provedor.coberturaNoPeriodo('org', hoje, hoje);
      expect(contas.mock.calls.length).toBe(pedidas);
      contas.mockRestore();
      expect(b).toEqual(a);
      expect(c).toEqual(a);
      expect(d).toEqual(a);
      return { lista: a, pedidas };
    };
    const naThread = await ler(false);
    const noProcesso = await ler(true);
    expect(naThread.pedidas).toBe(1);
    expect(noProcesso.pedidas).toBe(0);
    expect(naThread.lista).toEqual(noProcesso.lista);
    expect(naThread.lista).toHaveLength(1);
    expect(naThread.lista[0]).toMatchObject({ talhaoId: 'T1', maquinaId: 'm1', dia: hoje, larguraM: 12 });
  });

  it('a cobertura de hoje passa na frente do recálculo que está na fila, e depois o passado', async () => {
    const talhoes = [talhaoGrande(0, 600, 120)];
    const larguras = new Map<string, number>();
    const thread = new ThreadDeContas(ARQUIVO_DA_THREAD, 60);
    const pontos = passadas(0, 600, 1500, Date.parse('2026-11-20T12:00:00Z'));
    const ordem: string[] = [];
    const pedir = (vez: 'hoje' | 'passado' | 'refazer', rotulo: string) => thread.pedir(talhoes, larguras, { tipo: 'cobertura', pontos, largura: 12 }, vez).then((r) => (ordem.push(rotulo), r));
    // O primeiro já começa; os outros esperam e saem pela urgência, não pela ordem de chegada.
    const todos = [pedir('refazer', 'refazer 1'), pedir('refazer', 'refazer 2'), pedir('refazer', 'refazer 3'), pedir('passado', 'passado'), pedir('hoje', 'hoje 1'), pedir('hoje', 'hoje 2')];
    const resultados = await Promise.all(todos);
    expect(ordem).toEqual(['refazer 1', 'hoje 1', 'hoje 2', 'passado', 'refazer 2', 'refazer 3']);
    // A mesma conta, o mesmo resultado, e igual ao do processo.
    for (const r of resultados) expect(r).toEqual(fazerContas({ tipo: 'cobertura', pontos, largura: 12 }, talhoes, larguras));

    // Sem trabalho, a thread é encerrada sozinha; o pedido seguinte abre outra.
    expect(thread.viva).toBe(true);
    await new Promise((r) => setTimeout(r, 200));
    expect(thread.viva).toBe(false);
    expect(await new ContasNaThread(talhoes, larguras, 'hoje', thread).cobertura(pontos.slice(0, 50), 12)).toEqual(fazerContas({ tipo: 'cobertura', pontos: pontos.slice(0, 50), largura: 12 }, talhoes, larguras));
    await thread.fechar();
  });

  it('a busca do passado e a cobertura não prendem a API: a maior espera cai para uma fração da conta', async () => {
    const lado = 1000;
    const talhoes = Array.from({ length: 3 }, (_, i) => talhaoGrande(i, lado, 240));
    const larguras = new Map<string, number>();
    const dias = [0, 1, 2, 0].map((i, d) => passadas(i, lado, 2500, Date.parse('2026-11-20T11:00:00Z') + d * 86_400_000));
    const medir = async (fazer: (pontos: (typeof dias)[number]) => Promise<unknown>) => {
      let ultima = performance.now();
      let maiorEspera = 0;
      const relogio = setInterval(() => {
        const agora = performance.now();
        maiorEspera = Math.max(maiorEspera, agora - ultima - 5);
        ultima = agora;
      }, 5);
      const resultados = [];
      for (const pontos of dias) resultados.push(await fazer(pontos));
      clearInterval(relogio);
      return { maiorEspera, resultados };
    };
    const noProcesso = await medir(async (pontos) => {
      await new Promise((r) => setImmediate(r));
      return fazerContas({ tipo: 'dia', pontos, largura: 12 }, talhoes, larguras);
    });
    const thread = new ThreadDeContas();
    const contas = new ContasNaThread(talhoes, larguras, 'passado', thread);
    const naThread = await medir((pontos) => contas.doDia(pontos, 12));
    await thread.fechar();
    console.log(`busca do passado, maior espera do event loop: ${noProcesso.maiorEspera.toFixed(0)} ms no processo, ${naThread.maiorEspera.toFixed(0)} ms na thread`);
    expect(naThread.resultados).toEqual(noProcesso.resultados);
    expect(noProcesso.maiorEspera).toBeGreaterThan(40);
    expect(naThread.maiorEspera).toBeLessThan(noProcesso.maiorEspera / 3);
  });
});
