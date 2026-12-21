import { Test } from '@nestjs/testing';
import { FakeProvedor } from '@talhio/deere';
import { AjustesRepository } from '../ajustes/ajustes.repository.js';
import { BANCO } from '../banco/banco.module.js';
import { criarBancoDeTeste } from '../banco/banco-de-teste.js';
import { CONFIG } from '../core/config.js';
import { DemonstracaoService } from '../demonstracao/demonstracao.service.js';
import { EscalaRepository } from '../escala/escala.repository.js';
import { PROVEDOR_MAQUINAS } from '../integracoes/deere/deere.tokens.js';
import { LarguraImplementoRepository } from '../integracoes/deere/largura-implemento.repository.js';
import { MaquinasService } from '../maquinas/maquinas.service.js';
import { PlanosRepository } from '../planos/planos.repository.js';
import { TalhoesRepository } from '../talhoes/talhoes.repository.js';
import { TalhoesService } from '../talhoes/talhoes.service.js';
import { FakeWhatsapp, GRUPOS_DE_EXEMPLO } from '../whatsapp/fake-whatsapp.js';
import { WhatsappRepository } from '../whatsapp/whatsapp.repository.js';
import { WhatsappService } from '../whatsapp/whatsapp.service.js';
import { PROVEDOR_WHATSAPP } from '../whatsapp/whatsapp.tokens.js';
import { RelatoriosService } from './relatorios.service.js';
import { agoraEmBrasilia, ResumoSemanalService } from './resumo-semanal.service.js';

// 09/11/2026 é segunda-feira. 12:00 UTC = 9h em Brasília.
const SEGUNDA_9H = new Date('2026-11-09T12:00:00.000Z');

async function montar({ comGrupo = true } = {}) {
  const fake = new FakeWhatsapp();
  const modulo = await Test.createTestingModule({
    providers: [ResumoSemanalService, RelatoriosService, AjustesRepository, PlanosRepository, MaquinasService, LarguraImplementoRepository, TalhoesService, TalhoesRepository, EscalaRepository, WhatsappService, WhatsappRepository, { provide: BANCO, useValue: await criarBancoDeTeste() }, { provide: PROVEDOR_MAQUINAS, useValue: new FakeProvedor(() => SEGUNDA_9H) }, { provide: PROVEDOR_WHATSAPP, useValue: fake }, { provide: DemonstracaoService, useValue: { ehDemo: () => false } }, { provide: CONFIG, useValue: { deereProvedor: 'fake' } }],
  }).compile();
  const whatsapp = modulo.get(WhatsappService);
  await whatsapp.pedirCodigo('org-demo', '5547999990000');
  fake.confirmar('org-demo');
  if (comGrupo) await whatsapp.escolherGrupo('org-demo', GRUPOS_DE_EXEMPLO[0]!.id);
  fake.enviadasNoGrupo.length = 0;
  return { fake, resumo: modulo.get(ResumoSemanalService), ajustes: modulo.get(AjustesRepository) };
}

describe('resumo semanal automático', () => {
  it('sabe o dia, a hora e o dia da semana em Brasília', () => {
    expect(agoraEmBrasilia(SEGUNDA_9H)).toEqual({ dia: '2026-11-09', hora: 9, segunda: true });
    // 02:00 UTC de segunda ainda é domingo, 23h, em Brasília.
    expect(agoraEmBrasilia(new Date('2026-11-09T02:00:00.000Z'))).toEqual({ dia: '2026-11-08', hora: 23, segunda: false });
  });

  it('segunda de manhã manda o relatório da semana que fechou no domingo, uma vez só', async () => {
    const { fake, resumo } = await montar();
    expect(await resumo.rodar(SEGUNDA_9H)).toEqual(['org-demo']);
    expect(fake.enviadasNoGrupo).toHaveLength(1);
    const [enviada] = fake.enviadasNoGrupo;
    expect(enviada?.texto).toContain('📋 *Relatório da semana · ');
    expect(enviada?.texto).toContain('2 de novembro a 8 de novembro');
    expect(enviada?.texto).toContain('Para desligar: Configurações > Relatórios');
    expect(enviada?.anexo).toMatch(/^relatorio-talhio-semana-.*\.pdf$/);
    // A rodada seguinte (10 min depois) e a da tarde não repetem.
    expect(await resumo.rodar(new Date(SEGUNDA_9H.getTime() + 10 * 60_000))).toEqual([]);
    expect(await resumo.rodar(new Date('2026-11-09T20:00:00.000Z'))).toEqual([]);
    expect(fake.enviadasNoGrupo).toHaveLength(1);
    // Na segunda seguinte, manda de novo.
    expect(await resumo.rodar(new Date('2026-11-16T12:00:00.000Z'))).toEqual(['org-demo']);
  });

  it('fora da janela (outro dia, antes das 7h, depois das 20h) não manda', async () => {
    const { fake, resumo } = await montar();
    for (const quando of ['2026-11-10T12:00:00.000Z', '2026-11-09T09:30:00.000Z', '2026-11-09T23:30:00.000Z']) expect(await resumo.rodar(new Date(quando))).toEqual([]);
    expect(fake.enviadasNoGrupo).toEqual([]);
  });

  it('desligado nos ajustes não manda; religado, manda. Mexer no resumo não apaga o preço do diesel', async () => {
    const { fake, resumo, ajustes } = await montar();
    await ajustes.gravar('org-demo', { precoDoDiesel: 6.2 });
    await ajustes.gravar('org-demo', { resumoSemanal: false });
    expect(await ajustes.ler('org-demo')).toEqual({ precoDoDiesel: 6.2, resumoSemanal: false, avisoDeInsumoNoGrupo: true });
    expect(await resumo.rodar(SEGUNDA_9H)).toEqual([]);
    expect(fake.enviadasNoGrupo).toEqual([]);
    // O app antigo manda só o preço: o resumo continua como estava.
    await ajustes.gravar('org-demo', { precoDoDiesel: 6.5 });
    expect(await ajustes.ler('org-demo')).toEqual({ precoDoDiesel: 6.5, resumoSemanal: false, avisoDeInsumoNoGrupo: true });
    await ajustes.gravar('org-demo', { resumoSemanal: true });
    expect(await resumo.rodar(SEGUNDA_9H)).toEqual(['org-demo']);
  });

  it('sem grupo escolhido não manda nem dá erro; escolhido o grupo na mesma manhã, o resumo sai', async () => {
    const { fake, resumo } = await montar({ comGrupo: false });
    expect(await resumo.rodar(SEGUNDA_9H)).toEqual([]);
    expect(fake.enviadasNoGrupo).toEqual([]);
  });

  it('envio que falha não é marcado: a rodada seguinte tenta de novo', async () => {
    const { fake, resumo } = await montar();
    const original = fake.enviarNoGrupo.bind(fake);
    let falhar = true;
    fake.enviarNoGrupo = async (...args: Parameters<typeof original>) => {
      if (falhar) throw new Error('WhatsApp fora do ar');
      return original(...args);
    };
    expect(await resumo.rodar(SEGUNDA_9H)).toEqual([]);
    falhar = false;
    expect(await resumo.rodar(new Date(SEGUNDA_9H.getTime() + 10 * 60_000))).toEqual(['org-demo']);
  });
});
