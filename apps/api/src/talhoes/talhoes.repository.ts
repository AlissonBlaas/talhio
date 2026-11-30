import { Inject, Injectable } from '@nestjs/common';
import type { Talhao } from '@talhio/shared';
import { and, asc, desc, eq, inArray, isNotNull } from 'drizzle-orm';
import { BANCO } from '../banco/banco.module.js';
import type { Banco } from '../banco/banco.js';
import { gruposDeTalhao, linhas, talhoes, talhoesArquivados, talhoesDeArquivoNaDeere } from '../banco/schema.js';

/** Talhões criados no app. Sempre filtrados pela organização. */
@Injectable()
export class TalhoesRepository {
  constructor(@Inject(BANCO) private readonly db: Banco) {}

  async listar(orgId: string): Promise<Talhao[]> {
    const gravados = await this.db.select().from(talhoes).where(eq(talhoes.orgId, orgId)).orderBy(asc(talhoes.criadoEm));
    // Operação e andamento vêm da telemetria; talhão criado no app ainda não tem.
    return gravados.map((t) => ({ id: t.id, nome: t.nome, cultura: t.cultura, areaHa: t.areaHa, contorno: t.contorno, operacao: null, percentualFeito: null, doApp: true, naDeere: t.deereId !== null }));
  }

  /** Um talhão criado no app, com o id da cópia na John Deere (nulo = só no Talhio). Nulo se não é desta fazenda. */
  async buscar(orgId: string, id: string): Promise<{ talhao: Talhao; deereId: string | null } | null> {
    const [t] = await this.db.select().from(talhoes).where(and(eq(talhoes.orgId, orgId), eq(talhoes.id, id))).limit(1);
    if (!t) return null;
    return { talhao: { id: t.id, nome: t.nome, cultura: t.cultura, areaHa: t.areaHa, contorno: t.contorno, operacao: null, percentualFeito: null, doApp: true, naDeere: t.deereId !== null }, deereId: t.deereId };
  }

  async atualizar(orgId: string, talhao: Talhao): Promise<void> {
    await this.db.update(talhoes).set({ nome: talhao.nome, cultura: talhao.cultura, areaHa: talhao.areaHa, contorno: talhao.contorno }).where(and(eq(talhoes.orgId, orgId), eq(talhoes.id, talhao.id)));
  }

  /**
   * Apaga o talhão e as linhas AB que são dele (linha de talhão que não existe não serve para nada), de uma vez.
   * As linhas ficam nesta consulta, e não no módulo de linhas, porque o módulo de linhas já depende deste.
   */
  async apagar(orgId: string, id: string): Promise<void> {
    await this.db.transaction(async (tx) => {
      await tx.delete(linhas).where(and(eq(linhas.orgId, orgId), eq(linhas.talhaoId, id)));
      await tx.delete(talhoes).where(and(eq(talhoes.orgId, orgId), eq(talhoes.id, id)));
    });
  }

  /** Esquece a cópia na John Deere de um talhão de arquivo (ele foi apagado) e apaga as linhas AB feitas para ele. */
  async apagarDeArquivo(orgId: string, talhaoId: string): Promise<void> {
    await this.db.transaction(async (tx) => {
      await tx.delete(linhas).where(and(eq(linhas.orgId, orgId), eq(linhas.talhaoId, talhaoId)));
      await tx.delete(talhoesDeArquivoNaDeere).where(and(eq(talhoesDeArquivoNaDeere.orgId, orgId), eq(talhoesDeArquivoNaDeere.talhaoId, talhaoId)));
    });
  }

  /** Marca o talhão como arquivado. Arquivar de novo não muda nada (fica a primeira anotação). */
  async arquivar(orgId: string, talhao: { id: string; nome: string; areaHa: number; origem: 'app' | 'arquivo' | 'deere'; deereId: string | null }): Promise<void> {
    await this.db
      .insert(talhoesArquivados)
      .values({ orgId, talhaoId: talhao.id, nome: talhao.nome, areaHa: talhao.areaHa, origem: talhao.origem, deereId: talhao.deereId })
      .onConflictDoNothing();
  }

  /** O grupo de cada talhão que tem um (id do talhão -> nome do grupo). */
  async grupos(orgId: string): Promise<Map<string, string>> {
    const linhasDoBanco = await this.db.select({ id: gruposDeTalhao.talhaoId, grupo: gruposDeTalhao.grupo }).from(gruposDeTalhao).where(eq(gruposDeTalhao.orgId, orgId));
    return new Map(linhasDoBanco.map((l) => [l.id, l.grupo]));
  }

  /** Põe os talhões no grupo (trocando o que tinham), ou tira de qualquer grupo com `null`. */
  async agrupar(orgId: string, ids: string[], grupo: string | null): Promise<void> {
    if (ids.length === 0) return;
    if (grupo === null) {
      await this.db.delete(gruposDeTalhao).where(and(eq(gruposDeTalhao.orgId, orgId), inArray(gruposDeTalhao.talhaoId, ids)));
      return;
    }
    await this.db
      .insert(gruposDeTalhao)
      .values(ids.map((talhaoId) => ({ orgId, talhaoId, grupo })))
      .onConflictDoUpdate({ target: [gruposDeTalhao.orgId, gruposDeTalhao.talhaoId], set: { grupo } });
  }

  /** Os arquivados da fazenda, do mais recente ao mais antigo. */
  async arquivados(orgId: string) {
    return this.db
      .select({ id: talhoesArquivados.talhaoId, nome: talhoesArquivados.nome, areaHa: talhoesArquivados.areaHa, origem: talhoesArquivados.origem, deereId: talhoesArquivados.deereId, arquivadoEm: talhoesArquivados.arquivadoEm })
      .from(talhoesArquivados)
      .where(eq(talhoesArquivados.orgId, orgId))
      .orderBy(desc(talhoesArquivados.arquivadoEm));
  }

  /** Tira a marca de arquivado (o talhão foi restaurado ou apagado de vez). */
  async desarquivar(orgId: string, talhaoId: string): Promise<void> {
    await this.db.delete(talhoesArquivados).where(and(eq(talhoesArquivados.orgId, orgId), eq(talhoesArquivados.talhaoId, talhaoId)));
  }

  /** Talhões do app que também existem na John Deere: id no Talhio -> id lá. */
  async naDeere(orgId: string): Promise<Map<string, string>> {
    const [gravados, deArquivo] = await Promise.all([
      this.db.select({ id: talhoes.id, deereId: talhoes.deereId }).from(talhoes).where(and(eq(talhoes.orgId, orgId), isNotNull(talhoes.deereId))),
      this.db.select({ id: talhoesDeArquivoNaDeere.talhaoId, deereId: talhoesDeArquivoNaDeere.deereId }).from(talhoesDeArquivoNaDeere).where(eq(talhoesDeArquivoNaDeere.orgId, orgId)),
    ]);
    return new Map([...gravados, ...deArquivo].flatMap((l) => (l.deereId ? [[l.id, l.deereId] as const] : [])));
  }

  /** Anota a cópia na John Deere de um talhão que veio de arquivo (os do app usam `ligarADeere`). */
  async ligarArquivoADeere(orgId: string, talhaoId: string, deereId: string): Promise<void> {
    await this.db.insert(talhoesDeArquivoNaDeere).values({ orgId, talhaoId, deereId }).onConflictDoUpdate({ target: [talhoesDeArquivoNaDeere.orgId, talhoesDeArquivoNaDeere.talhaoId], set: { deereId } });
  }

  async ligarADeere(orgId: string, id: string, deereId: string): Promise<void> {
    await this.db.update(talhoes).set({ deereId }).where(and(eq(talhoes.orgId, orgId), eq(talhoes.id, id)));
  }

  /** Os ids de todos os talhões criados no app (com ou sem cópia na Deere). */
  async ids(orgId: string): Promise<Set<string>> {
    return new Set((await this.db.select({ id: talhoes.id }).from(talhoes).where(eq(talhoes.orgId, orgId))).map((l) => l.id));
  }

  async salvar(orgId: string, talhao: Talhao): Promise<void> {
    await this.db.insert(talhoes).values({ id: talhao.id, orgId, nome: talhao.nome, cultura: talhao.cultura, areaHa: talhao.areaHa, contorno: talhao.contorno });
  }
}
