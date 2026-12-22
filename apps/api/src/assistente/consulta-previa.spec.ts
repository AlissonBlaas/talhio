import { describe, expect, it } from 'vitest';

import { consultaPrevia, consultasPrevias } from './consulta-previa.js';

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

describe('consultas prévias do ano e do que melhorar', () => {
  const HOJE = '2026-12-21';
  const ferramentas = (p: string) => consultasPrevias(p, HOJE).map((c) => c.ferramenta);

  it('o que ajustar para o próximo ano: o mês atual e os meses do ano, de uma vez', () => {
    expect(consultasPrevias('O que podemos ajustar alem do combustivel para o proximo ano', HOJE)).toEqual([
      { ferramenta: 'consultar_relatorio', pedido: { periodo: 'mes' }, rotulo: 'o mês atual' },
      { ferramenta: 'consultar_historico_mensal', pedido: { meses: 12 }, rotulo: 'os meses de 2026' },
    ]);
    expect(ferramentas('Onde dá para economizar?')).toEqual(['consultar_relatorio', 'consultar_historico_mensal']);
    expect(ferramentas('Quanto gastamos de diesel este ano?')).toEqual(['consultar_historico_mensal']);
  });

  it('um mês só continua sendo um relatório', () => {
    expect(consultasPrevias('Como foi novembro?', HOJE)).toEqual([{ ferramenta: 'consultar_relatorio', pedido: { periodo: 'mes', data: '2026-11-01' }, rotulo: 'novembro de 2026' }]);
  });

  it('ano passado, dúvida do aplicativo e outros períodos ficam com o modelo', () => {
    for (const p of ['Como foi o ano passado?', 'Quanto gastamos em 2025?', 'Como ajustar a largura do implemento?', 'Onde economizamos esta semana?', 'Onde melhorar hoje?', 'Qual trator está trabalhando?']) expect(ferramentas(p), p).toEqual([]);
  });
});
