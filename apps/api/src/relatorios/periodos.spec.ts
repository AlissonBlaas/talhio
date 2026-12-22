import { intervalosDo } from './periodos.js';

describe('intervalosDo: mês', () => {
  const pontas = (referencia: string, hoje: string) => {
    const { atuais, anteriores } = intervalosDo('mes', referencia, hoje);
    return [atuais[0], atuais.at(-1), anteriores[0], anteriores.at(-1)];
  };

  it('mês fechado é comparado com o mês anterior inteiro, com 30, 31 ou 28 dias', () => {
    expect(pontas('2026-11-15', '2026-12-22')).toEqual(['2026-11-01', '2026-11-30', '2026-10-01', '2026-10-31']);
    expect(pontas('2026-10-01', '2026-12-22')).toEqual(['2026-10-01', '2026-10-31', '2026-09-01', '2026-09-30']);
    expect(pontas('2026-02-10', '2026-12-22')).toEqual(['2026-02-01', '2026-02-28', '2026-01-01', '2026-01-31']);
  });

  it('mês em andamento é comparado com os mesmos primeiros dias, sem passar do fim do mês anterior', () => {
    expect(pontas('2026-12-22', '2026-12-22')).toEqual(['2026-12-01', '2026-12-22', '2026-11-01', '2026-11-22']);
    expect(pontas('2026-03-30', '2026-03-30')).toEqual(['2026-03-01', '2026-03-30', '2026-02-01', '2026-02-28']);
  });
});
