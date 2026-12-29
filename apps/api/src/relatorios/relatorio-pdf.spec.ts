import { writeFile } from 'node:fs/promises';
import { PlanosRepository } from '../planos/planos.repository.js';
import { LarguraImplementoRepository } from '../integracoes/deere/largura-implemento.repository.js';
import { Test } from '@nestjs/testing';
import { FakeProvedor } from '@talhio/deere';
import { BANCO } from '../banco/banco.module.js';
import { criarBancoDeTeste } from '../banco/banco-de-teste.js';
import { EscalaRepository } from '../escala/escala.repository.js';
import { PROVEDOR_MAQUINAS } from '../integracoes/deere/deere.tokens.js';
import { MaquinasService } from '../maquinas/maquinas.service.js';
import { TalhoesRepository } from '../talhoes/talhoes.repository.js';
import { TalhoesService } from '../talhoes/talhoes.service.js';
import { gerarPdfDoRelatorio, nomeDoArquivoPdf } from './relatorio-pdf.js';
import { relatorioDeExemplo } from './relatorio-exemplo.js';
import { RelatoriosService } from './relatorios.service.js';

const AGORA = new Date('2026-11-10T15:00:00.000Z');

describe('PDF do relatório', () => {
  it('gera um PDF válido para o dia, a semana e o mês', async () => {
    const modulo = await Test.createTestingModule({
      providers: [RelatoriosService, PlanosRepository, MaquinasService, LarguraImplementoRepository, TalhoesService, TalhoesRepository, EscalaRepository, { provide: BANCO, useValue: await criarBancoDeTeste() }, { provide: PROVEDOR_MAQUINAS, useValue: new FakeProvedor(() => AGORA) }],
    }).compile();
    const service = modulo.get(RelatoriosService);
    for (const periodo of ['dia', 'semana', 'mes'] as const) {
      const relatorio = await service.montar('org-demo', periodo, undefined, AGORA);
      const pdf = await gerarPdfDoRelatorio(relatorio, AGORA);
      expect(pdf.subarray(0, 5).toString()).toBe('%PDF-');
      expect(pdf.length).toBeGreaterThan(5_000);
      expect(nomeDoArquivoPdf(relatorio)).toMatch(/^relatorio-talhio-(dia|semana|mes)-\d{4}-\d{2}/);
      if (process.env.SALVAR_PDF) await writeFile(`${process.env.SALVAR_PDF}/${periodo}.pdf`, pdf);
    }
  });

  it('desenha os talhões trabalhados: com cobertura, sem cobertura e em quantidade ímpar', async () => {
    const modulo = await Test.createTestingModule({
      providers: [RelatoriosService, PlanosRepository, MaquinasService, LarguraImplementoRepository, TalhoesService, TalhoesRepository, EscalaRepository, { provide: BANCO, useValue: await criarBancoDeTeste('org-demo') }, { provide: PROVEDOR_MAQUINAS, useValue: new FakeProvedor() }],
    }).compile();
    const relatorio = await modulo.get(RelatoriosService).montar('org-demo', 'intervalo', '2026-11-10', AGORA, undefined, '2026-11-01');
    // Um talhão em L de uns 600 m, com faixas cobertas na metade de baixo.
    const contorno: [number, number][] = [[-52.4, -31.5], [-52.394, -31.5], [-52.394, -31.497], [-52.397, -31.497], [-52.397, -31.494], [-52.4, -31.494]];
    const bits = new Uint8Array(Math.ceil((40 * 40) / 8));
    for (let l = 0; l < 22; l++) for (let c = 0; c < 40; c++) if (c % 6 < 4) bits[(l * 40 + c) >> 3]! |= 1 << ((l * 40 + c) & 7);
    const miniatura = { lng0: -52.4, lat0: -31.5, lngPorCelula: 0.006 / 40, latPorCelula: 0.006 / 40, colunas: 40, linhas: 40, mapa: Buffer.from(bits).toString('base64') };
    const talhao = (n: number, comCobertura: boolean) => ({ talhaoId: `t${n}`, nome: `Talhão de teste ${n}`, areaHa: 41.2, horas: 6.4 - n, paradoMin: n * 9, maquinas: ['Trator 8R 410', 'Pulverizador M4040'], cobertaHa: comCobertura ? 18.3 : null, cobertaPct: comCobertura ? 44 : null, contorno, miniatura: comCobertura ? miniatura : null });
    const pdf = await gerarPdfDoRelatorio({ ...relatorio, talhoesTrabalhados: [talhao(1, true), talhao(2, false), talhao(3, true)] }, AGORA);
    expect(pdf.subarray(0, 5).toString()).toBe('%PDF-');
    expect(nomeDoArquivoPdf(relatorio)).toBe('relatorio-talhio-periodo-2026-11-01-a-2026-11-10.pdf');
    if (process.env.SALVAR_PDF) await writeFile(`${process.env.SALVAR_PDF}/talhoes.pdf`, pdf);
  });

  it('desenha todos os gráficos, também sem leitura e com fatias de 0%, 100% e muito pequenas', async () => {
    const r = relatorioDeExemplo();
    const comDiesel = (pct: number | null, fora: number) => ({ ...r, indicadores: { ...r.indicadores, areaForaDosTalhoesHa: fora, marchaLenta: { ...r.indicadores.marchaLenta, parteDoConsumoPct: pct } } });
    const casos = {
      exemplo: r,
      cheio: { ...comDiesel(100, r.indicadores.areaHa.valor), porOperacao: r.porOperacao.slice(0, 1), porTurno: r.porTurno.slice(0, 1).map((t) => ({ ...t, trabalhandoH: 0, ociosoH: 0, transporteH: 0 })) },
      pequeno: { ...comDiesel(0.4, 1), porMaquina: r.porMaquina.slice(0, 1) },
      semLeitura: { ...comDiesel(null, 0), porMaquina: Array.from({ length: 22 }, (_, i) => ({ ...r.porMaquina[i % 8]!, maquinaId: `x${i}`, nome: `Trator de nome bem comprido ${i}` })) },
    };
    for (const [nome, caso] of Object.entries(casos)) {
      const pdf = await gerarPdfDoRelatorio(caso, new Date('2026-12-01T12:00:00Z'));
      expect(pdf.subarray(0, 5).toString()).toBe('%PDF-');
      if (process.env.SALVAR_PDF) await writeFile(`${process.env.SALVAR_PDF}/${nome}.pdf`, pdf);
    }
  });
});
