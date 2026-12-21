import { Inject, Injectable } from '@nestjs/common';
import { eq } from 'drizzle-orm';
import type { Ajustes, MudarAjustes } from '@talhio/shared';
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

  async ler(orgId: string): Promise<Required<Ajustes>> {
    const [l] = await this.db
      .select({ precoDoDiesel: ajustesDaFazenda.precoDoDiesel, resumoSemanal: ajustesDaFazenda.resumoSemanal, avisoDeInsumoNoGrupo: ajustesDaFazenda.avisoDeInsumoNoGrupo }).from(ajustesDaFazenda).where(eq(ajustesDaFazenda.orgId, orgId)).limit(1);
    // Fazenda sem linha de ajustes: o resumo semanal e o aviso de insumo valem ligados, como o padrão das colunas.
    return { precoDoDiesel: l?.precoDoDiesel ?? null, resumoSemanal: l?.resumoSemanal ?? true, avisoDeInsumoNoGrupo: l?.avisoDeInsumoNoGrupo ?? true };
  }

  /** Grava só o que veio: mudar o resumo semanal não apaga o preço do diesel, e vice-versa. */
  async gravar(orgId: string, ajustes: MudarAjustes): Promise<void> {
    const mudancas = {
      ...(ajustes.precoDoDiesel !== undefined ? { precoDoDiesel: ajustes.precoDoDiesel } : {}),
      ...(ajustes.resumoSemanal !== undefined ? { resumoSemanal: ajustes.resumoSemanal } : {}),
      ...(ajustes.avisoDeInsumoNoGrupo !== undefined ? { avisoDeInsumoNoGrupo: ajustes.avisoDeInsumoNoGrupo } : {}),
    };
    await this.db
      .insert(ajustesDaFazenda)
      .values({ orgId, ...mudancas })
      .onConflictDoUpdate({ target: ajustesDaFazenda.orgId, set: { ...mudancas, atualizadoEm: new Date() } });
    this.versoes.set(orgId, this.versao(orgId) + 1);
  }

  /** A segunda-feira do último resumo semanal tratado nesta fazenda (enviado ou pulado por semana sem trabalho). */
  async resumoSemanalEm(orgId: string): Promise<string | null> {
    const [l] = await this.db.select({ em: ajustesDaFazenda.resumoSemanalEm }).from(ajustesDaFazenda).where(eq(ajustesDaFazenda.orgId, orgId)).limit(1);
    return l?.em ?? null;
  }

  async marcarResumoSemanal(orgId: string, segunda: string): Promise<void> {
    await this.db.insert(ajustesDaFazenda).values({ orgId, resumoSemanalEm: segunda }).onConflictDoUpdate({ target: ajustesDaFazenda.orgId, set: { resumoSemanalEm: segunda } });
  }
}
