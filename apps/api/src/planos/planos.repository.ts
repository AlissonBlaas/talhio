import { randomUUID } from 'node:crypto';
import { Inject, Injectable } from '@nestjs/common';
import type { NovoPlanoSchema } from '@talhio/shared';
import { and, desc, eq, gte, inArray, lte } from 'drizzle-orm';
import type { z } from 'zod';
import { BANCO } from '../banco/banco.module.js';
import type { Banco } from '../banco/banco.js';
import { planos, planosEnvios } from '../banco/schema.js';

export type DadosDoPlano = z.output<typeof NovoPlanoSchema>;
export type EnvioGravado = typeof planosEnvios.$inferSelect;
export type PlanoGravado = typeof planos.$inferSelect;

/** Planos de trabalho. Sempre filtrados pela organização. */
@Injectable()
export class PlanosRepository {
  constructor(@Inject(BANCO) private readonly db: Banco) {}

  listar(orgId: string, limite = 30): Promise<PlanoGravado[]> {
    return this.db.select().from(planos).where(eq(planos.orgId, orgId)).orderBy(desc(planos.criadoEm)).limit(limite);
  }

  /** Só o que o relatório precisa para saber qual operação valia em cada dia: do plano mais novo para o mais antigo. */
  operacoes(orgId: string): Promise<Pick<PlanoGravado, 'operacao' | 'dataInicio' | 'maquinaIds'>[]> {
    return this.db
      .select({ operacao: planos.operacao, dataInicio: planos.dataInicio, maquinaIds: planos.maquinaIds })
      .from(planos)
      .where(eq(planos.orgId, orgId))
      .orderBy(desc(planos.dataInicio), desc(planos.criadoEm))
      .limit(500);
  }

  /** Planos que começam entre dois dias (inclusive), do mais novo para o mais antigo. */
  comecadosEntre(orgId: string, de: string, ate: string): Promise<PlanoGravado[]> {
    return this.db
      .select()
      .from(planos)
      .where(and(eq(planos.orgId, orgId), gte(planos.dataInicio, de), lte(planos.dataInicio, ate)))
      .orderBy(desc(planos.dataInicio), desc(planos.criadoEm))
      .limit(60);
  }

  /** Todos os planos que começam entre dois dias (uma safra inteira), do mais novo para o mais antigo. */
  daSafra(orgId: string, de: string, ate: string): Promise<PlanoGravado[]> {
    return this.db
      .select()
      .from(planos)
      .where(and(eq(planos.orgId, orgId), gte(planos.dataInicio, de), lte(planos.dataInicio, ate)))
      .orderBy(desc(planos.dataInicio), desc(planos.criadoEm))
      .limit(1000);
  }

  /** Apaga o plano e o registro dos envios dele, de uma vez. */
  async apagar(orgId: string, id: string): Promise<void> {
    await this.db.transaction(async (tx) => {
      await tx.delete(planosEnvios).where(and(eq(planosEnvios.orgId, orgId), eq(planosEnvios.planoId, id)));
      await tx.delete(planos).where(and(eq(planos.orgId, orgId), eq(planos.id, id)));
    });
  }

  /** Os envios à John Deere dos planos indicados, talhão a talhão. */
  async envios(orgId: string, planoIds: string[]): Promise<EnvioGravado[]> {
    if (planoIds.length === 0) return [];
    return this.db.select().from(planosEnvios).where(and(eq(planosEnvios.orgId, orgId), inArray(planosEnvios.planoId, planoIds)));
  }

  /** Grava (ou troca) o envio de um talhão do plano. */
  async gravarEnvio(orgId: string, envio: Omit<EnvioGravado, 'orgId' | 'atualizadoEm'>): Promise<void> {
    const { planoId: _plano, talhaoId: _talhao, ...resto } = envio;
    await this.db
      .insert(planosEnvios)
      .values({ orgId, ...envio })
      .onConflictDoUpdate({ target: [planosEnvios.orgId, planosEnvios.planoId, planosEnvios.talhaoId], set: { ...resto, atualizadoEm: new Date() } });
  }

  async buscar(orgId: string, id: string): Promise<PlanoGravado | null> {
    const [plano] = await this.db.select().from(planos).where(and(eq(planos.orgId, orgId), eq(planos.id, id))).limit(1);
    return plano ?? null;
  }

  /** Troca os dados do plano. Os registros de envio (recusados ou pendentes) saem junto: o próximo envio parte do zero. */
  async atualizar(orgId: string, id: string, dados: DadosDoPlano): Promise<PlanoGravado> {
    return this.db.transaction(async (tx) => {
      await tx.delete(planosEnvios).where(and(eq(planosEnvios.orgId, orgId), eq(planosEnvios.planoId, id)));
      const [gravado] = await tx.update(planos).set(dados).where(and(eq(planos.orgId, orgId), eq(planos.id, id))).returning();
      return gravado!;
    });
  }

  async salvar(orgId: string, dados: DadosDoPlano): Promise<PlanoGravado> {
    const [gravado] = await this.db.insert(planos).values({ id: randomUUID(), orgId, ...dados }).returning();
    return gravado!;
  }
}
