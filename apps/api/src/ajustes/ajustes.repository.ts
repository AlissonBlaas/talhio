import { Inject, Injectable } from '@nestjs/common';
import { eq } from 'drizzle-orm';
import type { Ajustes } from '@talhio/shared';
import type { Banco } from '../banco/banco.js';
import { BANCO } from '../banco/banco.module.js';
import { ajustesDaFazenda } from '../banco/schema.js';

/** Ajustes da fazenda. Toda consulta é da organização pedida. */
@Injectable()
export class AjustesRepository {
  constructor(@Inject(BANCO) private readonly db: Banco) {}

  /** Quantas vezes os ajustes de cada fazenda mudaram desde que a API subiu: quem guarda conta feita com eles confere antes de reusar. */
  private readonly versoes = new Map<string, number>();
  versao(orgId: string): number {
    return this.versoes.get(orgId) ?? 0;
  }

  async ler(orgId: string): Promise<Ajustes> {
    const [l] = await this.db.select({ precoDoDiesel: ajustesDaFazenda.precoDoDiesel }).from(ajustesDaFazenda).where(eq(ajustesDaFazenda.orgId, orgId)).limit(1);
    return { precoDoDiesel: l?.precoDoDiesel ?? null };
  }

  async gravar(orgId: string, ajustes: Ajustes): Promise<void> {
    await this.db
      .insert(ajustesDaFazenda)
      .values({ orgId, precoDoDiesel: ajustes.precoDoDiesel })
      .onConflictDoUpdate({ target: ajustesDaFazenda.orgId, set: { precoDoDiesel: ajustes.precoDoDiesel, atualizadoEm: new Date() } });
    this.versoes.set(orgId, this.versao(orgId) + 1);
  }
}
