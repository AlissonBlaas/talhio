import { FakeProvedor } from '@talhio/deere';
import { FechamentoDeDieselSchema } from '@talhio/shared';
import { describe, expect, it } from 'vitest';

import type { AjustesRepository } from '../ajustes/ajustes.repository.js';
import type { ConsumoDeereRepository } from '../integracoes/deere/consumo-deere.repository.js';
import { FechamentoDeDieselService, nomeDaPlanilhaDeDiesel, planilhaDeDiesel } from './fechamento-diesel.service.js';

const AGORA = new Date('2026-11-20T15:00:00Z');
const dia0 = { horas: 0, areaHa: 0, combustivelL: 0, paradoMin: 0 };

async function montar(preco: number | null = 6.5) {
  const provedor = new FakeProvedor(() => AGORA);
  const [m1, m2, m3] = await provedor.listarMaquinas();
  const lido: Record<string, { horas: number; areaHa: number; combustivelL: number; paradoMin: number; combustivelEstimado?: boolean }> = {
    [`${m1!.id}|2026-11-17`]: { horas: 10, areaHa: 40, combustivelL: 240, paradoMin: 90 },
    [`${m1!.id}|2026-11-18`]: { horas: 8, areaHa: 0, combustivelL: 0, paradoMin: 30 }, // motor ligado, sem leitura de litros
    [`${m1!.id}|2026-11-19`]: { horas: 5, areaHa: 20, combustivelL: 110, paradoMin: 20 },
    [`${m2!.id}|2026-11-18`]: { horas: 2, areaHa: 5, combustivelL: 400, paradoMin: 0 }, // 200 L/h: leitura impossível, vira "sem leitura"
    [`${m2!.id}|2026-11-19`]: { horas: 4, areaHa: 10, combustivelL: 60, paradoMin: 10, combustivelEstimado: true }, // estimado pelo tanque não entra
  };
  Object.assign(provedor, { atividadeNoDia: async (_org: string, id: string, dia: string) => lido[`${id}|${dia}`] ?? dia0 });
  const consumo = { marchaLentaPorDia: async () => [{ maquinaId: m1!.id, dia: '2026-11-17', litrosOciosos: 18.04, litrosComEstado: 240 }] } as unknown as ConsumoDeereRepository;
  const ajustes = { ler: async () => ({ precoDoDiesel: preco }) } as unknown as AjustesRepository;
  return { service: new FechamentoDeDieselService(provedor, consumo, ajustes), m1: m1!, m2: m2!, m3: m3! };
}

describe('FechamentoDeDieselService', () => {
  it('cada máquina dia a dia, com total; dia sem leitura não vira zero e é contado', async () => {
    const { service, m1, m2 } = await montar();
    const f = FechamentoDeDieselSchema.parse(await service.montar('org-demo', '2026-11-17', '2026-11-19', undefined, AGORA));
    expect(f.maquinas.map((m) => m.nome)).toEqual([m1.nome, m2.nome]); // quem gastou mais primeiro; máquina sem uso não aparece
    const [a, b] = f.maquinas;
    expect(a!.dias).toEqual([
      { dia: '2026-11-17', horas: 10, litros: 240, lPorHora: 24, litrosParada: 18, paradoMin: 90, areaHa: 40, lPorHa: 6, custo: 1560 },
      { dia: '2026-11-18', horas: 8, litros: null, lPorHora: null, litrosParada: null, paradoMin: 30, areaHa: 0, lPorHa: null, custo: null },
      { dia: '2026-11-19', horas: 5, litros: 110, lPorHora: 22, litrosParada: null, paradoMin: 20, areaHa: 20, lPorHa: 5.5, custo: 715 },
    ]);
    // O total soma só o que foi lido: 350 L. As horas somam os três dias (23), mas o L/h sai só das 15 h dos dias com
    // litros: 350 / 15 = 23,3. Dividir por 23 daria 15,2, um consumo que a máquina nunca teve.
    expect(a!.total).toMatchObject({ horas: 23, litros: 350, lPorHora: 23.3, lPorHa: 5.8, litrosParada: 18, paradoMin: 140, areaHa: 60, custo: 2275 });
    expect(a!.diasSemLeitura).toBe(1);
    // Leitura impossível (200 L/h) e litro estimado pelo tanque ficam de fora: a máquina aparece, sem litros.
    expect(b!.total).toMatchObject({ horas: 6, litros: null, lPorHora: null, custo: null });
    expect(b!.diasSemLeitura).toBe(2);
    expect(f.total).toMatchObject({ horas: 29, litros: 350, custo: 2275 });
  });

  it('sem preço do diesel os custos ficam nulos; filtra por máquina; recusa período invertido, longo e no futuro', async () => {
    const { service, m1 } = await montar(null);
    const f = await service.montar('org-demo', '2026-11-17', '2026-11-19', [m1.id], AGORA);
    expect(f.precoDoDiesel).toBeNull();
    expect(f.maquinas).toHaveLength(1);
    expect(f.maquinas[0]!.total.custo).toBeNull();
    // Sem datas: do dia 1 do mês até hoje.
    expect(await service.montar('org-demo', undefined, undefined, undefined, AGORA)).toMatchObject({ de: '2026-11-01', ate: '2026-11-20' });
    await expect(service.montar('org-demo', '2026-11-19', '2026-11-17', undefined, AGORA)).rejects.toMatchObject({ response: { codigo: 'PERIODO_INVALIDO' } });
    await expect(service.montar('org-demo', '2026-08-01', '2026-11-19', undefined, AGORA)).rejects.toMatchObject({ response: { codigo: 'PERIODO_LONGO' } });
    await expect(service.montar('org-demo', '2026-11-19', '2026-11-25', undefined, AGORA)).rejects.toMatchObject({ response: { codigo: 'PERIODO_INVALIDO' } });
    await expect(service.montar('org-demo', '2026-11-17', '2026-11-19', ['nao-existe'], AGORA)).rejects.toMatchObject({ response: { codigo: 'MAQUINA_NAO_ENCONTRADA' } });
  });

  it('planilha que o Excel em português abre: ponto e vírgula, vírgula decimal, célula vazia sem leitura', async () => {
    const { service, m1 } = await montar();
    const f = await service.montar('org-demo', '2026-11-17', '2026-11-19', [m1.id], AGORA);
    const linhas = planilhaDeDiesel(f).split('\r\n');
    expect(linhas[0]).toBe('﻿Máquina;Dia;Horas de motor;Litros;L/h;Litros com a máquina parada;Parada com motor ligado (min);Hectares;L/ha;Custo do diesel (R$)');
    expect(linhas[1]).toBe(`${m1.nome};17/11/2026;10,00;240,0;24,0;18,0;90;40,0;6,0;1560,00`);
    expect(linhas[2]).toBe(`${m1.nome};18/11/2026;8,00;;;;30;0,0;;`);
    expect(linhas[4]).toBe(`${m1.nome};Total;23,00;350,0;23,3;18,0;140;60,0;5,8;2275,00`);
    expect(linhas[5]).toBe('Todas as máquinas;Total;23,00;350,0;23,3;18,0;140;60,0;5,8;2275,00');
    expect(nomeDaPlanilhaDeDiesel(f)).toBe('diesel-talhio-2026-11-17-a-2026-11-19.csv');
  });
});
