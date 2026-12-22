import { Inject, Injectable } from '@nestjs/common';
import { eq } from 'drizzle-orm';
import { BANCO } from '../banco/banco.module.js';
import type { Banco } from '../banco/banco.js';
import { convites, conversas, escalas, fazendasImportadas, linhas, organizacoes, planos, registrosDeCampo, talhoes, usuarios } from '../banco/schema.js';

@Injectable()
export class ContaRepository {
  constructor(@Inject(BANCO) private readonly db: Banco) {}

  /**
   * Apaga a fazenda e tudo que é dela, numa transação. As tabelas daqui não caem sozinhas com a organização; as outras
   * têm `onDelete: cascade`. Tabela nova com `org_id` precisa de um dos dois (o teste confere todas).
   */
  async apagarFazenda(orgId: string): Promise<void> {
    await this.db.transaction(async (tx) => {
      for (const tabela of [linhas, escalas, planos, talhoes, fazendasImportadas, registrosDeCampo, convites, conversas, usuarios]) {
        await tx.delete(tabela).where(eq(tabela.orgId, orgId));
      }
      await tx.delete(organizacoes).where(eq(organizacoes.id, orgId));
    });
  }
}
