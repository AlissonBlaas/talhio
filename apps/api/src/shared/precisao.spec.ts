import { empurrado, encaixarNoVizinho, ladosEmMetros, lerCoordenada } from '@talhio/shared';

describe('precisão do desenho', () => {
  it('lê coordenada em vários jeitos de escrever, latitude primeiro', () => {
    expect(lerCoordenada('-31.765432, -52.345678')).toEqual([-52.345678, -31.765432]);
    expect(lerCoordenada('-31,765432 -52,345678')).toEqual([-52.345678, -31.765432]);
    expect(lerCoordenada('31.7654 S 52.3456 O')).toEqual([-52.3456, -31.7654]);
    expect(lerCoordenada(`31°45'55.4"S 52°20'44.2"W`)![1]).toBeCloseTo(-31.765389, 5);
    expect(lerCoordenada('banana')).toBeNull();
    expect(lerCoordenada('95, 10')).toBeNull();
  });

  it('empurrar 100 m a leste dá um lado de 100 m', () => {
    const a: [number, number] = [-52.3, -31.7];
    expect(ladosEmMetros([a, empurrado(a, 100, 0)])[0]).toBeCloseTo(100, 1);
  });

  it('encaixa no canto antes da borda, na borda quando só ela está perto, e em nada quando está longe', () => {
    const k: [number, number] = [-52.3, -31.7];
    const vizinho = [k, empurrado(k, -400, 0), empurrado(k, -400, 300), empurrado(k, 0, 300)];
    expect(encaixarNoVizinho(empurrado(k, 3, -2), [vizinho], 6, 4)).toEqual(k);
    const naBorda = encaixarNoVizinho(empurrado(k, -100, -3), [vizinho], 6, 4)!;
    expect(naBorda[1]).toBeCloseTo(k[1], 9);
    expect(ladosEmMetros([k, naBorda])[0]).toBeCloseTo(100, 1);
    expect(encaixarNoVizinho(empurrado(k, 50, -50), [vizinho], 6, 4)).toBeNull();
  });
});
