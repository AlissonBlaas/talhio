import { ARQUIVO_DA_THREAD, CoberturasEmConstrucao, ContasNaThread, GuardaDeMascaras, ThreadDeContas, coberturaDoCaminho, type TalhaoExterno } from '@talhio/deere';

const M = 111_320;
const LAT0 = -31.5;
const LNG0 = -52.0;
const M_LNG = M * Math.cos((LAT0 * Math.PI) / 180);
const LADO = 300;

/** Talhão de 300 m na casa `i` (lado a lado, 40 m de corredor), com a borda ondulada. */
function talhao(i: number, lado = LADO, id = `t${i}`): TalhaoExterno {
  const cx = i * (LADO + 40);
  const cantos: [number, number][] = [[0, 0], [lado, 0], [lado, lado], [0, lado]];
  const contorno: [number, number][] = [];
  for (let l = 0; l < 4; l++) {
    const [ax, ay] = cantos[l]!;
    const [bx, by] = cantos[(l + 1) % 4]!;
    for (let k = 0; k < 10; k++) {
      const f = k / 10;
      const onda = 4 * Math.sin(f * Math.PI * 3 + i);
      contorno.push([LNG0 + (cx + ax + (bx - ax) * f + (l % 2 === 1 ? onda : 0)) / M_LNG, LAT0 + (ay + (by - ay) * f + (l % 2 === 0 ? onda : 0)) / M]);
    }
  }
  contorno.push(contorno[0]!);
  return { id, nome: `Talhão ${i}`, cultura: null, areaHa: (lado * lado) / 10_000, contorno };
}
const TALHOES = [0, 1, 2, 3].map((i) => talhao(i));

type Ponto = { t: number; lng: number; lat: number; kmh: number };
/**
 * Um dia com tudo o que muda a conta: passadas no talhão 0 (com repasse por cima das primeiras), deslocamento rápido
 * até o talhão 1, um buraco de sinal de 8 min no meio dele, uma parada, e o fim no talhão 2.
 */
function dia(): Ponto[] {
  const t0 = Date.parse('2026-12-01T11:00:00Z');
  const pontos: Ponto[] = [];
  let t = t0;
  const passo = (8 / 3.6) * 5;
  const passadas = (casa: number, quantos: number, xInicial = 20) => {
    const cx = casa * (LADO + 40);
    let x = xInicial;
    let y = 20;
    let dir = 1;
    for (let k = 0; k < quantos; k++) {
      pontos.push({ t, lng: LNG0 + (cx + x) / M_LNG, lat: LAT0 + y / M, kmh: 8 });
      t += 5000;
      y += dir * passo;
      if (y > LADO - 20 || y < 20) {
        dir = -dir;
        y += dir * passo;
        x += 12;
      }
    }
  };
  passadas(0, 260);
  passadas(0, 80); // volta ao começo do talhão 0: repassa (mais de 1 min depois)
  pontos[pontos.length - 1]!.kmh = 30; // deslocamento até o talhão 1: não pinta
  passadas(1, 120);
  t += 8 * 60_000; // buraco de sinal: não liga os dois pontos
  passadas(1, 60, 120);
  for (let k = 0; k < 12; k++) pontos.push({ ...pontos[pontos.length - 1]!, t: (t += 5000), kmh: 0 }); // parada
  passadas(2, 150);
  return pontos;
}
const DIA = dia();
const LARGURAS = new Map([['t2', 15]]);

describe('cobertura de hoje incremental', () => {
  it('em qualquer corte do dia, acrescentar os pontos novos dá exatamente o mesmo que refazer o caminho inteiro', () => {
    for (const largura of [12, null]) {
      const guarda = new CoberturasEmConstrucao();
      const mascaras = new GuardaDeMascaras().de('a');
      let ate = 0;
      // Cortes irregulares: de 1 em 1 ponto no começo, depois de 10 em 10, 37 em 37 (pega o repasse, o deslocamento, o buraco e a parada).
      for (const salto of [...Array.from({ length: 12 }, () => 1), ...Array.from({ length: 30 }, () => 10), ...Array.from({ length: 30 }, () => 37)]) {
        ate = Math.min(DIA.length, ate + salto);
        const incremental = guarda.calcular('m1|hoje', 'a', DIA.slice(0, ate), TALHOES, LARGURAS, largura, mascaras);
        expect(incremental).toEqual(coberturaDoCaminho(DIA.slice(0, ate), TALHOES, LARGURAS, largura));
      }
      expect(ate).toBe(DIA.length);
      expect(guarda.doZero).toBe(1);
      expect(guarda.acrescentadas).toBe(71);
      // O dia de teste tem o que interessa: três talhões, repasse e, sem largura da máquina, rastro e área misturados.
      const fim = coberturaDoCaminho(DIA, TALHOES, LARGURAS, largura);
      expect(fim.map((c) => c.talhaoId)).toEqual(['t0', 't1', 't2']);
      expect(fim[0]!.repassadas > 0 || largura === null).toBe(true);
      if (largura === null) expect(fim.map((c) => c.larguraM)).toEqual([0, 0, 15]);
    }
  });

  it('pedir de novo sem ponto novo devolve o mesmo, sem refazer', () => {
    const guarda = new CoberturasEmConstrucao();
    const a = guarda.calcular('m1|hoje', 'a', DIA, TALHOES, LARGURAS, 12);
    const b = guarda.calcular('m1|hoje', 'a', DIA, TALHOES, LARGURAS, 12);
    expect(b).toEqual(a);
    expect([guarda.doZero, guarda.acrescentadas]).toEqual([1, 1]);
  });

  it('ponto que chega atrasado no meio do caminho, ponto corrigido ou caminho que encolheu: refaz do zero e continua certo', () => {
    const guarda = new CoberturasEmConstrucao();
    const semUm = DIA.filter((_, i) => i !== 100);
    guarda.calcular('m1|hoje', 'a', semUm.slice(0, 300), TALHOES, LARGURAS, 12);
    // O ponto 100 chega depois (a leitura do período trouxe o que a posição ao vivo tinha pulado).
    expect(guarda.calcular('m1|hoje', 'a', DIA.slice(0, 320), TALHOES, LARGURAS, 12)).toEqual(coberturaDoCaminho(DIA.slice(0, 320), TALHOES, LARGURAS, 12));
    expect(guarda.doZero).toBe(2);
    // Um ponto já alimentado muda de lugar.
    const corrigido = DIA.slice(0, 340).map((p, i) => (i === 50 ? { ...p, lat: p.lat + 0.0001 } : p));
    expect(guarda.calcular('m1|hoje', 'a', corrigido, TALHOES, LARGURAS, 12)).toEqual(coberturaDoCaminho(corrigido, TALHOES, LARGURAS, 12));
    expect(guarda.doZero).toBe(3);
    // O caminho encolhe (outro dia começou com a mesma chave, por exemplo).
    expect(guarda.calcular('m1|hoje', 'a', DIA.slice(0, 40), TALHOES, LARGURAS, 12)).toEqual(coberturaDoCaminho(DIA.slice(0, 40), TALHOES, LARGURAS, 12));
    expect(guarda.doZero).toBe(4);
    // Daí em diante volta a só acrescentar.
    expect(guarda.calcular('m1|hoje', 'a', DIA.slice(0, 90), TALHOES, LARGURAS, 12)).toEqual(coberturaDoCaminho(DIA.slice(0, 90), TALHOES, LARGURAS, 12));
    expect(guarda.doZero).toBe(4);
  });

  it('largura da máquina ou talhões diferentes no meio do dia: refaz do zero com os novos', () => {
    const guarda = new CoberturasEmConstrucao();
    const guardaDeMascaras = new GuardaDeMascaras();
    guarda.calcular('m1|hoje', 'a', DIA.slice(0, 200), TALHOES, LARGURAS, 12, guardaDeMascaras.de('a'));
    // Largura nova.
    expect(guarda.calcular('m1|hoje', 'a', DIA.slice(0, 260), TALHOES, LARGURAS, 24, guardaDeMascaras.de('a'))).toEqual(coberturaDoCaminho(DIA.slice(0, 260), TALHOES, LARGURAS, 24));
    expect(guarda.doZero).toBe(2);
    // Talhões novos (o 0 encolheu, mesmo id; a lista é outro conjunto): nem a máscara guardada do antigo é usada.
    const outros = [talhao(0, 150), ...TALHOES.slice(1)];
    const depois = guarda.calcular('m1|hoje', 'b', DIA.slice(0, 300), outros, LARGURAS, 24, guardaDeMascaras.de('b'));
    expect(depois).toEqual(coberturaDoCaminho(DIA.slice(0, 300), outros, LARGURAS, 24));
    expect(depois[0]!.celulas).toBeLessThan(coberturaDoCaminho(DIA.slice(0, 300), TALHOES, LARGURAS, 24)[0]!.celulas);
    expect(guarda.doZero).toBe(3);
    // E larguras das passadas novas (outro conjunto) também.
    const outrasLarguras = new Map([['t2', 30]]);
    expect(guarda.calcular('m1|hoje', 'c', DIA, outros, outrasLarguras, null, guardaDeMascaras.de('c'))).toEqual(coberturaDoCaminho(DIA, outros, outrasLarguras, null));
    expect(guarda.doZero).toBe(4);
  });

  it('máscara guardada: mesmo resultado, e nunca serve para um contorno diferente com o mesmo id', () => {
    const guardaDeMascaras = new GuardaDeMascaras();
    const mascaras = guardaDeMascaras.de('a');
    const semGuarda = coberturaDoCaminho(DIA, TALHOES, LARGURAS, 12);
    expect(coberturaDoCaminho(DIA, TALHOES, LARGURAS, 12, mascaras)).toEqual(semGuarda);
    const ocupado = guardaDeMascaras.bytes;
    expect(ocupado).toBeGreaterThan(0);
    expect(coberturaDoCaminho(DIA, TALHOES, LARGURAS, 12, mascaras)).toEqual(semGuarda);
    expect(guardaDeMascaras.bytes).toBe(ocupado); // nada montado de novo
    // Mesmo id e mesmo prefixo, contorno deslocado um pouco (mesmo tamanho de grade): a máscara guardada não serve.
    const deslocado: TalhaoExterno = { ...TALHOES[0]!, contorno: TALHOES[0]!.contorno.map(([lng, lat]) => [lng + 0.00002, lat]) };
    const outros = [deslocado, ...TALHOES.slice(1)];
    expect(coberturaDoCaminho(DIA, outros, LARGURAS, 12, mascaras)).toEqual(coberturaDoCaminho(DIA, outros, LARGURAS, 12));
  });

  it('memória com teto: passou do limite, sai a máquina pedida há mais tempo (e ela é refeita certa se voltar)', () => {
    const umaMaquina = new CoberturasEmConstrucao();
    umaMaquina.calcular('m1|hoje', 'a', DIA, TALHOES, LARGURAS, 12);
    const porMaquina = umaMaquina.bytes;
    // 9 bytes por célula dos talhões tocados (3 talhões de 300 m em células de 3 m).
    expect(porMaquina).toBeGreaterThan(3 * 10_000 * 9 * 0.9);
    expect(porMaquina).toBeLessThan(3 * 10_816 * 9 * 1.1);

    const guarda = new CoberturasEmConstrucao(porMaquina * 2.5);
    for (const m of ['m1', 'm2', 'm3', 'm4']) guarda.calcular(`${m}|hoje`, 'a', DIA, TALHOES, LARGURAS, 12);
    expect(guarda.maquinas).toBe(2);
    expect(guarda.bytes).toBeLessThanOrEqual(porMaquina * 2.5);
    expect(guarda.calcular('m1|hoje', 'a', DIA, TALHOES, LARGURAS, 12)).toEqual(coberturaDoCaminho(DIA, TALHOES, LARGURAS, 12));
    expect(guarda.doZero).toBe(5);
    // O mesmo para as máscaras.
    const pequena = new GuardaDeMascaras(25_000);
    coberturaDoCaminho(DIA, TALHOES, LARGURAS, 12, pequena.de('a'));
    expect(pequena.bytes).toBeLessThanOrEqual(25_000);
    expect(pequena.bytes).toBeGreaterThan(0);
  });

  it('na thread de contas: o dia crescendo de pedido em pedido sai igual ao caminho inteiro, para duas máquinas e dois conjuntos de talhões', async () => {
    const thread = new ThreadDeContas(ARQUIVO_DA_THREAD);
    const contas = new ContasNaThread(TALHOES, LARGURAS, 'hoje', thread);
    const outros = [talhao(0, 150), ...TALHOES.slice(1)];
    const contasDosOutros = new ContasNaThread(outros, LARGURAS, 'hoje', thread);
    for (const ate of [5, 60, 200, 201, 350, 351, 500, DIA.length]) {
      const pontos = DIA.slice(0, ate);
      const [m1, m2, m1ComOutros] = await Promise.all([contas.cobertura(pontos, 12, 'org/m1|hoje'), contas.cobertura(pontos, null, 'org/m2|hoje'), contasDosOutros.cobertura(pontos, 12, 'org/m1|hoje')]);
      expect(m1).toEqual(coberturaDoCaminho(pontos, TALHOES, LARGURAS, 12));
      expect(m2).toEqual(coberturaDoCaminho(pontos, TALHOES, LARGURAS, null));
      expect(m1ComOutros).toEqual(coberturaDoCaminho(pontos, outros, LARGURAS, 12));
    }
    // Sem chave (dia passado): a conta inteira, como sempre.
    expect(await contas.cobertura(DIA, 12)).toEqual(coberturaDoCaminho(DIA, TALHOES, LARGURAS, 12));
    await thread.fechar();
  });
});
