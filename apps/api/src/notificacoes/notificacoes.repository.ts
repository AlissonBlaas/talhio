import { Inject, Injectable } from '@nestjs/common';
import { and, desc, eq, gt, isNull, sql, type SQL } from 'drizzle-orm';
import { CategoriaDeAvisoSchema, type CategoriaDeAviso, type FalhasDaMaquina, type Notificacao } from '@talhio/shared';
import type { Banco } from '../banco/banco.js';
import { BANCO } from '../banco/banco.module.js';
import { notificacoes, notificacoesLidas, preferenciasDeNotificacao, usuarios } from '../banco/schema.js';

export type NovaNotificacao = Omit<Notificacao, 'resolvidaEm' | 'criadaEm'> & { chave: string; criadaEm?: Date; /** O texto em inglês, quando `texto` já é a tradução. */ textoOriginal?: string | null };

const paraContrato = (l: typeof notificacoes.$inferSelect): Notificacao => ({
  id: l.id,
  tipo: l.tipo,
  severidade: l.severidade,
  maquinaId: l.maquinaId,
  maquinaNome: l.maquinaNome,
  titulo: l.titulo,
  texto: l.texto,
  criadaEm: l.criadaEm.toISOString(),
  resolvidaEm: l.resolvidaEm?.toISOString() ?? null,
  ...(l.chave.startsWith('insumo:') ? { destino: 'estoque' } : {}),
});

/**
 * A condição que tira da consulta os avisos das categorias desligadas. Manutenção e falha usam o mesmo `tipo`, e insumo
 * e combustível também: quem as separa é a chave (`manutencao:<máquina>`, `insumo:<insumo>`). Sem nada desligado, não
 * há condição.
 */
function semAsDesligadas(desligadas: CategoriaDeAviso[]): SQL | undefined {
  const partes: SQL[] = [];
  const ehManutencao = sql`${notificacoes.chave} like 'manutencao:%'`;
  const ehInsumo = sql`${notificacoes.chave} like 'insumo:%'`;
  for (const categoria of new Set(desligadas)) {
    if (categoria === 'manutencao') partes.push(sql`not (${ehManutencao})`);
    else if (categoria === 'insumo') partes.push(sql`not (${ehInsumo})`);
    else if (categoria === 'falha-maquina') partes.push(sql`not (${notificacoes.tipo} = 'falha-maquina' and not (${ehManutencao}))`);
    else if (categoria === 'combustivel-baixo') partes.push(sql`not (${notificacoes.tipo} = 'combustivel-baixo' and not (${ehInsumo}))`);
    else partes.push(sql`${notificacoes.tipo} <> ${categoria}`);
  }
  return partes.length ? and(...partes) : undefined;
}

/** Notificações da fazenda e o quanto cada usuário já leu. Toda consulta filtra por orgId. */
@Injectable()
export class NotificacoesRepository {
  constructor(@Inject(BANCO) private readonly db: Banco) {}

  /** Há um episódio aberto (não resolvido) desse problema? */
  async abertas(orgId: string, tipo: Notificacao['tipo']): Promise<{ chave: string; id: string }[]> {
    return this.db
      .select({ chave: notificacoes.chave, id: notificacoes.id })
      .from(notificacoes)
      .where(and(eq(notificacoes.orgId, orgId), eq(notificacoes.tipo, tipo), isNull(notificacoes.resolvidaEm)));
  }

  /** Quando o último episódio desse problema começou (para não repetir o aviso em seguida). */
  async ultimaDaChave(orgId: string, chave: string): Promise<{ criadaEm: Date; resolvida: boolean } | null> {
    const [l] = await this.db.select({ criadaEm: notificacoes.criadaEm, resolvidaEm: notificacoes.resolvidaEm }).from(notificacoes).where(and(eq(notificacoes.orgId, orgId), eq(notificacoes.chave, chave))).orderBy(desc(notificacoes.criadaEm)).limit(1);
    return l ? { criadaEm: l.criadaEm, resolvida: l.resolvidaEm !== null } : null;
  }

  /** Cria a notificação. Devolve falso se o id já existe (o mesmo alerta da Deere visto duas vezes). */
  async criar(orgId: string, n: NovaNotificacao): Promise<boolean> {
    const r = await this.db
      .insert(notificacoes)
      .values({ id: n.id, orgId, chave: n.chave, tipo: n.tipo, severidade: n.severidade, maquinaId: n.maquinaId, maquinaNome: n.maquinaNome, titulo: n.titulo, texto: n.texto, textoOriginal: n.textoOriginal ?? null, criadaEm: n.criadaEm ?? new Date() })
      .onConflictDoNothing()
      .returning({ id: notificacoes.id });
    return r.length > 0;
  }

  /** Falhas de máquina recentes que ainda estão com o texto que a John Deere mandou (em inglês), das mais novas para as antigas. */
  async falhasSemTraducao(orgId: string, desde: Date, limite: number): Promise<{ id: string; texto: string }[]> {
    return this.db
      .select({ id: notificacoes.id, texto: notificacoes.texto })
      .from(notificacoes)
      .where(and(eq(notificacoes.orgId, orgId), eq(notificacoes.tipo, 'falha-maquina'), isNull(notificacoes.textoOriginal), gt(notificacoes.criadaEm, desde)))
      .orderBy(desc(notificacoes.criadaEm))
      .limit(limite);
  }

  /** Troca o texto de uma falha pela tradução e guarda o original. */
  async gravarTraducao(orgId: string, id: string, traducao: string, original: string): Promise<void> {
    await this.db.update(notificacoes).set({ texto: traducao, textoOriginal: original }).where(and(eq(notificacoes.orgId, orgId), eq(notificacoes.id, id)));
  }

  /**
   * Falhas (códigos de diagnóstico) que a máquina registrou desde `desde`, agrupadas pelo texto: quantas vezes cada uma
   * apareceu e quando foi a última. A que mais se repete primeiro. Os avisos de manutenção não entram.
   */
  async falhasDaMaquina(orgId: string, maquinaId: string, desde: Date): Promise<FalhasDaMaquina['falhas']> {
    const linhas = await this.db
      .select({ chave: notificacoes.chave, texto: notificacoes.texto, original: notificacoes.textoOriginal, severidade: notificacoes.severidade, criadaEm: notificacoes.criadaEm })
      .from(notificacoes)
      .where(and(eq(notificacoes.orgId, orgId), eq(notificacoes.tipo, 'falha-maquina'), eq(notificacoes.maquinaId, maquinaId), gt(notificacoes.criadaEm, desde)))
      .orderBy(desc(notificacoes.criadaEm));
    const grupos = new Map<string, FalhasDaMaquina['falhas'][number]>();
    for (const l of linhas) {
      if (l.chave.startsWith('manutencao:')) continue;
      // O mesmo código tem o mesmo texto de origem: é por ele que se agrupa (a tradução pode ter mudado no caminho).
      const id = (l.original || l.texto).trim().toLowerCase();
      const grupo = grupos.get(id);
      if (grupo) {
        grupo.vezes += 1;
        if (l.severidade === 'alta') grupo.severidade = 'alta';
      } else grupos.set(id, { texto: l.texto, vezes: 1, ultimaEm: l.criadaEm.toISOString(), severidade: l.severidade });
    }
    return [...grupos.values()].sort((a, b) => b.vezes - a.vezes || b.ultimaEm.localeCompare(a.ultimaEm));
  }

  async resolver(orgId: string, id: string, quando: Date = new Date()): Promise<void> {
    await this.db.update(notificacoes).set({ resolvidaEm: quando }).where(and(eq(notificacoes.orgId, orgId), eq(notificacoes.id, id), isNull(notificacoes.resolvidaEm)));
  }

  /** As mais recentes da fazenda. Com `depoisDe`, só as que chegaram depois (o usuário limpou a aba até ali). */
  async listar(orgId: string, limite: number, depoisDe?: Date | null, desligadas: CategoriaDeAviso[] = []): Promise<Notificacao[]> {
    const filtro = and(eq(notificacoes.orgId, orgId), depoisDe ? gt(notificacoes.criadaEm, depoisDe) : undefined, semAsDesligadas(desligadas));
    const linhas = await this.db.select().from(notificacoes).where(filtro).orderBy(desc(notificacoes.criadaEm)).limit(limite);
    return linhas.map(paraContrato);
  }

  /** Até quando o usuário limpou a aba, ou nulo se nunca limpou. */
  async limpoAte(usuarioId: string): Promise<Date | null> {
    const [l] = await this.db.select({ limpoAte: notificacoesLidas.limpoAte }).from(notificacoesLidas).where(eq(notificacoesLidas.usuarioId, usuarioId)).limit(1);
    return l?.limpoAte ?? null;
  }

  /**
   * Limpa a aba deste usuário: o que chegou até agora some para ele e conta como visto. Nada é apagado: os alertas
   * continuam para os outros usuários e para o motor de alertas (que usa os abertos para não repetir aviso).
   */
  async limpar(usuarioId: string, agora: Date = new Date()): Promise<void> {
    await this.db.insert(notificacoesLidas).values({ usuarioId, lidoAte: agora, limpoAte: agora }).onConflictDoUpdate({ target: notificacoesLidas.usuarioId, set: { lidoAte: agora, limpoAte: agora } });
  }

  /** Quantas chegaram depois da última leitura do usuário (sem leitura registrada, as dos últimos 7 dias). */
  async naoLidas(orgId: string, usuarioId: string, agora: Date = new Date(), desligadas: CategoriaDeAviso[] = []): Promise<number> {
    const [lida] = await this.db.select({ lidoAte: notificacoesLidas.lidoAte }).from(notificacoesLidas).where(eq(notificacoesLidas.usuarioId, usuarioId)).limit(1);
    const desde = lida?.lidoAte ?? new Date(agora.getTime() - 7 * 86_400_000);
    const [r] = await this.db.select({ n: sql<number>`count(*)::int` }).from(notificacoes).where(and(eq(notificacoes.orgId, orgId), gt(notificacoes.criadaEm, desde), semAsDesligadas(desligadas)));
    return r?.n ?? 0;
  }

  async marcarLidas(usuarioId: string, agora: Date = new Date()): Promise<void> {
    await this.db.insert(notificacoesLidas).values({ usuarioId, lidoAte: agora }).onConflictDoUpdate({ target: notificacoesLidas.usuarioId, set: { lidoAte: agora } });
  }

  /** As categorias que o usuário desligou para si. Nunca escolheu = nenhuma. Valor que o contrato não conhece é ignorado. */
  async desligadas(usuarioId: string): Promise<CategoriaDeAviso[]> {
    const [l] = await this.db.select({ desligadas: preferenciasDeNotificacao.desligadas }).from(preferenciasDeNotificacao).where(eq(preferenciasDeNotificacao.usuarioId, usuarioId)).limit(1);
    return (l?.desligadas ?? []).filter((c): c is CategoriaDeAviso => CategoriaDeAvisoSchema.safeParse(c).success);
  }

  async gravarDesligadas(usuarioId: string, desligadas: CategoriaDeAviso[], agora: Date = new Date()): Promise<void> {
    const lista = [...new Set(desligadas)];
    await this.db.insert(preferenciasDeNotificacao).values({ usuarioId, desligadas: lista, atualizadoEm: agora }).onConflictDoUpdate({ target: preferenciasDeNotificacao.usuarioId, set: { desligadas: lista, atualizadoEm: agora } });
  }

  /** Os usuários DESTA fazenda que desligaram essa categoria: o push dela não vai aos aparelhos deles. */
  async quemDesligou(orgId: string, categoria: CategoriaDeAviso): Promise<string[]> {
    const linhas = await this.db
      .select({ usuarioId: preferenciasDeNotificacao.usuarioId })
      .from(preferenciasDeNotificacao)
      .innerJoin(usuarios, eq(usuarios.id, preferenciasDeNotificacao.usuarioId))
      .where(and(eq(usuarios.orgId, orgId), sql`${preferenciasDeNotificacao.desligadas} @> ${JSON.stringify([categoria])}::jsonb`));
    return linhas.map((l) => l.usuarioId);
  }
}
