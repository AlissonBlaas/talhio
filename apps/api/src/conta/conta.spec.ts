import { eq, getTableColumns, is } from 'drizzle-orm';
import { getTableConfig, PgTable, type PgColumn } from 'drizzle-orm/pg-core';
import { EquipeRepository } from '../auth/equipe.repository.js';
import { gerarHash } from '../auth/senha.js';
import { criarBancoDeTeste } from '../banco/banco-de-teste.js';
import * as schema from '../banco/schema.js';
import { ContaRepository } from './conta.repository.js';
import { ContaService } from './conta.service.js';

const SENHA = 'senha-de-teste-1';

async function montar({ demo = null as string | null, fotos = async () => undefined as void } = {}) {
  const db = await criarBancoDeTeste('org-a');
  await db.insert(schema.organizacoes).values({ id: 'org-b', nome: 'Outra' });
  const senhaHash = await gerarHash(SENHA);
  await db.insert(schema.usuarios).values([
    { id: 'dono', orgId: 'org-a', nome: 'Dono', email: 'dono@x.com', senhaHash, papel: 'admin', dono: true },
    { id: 'ana', orgId: 'org-a', nome: 'Ana', email: 'ana@x.com', senhaHash, papel: 'leitura' },
    { id: 'outro', orgId: 'org-b', nome: 'Outro', email: 'outro@x.com', senhaHash, papel: 'admin', dono: true },
  ]);
  for (const [orgId, usuarioId] of [['org-a', 'dono'], ['org-b', 'outro']] as const) {
    await db.insert(schema.talhoes).values({ id: `t-${orgId}`, orgId, nome: 'T1', areaHa: 10, contorno: { type: 'Polygon', coordinates: [] } } as never);
    await db.insert(schema.registrosDeCampo).values({ id: `r-${orgId}`, orgId, usuarioId, autorNome: 'X', categoria: 'praga', texto: 'teste', lat: 0, lng: 0 });
    await db.insert(schema.conversas).values({ id: `c-${orgId}`, orgId, usuarioId, titulo: 'oi' } as never);
    await db.insert(schema.ajustesDaFazenda).values({ orgId, precoDoDiesel: 6 });
  }
  const cortar = vi.fn();
  const desconectar = vi.fn(async () => undefined);
  const esquecer = vi.fn();
  const servico = new ContaService(
    { orgId: 'org-servidor' } as never,
    new ContaRepository(db),
    new EquipeRepository(db),
    { cortar } as never,
    { ehDemo: (org: string) => org === demo } as never,
    { estado: async () => ({ estado: 'conectado' }), desconectar } as never,
    { apagarFotosDaFazenda: fotos } as never,
    { esquecer } as never,
  );
  const tabelas = (Object.values(schema) as unknown[]).filter((t): t is PgTable => is(t, PgTable));
  /** Quantas linhas de uma fazenda sobraram em cada tabela que tem `org_id`. */
  const sobras = async (orgId: string) => {
    const achadas: Record<string, number> = {};
    for (const tabela of tabelas) {
      const coluna = (getTableColumns(tabela) as Record<string, PgColumn | undefined>).orgId;
      if (!coluna) continue;
      const linhas = await db.select().from(tabela).where(eq(coluna, orgId));
      if (linhas.length) achadas[getTableConfig(tabela).name] = linhas.length;
    }
    return achadas;
  };
  const pessoas = async () => (await db.select({ id: schema.usuarios.id }).from(schema.usuarios)).map((u) => u.id).sort();
  return { db, servico, sobras, pessoas, cortar, desconectar, esquecer, tabelas };
}

describe('Excluir a própria conta', () => {
  it('senha errada não apaga nada', async () => {
    const { servico, pessoas } = await montar();
    await expect(servico.excluir('org-a', 'ana', { senha: 'errada' })).rejects.toMatchObject({ response: { codigo: 'SENHA_INCORRETA' } });
    expect(await pessoas()).toEqual(['ana', 'dono', 'outro']);
  });

  it('quem não é dono sai sozinho e a fazenda continua', async () => {
    const { servico, pessoas, sobras, cortar, desconectar } = await montar();
    await servico.excluir('org-a', 'ana', { senha: SENHA, apagarFazenda: true });
    expect(await pessoas()).toEqual(['dono', 'outro']);
    expect(await sobras('org-a')).toMatchObject({ talhoes: 1, registros_de_campo: 1 });
    expect(cortar).toHaveBeenCalledWith('ana');
    expect(desconectar).not.toHaveBeenCalled();
  });

  it('o dono precisa confirmar que a fazenda vai junto', async () => {
    const { servico, pessoas } = await montar();
    await expect(servico.excluir('org-a', 'dono', { senha: SENHA })).rejects.toMatchObject({ response: { codigo: 'DONO_LEVA_A_FAZENDA' } });
    expect(await pessoas()).toEqual(['ana', 'dono', 'outro']);
  });

  it('o dono apaga a fazenda inteira, sem tocar em outra', async () => {
    const { servico, pessoas, sobras, cortar, desconectar, esquecer } = await montar();
    const daOutra = await sobras('org-b');
    await servico.excluir('org-a', 'dono', { senha: SENHA, apagarFazenda: true });
    expect(await sobras('org-a')).toEqual({});
    expect(await sobras('org-b')).toEqual(daOutra);
    expect(await pessoas()).toEqual(['outro']);
    expect(cortar.mock.calls.map(([id]) => id).sort()).toEqual(['ana', 'dono']);
    expect(desconectar).toHaveBeenCalledWith('org-a');
    expect(esquecer).toHaveBeenCalledWith('org-a');
  });

  it('falha antes do banco (fotos) deixa a conta como estava', async () => {
    const { servico, pessoas } = await montar({ fotos: async () => { throw new Error('S3 fora'); } });
    await expect(servico.excluir('org-a', 'dono', { senha: SENHA, apagarFazenda: true })).rejects.toMatchObject({ response: { codigo: 'EXCLUSAO_INCOMPLETA' } });
    expect(await pessoas()).toEqual(['ana', 'dono', 'outro']);
  });

  it('o dono da demonstração não sai; outra pessoa dela pode (é a conta que o revisor da loja apaga)', async () => {
    const { servico, pessoas } = await montar({ demo: 'org-a' });
    await expect(servico.excluir('org-a', 'dono', { senha: SENHA, apagarFazenda: true })).rejects.toMatchObject({ response: { codigo: 'DEMONSTRACAO_NAO_SAI' } });
    await servico.excluir('org-a', 'ana', { senha: SENHA });
    expect(await pessoas()).toEqual(['dono', 'outro']);
  });

  it('toda tabela que aponta para a fazenda some com ela: por cascade ou pela lista do repositório', async () => {
    const { db } = await montar();
    const { rows } = (await db.execute(
      `select c.conrelid::regclass::text as tabela from pg_constraint c where c.contype = 'f' and c.confrelid = 'organizacoes'::regclass and c.confdeltype <> 'c'`,
    )) as unknown as { rows: { tabela: string }[] };
    expect(rows.map((r) => r.tabela).sort()).toEqual(['conversas', 'convites', 'escalas', 'fazendas_importadas', 'linhas', 'planos', 'registros_de_campo', 'talhoes', 'usuarios']);
  });
});
