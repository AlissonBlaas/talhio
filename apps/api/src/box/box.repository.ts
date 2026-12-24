import { Inject, Injectable } from '@nestjs/common';
import type { Box, DiaDaBox, LeituraDaBox } from '@talhio/shared';
import { and, asc, eq, sql } from 'drizzle-orm';
import type { Banco } from '../banco/banco.js';
import { BANCO } from '../banco/banco.module.js';
import { boxes, leiturasDaBox } from '../banco/schema.js';
import { FUSO } from '../shared/dia.js';

const paraBox = (l: typeof boxes.$inferSelect): Box => ({ id: l.id, nome: l.nome, maquinaId: l.maquinaId, versao: l.versao, ultimoSinal: l.ultimoSinal?.toISOString() ?? null });
const numero = (v: unknown): number | null => (v === null || v === undefined ? null : Number(v));

/** Talhio Box e as leituras dela. Toda consulta de quem usa o app filtra por orgId; a Box é achada pela chave. */
@Injectable()
export class BoxRepository {
  constructor(@Inject(BANCO) private readonly db: Banco) {}

  async listar(orgId: string): Promise<Box[]> {
    return (await this.db.select().from(boxes).where(eq(boxes.orgId, orgId)).orderBy(asc(boxes.criadoEm))).map(paraBox);
  }

  async criar(orgId: string, box: { id: string; nome: string; maquinaId: string | null; chaveHash: string }): Promise<Box> {
    const [linha] = await this.db.insert(boxes).values({ orgId, ...box }).returning();
    return paraBox(linha!);
  }

  /** Apaga a Box e as leituras dela. Devolve se existia. */
  async apagar(orgId: string, id: string): Promise<boolean> {
    return (await this.db.delete(boxes).where(and(eq(boxes.orgId, orgId), eq(boxes.id, id))).returning({ id: boxes.id })).length > 0;
  }

  async pelaChave(chaveHash: string): Promise<{ id: string; orgId: string } | null> {
    const [linha] = await this.db.select({ id: boxes.id, orgId: boxes.orgId }).from(boxes).where(eq(boxes.chaveHash, chaveHash));
    return linha ?? null;
  }

  /** Grava as que ainda não existem e anota o sinal da Box. Devolve quantas entraram. */
  async gravar(box: { id: string; orgId: string }, versao: string, leituras: LeituraDaBox[], agora: Date): Promise<number> {
    return this.db.transaction(async (tx) => {
      await tx.update(boxes).set({ versao, ultimoSinal: agora }).where(eq(boxes.id, box.id));
      if (!leituras.length) return 0;
      const linhas = leituras.map(({ t, ...medidas }) => ({ boxId: box.id, orgId: box.orgId, instante: new Date(t * 1000), ...medidas }));
      return (await tx.insert(leiturasDaBox).values(linhas).onConflictDoNothing().returning({ i: leiturasDaBox.instante })).length;
    });
  }

  async dia(orgId: string, boxId: string, dia: string): Promise<DiaDaBox> {
    const l = leiturasDaBox;
    const ligado = sql`${l.motorS} > 0`;
    const [r] = await this.db
      .select({
        leituras: sql`count(*)`,
        primeira: sql`min(${l.instante})`,
        ultima: sql`max(${l.instante})`,
        motorS: sql`sum(${l.motorS})`,
        // Sem posição não dá para saber se andava: não conta como parado.
        paradoS: sql`sum(${l.motorS}) filter (where ${l.kmh} < 0.5)`,
        comVelocidade: sql`count(${l.kmh}) filter (where ${ligado})`,
        litros: sql`sum(${l.litros})`,
        semConsumo: sql`count(*) filter (where ${ligado} and ${l.litros} is null)`,
        horimetroH: sql`max(${l.horimetroH})`,
      })
      .from(l)
      .where(and(eq(l.orgId, orgId), eq(l.boxId, boxId), sql`(${l.instante} at time zone ${FUSO})::date = ${dia}::date`));
    const motorS = numero(r?.motorS);
    const semConsumo = Number(r?.semConsumo ?? 0);
    const instante = (v: unknown) => (v ? new Date(v as string).toISOString() : null);
    return {
      dia,
      leituras: Number(r?.leituras ?? 0),
      primeira: instante(r?.primeira),
      ultima: instante(r?.ultima),
      motorH: motorS === null ? null : motorS / 3600,
      paradoH: motorS === null || (motorS > 0 && !Number(r?.comVelocidade)) ? null : (numero(r?.paradoS) ?? 0) / 3600,
      litros: semConsumo ? null : numero(r?.litros),
      leiturasSemConsumo: semConsumo,
      horimetroH: numero(r?.horimetroH),
    };
  }
}
