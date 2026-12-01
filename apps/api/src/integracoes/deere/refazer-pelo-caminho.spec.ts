import { existsSync } from 'node:fs';
import {
  ARQUIVO_DA_THREAD,
  ContasNaThread,
  ThreadDeContas,
  DeereProvedor,
  contasDoCaminhoGuardado,
  marcaDoRefeito,
  oQueMudou,
  passaPerto,
  simplificarCaminho,
  type MarcaDoRefeito,
  type TalhaoExterno,
  type UsoDoDiaGuardado,
} from '@talhio/deere';
import { criarBancoDeTeste } from '../../banco/banco-de-teste.js';
import { SincronizacaoDeereService } from './sincronizacao-deere.service.js';
import { UsoDiarioRepository } from './uso-diario.repository.js';

const M = 111_320;
const LAT0 = -31.5;
const LNG0 = -52.0;
const M_LNG = M * Math.cos((LAT0 * Math.PI) / 180);

/** Talhão quadrado de `lado` metros na casa `i` de uma grade de 6 colunas, com a borda ondulada (`vertices` pontos). */
function talhao(i: number, lado = 300, vertices = 40, nome = `Talhão ${i}`): TalhaoExterno {
  const cx = (i % 6) * (lado + 40);
  const cy = Math.floor(i / 6) * (lado + 40);
  const cantos: [number, number][] = [[0, 0], [lado, 0], [lado, lado], [0, lado]];
  const contorno: [number, number][] = [];
  for (let l = 0; l < 4; l++) {
    const [ax, ay] = cantos[l]!;
    const [bx, by] = cantos[(l + 1) % 4]!;
    for (let k = 0; k < vertices / 4; k++) {
      const f = k / (vertices / 4);
      const onda = 4 * Math.sin(f * Math.PI * 3 + i);
      contorno.push([LNG0 + (cx + ax + (bx - ax) * f + (l % 2 === 1 ? onda : 0)) / M_LNG, LAT0 + (cy + ay + (by - ay) * f + (l % 2 === 0 ? onda : 0)) / M]);
    }
  }
  contorno.push(contorno[0]!);
  return { id: `t${i}`, nome, cultura: null, areaHa: (lado * lado) / 10_000, contorno };
}

/** Um dia de passadas (8 km/h, um ponto a cada 5 s) nos talhões das casas `casas`, com uma parada no meio de cada um. */
function caminho(d: number, casas: number[], lado = 300, pontosPorTalhao = 700) {
  const t0 = Date.parse('2026-10-01T11:00:00Z') + d * 86_400_000;
  const passo = (8 / 3.6) * 5;
  const pontos: { t: number; lng: number; lat: number; kmh: number; estado: string }[] = [];
  casas.forEach((casa, parte) => {
    const cx = (casa % 6) * (lado + 40);
    const cy = Math.floor(casa / 6) * (lado + 40);
    let x = 20 + ((d * 37) % 100);
    let y = 20;
    let dir = 1;
    for (let k = 0; k < pontosPorTalhao; k++) {
      const parado = k >= 300 && k < 340;
      // O último ponto de cada talhão sai em ritmo de transporte: o salto até o próximo não vira área nem cobertura.
      pontos.push({ t: t0 + (parte * pontosPorTalhao + k) * 5000, lng: LNG0 + (cx + x) / M_LNG, lat: LAT0 + (cy + y) / M, kmh: k === pontosPorTalhao - 1 ? 30 : parado ? 0 : 8, estado: '?' });
      if (parado) continue;
      y += dir * passo;
      if (y > lado - 20 || y < 20) {
        dir = -dir;
        y += dir * passo;
        x += 12;
        if (x > lado - 20) x = 20;
      }
    }
  });
  return pontos;
}

const ANTIGO: UsoDoDiaGuardado = {
  trabalhandoH: 1.9,
  ociosoH: 0.1,
  transporteH: 0,
  areaHa: 0.3,
  areaForaHa: 0.3,
  paradas: 2,
  porTalhao: [{ talhaoId: null, nome: 'Fora dos talhões', andandoH: 1.9, paradoH: 0.1 }],
  pontos: 1400,
  combustivelL: null,
  porTurno: [
    { turno: 'manha', trabalhandoH: 1, ociosoH: 0.1, transporteH: 0, areaHa: 0.2 },
    { turno: 'tarde', trabalhandoH: 0.9, ociosoH: 0, transporteH: 0, areaHa: 0.1 },
    { turno: 'noite', trabalhandoH: 0, ociosoH: 0, transporteH: 0, areaHa: 7 },
  ],
};

/** Uma fazenda de mentira: `dias` dias de máquina (3 máquinas, a m2 sem largura informada), cada um em dois talhões vizinhos. */
function fazenda(talhoes: TalhaoExterno[], dias: number, opcoes: { contasNoProcesso?: boolean; comMarca?: boolean; casasDoDia?: (d: number) => number[]; lado?: number; pontosPorTalhao?: number } = {}) {
  const lista: { maquinaId: string; dia: string }[] = [];
  const caminhos = new Map<string, number[][]>();
  const guardados = new Map<string, UsoDoDiaGuardado>();
  for (let d = 0; d < dias; d++) {
    const maquinaId = `m${d % 3}`;
    const dia = new Date(Date.parse('2026-10-01T00:00:00Z') + Math.floor(d / 3) * 86_400_000).toISOString().slice(0, 10);
    lista.push({ maquinaId, dia });
    // Sempre nas 12 primeiras casas da grade, quaisquer que sejam os talhões: o caminho é o mesmo de uma fazenda para outra.
    const casas = opcoes.casasDoDia?.(d) ?? [d % 12, (d + 1) % 12];
    caminhos.set(`${maquinaId}|${dia}`, simplificarCaminho(caminho(d, casas, opcoes.lado, opcoes.pontosPorTalhao)));
    guardados.set(`${maquinaId}|${dia}`, structuredClone(ANTIGO));
  }
  // Cada chamada ao "banco" custa uma volta do event loop, como uma consulta de verdade.
  const io = <T>(valor: T) => new Promise<T>((resolve) => setImmediate(() => resolve(valor)));
  const estado = { marca: null as MarcaDoRefeito | null, gravados: [] as string[], talhoes, falharTalhoes: false };
  const diario = {
    buscar: (_o: string, m: string, d: string) => io(guardados.get(`${m}|${d}`) ?? null),
    fechados: () => io(new Set(guardados.keys())),
    guardar: (_o: string, m: string, d: string, uso: UsoDoDiaGuardado) => {
      estado.gravados.push(`${m}|${d}`);
      return io(void guardados.set(`${m}|${d}`, uso));
    },
    caminhos: (_o: string, m: string, d: string) => io([{ dia: d, trechos: caminhos.get(`${m}|${d}`)! }]),
    diasComCaminho: () => io(lista),
    ...(opcoes.comMarca === false ? {} : { marcaDoRefeito: () => io(estado.marca), guardarMarcaDoRefeito: (_o: string, m: MarcaDoRefeito) => io(void (estado.marca = structuredClone(m))) }),
  };
  const http = (async (url: string) => {
    if (estado.falharTalhoes && url.includes('/fields')) return new Response('fora do ar', { status: 500 });
    return new Response(JSON.stringify({ values: [] }), { status: 200 });
  }) as unknown as typeof fetch;
  const provedor = new DeereProvedor({ clientId: 'a', clientSecret: 'b', baseUrl: 'https://deere.teste', obterToken: async () => 'tok', obterOrganizacao: async () => '111', http, esperar: async () => undefined, diario, obterLarguras: async () => new Map([['m0', 12], ['m1', 18]]), contasNoProcesso: opcoes.contasNoProcesso });
  const comTalhoes = async (novos: TalhaoExterno[]) => {
    estado.talhoes = novos;
    await provedor.importarFazenda('org', { cliente: 'Fazenda', linhas: [], talhoes: novos }, { aoSubir: true });
  };
  return { provedor, diario, guardados, caminhos, estado, comTalhoes, pronta: comTalhoes(talhoes) };
}

const TALHOES = Array.from({ length: 12 }, (_, i) => talhao(i));

describe('refazer os dias passados pelo caminho guardado', () => {
  it('o arquivo da thread existe no pacote compilado', () => {
    expect(ARQUIVO_DA_THREAD.endsWith('refazer-trabalhador.js')).toBe(true);
    expect(existsSync(ARQUIVO_DA_THREAD)).toBe(true);
  });

  it('as contas na thread à parte gravam exatamente o mesmo que as contas no processo', async () => {
    const fora = fazenda(TALHOES, 18);
    const dentro = fazenda(TALHOES, 18, { contasNoProcesso: true });
    await Promise.all([fora.pronta, dentro.pronta]);
    expect(await fora.provedor.refazerPeloCaminho('org')).toBe(18);
    expect(await dentro.provedor.refazerPeloCaminho('org')).toBe(18);
    expect([...fora.guardados]).toEqual([...dentro.guardados]);

    // E é a mesma conta que o laço antigo fazia, dia a dia: hectares, tempo por talhão, área de cada turno e cobertura.
    const larguras = new Map([['m0', 12], ['m1', 18]]);
    for (const [chave, uso] of fora.guardados) {
      const esperado = contasDoCaminhoGuardado(fora.caminhos.get(chave)!, TALHOES, new Map(), larguras.get(chave.split('|')[0]!));
      const areaDoTurno = new Map(esperado.areaPorTurno);
      expect(uso).toEqual({ ...ANTIGO, areaHa: esperado.areaHa, areaForaHa: esperado.areaForaHa, porTalhao: esperado.porTalhao, porTurno: ANTIGO.porTurno!.map((t) => ({ ...t, areaHa: areaDoTurno.get(t.turno) ?? t.areaHa })), cobertura: esperado.cobertura });
    }
    // O dado de teste exercita os três casos: área com largura da máquina, rastro (m2 sem largura) e mais de um talhão no dia.
    const todas = [...fora.guardados.values()].flatMap((u) => u.cobertura ?? []);
    expect(todas.some((c) => c.larguraM === 12)).toBe(true);
    expect(todas.some((c) => c.larguraM === 0)).toBe(true);
    expect([...fora.guardados.values()].every((u) => (u.cobertura?.length ?? 0) >= 2 && u.areaHa > 0 && u.areaForaHa === 0)).toBe(true);
    // O turno sem caminho fica com a área que tinha.
    expect([...fora.guardados.values()].every((u) => u.porTurno!.find((t) => t.turno === 'noite')!.areaHa === 7)).toBe(true);
  });

  it('nada mudou desde a última vez: não refaz nada (é o caso de subir a API de novo)', async () => {
    const f = fazenda(TALHOES, 9);
    await f.pronta;
    expect(await f.provedor.refazerPeloCaminho('org')).toBe(9);
    expect(f.estado.marca?.resumo).toBe(marcaDoRefeito(TALHOES, new Map(), new Map([['m0', 12], ['m1', 18]])).resumo);
    f.estado.gravados.length = 0;
    expect(await f.provedor.refazerPeloCaminho('org')).toBe(0);
    expect(f.estado.gravados).toEqual([]);

    // Outra subida da API: provedor novo, mesma marca no banco, mesmos talhões.
    const outra = fazenda(TALHOES, 9);
    outra.estado.marca = f.estado.marca;
    await outra.pronta;
    expect(await outra.provedor.refazerPeloCaminho('org')).toBe(0);
    expect(outra.estado.gravados).toEqual([]);
  });

  it('sem onde guardar a marca, refaz sempre (como antes)', async () => {
    const f = fazenda(TALHOES, 3, { comMarca: false });
    await f.pronta;
    expect(await f.provedor.refazerPeloCaminho('org')).toBe(3);
    expect(await f.provedor.refazerPeloCaminho('org')).toBe(3);
  });

  it('a lista de talhões não pôde ser lida: dá erro e não mexe em nada', async () => {
    const f = fazenda([], 3);
    await f.pronta;
    f.estado.falharTalhoes = true;
    await expect(f.provedor.refazerPeloCaminho('org')).rejects.toThrow();
    expect(f.estado.gravados).toEqual([]);
    expect(f.estado.marca).toBeNull();
    // Voltou: refaz.
    f.estado.falharTalhoes = false;
    expect(await f.provedor.refazerPeloCaminho('org')).toBe(3);
    expect(f.estado.marca).not.toBeNull();
  });

  it('a conta de um dia falhou: a marca não é gravada, e a próxima tentativa refaz tudo', async () => {
    const f = fazenda(TALHOES, 6);
    await f.pronta;
    const guardar = f.diario.guardar;
    let chamadas = 0;
    f.diario.guardar = (o, m, d, uso) => (++chamadas === 4 ? Promise.reject(new Error('banco fora do ar')) : guardar(o, m, d, uso));
    await expect(f.provedor.refazerPeloCaminho('org')).rejects.toThrow('banco fora do ar');
    expect(f.estado.marca).toBeNull();
    f.diario.guardar = guardar;
    expect(await f.provedor.refazerPeloCaminho('org')).toBe(6);
  });

  it('largura de uma máquina mudou: refaz todos os dias', async () => {
    const f = fazenda(TALHOES, 9);
    await f.pronta;
    await f.provedor.refazerPeloCaminho('org');
    const outra = oQueMudou(f.estado.marca, marcaDoRefeito(TALHOES, new Map(), new Map([['m0', 12], ['m1', 24]])));
    expect(outra).toBeNull();
  });

  it('um talhão mudou: só os dias que passam perto dele são refeitos, e o resultado é o de refazer tudo', async () => {
    // Cada dia trabalha em dois talhões vizinhos na lista: o talhão 5 só aparece nos dias 4, 5 (e 16, 17 na volta seguinte).
    const f = fazenda(TALHOES, 24);
    await f.pronta;
    expect(await f.provedor.refazerPeloCaminho('org')).toBe(24);

    // O talhão 5 ganha outro nome e encolhe; o 12 é novo, em cima de parte do 0 (entra depois dele na lista).
    // (encolhe para o canto sudoeste: dois terços de cada lado)
    const original = TALHOES[5]!;
    const [lngDoCanto, latDoCanto] = [Math.min(...original.contorno.map((p) => p[0])), Math.min(...original.contorno.map((p) => p[1]))];
    const menor: TalhaoExterno = { ...original, nome: 'Quarteirão do açude', areaHa: 4, contorno: original.contorno.map(([lng, lat]) => [lngDoCanto + ((lng - lngDoCanto) * 2) / 3, latDoCanto + ((lat - latDoCanto) * 2) / 3]) };
    const novo = { ...talhao(0, 150, 40, 'Pedaço novo'), id: 't-novo' };
    const depois = [...TALHOES.slice(0, 5), menor, ...TALHOES.slice(6), novo];
    f.estado.gravados.length = 0;
    await f.comTalhoes(depois);
    const refeitos = await f.provedor.refazerPeloCaminho('org');
    expect(refeitos).toBeGreaterThan(0);
    expect(refeitos).toBeLessThan(24);
    expect(f.estado.gravados).toHaveLength(refeitos);

    // A referência: a mesma fazenda, refeita INTEIRA com os talhões novos.
    const inteira = fazenda(depois, 24, { contasNoProcesso: true });
    await inteira.pronta;
    expect(await inteira.provedor.refazerPeloCaminho('org')).toBe(24);
    expect([...f.guardados]).toEqual([...inteira.guardados]);
    expect(f.estado.marca).toEqual(inteira.estado.marca);
    // E a mudança chegou mesmo aos dias refeitos.
    const nomes = new Set([...f.guardados.values()].flatMap((u) => u.porTalhao.map((t) => t.nome)));
    expect(nomes.has('Quarteirão do açude')).toBe(true);
    expect(nomes.has('Talhão 5')).toBe(false);

    // Tirar o talhão novo: de novo só os dias perto dele, e de novo igual a refazer tudo.
    const semONovo = depois.slice(0, -1);
    f.estado.gravados.length = 0;
    await f.comTalhoes(semONovo);
    const refeitosDeNovo = await f.provedor.refazerPeloCaminho('org');
    expect(refeitosDeNovo).toBeGreaterThan(0);
    expect(refeitosDeNovo).toBeLessThan(24);
    const inteiraSemONovo = fazenda(semONovo, 24, { contasNoProcesso: true });
    await inteiraSemONovo.pronta;
    await inteiraSemONovo.provedor.refazerPeloCaminho('org');
    expect([...f.guardados]).toEqual([...inteiraSemONovo.guardados]);
  });

  it('uma fazenda por vez no processo, mesmo com vários provedores pedindo juntos', async () => {
    const fazendas = [fazenda(TALHOES, 6), fazenda(TALHOES, 6), fazenda(TALHOES, 6)];
    await Promise.all(fazendas.map((f) => f.pronta));
    let emCurso = 0;
    let maximo = 0;
    for (const f of fazendas) {
      const { diasComCaminho, guardarMarcaDoRefeito } = f.diario;
      f.diario.diasComCaminho = () => {
        maximo = Math.max(maximo, ++emCurso);
        return diasComCaminho();
      };
      f.diario.guardarMarcaDoRefeito = async (o, m) => {
        await guardarMarcaDoRefeito!(o, m);
        emCurso--;
      };
    }
    expect(await Promise.all(fazendas.map((f) => f.provedor.refazerPeloCaminho('org')))).toEqual([6, 6, 6]);
    expect(maximo).toBe(1);
  });

  it('mudou de novo durante a conta: roda mais uma vez, com os talhões de agora', async () => {
    const f = fazenda(TALHOES, 6);
    await f.pronta;
    const primeira = f.provedor.refazerPeloCaminho('org');
    // Espera a conta começar (já leu os talhões) e muda um talhão.
    while (f.estado.gravados.length === 0) await new Promise((r) => setTimeout(r, 5));
    const depois = [talhao(0, 200, 40, 'Mudou'), ...TALHOES.slice(1)];
    await f.comTalhoes(depois);
    expect(await f.provedor.refazerPeloCaminho('org')).toBe(0);
    await primeira;
    expect(f.estado.marca?.resumo).toBe(marcaDoRefeito(depois, new Map(), new Map([['m0', 12], ['m1', 18]])).resumo);
  });

  it('a API continua atendendo enquanto a thread calcula', async () => {
    // Talhões grandes e de contorno detalhado: cada dia custa décimos de segundo de processador.
    const grandes = Array.from({ length: 4 }, (_, i) => talhao(i, 1000, 240));
    const opcoes = { lado: 1000, pontosPorTalhao: 800, casasDoDia: (d: number) => [d % 4, (d + 1) % 4, (d + 2) % 4] };
    const medir = async (contasNoProcesso: boolean) => {
      const f = fazenda(grandes, 4, { ...opcoes, contasNoProcesso });
      await f.pronta;
      let ultima = performance.now();
      let maiorEspera = 0;
      const relogio = setInterval(() => {
        const agora = performance.now();
        maiorEspera = Math.max(maiorEspera, agora - ultima - 5);
        ultima = agora;
      }, 5);
      expect(await f.provedor.refazerPeloCaminho('org')).toBe(4);
      clearInterval(relogio);
      console.log(`maior espera do event loop com as contas ${contasNoProcesso ? 'no processo' : 'na thread'}: ${maiorEspera.toFixed(0)} ms`);
      return { maiorEspera, guardados: f.guardados };
    };
    const noProcesso = await medir(true);
    const naThread = await medir(false);
    expect([...naThread.guardados]).toEqual([...noProcesso.guardados]);
    // No processo, a maior espera é a conta de um dia inteiro; na thread, a API só espera o vaivém das mensagens.
    expect(noProcesso.maiorEspera).toBeGreaterThan(40);
    expect(naThread.maiorEspera).toBeLessThan(noProcesso.maiorEspera / 3);
  });

  it('thread que não abre dá erro claro, em vez de calcular no processo', async () => {
    const contas = new ContasNaThread(TALHOES, new Map(), 'refazer', new ThreadDeContas('/caminho/que/nao/existe.js'));
    await expect(contas.guardado([[0, LNG0, LAT0, 8, 10, LNG0, LAT0, 8]], 12)).rejects.toThrow('arquivo da thread de contas não encontrado');
  });
});

describe('marca dos dias refeitos', () => {
  const larguras = new Map<string, number>();
  const porMaquina = new Map([['m0', 12]]);

  it('é a mesma para os mesmos talhões e larguras, e muda com contorno, nome, área, ordem ou largura', () => {
    const base = marcaDoRefeito(TALHOES, larguras, porMaquina);
    expect(marcaDoRefeito(structuredClone(TALHOES), new Map(), new Map([['m0', 12]])).resumo).toBe(base.resumo);
    // A cultura não entra na conta.
    expect(marcaDoRefeito(TALHOES.map((t) => ({ ...t, cultura: 'soja' })), larguras, porMaquina).resumo).toBe(base.resumo);
    const mexido = structuredClone(TALHOES);
    mexido[3]!.contorno[2]![0] += 1e-6;
    expect(marcaDoRefeito(mexido, larguras, porMaquina).resumo).not.toBe(base.resumo);
    expect(marcaDoRefeito(TALHOES.map((t, i) => (i === 3 ? { ...t, nome: 'Outro' } : t)), larguras, porMaquina).resumo).not.toBe(base.resumo);
    expect(marcaDoRefeito(TALHOES.map((t, i) => (i === 3 ? { ...t, areaHa: 1 } : t)), larguras, porMaquina).resumo).not.toBe(base.resumo);
    expect(marcaDoRefeito([...TALHOES].reverse(), larguras, porMaquina).resumo).not.toBe(base.resumo);
    expect(marcaDoRefeito(TALHOES, larguras, new Map([['m0', 13]])).resumo).not.toBe(base.resumo);
    expect(marcaDoRefeito(TALHOES, new Map([['t0', 12]]), porMaquina).resumo).not.toBe(base.resumo);
    expect(marcaDoRefeito(TALHOES.slice(1), larguras, porMaquina).resumo).not.toBe(base.resumo);
  });

  it('o que mudou: nulo (tudo) sem marca, com largura diferente ou com os talhões em outra ordem; senão, as caixas', () => {
    const base = marcaDoRefeito(TALHOES, larguras, porMaquina);
    expect(oQueMudou(null, base)).toBeNull();
    expect(oQueMudou({ ...base, versao: base.versao + 1 }, base)).toBeNull();
    expect(oQueMudou(marcaDoRefeito(TALHOES, larguras, new Map()), base)).toBeNull();
    expect(oQueMudou(marcaDoRefeito([TALHOES[1]!, TALHOES[0]!, ...TALHOES.slice(2)], larguras, porMaquina), base)).toBeNull();
    expect(oQueMudou({ ...base, talhoes: 'estragada' as never }, base)).toBeNull();
    expect(oQueMudou(base, base)).toEqual([]);
    // Saiu um: a caixa dele de antes. Entrou um: a de agora. Mudou: as duas.
    const sem3 = marcaDoRefeito(TALHOES.filter((_, i) => i !== 3), larguras, porMaquina);
    expect(oQueMudou(base, sem3)).toEqual([base.talhoes[3]!.caixa]);
    expect(oQueMudou(sem3, base)).toEqual([base.talhoes[3]!.caixa]);
    const menor = marcaDoRefeito(TALHOES.map((t, i) => (i === 3 ? talhao(3, 100) : t)), larguras, porMaquina);
    expect(oQueMudou(base, menor)).toEqual([base.talhoes[3]!.caixa, menor.talhoes[3]!.caixa]);
    // A marca volta do banco (jsonb) igual.
    expect(oQueMudou(JSON.parse(JSON.stringify(base)) as MarcaDoRefeito, menor)).toEqual([base.talhoes[3]!.caixa, menor.talhoes[3]!.caixa]);
  });

  it('passa perto: pelo pedaço de reta entre dois pontos guardados, com a margem', () => {
    const [caixa] = [marcaDoRefeito([talhao(0)], larguras, porMaquina).talhoes[0]!.caixa!];
    const ponto = (xM: number, yM: number, t: number) => [t, LNG0 + xM / M_LNG, LAT0 + yM / M, 8];
    // Dentro do talhão.
    expect(passaPerto([[...ponto(100, 100, 0), ...ponto(120, 100, 10)]], [caixa], 50)).toBe(true);
    // A 500 m: longe. A 30 m da borda: dentro da margem de 50 m.
    expect(passaPerto([[...ponto(800, 100, 0), ...ponto(820, 100, 10)]], [caixa], 50)).toBe(false);
    expect(passaPerto([[...ponto(330, 100, 0), ...ponto(335, 100, 10)]], [caixa], 50)).toBe(true);
    // Dois pontos fora, um de cada lado: a reta entre eles atravessa o talhão.
    expect(passaPerto([[...ponto(-400, 150, 0), ...ponto(700, 150, 10)]], [caixa], 50)).toBe(true);
    // O salto entre dois trechos também conta.
    expect(passaPerto([[...ponto(-400, 150, 0), ...ponto(-390, 150, 10)], [...ponto(700, 150, 900), ...ponto(710, 150, 910)]], [caixa], 50)).toBe(true);
    expect(passaPerto([[...ponto(100, 100, 0), ...ponto(120, 100, 10)]], [], 50)).toBe(false);
  });
});

describe('marca dos dias refeitos no banco', () => {
  it('guarda uma por fazenda, troca a anterior e devolve nulo para quem nunca refez', async () => {
    const db = await criarBancoDeTeste('org');
    const repo = new UsoDiarioRepository(db);
    expect(await repo.marcaDoRefeito('org')).toBeNull();
    const primeira = marcaDoRefeito(TALHOES, new Map(), new Map([['m0', 12]]));
    await repo.guardarMarcaDoRefeito('org', primeira);
    expect(await repo.marcaDoRefeito('org')).toEqual(primeira);
    const segunda = marcaDoRefeito(TALHOES.slice(2), new Map(), new Map([['m0', 12]]));
    await repo.guardarMarcaDoRefeito('org', segunda);
    expect(await repo.marcaDoRefeito('org')).toEqual(segunda);
    expect(oQueMudou(await repo.marcaDoRefeito('org'), primeira)).toEqual([primeira.talhoes[0]!.caixa, primeira.talhoes[1]!.caixa]);
  });
});

describe('conferir os dias passados ao subir', () => {
  it('confere uma vez por fazenda; se falhar, tenta de novo na rodada seguinte', async () => {
    let chamadas = 0;
    let falhar = true;
    const provedor = {
      refazerPeloCaminho: async () => {
        chamadas++;
        if (falhar) throw new Error('a John Deere não devolveu os talhões');
        return 0;
      },
      sincronizar: async () => ({ lidas: 0, esperando: 0, falhas: 0 }),
    };
    const conexao = { ativarAviso: async () => ({ avisos: [] }) };
    const servico = new SincronizacaoDeereService({ deereProvedor: 'deere' } as never, provedor as never, {} as never, conexao as never);
    await servico.sincronizar('org');
    expect(chamadas).toBe(1);
    falhar = false;
    await servico.sincronizar('org');
    expect(chamadas).toBe(2);
    await servico.sincronizar('org');
    await servico.sincronizar('org');
    expect(chamadas).toBe(2);
  });
});
