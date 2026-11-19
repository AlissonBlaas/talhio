import { randomUUID } from 'node:crypto';
import { Inject, Injectable } from '@nestjs/common';
import type { Turno } from '@talhio/shared';
import { and, eq, gte, inArray, lt, lte, ne } from 'drizzle-orm';
import { BANCO } from '../banco/banco.module.js';
import type { Banco } from '../banco/banco.js';
import { escalas, escalasSemOperador } from '../banco/schema.js';

/** A última escala de uma máquina antes de um dia, com o dia em que foi gravada. */
export type EscalaDeCostume = EscalaGravada & { dia: string };
export type EscalaGravada = { maquinaId: string; operador: string; tarefa: string | null; talhaoId: string | null; turno: Turno; enviadaEm: Date | null };
export type DadosDaEscala = Pick<EscalaGravada, 'operador' | 'tarefa' | 'talhaoId' | 'turno'>;

/** Escala gravada. Sempre filtrada pela organização. */
@Injectable()
export class EscalaRepository {
  constructor(@Inject(BANCO) private readonly db: Banco) {}

  doDia(orgId: string, dia: string): Promise<EscalaGravada[]> {
    return this.db
      .select({ maquinaId: escalas.maquinaId, operador: escalas.operador, tarefa: escalas.tarefa, talhaoId: escalas.talhaoId, turno: escalas.turno, enviadaEm: escalas.enviadaEm })
      .from(escalas)
      .where(and(eq(escalas.orgId, orgId), eq(escalas.dia, dia)));
  }

  /** Quem estava escalado em cada máquina, dia a dia, entre dois dias (AAAA-MM-DD, incluídos). */
  async noPeriodo(orgId: string, de: string, ate: string): Promise<{ dia: string; maquinaId: string; operador: string; turno: Turno }[]> {
    return this.db
      .select({ dia: escalas.dia, maquinaId: escalas.maquinaId, operador: escalas.operador, turno: escalas.turno })
      .from(escalas)
      .where(and(eq(escalas.orgId, orgId), gte(escalas.dia, de), lte(escalas.dia, ate)));
  }

  /**
   * A última escala gravada de cada máquina ANTES de `dia`, olhando até `desde`: os turnos do dia mais recente em que
   * ela foi escalada. É de onde sai a sugestão do dia (fim de semana e dia parado no meio não apagam o costume).
   */
  async ultimaAntes(orgId: string, dia: string, desde: string): Promise<EscalaDeCostume[]> {
    const linhas = await this.db
      .select({ dia: escalas.dia, maquinaId: escalas.maquinaId, operador: escalas.operador, tarefa: escalas.tarefa, talhaoId: escalas.talhaoId, turno: escalas.turno, enviadaEm: escalas.enviadaEm })
      .from(escalas)
      .where(and(eq(escalas.orgId, orgId), lt(escalas.dia, dia), gte(escalas.dia, desde)));
    const ultimoDia = new Map<string, string>();
    for (const l of linhas) if (l.dia > (ultimoDia.get(l.maquinaId) ?? '')) ultimoDia.set(l.maquinaId, l.dia);
    return linhas.filter((l) => l.dia === ultimoDia.get(l.maquinaId));
  }

  /**
   * Grava ou troca a escala da máquina naquele turno do dia. Mudou, deixa de constar como enviada.
   * "Dia todo" e turno separado não convivem na mesma máquina: gravar um tira o outro. `substitui` é o turno que a
   * linha tinha antes de ser editada (some, se for diferente do novo).
   */
  async definir(orgId: string, dia: string, maquinaId: string, dados: DadosDaEscala, substitui?: Turno): Promise<void> {
    const daMaquina = and(eq(escalas.orgId, orgId), eq(escalas.dia, dia), eq(escalas.maquinaId, maquinaId));
    await this.db.transaction(async (tx) => {
      if (substitui && substitui !== dados.turno) await tx.delete(escalas).where(and(daMaquina, eq(escalas.turno, substitui)));
      await tx.delete(escalas).where(and(daMaquina, dados.turno === 'dia-todo' ? ne(escalas.turno, 'dia-todo') : eq(escalas.turno, 'dia-todo')));
      await tx
        .insert(escalas)
        .values({ id: randomUUID(), orgId, dia, maquinaId, ...dados })
        .onConflictDoUpdate({ target: [escalas.orgId, escalas.dia, escalas.maquinaId, escalas.turno], set: { ...dados, enviadaEm: null } });
      // Voltou a ter operador: deixa de constar como "sem operador de propósito".
      await tx.delete(escalasSemOperador).where(and(eq(escalasSemOperador.orgId, orgId), eq(escalasSemOperador.dia, dia), eq(escalasSemOperador.maquinaId, maquinaId)));
    });
  }

  /**
   * Tira a linha de um turno ou, sem `turno`, todas as linhas da máquina no dia. Se a máquina fica sem nenhum turno
   * gravado no dia, isso é anotado: ela está sem operador DE PROPÓSITO e a sugestão não volta (ver `semOperador`).
   */
  async tirar(orgId: string, dia: string, maquinaId: string, turno?: Turno): Promise<void> {
    const daMaquina = and(eq(escalas.orgId, orgId), eq(escalas.dia, dia), eq(escalas.maquinaId, maquinaId));
    await this.db.transaction(async (tx) => {
      await tx.delete(escalas).where(turno ? and(daMaquina, eq(escalas.turno, turno)) : daMaquina);
      const sobrou = await tx.select({ id: escalas.id }).from(escalas).where(daMaquina).limit(1);
      if (sobrou.length === 0) await tx.insert(escalasSemOperador).values({ orgId, dia, maquinaId }).onConflictDoNothing();
    });
  }

  /** O dia mais recente, entre `desde` e `ate` (incluídos), em que cada máquina foi deixada sem operador de propósito. */
  async semOperador(orgId: string, desde: string, ate: string): Promise<Map<string, string>> {
    const linhas = await this.db
      .select({ dia: escalasSemOperador.dia, maquinaId: escalasSemOperador.maquinaId })
      .from(escalasSemOperador)
      .where(and(eq(escalasSemOperador.orgId, orgId), gte(escalasSemOperador.dia, desde), lte(escalasSemOperador.dia, ate)));
    const ultimo = new Map<string, string>();
    for (const l of linhas) if (l.dia > (ultimo.get(l.maquinaId) ?? '')) ultimo.set(l.maquinaId, l.dia);
    return ultimo;
  }

  /** Marca como enviada a escala do dia inteiro, ou só a das máquinas indicadas. */
  async marcarEnviada(orgId: string, dia: string, quando: Date, maquinaIds?: string[]): Promise<void> {
    const doDia = and(eq(escalas.orgId, orgId), eq(escalas.dia, dia));
    await this.db.update(escalas).set({ enviadaEm: quando }).where(maquinaIds ? and(doDia, inArray(escalas.maquinaId, maquinaIds)) : doDia);
  }
}
