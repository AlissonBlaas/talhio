import { createHash, randomUUID } from 'node:crypto';
import { Inject, Injectable } from '@nestjs/common';
import type { PapelNaFazenda } from '@talhio/shared';
import { and, asc, desc, eq, gt, lte } from 'drizzle-orm';
import { BANCO } from '../banco/banco.module.js';
import type { Banco } from '../banco/banco.js';
import { convites, organizacoes, usuarios } from '../banco/schema.js';
import type { UsuarioGuardado } from './usuarios.repository.js';

const resumo = (codigo: string) => createHash('sha256').update(codigo).digest('hex');

export interface ConviteGuardado {
  id: string;
  orgId: string;
  email: string;
  papel: PapelNaFazenda;
  expiraEm: Date;
}

/** Pessoas e convites de uma fazenda. Tudo aqui filtra por `orgId`, menos a busca do convite pelo código. */
@Injectable()
export class EquipeRepository {
  constructor(@Inject(BANCO) private readonly db: Banco) {}

  async nomeDaFazenda(orgId: string): Promise<string> {
    const [org] = await this.db.select({ nome: organizacoes.nome }).from(organizacoes).where(eq(organizacoes.id, orgId)).limit(1);
    return org?.nome ?? '';
  }

  /** O dono primeiro, depois por ordem de chegada. */
  pessoas(orgId: string): Promise<UsuarioGuardado[]> {
    return this.db.select().from(usuarios).where(eq(usuarios.orgId, orgId)).orderBy(desc(usuarios.dono), asc(usuarios.criadoEm));
  }

  async pessoa(orgId: string, id: string): Promise<UsuarioGuardado | null> {
    const [pessoa] = await this.db.select().from(usuarios).where(and(eq(usuarios.orgId, orgId), eq(usuarios.id, id))).limit(1);
    return pessoa ?? null;
  }

  async mudarPapel(orgId: string, id: string, papel: PapelNaFazenda): Promise<void> {
    await this.db.update(usuarios).set({ papel }).where(and(eq(usuarios.orgId, orgId), eq(usuarios.id, id)));
  }

  /** Apaga a conta (as sessões e as conversas dela com o assistente vão junto). O que ela fez na fazenda fica. */
  async remover(orgId: string, id: string): Promise<void> {
    await this.db.delete(usuarios).where(and(eq(usuarios.orgId, orgId), eq(usuarios.id, id)));
  }

  /** Troca o dono numa transação só: nunca fica fazenda sem dono nem com dois. O novo dono vira administrador. */
  async passarFazenda(orgId: string, de: string, para: string): Promise<void> {
    await this.db.transaction(async (tx) => {
      await tx.update(usuarios).set({ dono: false }).where(and(eq(usuarios.orgId, orgId), eq(usuarios.id, de)));
      await tx.update(usuarios).set({ dono: true, papel: 'admin' }).where(and(eq(usuarios.orgId, orgId), eq(usuarios.id, para)));
    });
  }

  async convitesPendentes(orgId: string, agora = Date.now()): Promise<ConviteGuardado[]> {
    await this.db.delete(convites).where(lte(convites.expiraEm, new Date(agora)));
    return this.db.select().from(convites).where(and(eq(convites.orgId, orgId), gt(convites.expiraEm, new Date(agora)))).orderBy(asc(convites.criadoEm));
  }

  /** Um convite por e-mail em cada fazenda: convidar de novo troca o código anterior. */
  async criarConvite(orgId: string, dados: { email: string; papel: PapelNaFazenda; codigo: string; expiraEm: Date }): Promise<ConviteGuardado> {
    const convite = { id: `cv-${randomUUID()}`, orgId, email: dados.email, papel: dados.papel, expiraEm: dados.expiraEm };
    await this.db.transaction(async (tx) => {
      await tx.delete(convites).where(and(eq(convites.orgId, orgId), eq(convites.email, dados.email)));
      await tx.insert(convites).values({ ...convite, codigoHash: resumo(dados.codigo) });
    });
    return convite;
  }

  async cancelarConvite(orgId: string, id: string): Promise<boolean> {
    const apagados = await this.db.delete(convites).where(and(eq(convites.orgId, orgId), eq(convites.id, id))).returning({ id: convites.id });
    return apagados.length > 0;
  }

  /** Pelo código (é o que o convidado tem; ele ainda não pertence a nenhuma fazenda). Vencido = não existe. */
  async convitePorCodigo(codigo: string, agora = Date.now()): Promise<ConviteGuardado | null> {
    const [convite] = await this.db.select().from(convites).where(eq(convites.codigoHash, resumo(codigo))).limit(1);
    return convite && convite.expiraEm.getTime() > agora ? convite : null;
  }

  /**
   * Gasta o convite e cria a conta, juntos: dois aceites ao mesmo tempo, só um passa. Null se o convite já foi
   * usado ou venceu; 'email-em-uso' se já existe conta com o e-mail (o convite continua valendo).
   */
  async aceitar(codigo: string, dados: { nome: string; senhaHash: string }, agora = Date.now()): Promise<UsuarioGuardado | null | 'email-em-uso'> {
    try {
      return await this.db.transaction(async (tx) => {
        const [convite] = await tx.delete(convites).where(eq(convites.codigoHash, resumo(codigo))).returning();
        if (!convite || convite.expiraEm.getTime() <= agora) return null;
        const usuario: UsuarioGuardado = { id: `u-${randomUUID()}`, orgId: convite.orgId, nome: dados.nome, email: convite.email, senhaHash: dados.senhaHash, papel: convite.papel, ativo: true, dono: false };
        await tx.insert(usuarios).values(usuario);
        return usuario;
      });
    } catch (erro) {
      const convite = await this.convitePorCodigo(codigo, agora);
      const [existe] = convite ? await this.db.select({ id: usuarios.id }).from(usuarios).where(eq(usuarios.email, convite.email)).limit(1) : [];
      if (existe) return 'email-em-uso';
      throw erro;
    }
  }
}
