import { describe, expect, it } from 'vitest';
import type { InsumoDoEstoque } from '@talhio/shared';
import { textoDosInsumosParaWhatsapp } from './texto-insumos.js';

const insumo = (p: Partial<InsumoDoEstoque>): InsumoDoEstoque => ({ id: 'i', nome: 'Glifosato', grupo: 'defensivo', unidade: 'L', saldo: 100, minimo: null, precoMedio: null, sementesPorUnidade: null, usadoNaSafra: 0, estimadoNaSafra: 0, previsto: 0, movimentos: [], ...p });

describe('textoDosInsumosParaWhatsapp', () => {
  it('sem insumo com compra não manda nada', () => {
    expect(textoDosInsumosParaWhatsapp([insumo({ saldo: null })], '2026-12-01', '2026-12-07')).toBeNull();
  });

  it('soma só as saídas do período, marca a estimativa e avisa o que falta primeiro', () => {
    const texto = textoDosInsumosParaWhatsapp(
      [
        insumo({ id: 'a', nome: 'Ureia', unidade: 'kg', saldo: 500 }),
        insumo({
          saldo: 80,
          previsto: 120,
          movimentos: [
            { id: '1', dia: '2026-12-03', tipo: 'saida', quantidade: 20, descricao: '', automatica: true, estimado: true },
            { id: '2', dia: '2026-11-20', tipo: 'saida', quantidade: 50, descricao: '', automatica: true, estimado: false },
            { id: '3', dia: '2026-12-02', tipo: 'entrada', quantidade: 200, descricao: '', automatica: false, estimado: false },
          ],
        }),
      ],
      '2026-12-01',
      '2026-12-07',
    )!;
    expect(texto).toContain('1 insumo vai faltar');
    expect(texto.indexOf('Glifosato')).toBeLessThan(texto.indexOf('Ureia'));
    expect(texto).toContain('usado no período: ≈ 20 L');
    expect(texto).toContain('faltam 40 L');
    expect(texto).toContain('*Ureia*: usado no período: nada · saldo: 500 kg');
  });
});
