import { DeereProvedor, densificarCaminho, horasPorEstado, simplificarCaminho, temArea, type UsoDoDiaGuardado } from '@talhio/deere';

const BASE = 'https://deere.teste';
const T0 = Date.parse('2026-11-20T12:00:00.000Z');
/** Uns 11 m para o leste a cada ponto, um ponto a cada 5 s: 8 km/h, numa linha reta. */
const ponto = (i: number, kmh: number, passos: number) => ({ t: T0 + i * 5_000, lng: -52.0 + passos * 0.00012, lat: -31.5, kmh });

/** Anda 2 min, para 4 min no meio da reta, anda mais 2 min. */
function caminhoComParada() {
  const pontos: { t: number; lng: number; lat: number; kmh: number; estado: string }[] = [];
  let passos = 0;
  for (let i = 0; i < 24; i++) pontos.push({ ...ponto(i, 8, passos++), estado: '?' });
  for (let i = 24; i < 72; i++) pontos.push({ ...ponto(i, 0, passos), estado: '?' });
  for (let i = 72; i < 96; i++) pontos.push({ ...ponto(i, 8, passos++), estado: '?' });
  return pontos;
}

describe('caminho guardado', () => {
  it('a parada no meio de uma reta fica guardada, e o caminho refeito dá as mesmas horas do original', () => {
    const original = caminhoComParada();
    const guardado = simplificarCaminho(original);
    // Reta: sem os pontos da virada sobrariam só as duas pontas, e a parada viraria "andando devagar".
    expect(guardado).toHaveLength(1);
    expect(guardado[0]!.length / 4).toBeGreaterThanOrEqual(4);
    expect(guardado[0]!.length / 4).toBeLessThan(10);
    const refeito = densificarCaminho(guardado);
    expect(horasPorEstado(refeito)).toEqual(horasPorEstado(original));
    // Nenhum ponto refeito sai da reta nem fica a mais de 10 s do vizinho.
    expect(refeito.every((p) => Math.abs(p.lat - -31.5) < 1e-6)).toBe(true);
    expect(refeito.every((p, i) => i === 0 || p.t - refeito[i - 1]!.t <= 10_000)).toBe(true);
  });

  it('o buraco entre dois trechos continua sendo buraco', () => {
    const guardado = [[1000, -52, -31.5, 8, 1060, -51.999, -31.5, 8], [2000, -51.99, -31.5, 8, 2030, -51.989, -31.5, 8]];
    const refeito = densificarCaminho(guardado);
    const maiorSalto = Math.max(...refeito.slice(1).map((p, i) => p.t - refeito[i]!.t));
    expect(maiorSalto).toBe(940_000);
  });

  it('talhão importado depois: os dias com caminho guardado são refeitos na hora, sem consultar a John Deere', async () => {
    const original = caminhoComParada();
    const antigo: UsoDoDiaGuardado = { trabalhandoH: 0.1, ociosoH: 0.1, transporteH: 0, areaHa: 0.3, areaForaHa: 0.3, paradas: 1, porTalhao: [{ talhaoId: null, nome: 'Fora dos talhões', andandoH: 0.1, paradoH: 0.1 }], pontos: original.length, combustivelL: null, porTurno: [{ turno: 'manha', trabalhandoH: 0.1, ociosoH: 0.1, transporteH: 0, areaHa: 0.3 }] };
    const guardados = new Map<string, UsoDoDiaGuardado>([['m1|2026-11-20', antigo]]);
    const chamadas: string[] = [];
    const diario = {
      buscar: async (_o: string, m: string, d: string) => guardados.get(`${m}|${d}`) ?? null,
      fechados: async () => new Set(guardados.keys()),
      guardar: async (_o: string, m: string, d: string, uso: UsoDoDiaGuardado) => void guardados.set(`${m}|${d}`, uso),
      caminhos: async () => [{ dia: '2026-11-20', trechos: simplificarCaminho(original) }],
      diasComCaminho: async () => [{ maquinaId: 'm1', dia: '2026-11-20' }],
    };
    const http = (async (url: string) => {
      chamadas.push(url);
      const values = url.includes('/equipment?') ? [{ principalId: 'm1', name: 'Trator 1', type: { name: 'Tractor' }, telematicsCapable: true }] : [];
      return new Response(JSON.stringify({ values }), { status: 200 });
    }) as unknown as typeof fetch;
    const provedor = new DeereProvedor({ clientId: 'a', clientSecret: 'b', baseUrl: BASE, obterToken: async () => 'tok', obterOrganizacao: async () => '111', http, esperar: async () => undefined, diario, obterLarguras: async () => new Map([['m1', 12]]) });

    // O talhão cobre a reta inteira (e um pouco mais para cada lado).
    await provedor.importarFazenda('org', { cliente: 'Fazenda', linhas: [], talhoes: [{ id: 't-novo', nome: 'Quarteirão 3', cultura: null, areaHa: 60, contorno: [[-52.001, -31.503], [-51.99, -31.503], [-51.99, -31.497], [-52.001, -31.497], [-52.001, -31.503]] }] });
    const antes = chamadas.length;
    expect(await provedor.refazerPeloCaminho('org')).toBe(1);
    // Nenhuma leitura de caminho (breadcrumbs) nem de horas na John Deere.
    expect(chamadas.slice(antes).filter((u) => /breadcrumbs|locationHistory|hoursOfOperation/.test(u))).toEqual([]);

    const novo = guardados.get('m1|2026-11-20')!;
    expect(novo.porTalhao.map((t) => t.talhaoId)).toContain('t-novo');
    expect(novo.areaForaHa).toBe(0);
    expect(novo.areaHa).toBeGreaterThan(0);
    expect(novo.cobertura?.some((c) => c.talhaoId === 't-novo' && temArea(c))).toBe(true);
    // O que não depende dos talhões fica como foi fechado com o caminho inteiro.
    expect(novo).toMatchObject({ trabalhandoH: 0.1, ociosoH: 0.1, paradas: 1, pontos: original.length });
    expect(novo.porTurno).toMatchObject([{ turno: 'manha', trabalhandoH: 0.1, ociosoH: 0.1 }]);
  });
});
