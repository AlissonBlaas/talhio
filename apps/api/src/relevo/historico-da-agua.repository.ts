import { Inject, Injectable } from '@nestjs/common';
import { eq, sql } from 'drizzle-orm';
import type { Banco } from '../banco/banco.js';
import { BANCO } from '../banco/banco.module.js';
import { aguaDosTalhoes } from '../banco/schema.js';

export type AguaGuardada = Omit<typeof aguaDosTalhoes.$inferSelect, 'orgId'>;

/** As leituras da água de cada talhão. Toda consulta filtra por orgId. */
@Injectable()
export class HistoricoDaAguaRepository {
  constructor(@Inject(BANCO) private readonly db: Banco) {}

  daFazenda(orgId: string): Promise<AguaGuardada[]> {
    return this.db.select({ talhaoId: aguaDosTalhoes.talhaoId, contorno: aguaDosTalhoes.contorno, leituras: aguaDosTalhoes.leituras }).from(aguaDosTalhoes).where(eq(aguaDosTalhoes.orgId, orgId));
  }

  async guardar(orgId: string, talhoes: AguaGuardada[]): Promise<void> {
    if (talhoes.length === 0) return;
    await this.db
      .insert(aguaDosTalhoes)
      .values(talhoes.map((t) => ({ orgId, ...t })))
      .onConflictDoUpdate({ target: [aguaDosTalhoes.orgId, aguaDosTalhoes.talhaoId], set: { contorno: sql`excluded.contorno`, leituras: sql`excluded.leituras` } });
  }
}
