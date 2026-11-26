import { simplificarCaminho } from '@talhio/deere';
import { describe, expect, it } from 'vitest';

import { criarBancoDeTeste } from '../../banco/banco-de-teste.js';
import { organizacoes } from '../../banco/schema.js';
import { UsoDiarioRepository } from './uso-diario.repository.js';

const T0 = Date.parse('2026-11-10T12:00:00Z');
/** Uma passada reta para o norte, um ponto a cada 2 s (uns 4 m), saindo de `lng`. */
const passada = (inicioMs: number, lng: number, pontos = 200) => Array.from({ length: pontos }, (_, i) => ({ t: inicioMs + i * 2000, lng, lat: -31 + i * 0.00004, kmh: 7.2 }));

describe('caminho do dia, reduzido para guardar', () => {
  it('passada reta vira dois pontos; a volta ao lado fica como outra reta, sem perder a cabeceira', () => {
    const ida = passada(T0, -52);
    const volta = passada(T0 + 400_000, -51.9998).reverse().map((p, i) => ({ ...p, t: T0 + 400_000 + i * 2000 }));
    const [trecho, ...resto] = simplificarCaminho([...ida, ...volta]);
    expect(resto).toHaveLength(0);
    // 400 pontos lidos, 4 guardados (quatro números cada): começo e fim da ida, começo e fim da volta.
    expect(trecho!.length / 4).toBe(4);
    expect(trecho!.slice(0, 4)).toEqual([T0 / 1000, -52, -31, 7.2]);
  });

  it('mais de 5 min sem posição parte o caminho em dois trechos; ponto solto não vira trecho', () => {
    const manha = passada(T0, -52, 50);
    const tarde = passada(T0 + 3 * 3_600_000, -51.999, 50);
    const solto = [{ t: T0 + 6 * 3_600_000, lng: -51.99, lat: -31, kmh: 0 }];
    expect(simplificarCaminho([...tarde, ...solto, ...manha]).map((t) => t[0])).toEqual([T0 / 1000, (T0 + 3 * 3_600_000) / 1000]);
    expect(simplificarCaminho([])).toEqual([]);
  });
});

describe('UsoDiarioRepository: a linha do caminho', () => {
  const uso = { trabalhandoH: 2, ociosoH: 0, transporteH: 0, areaHa: 3, areaForaHa: 0, paradas: 0, porTalhao: [], pontos: 10, combustivelL: null, porTurno: [] };
  const AGORA = Date.parse('2026-11-20T15:00:00Z');
  const linha = (pontos: number) => [Array.from({ length: pontos * 4 }, (_, i) => i)];

  it('guarda por máquina e dia, devolve o período pedido e não mistura fazendas', async () => {
    const banco = await criarBancoDeTeste();
    await banco.insert(organizacoes).values([{ id: 'org-a', nome: 'A' }, { id: 'org-b', nome: 'B' }]).onConflictDoNothing();
    const repo = new UsoDiarioRepository(banco);
    await repo.guardar('org-a', 'm1', '2026-11-08', { ...uso, caminho: linha(3) });
    await repo.guardar('org-a', 'm1', '2026-11-09', { ...uso, caminho: linha(5) });
    await repo.guardar('org-a', 'm2', '2026-11-09', { ...uso, caminho: linha(2) });
    await repo.guardar('org-a', 'm1', '2026-11-10', { ...uso, pontos: 0, caminho: [] }); // dia lido, sem caminho
    await repo.guardar('org-b', 'm1', '2026-11-09', { ...uso, caminho: linha(9) });
    const lido = await repo.caminhos('org-a', 'm1', '2026-11-01', '2026-11-30');
    expect(lido.map((d) => `${d.dia} ${d.trechos[0]!.length / 4}`)).toEqual(['2026-11-08 3', '2026-11-09 5']);
    expect(await repo.caminhos('org-a', 'm1', '2026-11-09', '2026-11-09')).toHaveLength(1);
  });

  it('dia fechado sem a linha é relido uma vez; releitura menor não troca a linha boa nem apaga a cobertura', async () => {
    const banco = await criarBancoDeTeste();
    await banco.insert(organizacoes).values([{ id: 'org-a', nome: 'A' }]).onConflictDoNothing();
    const repo = new UsoDiarioRepository(banco);
    const c = { talhaoId: 't1', nome: 't1', celM: 3, colunas: 4, linhas: 2, lng0: -52, lat0: -31, celulas: 8, cobertas: 2, repassadas: 0, larguraM: 12, mapa: 'Aw==' };
    // Fechado antes de o Talhio guardar a linha: entra na fila de releitura. Dia antigo demais (a John Deere não devolve mais) não entra.
    await repo.guardar('org-a', 'm1', '2026-11-18', { ...uso, cobertura: [c] });
    await repo.guardar('org-a', 'm1', '2026-08-01', { ...uso });
    expect([...(await repo.incompletos('org-a', AGORA))]).toEqual(['m1|2026-11-18']);
    await repo.guardar('org-a', 'm1', '2026-11-18', { ...uso, caminho: linha(6) });
    expect((await repo.incompletos('org-a', AGORA)).size).toBe(0);
    // A John Deere já cortou parte do dia: fica a linha de 6 pontos, e a cobertura (que não veio no pedido) também.
    await repo.guardar('org-a', 'm1', '2026-11-18', { ...uso, caminho: linha(2) });
    expect((await repo.caminhos('org-a', 'm1', '2026-11-18', '2026-11-18'))[0]!.trechos[0]!.length / 4).toBe(6);
    expect(await repo.coberturas('org-a', '2026-11-18', '2026-11-18')).toHaveLength(1);
    // Dia sem caminho nenhum na releitura: a marca vazia tira da fila.
    await repo.guardar('org-a', 'm1', '2026-11-19', { ...uso });
    await repo.guardar('org-a', 'm1', '2026-11-19', { ...uso, caminho: [] });
    expect((await repo.incompletos('org-a', AGORA)).size).toBe(0);
  });
});
