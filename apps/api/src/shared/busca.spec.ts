import { filtrarPorTexto, semAcento } from '@talhio/shared';
import { describe, expect, it } from 'vitest';

describe('busca do autocompletar', () => {
  const culturas = [
    { nome: 'CORN_WET', rotulo: 'Milho' },
    { nome: 'SOYBEANS', rotulo: 'Soja' },
    { nome: 'DRY_BEANS', rotulo: 'Feijão' },
    { nome: 'SWEET_CORN', rotulo: 'Milho doce' },
    { nome: 'RICE', rotulo: 'Arroz irrigado' },
  ];
  const buscar = (texto: string, limite?: number) => filtrarPorTexto(culturas, texto, (c) => [c.rotulo, c.nome], limite).map((c) => c.rotulo);

  it('compara sem acento, sem caixa e sem sublinhado', () => {
    expect(semAcento('  Feijão  Preto ')).toBe('feijao preto');
    expect(semAcento('CORN_WET')).toBe('corn wet');
    expect(buscar('FEIJAO')).toEqual(['Feijão']);
  });

  it('quem começa pelo texto vem antes de quem tem palavra começando por ele, e depois quem só contém', () => {
    expect(buscar('mi')).toEqual(['Milho', 'Milho doce']);
    expect(buscar('irr')).toEqual(['Arroz irrigado']);
    // "corn" começa o nome técnico do milho e é a segunda palavra do milho doce.
    expect(buscar('corn')).toEqual(['Milho', 'Milho doce']);
    expect(buscar('oj')).toEqual(['Soja']);
  });

  it('texto vazio devolve a lista como veio, no limite; sem par devolve vazio', () => {
    expect(buscar('   ')).toEqual(['Milho', 'Soja', 'Feijão', 'Milho doce', 'Arroz irrigado']);
    expect(buscar('', 2)).toEqual(['Milho', 'Soja']);
    expect(buscar('zzz')).toEqual([]);
  });
});
