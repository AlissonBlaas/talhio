import { Inject, Injectable } from '@nestjs/common';
import type { ManejoDaOperacao } from '@talhio/deere';
import { and, eq, gte, lte, notInArray, sql } from 'drizzle-orm';
import type { Banco } from '../../banco/banco.js';
import { BANCO } from '../../banco/banco.module.js';
import { manejosDaDeere } from '../../banco/schema.js';
import { diaLocal } from '../../shared/dia.js';

export type ManejoDaDeereGuardado = typeof manejosDaDeere.$inferSelect;

/** Manejos lidos das operações de campo da John Deere, um por operação. Toda consulta filtra por orgId. */
@Injectable()
export class ManejosDaDeereRepository {
  constructor(@Inject(BANCO) private readonly db: Banco) {}

  /** Operações já guardadas a partir de `desde`, com o `modifiedTime` de quando foram lidas. */
  async lidos(orgId: string, desde: string): Promise<Map<string, string | null>> {
    const linhas = await this.db
      .select({ id: manejosDaDeere.operacaoId, modificadoEm: manejosDaDeere.modificadoEm })
      .from(manejosDaDeere)
      .where(and(eq(manejosDaDeere.orgId, orgId), gte(manejosDaDeere.dia, desde)));
    return new Map(linhas.map((l) => [l.id, l.modificadoEm]));
  }

  /**
   * Grava (ou troca) os manejos lidos agora e apaga, de `desde` em diante, as operações que a John Deere não tem mais
   * (`existentes` = todas as que ela tem no período, lidas agora ou não). Uma transação só.
   */
  async gravar(orgId: string, desde: string, manejos: ManejoDaOperacao[], existentes: string[]): Promise<{ gravados: number; apagados: number }> {
    return this.db.transaction(async (tx) => {
      for (const m of manejos) {
        const valores = {
          talhaoDeereId: m.talhaoDeereId,
          tipo: m.tipo,
          dia: diaLocal(new Date(m.inicio)),
          diaFim: m.fim ? diaLocal(new Date(m.fim)) : null,
          modificadoEm: m.modificadoEm,
          cultura: m.cultura,
          areaHa: m.areaHa,
          insumos: m.insumos,
          produtividadeKgHa: m.produtividadeKgHa,
          umidadePct: m.umidadePct,
          maquinaIds: m.maquinaIds,
          operadores: m.operadores,
          comTotais: m.comTotais,
        };
        await tx
          .insert(manejosDaDeere)
          .values({ orgId, operacaoId: m.operacaoId, ...valores })
          .onConflictDoUpdate({ target: [manejosDaDeere.orgId, manejosDaDeere.operacaoId], set: { ...valores, lidoEm: sql`now()` } });
      }
      const sobra = and(eq(manejosDaDeere.orgId, orgId), gte(manejosDaDeere.dia, desde), existentes.length ? notInArray(manejosDaDeere.operacaoId, existentes) : undefined);
      const apagados = await tx.delete(manejosDaDeere).where(sobra).returning({ id: manejosDaDeere.operacaoId });
      return { gravados: manejos.length, apagados: apagados.length };
    });
  }

  /** Manejos que começaram entre dois dias (inclusive). */
  doPeriodo(orgId: string, de: string, ate: string): Promise<ManejoDaDeereGuardado[]> {
    return this.db
      .select()
      .from(manejosDaDeere)
      .where(and(eq(manejosDaDeere.orgId, orgId), gte(manejosDaDeere.dia, de), lte(manejosDaDeere.dia, ate)));
  }
}
