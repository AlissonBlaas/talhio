import { describe, expect, it } from 'vitest';

import { consultaPrevia } from './consulta-previa.js';

describe('consultaPrevia', () => {
  const hoje = '2026-12-09';
  it('acha o relatório que a pergunta pede', () => {
    expect(consultaPrevia('como foi novembro?', hoje)).toMatchObject({ periodo: 'mes', data: '2026-11-01' });
    expect(consultaPrevia('Como foi o mês?', hoje)).toMatchObject({ periodo: 'mes', data: undefined });
    expect(consultaPrevia('e dezembro', hoje)).toMatchObject({ periodo: 'mes', data: undefined });
    expect(consultaPrevia('quanto gastamos de diesel no mês passado', hoje)).toMatchObject({ periodo: 'mes', data: '2026-11-01' });
    expect(consultaPrevia('o que o trator 24 fez ontem', hoje)).toMatchObject({ periodo: 'dia', data: '2026-12-08' });
    expect(consultaPrevia('como foi março', '2027-01-10')).toMatchObject({ periodo: 'mes', data: '2026-03-01' });
    expect(consultaPrevia('mes passado', '2027-01-10')).toMatchObject({ periodo: 'mes', data: '2026-12-01' });
  });
  it('na dúvida deixa o modelo escolher', () => {
    expect(consultaPrevia('compare outubro e novembro', hoje)).toBeNull();
    expect(consultaPrevia('como foi o ano', hoje)).toBeNull();
    expect(consultaPrevia('novembro de 2025', hoje)).toBeNull();
    expect(consultaPrevia('e a semana?', hoje)).toBeNull();
    expect(consultaPrevia('quantas máquinas trabalham agora?', hoje)).toBeNull();
    expect(consultaPrevia('ontem e no mês', hoje)).toBeNull();
  });
});
