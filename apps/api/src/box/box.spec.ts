import { FakeProvedor } from '@talhio/deere';
import { NovaBoxSchema } from '@talhio/shared';
import { criarBancoDeTeste } from '../banco/banco-de-teste.js';
import type { Banco } from '../banco/banco.js';
import { boxes, organizacoes } from '../banco/schema.js';
import { BoxRepository } from './box.repository.js';
import { BoxService } from './box.service.js';

const ORG = 'org-demo';
const AGORA = new Date('2026-12-24T15:00:00.000Z');
const T = AGORA.getTime() / 1000 - 3600;

describe('BoxService', () => {
  let db: Banco;
  let servico: BoxService;
  beforeEach(async () => {
    db = await criarBancoDeTeste();
    servico = new BoxService(new BoxRepository(db), new FakeProvedor());
  });
  const nova = (dados: object = {}) => NovaBoxSchema.parse({ nome: 'Box 1', ...dados });
  const envio = (leituras: unknown[]) => ({ versao: '0.1.0', leituras });

  it('cadastra, mostra a chave uma vez e guarda só o resumo dela', async () => {
    const { box, chave } = await servico.criar(ORG, nova());
    expect(chave.length).toBeGreaterThanOrEqual(32);
    const [linha] = await db.select().from(boxes);
    expect(JSON.stringify(linha)).not.toContain(chave);
    expect(await servico.listar(ORG)).toEqual([{ ...box, ultimoSinal: null }]);
    await expect(servico.criar(ORG, nova({ maquinaId: 'nao-existe' }))).rejects.toMatchObject({ response: { codigo: 'MAQUINA_NAO_ENCONTRADA' } });
  });

  it('só aceita leitura com a chave certa', async () => {
    await servico.criar(ORG, nova());
    for (const chave of [undefined, '', 'errada']) {
      await expect(servico.receber(chave, envio([{ t: T, dur: 10 }]), AGORA)).rejects.toMatchObject({ response: { codigo: 'CHAVE_DA_BOX_INVALIDA' } });
    }
  });

  it('reenvio não duplica, e uma leitura ruim não segura as outras', async () => {
    const { box, chave } = await servico.criar(ORG, nova());
    const boas = [{ t: T, dur: 10, rpm: 1800, motorS: 10, litros: 0.0667, kmh: 6 }, { t: T + 10, dur: 10, rpm: 900, motorS: 10, litros: 0.01, kmh: 0 }];
    expect(await servico.receber(chave, envio(boas), AGORA)).toEqual({ gravadas: 2, repetidas: 0, recusadas: 0 });
    const ruins = [{ t: T + 20, dur: 10, rpm: 99_999 }, { t: T + 86_400, dur: 10 }, 'lixo'];
    expect(await servico.receber(chave, envio([...boas, ...ruins, { t: T + 30, dur: 10 }]), AGORA)).toEqual({ gravadas: 1, repetidas: 2, recusadas: 3 });
    expect((await servico.listar(ORG))[0]).toMatchObject({ id: box.id, versao: '0.1.0', ultimoSinal: AGORA.toISOString() });
  });

  it('fecha o dia: motor, parado e litros', async () => {
    const { box, chave } = await servico.criar(ORG, nova());
    const leituras = Array.from({ length: 180 }, (_, i) => ({ t: T + i * 10, dur: 10, rpm: 1500, motorS: 10, litros: 0.05, kmh: i < 60 ? 0 : 7 }));
    await servico.receber(chave, envio(leituras), AGORA);
    const dia = await servico.dia(ORG, box.id, '2026-12-24');
    expect(dia).toMatchObject({ leituras: 180, leiturasSemConsumo: 0, horimetroH: null, primeira: '2026-12-24T14:00:00.000Z' });
    expect(dia.motorH).toBeCloseTo(0.5);
    expect(dia.paradoH).toBeCloseTo(1 / 6);
    expect(dia.litros).toBeCloseTo(9);
  });

  it('dado que a máquina não informou fica nulo, nunca zero nem um total pela metade', async () => {
    const { box, chave } = await servico.criar(ORG, nova({ nome: 'Trator antigo' }));
    expect(await servico.dia(ORG, box.id, '2026-12-24')).toMatchObject({ leituras: 0, motorH: null, paradoH: null, litros: null });
    await servico.receber(chave, envio([{ t: T, dur: 10, motorS: 10, litros: 0.05 }, { t: T + 10, dur: 10, motorS: 10 }]), AGORA);
    expect(await servico.dia(ORG, box.id, '2026-12-24')).toMatchObject({ paradoH: null, litros: null, leiturasSemConsumo: 1 });
  });

  it('usa o dia da fazenda, não o de Greenwich', async () => {
    const { box, chave } = await servico.criar(ORG, nova());
    const noite = Date.parse('2026-12-24T01:00:00Z') / 1000; // 22h do dia 23 em Brasília
    await servico.receber(chave, envio([{ t: noite, dur: 10 }]), AGORA);
    expect((await servico.dia(ORG, box.id, '2026-12-23')).leituras).toBe(1);
    expect((await servico.dia(ORG, box.id, '2026-12-24')).leituras).toBe(0);
  });

  it('uma fazenda não vê nem apaga a Box da outra', async () => {
    await db.insert(organizacoes).values({ id: 'outra', nome: 'Outra' });
    const { box, chave } = await servico.criar(ORG, nova());
    expect(await servico.listar('outra')).toEqual([]);
    await expect(servico.dia('outra', box.id)).rejects.toMatchObject({ response: { codigo: 'BOX_NAO_ENCONTRADA' } });
    await expect(servico.apagar('outra', box.id)).rejects.toMatchObject({ response: { codigo: 'BOX_NAO_ENCONTRADA' } });
    await servico.apagar(ORG, box.id);
    await expect(servico.receber(chave, envio([{ t: T, dur: 10 }]), AGORA)).rejects.toMatchObject({ response: { codigo: 'CHAVE_DA_BOX_INVALIDA' } });
  });
});
