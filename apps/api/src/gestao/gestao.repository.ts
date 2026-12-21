import { randomUUID } from 'node:crypto';
import { Inject, Injectable } from '@nestjs/common';
import { semAcento, type GrupoDeInsumo, type TipoDeManejo } from '@talhio/shared';
import { and, eq, gte, lte, sql } from 'drizzle-orm';
import type { Banco } from '../banco/banco.js';
import { BANCO } from '../banco/banco.module.js';
import { comprasDeInsumo, insumos, manejos, usuarios } from '../banco/schema.js';

export type InsumoGuardado = typeof insumos.$inferSelect;
export type CompraGuardada = typeof comprasDeInsumo.$inferSelect;
export type ManejoGuardado = typeof manejos.$inferSelect;
export type GrupoDoEstoque = Exclude<GrupoDeInsumo, 'combustivel'>;
/** O que um lançamento guarda além de talhão, plano e autor. */
export type CamposDoManejo = { tipo: TipoDeManejo; dia: string; areaHa: number | null; insumos: { insumoId: string; dose: number }[]; cultura: string | null; produtividadeScHa: number | null; umidadePct: number | null; observacao: string | null };
/** Os dados de um insumo que a pessoa pode trocar. */
export type CamposDoInsumo = { nome: string; grupo: GrupoDoEstoque; unidade: string; minimo: number | null; sementesPorUnidade: number | null; dosePorUnidade: number | null };

/** O nome com que o produto do plano encontra o insumo: sem acento, minúsculo, espaços simples. */
export const nomeDeBusca = (nome: string) => semAcento(nome).replace(/\s+/g, ' ');

/** Insumos, compras e manejos lançados da gestão da safra. Toda consulta filtra por orgId. */
@Injectable()
export class GestaoRepository {
  constructor(@Inject(BANCO) private readonly db: Banco) {}

  /** As fazendas com alguma compra lançada: só nelas o Talhio sabe o saldo e pode avisar que um insumo vai faltar. */
  async fazendasComCompras(): Promise<string[]> {
    const linhas = await this.db.selectDistinct({ orgId: comprasDeInsumo.orgId }).from(comprasDeInsumo);
    return linhas.map((l) => l.orgId);
  }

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

  async acertarInsumo(orgId: string, id: string, mudar: { minimo?: number | null; sementesPorUnidade?: number | null; dosePorUnidade?: number | null }): Promise<void> {
    const valores = Object.fromEntries(Object.entries(mudar).filter(([, v]) => v !== undefined));
    if (Object.keys(valores).length === 0) return;
    await this.db.update(insumos).set(valores).where(and(eq(insumos.orgId, orgId), eq(insumos.id, id)));
  }

  /**
   * Troca nome, grupo, unidade, mínimo e conversões. Nome novo: o antigo vira apelido (o plano escrito com ele continua
   * achando o insumo). `fator` (unidades novas em 1 antiga), quando a unidade muda: as compras e as doses lançadas à
   * mão (que estão na unidade do estoque) são convertidas junto, numa transação só.
   */
  async editarInsumo(orgId: string, atual: InsumoGuardado, campos: CamposDoInsumo, fator: number | null): Promise<void> {
    const busca = nomeDeBusca(campos.nome);
    const apelidos = busca === atual.nomeBusca ? atual.apelidos : [...new Set([...atual.apelidos, atual.nomeBusca])].filter((a) => a !== busca);
    await this.db.transaction(async (tx) => {
      await tx
        .update(insumos)
        .set({ ...campos, nome: campos.nome.trim(), nomeBusca: busca, apelidos })
        .where(and(eq(insumos.orgId, orgId), eq(insumos.id, atual.id)));
      if (fator === null || fator === 1) return;
      await tx
        .update(comprasDeInsumo)
        .set({ quantidade: sql`${comprasDeInsumo.quantidade} * ${fator}`, precoUnitario: sql`${comprasDeInsumo.precoUnitario} / ${fator}` })
        .where(and(eq(comprasDeInsumo.orgId, orgId), eq(comprasDeInsumo.insumoId, atual.id)));
      // Dose de semente é em sementes por hectare: não muda com a unidade do estoque.
      if (campos.grupo === 'semente') return;
      const lancados = await tx
        .select({ id: manejos.id, insumos: manejos.insumos })
        .from(manejos)
        .where(and(eq(manejos.orgId, orgId), sql`${manejos.insumos} @> ${JSON.stringify([{ insumoId: atual.id }])}::jsonb`));
      for (const m of lancados) {
        const convertidos = m.insumos.map((u) => (u.insumoId === atual.id ? { ...u, dose: Math.round(u.dose * fator * 10_000) / 10_000 } : u));
        await tx.update(manejos).set({ insumos: convertidos }).where(and(eq(manejos.orgId, orgId), eq(manejos.id, m.id)));
      }
    });
  }

  /** Apaga o insumo e as compras dele (cascata). Lançamentos que o usavam ficam sem ele. */
  async apagarInsumo(orgId: string, id: string): Promise<void> {
    await this.db.delete(insumos).where(and(eq(insumos.orgId, orgId), eq(insumos.id, id)));
  }

  async compra(orgId: string, id: string): Promise<CompraGuardada | null> {
    const [linha] = await this.db.select().from(comprasDeInsumo).where(and(eq(comprasDeInsumo.orgId, orgId), eq(comprasDeInsumo.id, id))).limit(1);
    return linha ?? null;
  }

  async editarCompra(orgId: string, id: string, campos: { dia: string; quantidade: number; precoUnitario: number | null; descricao: string | null }): Promise<void> {
    await this.db.update(comprasDeInsumo).set(campos).where(and(eq(comprasDeInsumo.orgId, orgId), eq(comprasDeInsumo.id, id)));
  }

  async apagarCompra(orgId: string, id: string): Promise<void> {
    await this.db.delete(comprasDeInsumo).where(and(eq(comprasDeInsumo.orgId, orgId), eq(comprasDeInsumo.id, id)));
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

  /**
   * Grava com o nome de quem lançou (lido do cadastro: o token não traz o nome). A confirmação de um plano num talhão
   * (`planoId`) é UMA só: dentro de uma transação com trava por fazenda + plano + talhão, um segundo pedido (toque
   * duplo, app e web ao mesmo tempo) encontra a primeira e devolve nulo, sem gravar de novo.
   */
  async lancar(orgId: string, usuarioId: string, novo: CamposDoManejo & { talhaoId: string; planoId: string | null }): Promise<ManejoGuardado | null> {
    return this.db.transaction(async (tx) => {
      if (novo.planoId) {
        await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${`manejo/${orgId}/${novo.planoId}/${novo.talhaoId}`}))`);
        const [ja] = await tx
          .select({ id: manejos.id })
          .from(manejos)
          .where(and(eq(manejos.orgId, orgId), eq(manejos.talhaoId, novo.talhaoId), eq(manejos.planoId, novo.planoId)))
          .limit(1);
        if (ja) return null;
      }
      const [autor] = await tx.select({ nome: usuarios.nome }).from(usuarios).where(and(eq(usuarios.orgId, orgId), eq(usuarios.id, usuarioId))).limit(1);
      const [linha] = await tx
        .insert(manejos)
        .values({ id: randomUUID(), orgId, usuarioId, autorNome: autor?.nome ?? null, ...novo })
        .returning();
      return linha!;
    });
  }

  /** Corrige um lançamento: talhão, plano e autor ficam; o resto é trocado. */
  async editarManejo(orgId: string, id: string, campos: CamposDoManejo): Promise<void> {
    await this.db.update(manejos).set(campos).where(and(eq(manejos.orgId, orgId), eq(manejos.id, id)));
  }

  async apagarManejo(orgId: string, id: string): Promise<void> {
    await this.db.delete(manejos).where(and(eq(manejos.orgId, orgId), eq(manejos.id, id)));
  }
}
