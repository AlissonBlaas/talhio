import { Inject, Injectable } from '@nestjs/common';
import type { Implemento, OperacaoDoImplemento } from '@talhio/shared';
import { and, asc, eq } from 'drizzle-orm';
import type { Banco } from '../banco/banco.js';
import { BANCO } from '../banco/banco.module.js';
import { implementos, implementosDasMaquinas } from '../banco/schema.js';

/** Uma troca de implemento: a partir de `desde` (AAAA-MM-DD) a máquina está com ele. Nulos = ficou sem implemento. */
export type TrocaDeImplemento = { maquinaId: string; desde: string; implementoId: string | null; operacao: OperacaoDoImplemento | null };

/**
 * A operação do implemento que estava na máquina num dia: a da última troca feita até aquele dia. `undefined` = o
 * Talhio não sabe (nenhuma troca gravada até o dia): quem chama decide pelo tipo da máquina. Nulo = sem implemento.
 */
export function operacaoNoDia(trocas: TrocaDeImplemento[], maquinaId: string, dia: string): OperacaoDoImplemento | null | undefined {
  let achada: TrocaDeImplemento | undefined;
  for (const troca of trocas) if (troca.maquinaId === maquinaId && troca.desde <= dia && (!achada || troca.desde > achada.desde)) achada = troca;
  return achada ? achada.operacao : undefined;
}

/** Implementos da fazenda e em qual máquina cada um está. Toda consulta filtra por orgId. */
@Injectable()
export class ImplementosRepository {
  constructor(@Inject(BANCO) private readonly db: Banco) {}

  /** Lidas a cada conta do mapa: ficam 30 s na memória; gravar joga fora. */
  private readonly guardadas = new Map<string, { ate: number; dados: Promise<TrocaDeImplemento[]> }>();

  /** Todas as trocas da fazenda, da mais antiga para a mais nova. */
  trocas(orgId: string): Promise<TrocaDeImplemento[]> {
    const guardado = this.guardadas.get(orgId);
    if (guardado && guardado.ate > Date.now()) return guardado.dados;
    const dados = this.db
      .select()
      .from(implementosDasMaquinas)
      .where(eq(implementosDasMaquinas.orgId, orgId))
      .orderBy(asc(implementosDasMaquinas.desde))
      .then((linhas) => linhas.map((l) => ({ maquinaId: l.maquinaId, desde: l.desde, implementoId: l.implementoId, operacao: l.operacao })))
      .catch((e) => {
        this.guardadas.delete(orgId);
        throw e;
      });
    this.guardadas.set(orgId, { ate: Date.now() + 30_000, dados });
    return dados;
  }

  /** O que está em cada máquina AGORA (id da máquina -> última troca). Máquina sem implemento não entra. */
  async atuais(orgId: string): Promise<Map<string, TrocaDeImplemento>> {
    const porMaquina = new Map<string, TrocaDeImplemento>();
    for (const troca of await this.trocas(orgId)) porMaquina.set(troca.maquinaId, troca);
    return new Map([...porMaquina].filter(([, troca]) => troca.implementoId !== null));
  }

  async listar(orgId: string): Promise<Implemento[]> {
    const [gravados, atuais] = await Promise.all([this.db.select().from(implementos).where(eq(implementos.orgId, orgId)).orderBy(asc(implementos.criadoEm)), this.atuais(orgId)]);
    return gravados.map((i) => ({ id: i.id, nome: i.nome, operacao: i.operacao, larguraM: i.larguraM, maquinaIds: [...atuais].filter(([, troca]) => troca.implementoId === i.id).map(([maquinaId]) => maquinaId) }));
  }

  async salvar(orgId: string, implemento: Pick<Implemento, 'id' | 'nome' | 'operacao' | 'larguraM'>): Promise<void> {
    const dados = { nome: implemento.nome, operacao: implemento.operacao, larguraM: implemento.larguraM };
    await this.db.insert(implementos).values({ id: implemento.id, orgId, ...dados }).onConflictDoUpdate({ target: implementos.id, set: dados, setWhere: eq(implementos.orgId, orgId) });
  }

  /** O id do implemento na John Deere: o gravado ou, nos trazidos de lá (`imp-deere-<id>`), o que está no próprio id. Nulo = só no Talhio. */
  async externoId(orgId: string, id: string): Promise<string | null> {
    const [linha] = await this.db.select({ externo: implementos.externoId }).from(implementos).where(and(eq(implementos.orgId, orgId), eq(implementos.id, id)));
    return linha?.externo ?? (id.startsWith('imp-deere-') ? id.slice('imp-deere-'.length) : null);
  }

  async definirExterno(orgId: string, id: string, externoId: string): Promise<void> {
    await this.db.update(implementos).set({ externoId }).where(and(eq(implementos.orgId, orgId), eq(implementos.id, id)));
  }

  async apagar(orgId: string, id: string): Promise<void> {
    await this.db.delete(implementos).where(and(eq(implementos.orgId, orgId), eq(implementos.id, id)));
  }

  /** Grava a troca do dia (uma por máquina e dia: trocar duas vezes no mesmo dia fica a última). */
  async trocar(orgId: string, troca: TrocaDeImplemento): Promise<void> {
    const dados = { implementoId: troca.implementoId, operacao: troca.operacao, atualizadoEm: new Date() };
    await this.db
      .insert(implementosDasMaquinas)
      .values({ orgId, maquinaId: troca.maquinaId, desde: troca.desde, ...dados })
      .onConflictDoUpdate({ target: [implementosDasMaquinas.orgId, implementosDasMaquinas.maquinaId, implementosDasMaquinas.desde], set: dados });
    this.guardadas.delete(orgId);
  }

  /** O implemento mudou de operação: as trocas de HOJE em diante que apontam para ele acompanham (o passado fica). */
  async corrigirOperacao(orgId: string, implementoId: string, operacao: OperacaoDoImplemento, maquinaIds: string[], hoje: string): Promise<void> {
    for (const maquinaId of maquinaIds) await this.trocar(orgId, { maquinaId, desde: hoje, implementoId, operacao });
  }
}
