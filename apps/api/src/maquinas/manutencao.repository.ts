import { Inject, Injectable } from '@nestjs/common';
import { and, eq } from 'drizzle-orm';
import type { Banco } from '../banco/banco.js';
import { BANCO } from '../banco/banco.module.js';
import { manutencoes } from '../banco/schema.js';

export type ManutencaoGravada = { intervaloH: number; feitaComH: number };

/** Manutenção por horas de motor de cada máquina. Toda consulta filtra por orgId. */
@Injectable()
export class ManutencaoRepository {
  constructor(@Inject(BANCO) private readonly db: Banco) {}

  async todas(orgId: string): Promise<Map<string, ManutencaoGravada>> {
    const linhas = await this.db.select().from(manutencoes).where(eq(manutencoes.orgId, orgId));
    return new Map(linhas.map((l) => [l.maquinaId, { intervaloH: l.intervaloH, feitaComH: l.feitaComH }]));
  }

  /** `dados` nulo apaga o cadastro da máquina. */
  async definir(orgId: string, maquinaId: string, dados: ManutencaoGravada | null): Promise<void> {
    if (!dados) {
      await this.db.delete(manutencoes).where(and(eq(manutencoes.orgId, orgId), eq(manutencoes.maquinaId, maquinaId)));
      return;
    }
    await this.db
      .insert(manutencoes)
      .values({ orgId, maquinaId, ...dados })
      .onConflictDoUpdate({ target: [manutencoes.orgId, manutencoes.maquinaId], set: { ...dados, atualizadoEm: new Date() } });
  }
}
