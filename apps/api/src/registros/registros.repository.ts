import { randomUUID } from 'node:crypto';
import { Inject, Injectable } from '@nestjs/common';
import { categoriaAntiga, type CategoriaDoRegistro, type RegistroDeCampo } from '@talhio/shared';
import { and, desc, eq, gte, lte } from 'drizzle-orm';
import type { Banco } from '../banco/banco.js';
import { BANCO } from '../banco/banco.module.js';
import { registrosDeCampo, usuarios } from '../banco/schema.js';

/** `tipo` é a categoria de verdade; `categoria` é a mesma, rebaixada para o que o aplicativo antigo conhece. */
export type RegistroGuardado = Omit<RegistroDeCampo, 'meu' | 'tipo' | 'temFoto' | 'qtdFotos'> & { usuarioId: string | null; tipo: CategoriaDoRegistro; fotoChave: string | null; fotosQtd: number };
type Novo = { id?: string; usuarioId: string; categoria: CategoriaDoRegistro; texto: string; lat: number; lng: number; precisaoM: number | null; talhaoId: string | null; talhaoNome: string | null };

const paraRegistro = (l: typeof registrosDeCampo.$inferSelect): RegistroGuardado => ({
  id: l.id,
  usuarioId: l.usuarioId,
  categoria: categoriaAntiga(l.categoria),
  tipo: l.categoria,
  fotoChave: l.fotoChave,
  fotosQtd: l.fotosQtd > 0 ? l.fotosQtd : l.fotoChave ? 1 : 0,
  texto: l.texto,
  posicao: { lat: l.lat, lng: l.lng },
  precisaoM: l.precisaoM,
  talhaoId: l.talhaoId,
  talhaoNome: l.talhaoNome,
  autorNome: l.autorNome,
  criadoEm: l.criadoEm.toISOString(),
});

/** Registros de campo. Toda consulta filtra por orgId. */
@Injectable()
export class RegistrosRepository {
  constructor(@Inject(BANCO) private readonly db: Banco) {}

  /**
   * Grava com o nome de quem registrou (lido do cadastro: o token não traz o nome). Nulo = já existe um registro com o
   * `id` que o aplicativo mandou.
   */
  async criar(orgId: string, novo: Novo, quando: Date = new Date()): Promise<RegistroGuardado | null> {
    const [autor] = await this.db.select({ nome: usuarios.nome }).from(usuarios).where(and(eq(usuarios.orgId, orgId), eq(usuarios.id, novo.usuarioId))).limit(1);
    const [linha] = await this.db
      .insert(registrosDeCampo)
      .values({ id: novo.id ?? randomUUID(), orgId, usuarioId: novo.usuarioId, autorNome: autor?.nome ?? 'Alguém da fazenda', categoria: novo.categoria, texto: novo.texto, lat: novo.lat, lng: novo.lng, precisaoM: novo.precisaoM, talhaoId: novo.talhaoId, talhaoNome: novo.talhaoNome, criadoEm: quando })
      .onConflictDoNothing({ target: registrosDeCampo.id })
      .returning();
    return linha ? paraRegistro(linha) : null;
  }

  /** Os mais recentes primeiro. `de`/`ate` são instantes; `limite` protege a lista (e a IA) de uma fazenda com anos de registros. */
  async listar(orgId: string, filtro: { de?: Date; ate?: Date; limite: number }): Promise<RegistroGuardado[]> {
    const linhas = await this.db
      .select()
      .from(registrosDeCampo)
      .where(and(eq(registrosDeCampo.orgId, orgId), filtro.de ? gte(registrosDeCampo.criadoEm, filtro.de) : undefined, filtro.ate ? lte(registrosDeCampo.criadoEm, filtro.ate) : undefined))
      .orderBy(desc(registrosDeCampo.criadoEm))
      .limit(filtro.limite);
    return linhas.map(paraRegistro);
  }

  async buscar(orgId: string, id: string): Promise<RegistroGuardado | null> {
    const [linha] = await this.db.select().from(registrosDeCampo).where(and(eq(registrosDeCampo.orgId, orgId), eq(registrosDeCampo.id, id))).limit(1);
    return linha ? paraRegistro(linha) : null;
  }

  /** `fotoChave` é a da primeira foto; `fotosQtd`, quantas o registro tem. */
  async guardarFotos(orgId: string, id: string, fotoChave: string, fotosQtd: number): Promise<void> {
    await this.db.update(registrosDeCampo).set({ fotoChave, fotosQtd }).where(and(eq(registrosDeCampo.orgId, orgId), eq(registrosDeCampo.id, id)));
  }

  async apagar(orgId: string, id: string): Promise<void> {
    await this.db.delete(registrosDeCampo).where(and(eq(registrosDeCampo.orgId, orgId), eq(registrosDeCampo.id, id)));
  }
}
