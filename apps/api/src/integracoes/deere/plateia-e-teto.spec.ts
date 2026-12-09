import { CHAMADAS_POR_HORA, ClienteDeere, DeereProvedor, OPERACOES_ATIVAS_VALEM_MS, OPERACOES_PARADAS_VALEM_MS, PRESENCA_VALE_MS, SEM_PLATEIA, ThreadDeContas, ARQUIVO_DA_THREAD, type ChamadaDeere } from '@talhio/deere';
import { carregarConfig } from '../../core/config.js';
import { talhoesDoAviso } from './conexao-deere.controller.js';
import { maquinasNaTela } from './presenca.interceptor.js';
import { ResumoDasChamadas, SaudeDoProcesso } from './resumo-das-chamadas.js';
import { SincronizacaoDeereService, TALHOES_POR_AVISO } from './sincronizacao-deere.service.js';

const BASE = 'https://deere.teste';
const assentar = (ms = 20) => new Promise((r) => setTimeout(r, ms));
const anel = (lat: number, lon: number, lado = 0.01) => [
  { lat, lon },
  { lat, lon: lon + lado },
  { lat: lat + lado, lon: lon + lado },
  { lat: lat + lado, lon },
  { lat, lon },
];
const ponto = (quando: number, kmh: number, lat = -30.995, lon = -51.995) => ({ eventTimestamp: new Date(quando).toISOString(), point: { lat, lon }, speed: { valueAsDouble: kmh, unit: 'km1hr-1' } });

type Resposta = unknown[] | Response;
function deere(responder: (url: string) => Resposta | undefined, extras: Partial<ConstructorParameters<typeof DeereProvedor>[0]> = {}) {
  const pedidos: string[] = [];
  const http = (async (url: string) => {
    pedidos.push(url);
    const r = responder(url) ?? (url.includes('/equipment?') ? ['m1', 'm2'].map((id) => ({ principalId: id, name: id, type: { name: 'Tractor' }, telematicsCapable: true })) : []);
    return r instanceof Response ? r : new Response(JSON.stringify({ values: r }), { status: 200 });
  }) as unknown as typeof fetch;
  const armazem = { versoes: async () => new Map<string, string>(), guardar: async () => undefined, buscar: async () => null };
  const provedor = new DeereProvedor({ clientId: 'a', clientSecret: 'b', baseUrl: BASE, obterToken: async () => 'tok', obterOrganizacao: async () => '111', http, esperar: async () => undefined, armazem, ...extras });
  const quantas = (trecho: string) => pedidos.filter((u) => u.includes(trecho)).length;
  return { provedor, pedidos, quantas };
}

describe('2. ao vivo só com plateia', () => {
  afterEach(() => vi.restoreAllMocks());

  /** 10 min pedindo posição, medições e rastro da m1 a cada 2 s (o que o canal e o `aquecer` pedem), com a máquina andando. */
  async function dezMinutos(olhando: (provedor: DeereProvedor, segundo: number) => void) {
    let agora = Date.now();
    const { provedor, quantas } = deere((url) => (url.includes('/machines/m1/breadcrumbs?lastKnown') ? [ponto(agora - 2_000, 8)] : undefined));
    vi.spyOn(Date, 'now').mockImplementation(() => agora);
    olhando(provedor, -1);
    await provedor.ultimaPosicao('org', 'm1');
    await provedor.medicoes('org', 'm1');
    await assentar(5);
    const antes = { posicao: quantas('/breadcrumbs?lastKnown'), rastro: quantas('/breadcrumbs?startDate='), estado: quantas('/deviceStateReports'), horimetro: quantas('/engineHours') };
    for (let s = 0; s < 600; s += 2) {
      agora += 2_000;
      olhando(provedor, s);
      await provedor.ultimaPosicao('org', 'm1');
      await provedor.medicoes('org', 'm1');
      await provedor.rastroDeHoje('org', 'm1');
      await new Promise((r) => setImmediate(r));
    }
    await assentar();
    return { posicao: quantas('/breadcrumbs?lastKnown') - antes.posicao, rastro: quantas('/breadcrumbs?startDate=') - antes.rastro, estado: quantas('/deviceStateReports') - antes.estado, horimetro: quantas('/engineHours') - antes.horimetro };
  }
  const perto = (valor: number, esperado: number, folga = 2) => expect(Math.abs(valor - esperado)).toBeLessThanOrEqual(folga);

  it('com alguém olhando a fazenda: máquina andando no ritmo ao vivo (como era)', async () => {
    const n = await dezMinutos((p) => p.alguemOlhando('org'));
    perto(n.posicao, 19);
    perto(n.rastro, 19);
    perto(n.estado, 19);
    // O horímetro não acelera com plateia: um a cada 15 min.
    expect(n.horimetro).toBeLessThanOrEqual(1);
  });

  it('sem ninguém olhando: a mesma máquina andando custa 5 leituras de posição, 5 de rastro e 2 de estado em 10 min', async () => {
    const n = await dezMinutos(() => undefined);
    perto(n.posicao, 600_000 / SEM_PLATEIA.posicaoMs, 1);
    perto(n.rastro, 600_000 / SEM_PLATEIA.rastroMs, 1);
    perto(n.estado, 600_000 / SEM_PLATEIA.estadoMs, 1);
    expect(n.horimetro).toBeLessThanOrEqual(1);
  });

  it('com alguém olhando OUTRA máquina (a tela dele não mostra esta): ritmo de fundo; e quem não diz a tela vê todas', async () => {
    const fora = await dezMinutos((p) => p.alguemOlhando('org', ['m2']));
    perto(fora.posicao, 5, 1);
    const naTela = await dezMinutos((p) => p.alguemOlhando('org', ['m1']));
    perto(naTela.posicao, 19);
    // Dois apps: um mostra só a m2, o outro não disse o que mostra (todas): vale "todas".
    const doisApps = await dezMinutos((p) => {
      p.alguemOlhando('org', ['m2']);
      p.alguemOlhando('org');
    });
    perto(doisApps.posicao, 19);
    // Presença em outra fazenda não conta.
    const outraFazenda = await dezMinutos((p) => p.alguemOlhando('outra'));
    perto(outraFazenda.posicao, 5, 1);
  });

  it('quem abre o app pega o ritmo ao vivo na hora; 90 s depois de sair, a fazenda volta ao ritmo de fundo', async () => {
    // Olhando só entre os minutos 4 e 6.
    const n = await dezMinutos((p, s) => {
      if (s >= 240 && s < 360) p.alguemOlhando('org');
    });
    // 2 min ao vivo + 90 s de validade: ~7 leituras (uma a cada 30 s); o resto do tempo, uma a cada 2 min.
    expect(n.posicao).toBeGreaterThanOrEqual(8);
    expect(n.posicao).toBeLessThanOrEqual(12);
    expect(PRESENCA_VALE_MS).toBe(90_000);
  });

  it('o cabeçalho opcional X-Talhio-Tela diz as máquinas na tela; sem ele, todas', () => {
    expect(maquinasNaTela(undefined)).toBeNull();
    expect(maquinasNaTela('754125, 659805')).toEqual(['754125', '659805']);
    expect(maquinasNaTela('')).toEqual([]);
    expect(maquinasNaTela('ok-1,<script>,a b')).toEqual(['ok-1']);
  });
});

describe('1. operações de talhão: só onde há atividade, ou no aviso', () => {
  afterEach(() => vi.restoreAllMocks());

  const campo = (id: string, i: number) => ({ id, name: `Talhão ${id}`, boundaries: [{ active: true, multipolygons: [{ rings: [{ type: 'exterior', points: anel(-31, -52 + i * 0.02) }] }] }] });
  /** 10 talhões: o T0 teve operação ontem; a m1 está trabalhando em cima do T3; nos outros nada acontece. */
  function fazenda() {
    const estado = { agora: Date.now(), maquinaNoT3: true };
    const d = deere((url) => {
      if (url.includes('fields?embed=boundaries')) return Array.from({ length: 10 }, (_, i) => campo(`T${i}`, i));
      if (url.includes('/fields/T0/fieldOperations')) return [{ id: 'op0', fieldOperationType: 'seeding', startDate: new Date(estado.agora - 20 * 3_600_000).toISOString(), endDate: new Date(estado.agora - 18 * 3_600_000).toISOString(), fieldOperationMachines: [{ machineId: 'm2' }] }];
      if (url.includes('/fields/T5/fieldOperations')) return [{ id: 'op5', fieldOperationType: 'seeding', startDate: new Date(estado.agora - 30 * 86_400_000).toISOString(), endDate: new Date(estado.agora - 30 * 86_400_000 + 3_600_000).toISOString(), fieldOperationMachines: [{ machineId: 'm2' }] }];
      if (url.includes('/machines/m1/breadcrumbs?lastKnown') && estado.maquinaNoT3) return [ponto(estado.agora - 2_000, 8, -30.995, -52 + 3 * 0.02 + 0.005)];
      return undefined;
    });
    vi.spyOn(Date, 'now').mockImplementation(() => estado.agora);
    const relidos = () => {
      const porTalhao = new Map<string, number>();
      for (const u of d.pedidos) {
        const id = /\/fields\/(T\d)\/fieldOperations/.exec(u)?.[1];
        if (id) porTalhao.set(id, (porTalhao.get(id) ?? 0) + 1);
      }
      return porTalhao;
    };
    /** Uma rodada de uso: posição das máquinas e tudo o que pede as operações. */
    const usar = async () => {
      await d.provedor.ultimaPosicao('org', 'm1');
      await assentar(2);
      await d.provedor.sincronizar('org');
      await d.provedor.atividadeDoDia('org', 'm1');
      await assentar(5);
    };
    return { ...d, estado, relidos, usar };
  }

  it('em 2 h de uso: o talhão com operação recente e o talhão com máquina em cima são relidos a cada ~12 min; os outros oito, nenhuma vez', async () => {
    const f = fazenda();
    await f.usar();
    await f.usar();
    const inicio = new Map(f.relidos());
    for (let min = 2; min <= 120; min += 2) {
      f.estado.agora += 2 * 60_000;
      await f.usar();
    }
    const n = (id: string) => (f.relidos().get(id) ?? 0) - (inicio.get(id) ?? 0);
    // 120 min / (12 min ± 20%): de 8 a 13 releituras.
    for (const id of ['T0', 'T3']) {
      expect(n(id)).toBeGreaterThanOrEqual(8);
      expect(n(id)).toBeLessThanOrEqual(13);
    }
    for (const id of ['T1', 'T2', 'T4', 'T5', 'T6', 'T7', 'T8', 'T9']) expect(n(id)).toBe(0);
    expect(OPERACOES_ATIVAS_VALEM_MS).toBe(12 * 60_000);

    // Releitura de segurança: passado o prazo longo (2 h e meia, até +20%), todos são relidos uma vez.
    f.estado.agora += OPERACOES_PARADAS_VALEM_MS * 1.2;
    await f.usar();
    await assentar(40);
    for (const id of ['T1', 'T2', 'T4', 'T5', 'T6', 'T7', 'T8', 'T9']) expect(n(id)).toBe(1);
  });

  it('aviso que diz o talhão relê só ele; aviso que não diz relê só os talhões em uso', async () => {
    const f = fazenda();
    await f.usar();
    await f.usar();
    const antes = new Map(f.relidos());
    const novos = () => [...f.relidos()].filter(([id, n]) => n > (antes.get(id) ?? 0)).map(([id]) => id).sort();
    f.provedor.operacoesMudaram('org', ['T7', 'nao-existe']);
    await f.usar();
    expect(novos()).toEqual(['T7']);
    f.provedor.operacoesMudaram('org');
    await f.usar();
    expect(novos()).toEqual(['T0', 'T3', 'T7']);
    // A máquina sai do T3 e fica 31 min sem rastro: o T3 deixa de ser "em uso".
    f.estado.maquinaNoT3 = false;
    f.estado.agora += 31 * 60_000;
    await f.usar();
    const depois = new Map(f.relidos());
    f.provedor.operacoesMudaram('org');
    await f.usar();
    expect([...f.relidos()].filter(([id, n]) => n > (depois.get(id) ?? 0)).map(([id]) => id)).toEqual(['T0']);
  });

  it('o corpo do aviso: acha o talhão no endereço do recurso, num link ou no campo fieldId; só de aviso de operação', () => {
    expect(talhoesDoAviso([{ eventTypeId: 'fieldOperation', targetResource: 'https://api.deere.com/platform/organizations/1/fields/abc-123/fieldOperations/9' }])).toEqual(['abc-123']);
    expect(talhoesDoAviso([{ eventTypeId: 'fieldOperation', links: [{ rel: 'field', uri: 'https://x/organizations/1/fields/f2' }], metadata: [{ key: 'fieldId', value: 'f3' }] }]).sort()).toEqual(['f2', 'f3']);
    // Aviso que só aponta a operação: não dá para saber o talhão.
    expect(talhoesDoAviso([{ eventTypeId: 'fieldOperation', targetResource: 'https://api.deere.com/platform/fieldOperations/9', metadata: [{ key: 'orgId', value: '1' }] }])).toEqual([]);
    expect(talhoesDoAviso([{ eventTypeId: 'field', targetResource: 'https://x/organizations/1/fields/f9' }])).toEqual([]);
    expect(talhoesDoAviso([{ eventTypeId: 'fieldOperation', metadata: [{ key: 'fieldId', value: '../../x' }] }])).toEqual([]);
    expect(talhoesDoAviso('lixo')).toEqual([]);
  });

  it('o serviço repassa os talhões do aviso com teto (a rota é aberta); sem talhão, uma vez a cada 5 min', async () => {
    const chamadas: [string, string[] | undefined][] = [];
    const provedor = { operacoesMudaram: (orgId: string, ids?: string[]) => void chamadas.push([orgId, ids]) };
    const servico = new SincronizacaoDeereService({ deereProvedor: 'deere' } as never, provedor as never, { fazendasProntas: async () => ['org'] } as never, { ativarAviso: async () => ({ avisos: [] }) } as never);
    const t0 = 1_800_000_000_000;
    await servico.avisado(false, t0, true, ['T1', 'T2']);
    expect(chamadas).toEqual([['org', ['T1', 'T2']]]);
    // Uma enxurrada de avisos com talhões: no máximo 60 em 5 min.
    for (let i = 0; i < 40; i++) await servico.avisado(false, t0 + 1000 + i, true, [`A${i}`, `B${i}`, `C${i}`]);
    expect(chamadas.flatMap(([, ids]) => ids ?? []).length).toBe(TALHOES_POR_AVISO);
    await servico.avisado(false, t0 + 5 * 60_000, true, ['T9']);
    expect(chamadas.at(-1)).toEqual(['org', ['T9']]);
    // Sem talhão: o provedor decide (os em uso), no máximo uma vez a cada 5 min.
    const antes = chamadas.length;
    await servico.avisado(false, t0 + 6 * 60_000, true);
    await servico.avisado(false, t0 + 6 * 60_000 + 1000, true);
    expect(chamadas.slice(antes)).toEqual([['org', undefined]]);
  });
});

describe('4. teto de chamadas por fazenda', () => {
  afterEach(() => vi.restoreAllMocks());

  it('perto do teto, o que não é ao vivo espera; a posição e a escrita passam; estourou, um aviso só; a hora anda e o teto libera', async () => {
    let agora = 1_800_000_000_000;
    vi.spyOn(Date, 'now').mockImplementation(() => agora);
    const esperas: number[] = [];
    const avisos: string[] = [];
    const chamadas: ChamadaDeere[] = [];
    const http = (async () => new Response(JSON.stringify({ values: [] }), { status: 200, headers: { Location: 'https://x/coisas/1' } })) as unknown as typeof fetch;
    const cliente = new ClienteDeere({
      baseUrl: BASE,
      obterToken: async () => 'tok',
      http,
      chamadasPorHora: 100,
      // Cada espera de 5 s faz o relógio andar 5 s.
      esperar: async (ms) => {
        esperas.push(ms);
        agora += ms;
      },
      aoApertar: (orgId, usadas, teto) => avisos.push(`${orgId} ${usadas}/${teto}`),
      aoChamar: (c) => chamadas.push(c),
    });
    // Até 80% do teto, nada espera.
    for (let i = 0; i < 80; i++) await cliente.listar('a', `/organizations/1/fields/${i}/fieldOperations`);
    expect(esperas).toEqual([]);
    expect(cliente.chamadasNaUltimaHora('a')).toBe(80);
    // A partir daí: a leitura de fundo espera (até 2 min) e então vai; ninguém recebe erro.
    await cliente.listar('a', '/organizations/1/fields/x/fieldOperations');
    expect(esperas.length).toBe(24);
    expect(esperas.every((ms) => ms === 5_000)).toBe(true);
    // O ao vivo (posição, estado) e a escrita não esperam.
    const antes = esperas.length;
    await cliente.listar('a', '/machines/1/breadcrumbs?lastKnown=true');
    await cliente.listar('a', '/machines/1/locationHistory?lastKnown=true');
    await cliente.obter('a', '/machines/1/deviceStateReports?startDate=x');
    await cliente.criar('a', '/organizations/1/fields', { nome: 'x' });
    expect(esperas.length).toBe(antes);
    // Outra fazenda tem o teto dela.
    await cliente.listar('b', '/organizations/2/fields/1/fieldOperations');
    expect(esperas.length).toBe(antes);
    expect(cliente.chamadasNaUltimaHora('b')).toBe(1);
    // Estourou (só o ao vivo consegue chegar lá depressa): um aviso, uma vez.
    for (let i = 0; i < 30; i++) await cliente.listar('a', '/machines/1/breadcrumbs?lastKnown=true');
    expect(avisos).toEqual(['a 101/100']);
    // Uma hora depois a conta zera e nada mais espera.
    agora += 61 * 60_000;
    expect(cliente.chamadasNaUltimaHora('a')).toBe(0);
    const depois = esperas.length;
    await cliente.listar('a', '/organizations/1/fields/y/fieldOperations');
    expect(esperas.length).toBe(depois);
    expect(chamadas.every((c) => c.orgId === 'a' || c.orgId === 'b')).toBe(true);
  });

  it('o padrão é folgado (40 mil por hora) e DEERE_CHAMADAS_POR_HORA troca', () => {
    expect(CHAMADAS_POR_HORA).toBe(40_000);
    expect(carregarConfig({ NODE_ENV: 'test' }).deereChamadasPorHora).toBeNull();
    expect(carregarConfig({ NODE_ENV: 'test', DEERE_CHAMADAS_POR_HORA: '45000' }).deereChamadasPorHora).toBe(45_000);
  });
});

describe('5. saúde do servidor no resumo', () => {
  it('uma linha com event loop, memória e a thread de contas; e o resumo das chamadas diz quanto cada fazenda gastou por hora', async () => {
    const saude = new SaudeDoProcesso(() => ({ rss: 412 * 1048576, heapUsed: 151 * 1048576 }), () => ({ contas: 37, maiorFila: 4, maiorEsperaMs: 820, naFilaAgora: 0 }));
    // Prende o event loop por ~120 ms: tem de aparecer no máximo.
    await assentar(40);
    const fim = Date.now() + 120;
    while (Date.now() < fim);
    await assentar(40);
    const linha = saude.fechar();
    saude.parar();
    expect(linha).toMatch(/^servidor: event loop atrasou no máximo \d+ ms \(p99 \d+ ms\); memória 412 MB \(heap 151 MB\); thread de contas: 37 conta\(s\), fila de até 4, maior espera 820 ms$/);
    expect(Number(/no máximo (\d+) ms/.exec(linha)![1])).toBeGreaterThanOrEqual(60);

    const linhas: string[] = [];
    const resumo = new ResumoDasChamadas((l) => linhas.push(l), () => undefined, 0);
    for (let i = 0; i < 300; i++) resumo.anotar({ metodo: 'GET', rota: '/machines/1/breadcrumbs', status: 200, ms: 90, orgId: 'faz-a' });
    for (let i = 0; i < 50; i++) resumo.anotar({ metodo: 'GET', rota: '/machines/2/breadcrumbs', status: 200, ms: 90, orgId: 'faz-b' });
    resumo.fechar(600_000);
    expect(linhas[0]).toContain('Por fazenda (por hora): faz-a 1800; faz-b 300');
  });

  it('a thread de contas diz quantas contas fez, a maior fila e a maior espera desde a última leitura', async () => {
    const thread = new ThreadDeContas(ARQUIVO_DA_THREAD);
    expect(thread.medidas()).toEqual({ contas: 0, maiorFila: 0, maiorEsperaMs: 0, naFilaAgora: 0 });
    const talhoes = [{ id: 't', nome: 'T', cultura: null, areaHa: 100, contorno: [[-52, -31], [-51.99, -31], [-51.99, -30.99], [-52, -30.99], [-52, -31]] as [number, number][] }];
    const pontos = Array.from({ length: 400 }, (_, i) => ({ t: 1_800_000_000_000 + i * 5000, lng: -51.999 + i * 0.00002, lat: -30.995, kmh: 8 }));
    await Promise.all(Array.from({ length: 5 }, () => thread.pedir(talhoes, new Map(), { tipo: 'cobertura', pontos, largura: 12 }, 'passado')));
    const m = thread.medidas();
    expect(m.contas).toBe(5);
    expect(m.maiorFila).toBeGreaterThanOrEqual(4);
    expect(m.naFilaAgora).toBe(0);
    // Ler zera.
    expect(thread.medidas().contas).toBe(0);
    await thread.fechar();
  });
});

describe('partida: GET /v1/maquinas não espera a John Deere por máquina sem posição', () => {
  function memoriaDeTeste() {
    const dados = new Map<string, Map<string, unknown>>();
    return {
      ler: async (orgId: string) => new Map(dados.get(orgId) ?? []),
      gravar: (orgId: string, chave: string, valor: unknown) => void (dados.get(orgId) ?? dados.set(orgId, new Map()).get(orgId)!).set(chave, structuredClone(valor)),
      apagar: (orgId: string) => void dados.delete(orgId),
    };
  }
  /** A m1 tem rastro; a m2 nunca deu rastro nenhum. `travada`: a John Deere não responde. */
  function fazenda(memoria: ReturnType<typeof memoriaDeTeste> | undefined, estado: { travada: boolean }) {
    const soltar: (() => void)[] = [];
    const pedidos: string[] = [];
    const http = (async (url: string) => {
      pedidos.push(url);
      if (estado.travada) await new Promise<void>((ok) => soltar.push(ok));
      let values: unknown[] = [];
      if (url.includes('/equipment?')) values = ['m1', 'm2'].map((id) => ({ principalId: id, name: id, type: { name: 'Tractor' }, telematicsCapable: true }));
      else if (url.includes('/machines/m1/breadcrumbs?lastKnown')) values = [ponto(Date.now() - 60_000, 0)];
      return new Response(JSON.stringify({ values }), { status: 200 });
    }) as unknown as typeof fetch;
    const provedor = new DeereProvedor({ clientId: 'a', clientSecret: 'b', baseUrl: BASE, obterToken: async () => 'tok', obterOrganizacao: async () => '111', http, esperar: async () => undefined, memoria });
    return { provedor, pedidos, soltar: () => soltar.splice(0).forEach((ok) => ok()) };
  }
  /** O que `MaquinasService.montar` pede ao provedor para cada máquina. */
  const painel = async (provedor: DeereProvedor) => {
    const inicio = Date.now();
    const maquinas = await provedor.listarMaquinas('org');
    const posicoes = await Promise.all(maquinas.map(async (m) => [await provedor.ultimaPosicao('org', m.id), await provedor.medicoes('org', m.id)] as const));
    return { ms: Date.now() - inicio, posicoes: posicoes.map(([p]) => p) };
  };

  it('depois de reiniciar com o estado restaurado: sai na hora, a m1 com a posição guardada e a m2 sem posição (como estava)', async () => {
    const memoria = memoriaDeTeste();
    const a = fazenda(memoria, { travada: false });
    await painel(a.provedor);
    await assentar();

    const estado = { travada: true };
    const b = fazenda(memoria, estado);
    await b.provedor.restaurar('org');
    const r = await painel(b.provedor);
    // Antes: a m2 (sem posição guardada) fazia o pedido esperar a consulta dela na John Deere, 17 s num deploy.
    expect(r.ms).toBeLessThan(300);
    expect(r.posicoes[0]).not.toBeNull();
    expect(r.posicoes[1]).toBeNull();
    // E a leitura dela segue por trás.
    expect(b.pedidos.some((u) => u.includes('/machines/m2/breadcrumbs?lastKnown'))).toBe(true);
    b.soltar();
  });

  it('sem nada guardado (primeira subida) e com a John Deere sem responder: o pedido espera no máximo o teto da primeira leitura', async () => {
    const semLista = fazenda(undefined, { travada: false });
    await semLista.provedor.listarMaquinas('org');
    const estado = { travada: true };
    // A lista de máquinas já veio; a posição, o estado e o horímetro ainda não, e a John Deere trava.
    const c = fazenda(undefined, estado);
    estado.travada = false;
    await c.provedor.listarMaquinas('org');
    estado.travada = true;
    const r = await painel(c.provedor);
    expect(r.ms).toBeGreaterThanOrEqual(1_900);
    expect(r.ms).toBeLessThan(5_000);
    expect(r.posicoes).toEqual([null, null]);
    c.soltar();
  });
});
