import { Inject, Injectable } from '@nestjs/common';
import { and, asc, desc, eq, gt, gte, inArray, lte, notExists } from 'drizzle-orm';
import type { ArmazemDeUso, CoberturaGuardada, MarcaDoRefeito, UsoDoDiaGuardado } from '@talhio/deere';
import type { Banco } from '../../banco/banco.js';
import { BANCO } from '../../banco/banco.module.js';
import { caminhoDiario, coberturaDiaria, diasRefeitos, usoDiario } from '../../banco/schema.js';

/** Quantos dias para trás a busca do passado relê na John Deere (o mesmo `diasAtras` de `recuperarPassado`). */
const DIAS_QUE_DA_PARA_REFAZER = 45;

/** Fechamento diário de cada máquina (lido do caminho dela). Toda consulta filtra por orgId. */
@Injectable()
export class UsoDiarioRepository implements ArmazemDeUso {
  constructor(@Inject(BANCO) private readonly db: Banco) {}

  /**
   * Uma consulta por fazenda traz os últimos 120 dias e fica 15 s na memória: o relatório de um mês faz centenas
   * de leituras e todas saem daqui. Gravar joga o que estava guardado fora.
   */
  private readonly recentes = new Map<string, { ate: number; dados: Promise<Map<string, UsoDoDiaGuardado>> }>();

  private recentesDe(orgId: string): Promise<Map<string, UsoDoDiaGuardado>> {
    const guardado = this.recentes.get(orgId);
    if (guardado && guardado.ate > Date.now()) return guardado.dados;
    // As leituras vencidas das outras fazendas saem (cada uma são 120 dias de fechamentos na memória).
    for (const [outra, g] of this.recentes) if (g.ate <= Date.now()) this.recentes.delete(outra);
    const corte = new Date(Date.now() - 120 * 86_400_000).toISOString().slice(0, 10);
    const dados = this.db
      .select()
      .from(usoDiario)
      .where(and(eq(usoDiario.orgId, orgId), gte(usoDiario.dia, corte)))
      .then(
        (linhas) =>
          new Map(
            linhas.map((l) => [
              `${l.maquinaId}|${l.dia}`,
              { trabalhandoH: l.trabalhandoH, ociosoH: l.ociosoH, transporteH: l.transporteH, areaHa: l.areaHa, areaForaHa: l.areaForaHa, paradas: l.paradas, porTalhao: l.porTalhao, pontos: l.pontos, combustivelL: l.combustivelL, porTurno: l.porTurno },
            ]),
          ),
      )
      .catch((e) => {
        this.recentes.delete(orgId);
        throw e;
      });
    this.recentes.set(orgId, { ate: Date.now() + 15_000, dados });
    return dados;
  }

  async buscar(orgId: string, maquinaId: string, dia: string): Promise<UsoDoDiaGuardado | null> {
    return (await this.recentesDe(orgId)).get(`${maquinaId}|${dia}`) ?? null;
  }

  async fechados(orgId: string): Promise<Set<string>> {
    return new Set((await this.recentesDe(orgId)).keys());
  }

  /** Dias com caminho fechados antes de existirem turnos e cobertura: a busca do passado os completa. */
  async incompletos(orgId: string, agora = Date.now()): Promise<Set<string>> {
    // Também os dias com caminho que ainda não têm a LINHA guardada (`caminho_diario`), dentro do que a John Deere
    // ainda devolve: fechados antes de o Talhio guardar o caminho. Cada um é relido uma vez (a releitura sempre grava
    // a linha, mesmo vazia).
    const desde = new Date(agora - 3 * 3_600_000 - DIAS_QUE_DA_PARA_REFAZER * 86_400_000).toISOString().slice(0, 10);
    const comLinha = new Set(
      (await this.db.select({ maquinaId: caminhoDiario.maquinaId, dia: caminhoDiario.dia }).from(caminhoDiario).where(and(eq(caminhoDiario.orgId, orgId), gte(caminhoDiario.dia, desde)))).map((l) => `${l.maquinaId}|${l.dia}`),
    );
    return new Set(
      [...(await this.recentesDe(orgId))]
        .filter(([chave, uso]) => uso.pontos > 0 && (uso.porTurno == null || ((chave.split('|')[1] ?? '') >= desde && !comLinha.has(chave))))
        .map(([chave]) => chave),
    );
  }

  async guardar(orgId: string, maquinaId: string, dia: string, { cobertura, caminho, ...uso }: UsoDoDiaGuardado): Promise<void> {
    await this.db.transaction(async (tx) => {
      await tx
        .insert(usoDiario)
        .values({ orgId, maquinaId, dia, ...uso, porTurno: uso.porTurno ?? null })
        .onConflictDoUpdate({ target: [usoDiario.orgId, usoDiario.maquinaId, usoDiario.dia], set: { ...uso, porTurno: uso.porTurno ?? null, fechadoEm: new Date() } });
      // A cobertura do dia é trocada inteira: o que valia antes (outros talhões, outra largura) sai. Sem cobertura no
      // pedido (dia que a John Deere não devolve mais inteiro), a que estava guardada fica.
      if (cobertura !== undefined) {
        await tx.delete(coberturaDiaria).where(and(eq(coberturaDiaria.orgId, orgId), eq(coberturaDiaria.maquinaId, maquinaId), eq(coberturaDiaria.dia, dia)));
        if (cobertura?.length) await tx.insert(coberturaDiaria).values(cobertura.map((c) => ({ orgId, maquinaId, dia, ...c })));
      }
      if (caminho !== undefined) {
        const pontos = caminho.reduce((n, t) => n + t.length / 4, 0);
        // Releitura que veio menor do que a guardada (a John Deere já cortou parte do dia) não troca a linha boa.
        const [guardada] = await tx.select({ pontos: caminhoDiario.pontos }).from(caminhoDiario).where(and(eq(caminhoDiario.orgId, orgId), eq(caminhoDiario.maquinaId, maquinaId), eq(caminhoDiario.dia, dia)));
        if (!guardada) await tx.insert(caminhoDiario).values({ orgId, maquinaId, dia, trechos: caminho, pontos });
        else if (pontos >= guardada.pontos) await tx.update(caminhoDiario).set({ trechos: caminho, pontos }).where(and(eq(caminhoDiario.orgId, orgId), eq(caminhoDiario.maquinaId, maquinaId), eq(caminhoDiario.dia, dia)));
      }
    });
    this.recentes.delete(orgId);
  }

  /** O chão coberto por talhão, máquina e dia, entre dois dias (inclusive), do mais antigo ao mais novo. */
  async coberturas(orgId: string, de: string, ate: string, talhaoIds?: string[]): Promise<CoberturaGuardada[]> {
    // Com `talhaoIds`, só os mapas desses talhões saem do banco (cada linha é um mapa grande: o mapa do app pede um talhão por vez).
    if (talhaoIds && talhaoIds.length === 0) return [];
    const linhas = await this.db
      .select()
      .from(coberturaDiaria)
      .where(and(eq(coberturaDiaria.orgId, orgId), gte(coberturaDiaria.dia, de), lte(coberturaDiaria.dia, ate), ...(talhaoIds ? [inArray(coberturaDiaria.talhaoId, talhaoIds)] : [])))
      .orderBy(asc(coberturaDiaria.dia));
    return linhas.map(({ orgId: _org, ...c }) => c);
  }

  /** A linha guardada de uma máquina entre dois dias (inclusive), do mais antigo ao mais novo. */
  async caminhos(orgId: string, maquinaId: string, de: string, ate: string): Promise<{ dia: string; trechos: number[][] }[]> {
    return this.db
      .select({ dia: caminhoDiario.dia, trechos: caminhoDiario.trechos })
      .from(caminhoDiario)
      .where(and(eq(caminhoDiario.orgId, orgId), eq(caminhoDiario.maquinaId, maquinaId), gte(caminhoDiario.dia, de), lte(caminhoDiario.dia, ate), gt(caminhoDiario.pontos, 0)))
      .orderBy(asc(caminhoDiario.dia));
  }

  /** Todos os dias com linha guardada, de qualquer idade. */
  async diasComCaminho(orgId: string): Promise<{ maquinaId: string; dia: string }[]> {
    return this.db.select({ maquinaId: caminhoDiario.maquinaId, dia: caminhoDiario.dia }).from(caminhoDiario).where(and(eq(caminhoDiario.orgId, orgId), gt(caminhoDiario.pontos, 0))).orderBy(desc(caminhoDiario.dia));
  }

  /** Com que talhões e larguras os dias passados da fazenda foram refeitos pela última vez. Nulo = nunca. */
  async marcaDoRefeito(orgId: string): Promise<MarcaDoRefeito | null> {
    const [linha] = await this.db.select({ marca: diasRefeitos.marca }).from(diasRefeitos).where(eq(diasRefeitos.orgId, orgId));
    return linha?.marca ?? null;
  }

  async guardarMarcaDoRefeito(orgId: string, marca: MarcaDoRefeito): Promise<void> {
    await this.db
      .insert(diasRefeitos)
      .values({ orgId, marca })
      .onConflictDoUpdate({ target: diasRefeitos.orgId, set: { marca, refeitoEm: new Date() } });
  }

  /**
   * Os talhões ou a largura de um implemento mudaram: os fechamentos dos últimos 45 dias SEM caminho guardado ficam marcados para a busca
   * do passado reler (é o mesmo sinal de `incompletos`: `por_turno` nulo). NADA é apagado: cada dia continua valendo
   * como estava até a releitura dele chegar, e se a John Deere não devolver mais o caminho, o antigo fica.
   */
  async refazer(orgId: string, agora = Date.now()): Promise<void> {
    this.recentes.delete(orgId);
    const desde = new Date(agora - 3 * 3_600_000 - DIAS_QUE_DA_PARA_REFAZER * 86_400_000).toISOString().slice(0, 10);
    // Dia que tem o caminho guardado não precisa da John Deere: o provedor refaz as contas dele na hora, com a linha
    // guardada (`refazerPeloCaminho`). Só os que não têm é que ficam marcados para reler.
    const comLinha = this.db
      .select({ dia: caminhoDiario.dia })
      .from(caminhoDiario)
      .where(and(eq(caminhoDiario.orgId, usoDiario.orgId), eq(caminhoDiario.maquinaId, usoDiario.maquinaId), eq(caminhoDiario.dia, usoDiario.dia), gt(caminhoDiario.pontos, 0)));
    await this.db.update(usoDiario).set({ porTurno: null }).where(and(eq(usoDiario.orgId, orgId), gte(usoDiario.dia, desde), gt(usoDiario.pontos, 0), notExists(comLinha)));
  }

  async limpar(orgId: string, agora = Date.now()): Promise<void> {
    this.recentes.delete(orgId);
    // Só sai o que a busca do passado consegue REFAZER: a John Deere devolve o caminho de uns 45 dias. Fechamento mais
    // antigo que isso, apagado, não volta nunca mais (o talhão ficaria sem o que foi feito nele): esse fica como está.
    const desde = new Date(agora - 3 * 3_600_000 - DIAS_QUE_DA_PARA_REFAZER * 86_400_000).toISOString().slice(0, 10);
    await this.db.delete(usoDiario).where(and(eq(usoDiario.orgId, orgId), gte(usoDiario.dia, desde)));
    await this.db.delete(coberturaDiaria).where(and(eq(coberturaDiaria.orgId, orgId), gte(coberturaDiaria.dia, desde)));
  }
}
