import { ClienteDeere, DeereProvedor, OPERACOES_PARADAS_VALEM_MS as OPERACOES_VALEM_MS, POSICAO_ANDANDO_MS, type ChamadaDeere } from '@talhio/deere';
import { ResumoDasChamadas } from './resumo-das-chamadas.js';
import { FAZENDAS_POR_VEZ, SincronizacaoDeereService } from './sincronizacao-deere.service.js';

const BASE = 'https://deere.teste';
const assentar = (ms = 20) => new Promise((r) => setTimeout(r, ms));
const anel = (lat: number, lon: number, lado = 0.01) => [
  { lat, lon },
  { lat, lon: lon + lado },
  { lat: lat + lado, lon: lon + lado },
  { lat: lat + lado, lon },
  { lat, lon },
];
const TALHOES = 40;
const campos = Array.from({ length: TALHOES }, (_, i) => ({ id: `T${i}`, name: `Talhão ${i}`, boundaries: [{ active: true, multipolygons: [{ rings: [{ type: 'exterior', points: anel(-31, -52 + i * 0.02) }] }] }] }));

/** John Deere de mentira que demora `demoraMs` em cada lista de operações e conta quantas estão em curso ao mesmo tempo. */
function deere(demoraMs: number) {
  let emCurso = 0;
  const estado = { maisJuntas: 0, operacoes: 0 };
  const http = (async (url: string) => {
    let values: unknown[] = [];
    if (url.includes('/equipment?')) values = [{ principalId: 'm1', name: 'm1', type: { name: 'Tractor' }, telematicsCapable: true }];
    else if (url.includes('fields?embed=boundaries')) values = campos;
    else if (url.includes('/fieldOperations')) {
      estado.operacoes++;
      estado.maisJuntas = Math.max(estado.maisJuntas, ++emCurso);
      await new Promise((r) => setTimeout(r, demoraMs));
      emCurso--;
    }
    return new Response(JSON.stringify({ values }), { status: 200 });
  }) as unknown as typeof fetch;
  const armazem = { versoes: async () => new Map<string, string>(), guardar: async () => undefined, buscar: async () => null };
  const provedor = new DeereProvedor({ clientId: 'a', clientSecret: 'b', baseUrl: BASE, obterToken: async () => 'tok', obterOrganizacao: async () => '111', http, esperar: async () => undefined, armazem });
  return { provedor, estado };
}

describe('2. as operações de campo não vencem nem são relidas em rajada', () => {
  afterEach(() => vi.restoreAllMocks());

  it('releitura por trás: no máximo 2 consultas por vez (antes, todas de uma vez), e o total de consultas é o mesmo', async () => {
    const { provedor, estado } = deere(15);
    let agora = Date.now();
    vi.spyOn(Date, 'now').mockImplementation(() => agora);
    await provedor.sincronizar('org');
    expect(estado.operacoes).toBe(TALHOES);
    // A primeira leitura (ninguém tem lista ainda) anda de 5 em 5, como sempre.
    expect(estado.maisJuntas).toBeLessThanOrEqual(5);

    // Tudo vencido de uma vez (um aviso para cada talhão: é o pior caso).
    estado.maisJuntas = 0;
    provedor.operacoesMudaram('org', campos.map((c) => c.id));
    const inicio = performance.now();
    await provedor.sincronizar('org'); // recebe as listas anteriores na hora
    expect(performance.now() - inicio).toBeLessThan(150);
    await provedor.atividadeDoDia('org', 'm1');
    while (estado.operacoes < TALHOES * 2) await assentar();
    await assentar(40);
    expect(estado.operacoes).toBe(TALHOES * 2); // uma por talhão, nem mais nem menos
    expect(estado.maisJuntas).toBe(2);
  });

  it('cada talhão vence num momento próprio, entre 80% e 120% do prazo (aqui, o longo: nenhum está em uso)', async () => {
    const { provedor, estado } = deere(0);
    let agora = Date.now();
    vi.spyOn(Date, 'now').mockImplementation(() => agora);
    const relidasAos = async (fracao: number) => {
      agora += 1; // (sem efeito no prazo; só para o relógio andar)
      const antes = estado.operacoes;
      const t = agora;
      agora = inicio + OPERACOES_VALEM_MS * fracao;
      await provedor.sincronizar('org');
      await assentar(30);
      const n = estado.operacoes - antes;
      agora = t;
      return n;
    };
    const inicio = agora;
    await provedor.sincronizar('org');
    expect(await relidasAos(0.79)).toBe(0);
    // Na metade do intervalo (100% do prazo), só uma parte venceu; ao fim (121%), todas.
    const naMetade = await relidasAos(1.0);
    expect(naMetade).toBeGreaterThan(TALHOES * 0.2);
    expect(naMetade).toBeLessThan(TALHOES * 0.8);
    const { provedor: outro, estado: doOutro } = deere(0);
    await outro.sincronizar('org');
    agora = inicio + OPERACOES_VALEM_MS * 1.21;
    await outro.sincronizar('org');
    for (let i = 0; i < 50 && doOutro.operacoes < TALHOES * 2; i++) await assentar(20);
    expect(doOutro.operacoes).toBe(TALHOES * 2);
  });

  it('o tempo da chamada não inclui a espera na nossa fila; a espera vai à parte e aparece no resumo', async () => {
    const chamadas: ChamadaDeere[] = [];
    const http = (async () => {
      await new Promise((r) => setTimeout(r, 40));
      return new Response(JSON.stringify({ values: [] }), { status: 200 });
    }) as unknown as typeof fetch;
    const cliente = new ClienteDeere({ baseUrl: BASE, obterToken: async () => 'tok', http, aoChamar: (c) => chamadas.push(c) });
    // 18 de uma vez, 6 vagas: três levas.
    await Promise.all(Array.from({ length: 18 }, (_, i) => cliente.listar('org', `/coisa/${i}`)));
    expect(chamadas).toHaveLength(18);
    expect(Math.max(...chamadas.map((c) => c.ms))).toBeLessThan(110); // antes: 120 ms ou mais nas últimas (a fila ia junto)
    expect(chamadas.filter((c) => (c.esperaMs ?? 0) >= 30)).toHaveLength(12);
    expect(chamadas.filter((c) => (c.esperaMs ?? 0) < 30)).toHaveLength(6);

    const linhas: string[] = [];
    const resumo = new ResumoDasChamadas((l) => linhas.push(l), () => undefined, 0);
    resumo.anotar({ metodo: 'GET', rota: '/a', status: 200, ms: 200, esperaMs: 2500 });
    resumo.anotar({ metodo: 'GET', rota: '/a', status: 200, ms: 200, esperaMs: 10 });
    resumo.fechar(600_000);
    expect(linhas[0]).toContain('1 esperaram mais de 1 s na nossa fila (a maior espera: 2500 ms)');
  });

  it('vaga da fila é devolvida também quando a chamada falha', async () => {
    let n = 0;
    const http = (async () => {
      if (n++ < 12) throw new Error('rede');
      return new Response(JSON.stringify({ values: [] }), { status: 200 });
    }) as unknown as typeof fetch;
    const cliente = new ClienteDeere({ baseUrl: BASE, obterToken: async () => 'tok', http });
    await Promise.allSettled(Array.from({ length: 12 }, (_, i) => cliente.listar('org', `/falha/${i}`)));
    // Se as vagas tivessem vazado, isto ficaria esperando para sempre.
    expect(await Promise.race([cliente.listar('org', '/depois'), assentar(500).then(() => 'travou')])).toEqual([]);
  });

  it('a posição da máquina andando é conferida a cada 2 min', () => {
    expect(POSICAO_ANDANDO_MS).toBe(2 * 60_000);
  });
});

describe('6. várias fazendas no mesmo servidor', () => {
  it('cada fazenda tem as suas 6 vagas na John Deere: a que tem muita consulta na fila não segura as outras', async () => {
    const emCurso = new Map<string, number>();
    const maisJuntas = new Map<string, number>();
    let total = 0;
    let maiorTotal = 0;
    const chamadas: (ChamadaDeere & { org: string })[] = [];
    const http = (async (url: string) => {
      const org = /\/de\/([^/]+)\//.exec(url)![1]!;
      emCurso.set(org, (emCurso.get(org) ?? 0) + 1);
      maisJuntas.set(org, Math.max(maisJuntas.get(org) ?? 0, emCurso.get(org)!));
      maiorTotal = Math.max(maiorTotal, ++total);
      await new Promise((r) => setTimeout(r, 30));
      emCurso.set(org, emCurso.get(org)! - 1);
      total--;
      return new Response(JSON.stringify({ values: [] }), { status: 200 });
    }) as unknown as typeof fetch;
    const cliente = new ClienteDeere({ baseUrl: BASE, obterToken: async () => 'tok', http, simultaneasNoTotal: 12, aoChamar: (c) => chamadas.push({ ...c, org: c.rota.split('/')[2]! }) });
    // A fazenda A despeja 60 consultas; logo depois, B e C pedem 3 cada.
    const daA = Array.from({ length: 60 }, (_, i) => cliente.listar('a', `/de/a/${i}`));
    await assentar(5);
    const outras = [...Array.from({ length: 3 }, (_, i) => cliente.listar('b', `/de/b/${i}`)), ...Array.from({ length: 3 }, (_, i) => cliente.listar('c', `/de/c/${i}`))];
    await Promise.all(outras);
    // B e C foram atendidas sem esperar a fila da A (que ainda tem dezenas para fazer).
    expect(Math.max(...chamadas.filter((c) => c.org !== 'a').map((c) => c.esperaMs ?? 0))).toBeLessThan(25);
    expect(chamadas.filter((c) => c.org === 'a').length).toBeLessThan(40);
    await Promise.all(daA);
    expect(maisJuntas.get('a')).toBe(6);
    // No total: as 6 da A, mais as 3 da B e as 3 da C, sem passar do teto do servidor (12 neste teste).
    expect(maiorTotal).toBe(12);
    expect(chamadas).toHaveLength(66);

    // O teto do servidor vale: com 3 fazendas pedindo 6 cada e teto de 8, nunca mais de 8 de uma vez.
    total = maiorTotal = 0;
    const apertado = new ClienteDeere({ baseUrl: BASE, obterToken: async () => 'tok', http, simultaneasNoTotal: 8 });
    await Promise.all(['a', 'b', 'c'].flatMap((org) => Array.from({ length: 12 }, (_, i) => apertado.listar(org, `/de/${org}/x${i}`))));
    expect(maiorTotal).toBe(8);
  });

  it('a rodada de sincronização trata 3 fazendas por vez, e todas são tratadas', async () => {
    let juntas = 0;
    let maisJuntas = 0;
    const feitas: string[] = [];
    const provedor = {
      sincronizar: async (orgId: string) => {
        maisJuntas = Math.max(maisJuntas, ++juntas);
        await assentar(15);
        juntas--;
        feitas.push(orgId);
        return { lidas: 0, esperando: 0, falhas: 0 };
      },
    };
    const fazendas = Array.from({ length: 8 }, (_, i) => `org-${i}`);
    const servico = new SincronizacaoDeereService({ deereProvedor: 'deere' } as never, provedor as never, { fazendasProntas: async () => fazendas } as never, { ativarAviso: async () => ({ avisos: [] }) } as never);
    await servico.rodar();
    expect(FAZENDAS_POR_VEZ).toBe(3);
    expect(maisJuntas).toBe(3);
    expect(feitas.sort()).toEqual(fazendas);
  });
});
