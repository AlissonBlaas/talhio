import { randomUUID } from 'node:crypto';
import { Inject, Injectable } from '@nestjs/common';
import { semAcento, type GrupoDeInsumo, type TipoDeManejo } from '@talhio/shared';
import { and, eq, gte, lte } from 'drizzle-orm';
import type { Banco } from '../banco/banco.js';
import { BANCO } from '../banco/banco.module.js';
import { comprasDeInsumo, insumos, manejos, usuarios } from '../banco/schema.js';

export type InsumoGuardado = typeof insumos.$inferSelect;
export type CompraGuardada = typeof comprasDeInsumo.$inferSelect;
export type ManejoGuardado = typeof manejos.$inferSelect;
export type GrupoDoEstoque = Exclude<GrupoDeInsumo, 'combustivel'>;

/** O nome com que o produto do plano encontra o insumo: sem acento, minúsculo, espaços simples. */
export const nomeDeBusca = (nome: string) => semAcento(nome).replace(/\s+/g, ' ');

/** Insumos, compras e manejos lançados da gestão da safra. Toda consulta filtra por orgId. */
@Injectable()
export class GestaoRepository {
  constructor(@Inject(BANCO) private readonly db: Banco) {}

  insumos(orgId: string): Promise<InsumoGuardado[]> {
    return this.db.select().from(insumos).where(eq(insumos.orgId, orgId)).orderBy(insumos.nome);
  }

  async insumo(orgId: string, id: string): Promise<InsumoGuardado | null> {
    const [linha] = await this.db.select().from(insumos).where(and(eq(insumos.orgId, orgId), eq(insumos.id, id))).limit(1);
    return linha ?? null;
  }

  /**
   * Garante que cada nome exista como insumo (um por nome na fazenda): os que faltam são criados com a unidade padrão
   * do grupo. Nome repetido (mesmo sem acento) não duplica.
   */
  async garantirInsumos(orgId: string, novos: { nome: string; grupo: GrupoDoEstoque; unidade: string }[]): Promise<void> {
    if (novos.length === 0) return;
    await this.db
      .insert(insumos)
      .values(novos.map((n) => ({ id: randomUUID(), orgId, nome: n.nome.trim(), nomeBusca: nomeDeBusca(n.nome), grupo: n.grupo, unidade: n.unidade })))
      .onConflictDoNothing({ target: [insumos.orgId, insumos.nomeBusca] });
  }

  /** Cria (ou devolve o que já tem o mesmo nome) e acerta mínimo e conversão da semente, se vierem. */
  async insumoPeloNome(orgId: string, novo: { nome: string; grupo: GrupoDoEstoque; unidade: string }): Promise<InsumoGuardado> {
    await this.garantirInsumos(orgId, [novo]);
    const [linha] = await this.db.select().from(insumos).where(and(eq(insumos.orgId, orgId), eq(insumos.nomeBusca, nomeDeBusca(novo.nome)))).limit(1);
    return linha!;
  }

  async acertarInsumo(orgId: string, id: string, mudar: { minimo?: number | null; sementesPorUnidade?: number | null }): Promise<void> {
    const valores = Object.fromEntries(Object.entries(mudar).filter(([, v]) => v !== undefined));
    if (Object.keys(valores).length === 0) return;
    await this.db.update(insumos).set(valores).where(and(eq(insumos.orgId, orgId), eq(insumos.id, id)));
  }

  compras(orgId: string): Promise<CompraGuardada[]> {
    return this.db.select().from(comprasDeInsumo).where(eq(comprasDeInsumo.orgId, orgId));
  }

  async comprar(orgId: string, compra: { insumoId: string; dia: string; quantidade: number; precoUnitario: number | null; descricao: string | null }): Promise<void> {
    await this.db.insert(comprasDeInsumo).values({ id: randomUUID(), orgId, ...compra });
  }

  /** Manejos lançados entre dois dias (inclusive). */
  manejos(orgId: string, de: string, ate: string, talhaoId?: string): Promise<ManejoGuardado[]> {
    return this.db
      .select()
      .from(manejos)
      .where(and(eq(manejos.orgId, orgId), gte(manejos.dia, de), lte(manejos.dia, ate), talhaoId ? eq(manejos.talhaoId, talhaoId) : undefined));
  }

  async manejo(orgId: string, id: string): Promise<ManejoGuardado | null> {
    const [linha] = await this.db.select().from(manejos).where(and(eq(manejos.orgId, orgId), eq(manejos.id, id))).limit(1);
    return linha ?? null;
  }

  /** Grava com o nome de quem lançou (lido do cadastro: o token não traz o nome). */
  async lancar(
    orgId: string,
    usuarioId: string,
    novo: { talhaoId: string; planoId: string | null; tipo: TipoDeManejo; dia: string; areaHa: number | null; insumos: { insumoId: string; dose: number }[]; cultura: string | null; produtividadeScHa: number | null; umidadePct: number | null; observacao: string | null },
  ): Promise<ManejoGuardado> {
    const [autor] = await this.db.select({ nome: usuarios.nome }).from(usuarios).where(and(eq(usuarios.orgId, orgId), eq(usuarios.id, usuarioId))).limit(1);
    const [linha] = await this.db
      .insert(manejos)
      .values({ id: randomUUID(), orgId, usuarioId, autorNome: autor?.nome ?? null, ...novo })
      .returning();
    return linha!;
  }

  async apagarManejo(orgId: string, id: string): Promise<void> {
    await this.db.delete(manejos).where(and(eq(manejos.orgId, orgId), eq(manejos.id, id)));
  }
}
