import { DeereProvedor, MAPA_VALE_MS, RECUO_MS, SEM_RASTRO_MS, SEM_SINAL_MS, type MarcaDoRefeito } from '@talhio/deere';
import { ResumoDasChamadas } from './resumo-das-chamadas.js';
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
const comContorno = (id: string, nome = `Talhão ${id}`) => ({ id, name: nome, boundaries: [{ active: true, multipolygons: [{ rings: [{ type: 'exterior', points: anel(-31, -52) }] }] }] });
/** Resolve com 'esperando' se a promessa não terminar logo: é o pedido do app pendurado na John Deere. */
const logo = <T>(p: Promise<T>) => Promise.race([p, assentar(60).then(() => 'esperando' as const)]);

type Resposta = unknown[] | Response | Promise<unknown[] | Response>;
/** Uma John Deere de mentira: `responder` decide cada rota (lista de valores, resposta pronta, ou uma promessa que demora). */
function deere(responder: (url: string) => Resposta | undefined, extras: Partial<ConstructorParameters<typeof DeereProvedor>[0]> = {}) {
  const pedidos: string[] = [];
  const http = (async (url: string) => {
    pedidos.push(url);
    const r = await (responder(url) ?? (url.includes('/equipment?') ? ['m1', 'm2'].map((id) => ({ principalId: id, name: id, type: { name: 'Tractor' }, telematicsCapable: true })) : []));
    return r instanceof Response ? r : new Response(JSON.stringify({ values: r }), { status: 200 });
  }) as unknown as typeof fetch;
  const provedor = new DeereProvedor({ clientId: 'a', clientSecret: 'b', baseUrl: BASE, obterToken: async () => 'tok', obterOrganizacao: async () => '111', http, esperar: async () => undefined, ...extras });
  const quantas = (trecho: string) => pedidos.filter((u) => u.includes(trecho)).length;
  comPlateia(provedor);
  return { provedor, pedidos, quantas };
}
/**
 * Estes testes são do ritmo AO VIVO: cada pedido chega como se viesse de alguém com o app aberto (é o que o canal ao
 * vivo e a web fazem: `alguemOlhando`). O ritmo sem ninguém olhando é testado em plateia-e-teto.spec.ts.
 */
function comPlateia(provedor: DeereProvedor): void {
  const p = provedor as unknown as Record<string, (orgId: string, ...resto: unknown[]) => unknown>;
  for (const metodo of ['ultimaPosicao', 'medicoes', 'rastroDeHoje', 'atividadeNoDia', 'atividadeDoDia']) {
    const original = p[metodo]!.bind(provedor);
    p[metodo] = (orgId, ...resto) => {
      provedor.alguemOlhando(orgId);
      return original(orgId, ...resto);
    };
  }
}
const ponto = (quando: number, kmh = 0) => ({ eventTimestamp: new Date(quando).toISOString(), point: { lat: -30.995, lon: -51.995 }, speed: { valueAsDouble: kmh, unit: 'km1hr-1' } });

describe('1. o pedido do app não espera a John Deere', () => {
  afterEach(() => vi.restoreAllMocks());

  it('máquina sem rastro nenhum: só a primeira leitura espera; depois, a posição (nula) sai na hora mesmo com a John Deere travada', async () => {
    let travada = false;
    const soltar: (() => void)[] = [];
    const { provedor, quantas } = deere((url) => {
      if (!url.includes('lastKnown') && !url.includes('deviceStateReports')) return undefined;
      return travada ? new Promise<unknown[]>((ok) => soltar.push(() => ok([]))) : [];
    });
    let agora = Date.now();
    vi.spyOn(Date, 'now').mockImplementation(() => agora);
    expect(await provedor.ultimaPosicao('org', 'm1')).toBeNull();
    await provedor.medicoes('org', 'm1');
    // A John Deere para de responder, e os prazos de tudo vencem.
    travada = true;
    agora += 10 * 60_000;
    expect(await logo(provedor.ultimaPosicao('org', 'm1'))).toBeNull();
    expect(await logo(provedor.medicoes('org', 'm1'))).not.toBe('esperando');
    // A leitura nova foi disparada por trás, e quem pede de novo enquanto ela não volta também não espera.
    expect(quantas('/machines/m1/breadcrumbs?lastKnown')).toBe(2);
    expect(await logo(provedor.ultimaPosicao('org', 'm1'))).toBeNull();
    for (const ok of soltar) ok();
  });

  it('aviso de mapa mudado: o mapa de antes continua servindo enquanto o novo é lido por trás', async () => {
    let nome = 'Sulco';
    let demora = 0;
    const { provedor, quantas } = deere((url) => {
      if (!url.includes('fields?embed=boundaries')) return undefined;
      const valores = [comContorno('T1', nome)];
      return demora ? new Promise<unknown[]>((ok) => setTimeout(() => ok(valores), demora)) : valores;
    });
    expect((await provedor.listarTalhoes('org')).map((t) => t.nome)).toEqual(['Sulco']);
    nome = 'Sulco novo';
    demora = 150;
    provedor.mapaMudou('org', { semEsperar: true });
    await assentar(5);
    expect(quantas('fields?embed=boundaries')).toBe(2); // a releitura já começou
    const naHora = await logo(provedor.listarTalhoes('org'));
    expect(naHora).not.toBe('esperando');
    expect((naHora as { nome: string }[]).map((t) => t.nome)).toEqual(['Sulco']);
    await assentar(250);
    expect((await provedor.listarTalhoes('org')).map((t) => t.nome)).toEqual(['Sulco novo']);
    // Sem `semEsperar` (quem acabou de mexer e quer ver o resultado), o pedido espera a leitura nova.
    nome = 'Sulco de novo';
    provedor.mapaMudou('org');
    expect((await provedor.listarTalhoes('org')).map((t) => t.nome)).toEqual(['Sulco de novo']);
  });

  it('o serviço usa `semEsperar` no aviso da John Deere', async () => {
    const chamadas: unknown[] = [];
    const provedor = { mapaMudou: (orgId: string, opcoes?: unknown) => void chamadas.push([orgId, opcoes]) };
    const servico = new SincronizacaoDeereService({ deereProvedor: 'deere' } as never, provedor as never, { fazendasProntas: async () => ['org'] } as never, { ativarAviso: async () => ({ avisos: [] }) } as never);
    await servico.avisado(true, 1_800_000_000_000);
    expect(chamadas).toEqual([['org', { semEsperar: true }]]);
  });

  it('refazer os dias passados depois do aviso usa os talhões NOVOS, não os de antes que as telas recebem', async () => {
    let nome = 'Sulco';
    let demora = 0;
    let marca: MarcaDoRefeito | null = null;
    const diario = {
      buscar: async () => null,
      fechados: async () => new Set<string>(),
      guardar: async () => undefined,
      caminhos: async () => [],
      diasComCaminho: async () => [],
      marcaDoRefeito: async () => marca,
      guardarMarcaDoRefeito: async (_o: string, m: MarcaDoRefeito) => void (marca = m),
    };
    const { provedor } = deere(
      (url) => {
        if (!url.includes('fields?embed=boundaries')) return undefined;
        const valores = [comContorno('T1', nome)];
        return demora ? new Promise<unknown[]>((ok) => setTimeout(() => ok(valores), demora)) : valores;
      },
      { diario },
    );
    await provedor.refazerPeloCaminho('org');
    const antes = marca!.resumo;
    nome = 'Sulco novo';
    demora = 120;
    provedor.mapaMudou('org', { semEsperar: true });
    expect((await provedor.listarTalhoes('org'))[0]!.nome).toBe('Sulco'); // a tela ainda vê o de antes
    await provedor.refazerPeloCaminho('org');
    expect(marca!.resumo).not.toBe(antes);
    expect((await provedor.listarTalhoes('org'))[0]!.nome).toBe('Sulco novo');
  });
});

describe('2. leitura que falha sempre para de insistir', () => {
  afterEach(() => vi.restoreAllMocks());

  it('rastro de hoje com 400: 20 s, 1 min, 5 min, 30 min... e volta ao normal quando dá certo', async () => {
    let agora = Date.now();
    let quebrada = true;
    const notas: string[] = [];
    const { provedor, quantas } = deere(
      (url) => {
        if (url.includes('/breadcrumbs?startDate=')) return quebrada ? new Response('{}', { status: 400 }) : [ponto(agora - 30_000, 8), ponto(agora - 10_000, 8)];
        if (url.includes('/breadcrumbs?lastKnown')) return [ponto(agora - 5_000, 8)]; // máquina em serviço: ritmo de 20 s
        return undefined;
      },
      { registrar: (l) => notas.push(l), logEnxuto: true },
    );
    vi.spyOn(Date, 'now').mockImplementation(() => agora);
    await provedor.ultimaPosicao('org', 'm1');
    await assentar();
    const lidas = () => quantas('/machines/m1/breadcrumbs?startDate=');
    // Pede o rastro a cada 10 s durante `segundos` e devolve quantas leituras foram à John Deere.
    const pedirPor = async (segundos: number) => {
      const antes = lidas();
      for (let s = 0; s < segundos; s += 10) {
        await provedor.ultimaPosicao('org', 'm1'); // a máquina continua dando sinal
        await provedor.rastroDeHoje('org', 'm1');
        await assentar(5);
        agora += 10_000;
      }
      return lidas() - antes;
    };
    // Na primeira hora: a 1ª, e depois com 20 s, 1 min, 5 min e 30 min de espera (antes: uma a cada 20 s = 180).
    expect(await pedirPor(3600)).toBe(5);
    expect(notas.filter((n) => n.includes('rastro de hoje da máquina m1: falhou 4 vezes seguidas (HTTP 400)'))).toHaveLength(1);
    // Daí em diante, de 30 em 30 min.
    expect(await pedirPor(3600)).toBe(2);
    expect(notas.filter((n) => n.includes('falhou'))).toHaveLength(1);
    // Voltou a responder: lê e retoma o ritmo de 20 s.
    quebrada = false;
    agora += RECUO_MS.at(-1)!;
    expect(await pedirPor(10)).toBe(1);
    expect(provedor.caminhoDeHoje('org', 'm1').length).toBeGreaterThan(0);
    expect(await pedirPor(120)).toBeGreaterThanOrEqual(4);
  });

  it('a última posição conhecida, se for de outro dia ou do futuro, não entra no caminho de hoje nem vira começo do período pedido', async () => {
    const agora = Date.now();
    const visto = { m1: agora - 20 * 86_400_000, m2: agora + 3 * 3_600_000 };
    const { provedor, pedidos } = deere((url) => {
      const maquina = /machines\/([^/]+)\//.exec(url)?.[1] as 'm1' | 'm2' | undefined;
      if (maquina && url.includes('lastKnown')) return [ponto(visto[maquina], 8)];
      return undefined;
    });
    for (const m of ['m1', 'm2']) {
      await provedor.rastroDeHoje('org', m);
      await provedor.ultimaPosicao('org', m);
    }
    await assentar();
    expect(provedor.caminhoDeHoje('org', 'm1')).toEqual([]);
    expect(provedor.caminhoDeHoje('org', 'm2')).toEqual([]);
    // A posição continua sendo a que a John Deere deu.
    expect((await provedor.ultimaPosicao('org', 'm1'))?.registradaEm).toBe(new Date(visto.m1).toISOString());
    // E todo período pedido começa hoje e termina depois de começar.
    vi.spyOn(Date, 'now').mockImplementation(() => agora + 6 * 60_000);
    for (const m of ['m1', 'm2']) await provedor.rastroDeHoje('org', m);
    await assentar();
    const periodos = pedidos.filter((u) => u.includes('/breadcrumbs?startDate=')).map((u) => [Date.parse(decodeURIComponent(/startDate=([^&]+)/.exec(u)![1]!)), Date.parse(decodeURIComponent(/endDate=([^&]+)/.exec(u)![1]!))]);
    expect(periodos.length).toBeGreaterThanOrEqual(4);
    for (const [de, ate] of periodos) {
      expect(de!).toBeLessThan(ate!);
      expect(ate! - de!).toBeLessThanOrEqual(24 * 3_600_000 + 6 * 60_000);
    }
  });

  it('posição que falha: recua, e a máquina fica com a última posição boa em vez de sumir', async () => {
    let agora = Date.now();
    let quebrada = false;
    const { provedor, quantas } = deere((url) => {
      if (url.includes('/machines/m1/breadcrumbs?lastKnown')) return quebrada ? new Response('{}', { status: 500 }) : [ponto(agora - 5_000, 0)];
      return undefined;
    });
    vi.spyOn(Date, 'now').mockImplementation(() => agora);
    const boa = await provedor.ultimaPosicao('org', 'm1');
    expect(boa).not.toBeNull();
    quebrada = true;
    const antes = quantas('/machines/m1/breadcrumbs?lastKnown');
    for (let s = 0; s < 600; s += 6) {
      agora += 6_000;
      expect((await provedor.ultimaPosicao('org', 'm1'))?.registradaEm).toBe(boa!.registradaEm);
      await assentar(2);
    }
    // 10 min pedindo a cada 6 s: antes seriam 50 leituras (uma a cada 12 s); com o recuo, 4 (0, 20 s, 1 min, 5 min).
    expect(quantas('/machines/m1/breadcrumbs?lastKnown') - antes).toBeLessThanOrEqual(4);
  });

  it('a linha de falha no log leva os parâmetros do pedido (é por eles que se entende um 400)', () => {
    const avisos: string[] = [];
    const resumo = new ResumoDasChamadas(() => undefined, (l) => avisos.push(l), 0);
    resumo.anotar({ metodo: 'GET', rota: '/machines/659805/breadcrumbs', status: 400, ms: 80, consulta: 'startDate=2026-11-10T03:00:00.000Z&endDate=2026-12-01T15:00:00.000Z&itemLimit=100' });
    resumo.anotar({ metodo: 'GET', rota: '/machines/1/breadcrumbs', status: 200, ms: 9_000, consulta: 'lastKnown=true' });
    expect(avisos).toEqual(['GET /machines/659805/breadcrumbs?startDate=2026-11-10T03:00:00.000Z&endDate=2026-12-01T15:00:00.000Z&itemLimit=100 -> 400 em 80 ms', 'GET /machines/1/breadcrumbs -> 200 em 9000 ms (lenta)']);
  });
});

describe('3. o mapa (contornos e linhas de guia) vale horas', () => {
  afterEach(() => vi.restoreAllMocks());

  it('contornos e linhas não são relidos a cada 10 min; só no aviso de mapa mudado ou quando o Talhio envia uma linha', async () => {
    let agora = Date.now();
    const { provedor, quantas } = deere((url) => {
      // T1 vem com o contorno; T2 e T3 não, e são buscados um a um.
      if (url.includes('fields?embed=boundaries')) return [comContorno('T1'), { id: 'T2', name: 'Talhão T2' }, { id: 'T3', name: 'Talhão T3' }];
      if (/\/fields\/T[23]\/boundaries$/.test(url)) return [{ active: true, multipolygons: [{ rings: [{ type: 'exterior', points: anel(-31, -51.98) }] }] }];
      return undefined;
    });
    vi.spyOn(Date, 'now').mockImplementation(() => agora);
    const usar = async () => {
      await provedor.aquecer('org');
      await provedor.listarTalhoes('org');
      await provedor.listarLinhas('org');
      await provedor.listarLinhas('org');
      await provedor.coberturaNoPeriodo('org', '2026-11-01', '2026-11-02'); // pede as larguras das linhas
      await assentar();
    };
    await usar();
    const [contornos, linhas] = [quantas('/boundaries'), quantas('/guidanceLines')];
    expect(linhas).toBe(3); // uma por talhão, uma vez só (a tela de linhas e a conta das larguras dividem a leitura)
    expect(contornos).toBeGreaterThanOrEqual(2);
    // Uma hora de uso, de 10 em 10 min: nenhuma consulta nova de contorno nem de linha.
    for (let i = 0; i < 6; i++) {
      agora += 10 * 60_000;
      await usar();
    }
    expect([quantas('/boundaries'), quantas('/guidanceLines')]).toEqual([contornos, linhas]);
    expect(MAPA_VALE_MS).toBeGreaterThanOrEqual(3_600_000);

    // A John Deere avisa que o mapa mudou: relê uma vez.
    provedor.mapaMudou('org', { semEsperar: true });
    await assentar();
    await usar();
    expect([quantas('/boundaries'), quantas('/guidanceLines')]).toEqual([contornos * 2, linhas * 2]);
    // O Talhio envia uma linha: as linhas são relidas no próximo pedido (os contornos, não).
    await provedor.enviarLinha('org', { id: 'x', nome: 'AB 1', talhaoId: 'T1', a: [-52, -31], b: [-51.99, -31] } as never, 'chave');
    await usar();
    expect([quantas('/boundaries'), quantas('/guidanceLines?embed=shapes')]).toEqual([contornos * 2, linhas * 3]);
    // Venceu o prazo: relê.
    agora += MAPA_VALE_MS + 1000;
    await usar();
    await usar();
    expect(quantas('/guidanceLines?embed=shapes')).toBe(linhas * 4);
  });
});

describe('4. só o que é ao vivo é lido no ritmo de ao vivo', () => {
  afterEach(() => vi.restoreAllMocks());

  /** Pede posição e rastro de hoje a cada 2 s por 10 min, como o canal ao vivo com o mapa aberto. */
  async function dezMinutos(maquina: { vistoHa: number; kmh: number } | null) {
    let agora = Date.now();
    const t0 = agora;
    const { provedor, quantas } = deere((url) => {
      if (!maquina) return undefined;
      // O sinal envelhece junto com o relógio: a máquina parada continua parada.
      if (url.includes('/breadcrumbs?lastKnown')) return [ponto(maquina.kmh > 0 ? agora - 2_000 : t0 - maquina.vistoHa, maquina.kmh)];
      return undefined;
    });
    vi.spyOn(Date, 'now').mockImplementation(() => agora);
    await provedor.ultimaPosicao('org', 'm1');
    await assentar(5);
    const antes = { posicao: quantas('/breadcrumbs?lastKnown'), modem: quantas('/locationHistory'), rastro: quantas('/breadcrumbs?startDate='), estado: quantas('/deviceStateReports') };
    for (let s = 0; s < 600; s += 2) {
      agora += 2_000;
      await provedor.ultimaPosicao('org', 'm1');
      await provedor.rastroDeHoje('org', 'm1');
      await new Promise((r) => setImmediate(r));
    }
    await assentar();
    vi.restoreAllMocks();
    return { posicao: quantas('/breadcrumbs?lastKnown') - antes.posicao, modem: quantas('/locationHistory') - antes.modem, rastro: quantas('/breadcrumbs?startDate=') - antes.rastro, estado: quantas('/deviceStateReports') - antes.estado };
  }
  const perto = (valor: number, esperado: number, folga = 2) => expect(Math.abs(valor - esperado)).toBeLessThanOrEqual(folga);

  it('máquina andando: posição a cada 2 s, rastro a cada 20 s, estado a cada 30 s', async () => {
    const n = await dezMinutos({ vistoHa: 0, kmh: 8 });
    // 600 s / 2 s = 300: o canal pede de 2 em 2 s e cada pedido já encontra o prazo vencido.
    expect(n.posicao).toBeGreaterThanOrEqual(280);
    expect(n.posicao).toBeLessThanOrEqual(302);
    expect(n.modem).toBe(0);
    perto(n.rastro, 30);
    perto(n.estado, 20);
  });

  it('parada há pouco (rastro de menos de 5 min): posição a cada 12 s, até completar 5 min', async () => {
    const n = await dezMinutos({ vistoHa: 0, kmh: 0 });
    // 5 min a 12 s (25) e, sem rastro novo, 5 min a 30 s (10).
    perto(n.posicao, 35, 3);
    perto(n.modem, 10, 2);
  });

  it('sem rastro novo há mais de 5 min: posição e modem a cada 30 s, rastro a cada 1 min (antes: 12 s e 20 s)', async () => {
    const n = await dezMinutos({ vistoHa: SEM_RASTRO_MS + 60_000, kmh: 0 });
    perto(n.posicao, 20);
    perto(n.modem, 20);
    perto(n.rastro, 10);
    perto(n.estado, 20);
  });

  it('sem sinal há mais de 30 min: posição a cada 1 min, rastro e estado a cada 5 min', async () => {
    const n = await dezMinutos({ vistoHa: SEM_SINAL_MS + 60_000, kmh: 0 });
    perto(n.posicao, 10);
    perto(n.modem, 10);
    perto(n.rastro, 2, 1);
    perto(n.estado, 2, 1);
  });

  it('máquina que nunca deu posição: tratada como sem sinal', async () => {
    const n = await dezMinutos(null);
    perto(n.posicao, 10);
    perto(n.rastro, 2, 1);
    perto(n.estado, 2, 1);
  });

  it('horas com a chave ligada: os 62 dias são lidos uma vez a cada 6 h; a cada 2 min, só os últimos dias, e o resultado é o mesmo', async () => {
    let agora = Date.now();
    const dia = (n: number) => new Date(agora - 3 * 3_600_000 - n * 86_400_000).toISOString().slice(0, 10);
    const periodos = [
      { startDate: `${dia(10)}T12:00:00.000Z`, endDate: `${dia(10)}T15:00:00.000Z`, engineState: 1 },
      // Atravessa a meia-noite (03:00Z) de anteontem para ontem: 2 h em cada dia.
      { startDate: `${dia(1)}T01:00:00.000Z`, endDate: `${dia(1)}T05:00:00.000Z`, engineState: 1 },
      { startDate: `${dia(1)}T12:00:00.000Z`, endDate: `${dia(1)}T13:30:00.000Z`, engineState: 1 },
      { startDate: `${dia(1)}T14:00:00.000Z`, endDate: `${dia(1)}T15:00:00.000Z`, engineState: 0 },
    ];
    const { provedor, pedidos } = deere((url) => {
      if (!url.includes('/hoursOfOperation')) return undefined;
      // Como a John Deere: só os períodos que tocam o intervalo pedido.
      const de = Date.parse(decodeURIComponent(/startDate=([^&]+)/.exec(url)![1]!));
      return periodos.filter((p) => Date.parse(p.endDate) > de);
    });
    vi.spyOn(Date, 'now').mockImplementation(() => agora);
    const horas = async (n: number) => (await provedor.atividadeNoDia('org', 'm1', dia(n))).horas;
    expect([await horas(10), await horas(2), await horas(1), await horas(5)]).toEqual([3, 2, 3.5, 0]);
    const leituras = () => pedidos.filter((u) => u.includes('/machines/m1/hoursOfOperation')).map((u) => Math.round((Date.parse(decodeURIComponent(/endDate=([^&]+)/.exec(u)![1]!)) - Date.parse(decodeURIComponent(/startDate=([^&]+)/.exec(u)![1]!))) / 86_400_000));
    expect(leituras().sort((a, b) => a - b)).toEqual([expect.any(Number), expect.any(Number)]);
    expect(Math.max(...leituras())).toBeGreaterThanOrEqual(62);
    expect(Math.min(...leituras())).toBeLessThanOrEqual(3);
    // Uma hora, de 2 em 2 min: 30 leituras curtas, nenhuma dos 62 dias.
    for (let i = 0; i < 30; i++) {
      agora += 2 * 60_000 + 1000;
      await horas(1);
      await assentar(2);
    }
    expect(leituras().filter((d) => d >= 62)).toHaveLength(1);
    expect(leituras().filter((d) => d <= 3).length).toBeGreaterThanOrEqual(29);
    expect([await horas(10), await horas(2), await horas(1)]).toEqual([3, 2, 3.5]);
  });
});

describe('1b. leitura em curso não segura quem já tem valor', () => {
  afterEach(() => vi.restoreAllMocks());

  it('venceu o prazo e a John Deere demora: TODOS os pedidos recebem o valor anterior, não só o primeiro', async () => {
    let agora = Date.now();
    let travada = false;
    const soltar: (() => void)[] = [];
    const { provedor, quantas } = deere((url) => {
      const valores = url.includes('fields?embed=boundaries') ? [comContorno('T1')] : url.includes('/fieldOperations') ? [{ id: 'op1', fieldOperationType: 'seeding', startDate: new Date(agora - 3_600_000).toISOString(), endDate: new Date(agora).toISOString(), fieldOperationMachines: [{ machineId: 'm1' }] }] : undefined;
      if (!travada) return valores;
      return new Promise<unknown[]>((ok) => soltar.push(() => ok(valores ?? [])));
    });
    vi.spyOn(Date, 'now').mockImplementation(() => agora);
    const talhoes = await provedor.listarTalhoes('org');
    const maquinas = await provedor.listarMaquinas('org');
    await provedor.atividadeDoDia('org', 'm1');
    await provedor.medicoes('org', 'm1');
    await provedor.ultimaPosicao('org', 'm1');
    while ((await provedor.resumoDaFazenda('org')).nome === '') await assentar();
    await assentar();

    // Um dia depois (tudo vencido), com a John Deere sem responder: dez rodadas de pedidos, nenhum espera.
    travada = true;
    agora += 86_400_000;
    const antes = quantas('fields?embed=boundaries');
    for (let i = 0; i < 10; i++) {
      expect(await logo(provedor.listarTalhoes('org'))).toEqual(talhoes);
      expect(await logo(provedor.listarMaquinas('org'))).toEqual(maquinas);
      expect(await logo(provedor.ultimaPosicao('org', 'm1'))).not.toBe('esperando');
      expect(await logo(provedor.medicoes('org', 'm1'))).not.toBe('esperando');
      expect(await logo(provedor.resumoDaFazenda('org'))).not.toBe('esperando');
    }
    // E a releitura foi disparada uma vez só, não uma por pedido (a lista de talhões e a de campos pedem o mesmo endereço).
    expect(quantas('fields?embed=boundaries') - antes).toBeGreaterThanOrEqual(1);
    expect(quantas('fields?embed=boundaries') - antes).toBeLessThanOrEqual(2);
    for (const ok of soltar.splice(0)) ok();
  });
});

describe('5. o ritmo da posição olha a IDADE do ponto, não só a velocidade', () => {
  afterEach(() => vi.restoreAllMocks());

  /** 10 min de canal ao vivo (posição pedida a cada 2 s) com a John Deere devolvendo sempre estes pontos. */
  async function dezMinutos(pontos: (agora: number, t0: number) => { rastro?: unknown; modem?: unknown }) {
    let agora = Date.now();
    const t0 = agora;
    const { provedor, quantas } = deere((url) => {
      const p = pontos(agora, t0);
      if (url.includes('/machines/m1/breadcrumbs?lastKnown')) return p.rastro ? [p.rastro] : [];
      if (url.includes('/machines/m1/locationHistory')) return p.modem ? [p.modem] : [];
      return undefined;
    });
    vi.spyOn(Date, 'now').mockImplementation(() => agora);
    // A primeira leitura (ainda não se sabe nada da máquina) fica fora da conta.
    await provedor.ultimaPosicao('org', 'm1');
    await assentar(5);
    const antes = { rastro: quantas('/machines/m1/breadcrumbs?lastKnown'), modem: quantas('/machines/m1/locationHistory') };
    for (let s = 0; s < 600; s += 2) {
      agora += 2_000;
      await provedor.ultimaPosicao('org', 'm1');
      await provedor.medicoes('org', 'm1');
      await new Promise((r) => setImmediate(r));
    }
    await assentar();
    return { rastro: quantas('/machines/m1/breadcrumbs?lastKnown') - antes.rastro, modem: quantas('/machines/m1/locationHistory') - antes.modem };
  }
  const perto = (valor: number, esperado: number, folga = 2) => expect(Math.abs(valor - esperado)).toBeLessThanOrEqual(folga);

  it('último rastro de 64 min atrás gravado com 0,5 km/h (o caso da máquina 754125): ritmo de sem sinal, 10 + 10 por 10 min', async () => {
    const n = await dezMinutos((_agora, t0) => ({ rastro: ponto(t0 - 64 * 60_000, 0.5) }));
    // Antes: lida a cada ~6 s para sempre (100 de cada), porque 0,5 km/h contava como "começou a andar".
    perto(n.rastro, 10);
    perto(n.modem, 10);
  });

  it('o mesmo com o ponto mais novo vindo do modem (velho e com velocidade): também sem sinal', async () => {
    const n = await dezMinutos((_agora, t0) => ({ rastro: ponto(t0 - 3 * 86_400_000, 0.1), modem: ponto(t0 - 50 * 60_000, 3) }));
    perto(n.rastro, 10);
    perto(n.modem, 10);
  });

  it('parada no pátio com o modem dando sinal a cada 2 min (sem rastro há 40 min): não é "parou agora"; 10 + 10, não 50 + 50', async () => {
    const n = await dezMinutos((agora, t0) => ({ rastro: ponto(t0 - 40 * 60_000, 0), modem: ponto(Math.floor(agora / 120_000) * 120_000, 0) }));
    perto(n.rastro, 10);
    perto(n.modem, 10);
  });

  it('sem rastro há 10 min, com o modem dando sinal: o ritmo de quem não está trabalhando (30 s), 20 + 20', async () => {
    const n = await dezMinutos((agora, t0) => ({ rastro: ponto(t0 - 10 * 60_000, 0), modem: ponto(Math.floor(agora / 120_000) * 120_000, 0) }));
    perto(n.rastro, 20);
    perto(n.modem, 20);
  });

  it('andando de verdade (rastro de agora, com velocidade) continua a cada 2 s, e só com a consulta do rastro', async () => {
    const n = await dezMinutos((agora) => ({ rastro: ponto(agora - 2_000, 8) }));
    expect(n.rastro).toBeGreaterThanOrEqual(280);
    expect(n.rastro).toBeLessThanOrEqual(302);
    expect(n.modem).toBe(0);
  });

  it('em deslocamento sem rastro (só o modem, de agora e com velocidade): acompanha a cada 2 s', async () => {
    const n = await dezMinutos((agora, t0) => ({ rastro: ponto(t0 - 40 * 60_000, 0), modem: ponto(agora - 2_000, 20) }));
    expect(n.modem).toBeGreaterThanOrEqual(280);
  });

  it('o resumo de 10 min diz quem mais foi lido (a máquina ou o talhão, com a rota)', () => {
    const linhas: string[] = [];
    const resumo = new ResumoDasChamadas((l) => linhas.push(l), () => undefined, 0);
    const chamar = (rota: string, n: number) => {
      for (let i = 0; i < n; i++) resumo.anotar({ metodo: 'GET', rota, status: 200, ms: 100 });
    };
    chamar('/machines/754125/breadcrumbs', 101);
    chamar('/machines/754125/locationHistory', 100);
    chamar('/machines/1/breadcrumbs', 10);
    chamar('/machines/2/breadcrumbs', 11);
    chamar('/machines/3/locationHistory', 12);
    chamar('/machines/4/locationHistory', 9);
    chamar('/organizations/9/fields/abc1/fieldOperations', 5);
    chamar('/equipment', 3);
    resumo.fechar(600_000);
    expect(linhas[0]).toContain('Quem mais foi lido: /machines/754125/breadcrumbs 101; /machines/754125/locationHistory 100; /machines/3/locationHistory 12; /machines/2/breadcrumbs 11; /machines/1/breadcrumbs 10');
    expect(linhas[0]).not.toContain('/machines/4/');
    // Recomeça a cada período.
    chamar('/machines/7/breadcrumbs', 2);
    resumo.fechar(1_200_000);
    expect(linhas[1]).toContain('Quem mais foi lido: /machines/7/breadcrumbs 2');
    expect(linhas[1]).not.toContain('754125');
  });
});
