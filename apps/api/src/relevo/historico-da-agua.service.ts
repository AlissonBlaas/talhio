import { createHash } from 'node:crypto';

import { Inject, Injectable, Logger, type OnApplicationBootstrap, type OnApplicationShutdown } from '@nestjs/common';
import type { AguaDoTalhao, HistoricoDaAgua, Talhao } from '@talhio/shared';
import { CONFIG, type Config } from '../core/config.js';
import { AtividadeDeereRepository } from '../integracoes/deere/atividade-deere.repository.js';
import { TalhoesService } from '../talhoes/talhoes.service.js';
import { AguaService } from './agua.service.js';
import { HistoricoDaAguaRepository, type AguaGuardada } from './historico-da-agua.repository.js';
import type { Passagem } from './imagem-de-satelite.js';
import { RelevoPdfService } from './relevo-pdf.service.js';

const MIN = 60_000;
/** O satélite passa a cada dois ou três dias: seis horas bastam para a imagem nova entrar no mesmo dia. */
const INTERVALO_MS = 6 * 60 * MIN;
/** Depois das outras leituras da subida. */
const ATRASO_INICIAL_MS = 6 * MIN;
/** Até onde a primeira leitura volta: pega o preparo e o plantio da safra. */
const DIAS_DO_HISTORICO = 180;
/** Imagem que ainda pode ser publicada de novo, ou completada: "não deu para ver" só fica anotado depois disto. */
const DIAS_PARA_FIRMAR = 3;
/** Grava a cada tantos dias lidos: se o servidor reinicia no meio, continua dali. */
const DIAS_POR_GRAVACAO = 8;

const marcaDo = (t: Talhao) => createHash('sha1').update(JSON.stringify(t.contorno.coordinates)).digest('base64url').slice(0, 12);
const umaCasa = (n: number) => Math.round(n * 10) / 10;

/**
 * Guarda o que cada imagem de satélite viu da água em cada talhão, para dizer onde ela costuma aparecer. Na primeira vez
 * volta 180 dias, do mais novo ao mais velho, uma imagem por vez; depois só lê as novas. Nunca derruba a API.
 */
@Injectable()
export class HistoricoDaAguaService implements OnApplicationBootstrap, OnApplicationShutdown {
  private readonly log = new Logger('HistoricoDaAgua');
  private inicio?: NodeJS.Timeout;
  private relogio?: NodeJS.Timeout;
  private rodando = false;
  private parar = false;

  constructor(
    @Inject(CONFIG) private readonly config: Config,
    @Inject(AtividadeDeereRepository) private readonly fazendas: AtividadeDeereRepository,
    @Inject(TalhoesService) private readonly talhoes: TalhoesService,
    @Inject(RelevoPdfService) private readonly relevo: RelevoPdfService,
    @Inject(AguaService) private readonly agua: AguaService,
    @Inject(HistoricoDaAguaRepository) private readonly repositorio: HistoricoDaAguaRepository,
  ) {}

  onApplicationBootstrap(): void {
    if (this.config.deereProvedor !== 'deere') return;
    this.inicio = setTimeout(() => {
      void this.rodar();
      this.relogio = setInterval(() => void this.rodar(), INTERVALO_MS);
      this.relogio.unref();
    }, ATRASO_INICIAL_MS);
    this.inicio.unref();
  }

  onApplicationShutdown(): void {
    this.parar = true;
    clearTimeout(this.inicio);
    clearInterval(this.relogio);
  }

  /** Só o talhão com o desenho de agora: a leitura do desenho antigo não vale para ele. */
  async daFazenda(orgId: string): Promise<HistoricoDaAgua> {
    const [talhoes, guardadas] = await Promise.all([this.talhoes.listar(orgId), this.repositorio.daFazenda(orgId)]);
    const marcas = new Map(talhoes.map((t) => [t.id, marcaDo(t)]));
    return {
      talhoes: guardadas
        .filter((g) => marcas.get(g.talhaoId) === g.contorno)
        .map(({ talhaoId, leituras }) => ({ talhaoId, leituras: leituras.flatMap(({ d, v }): [string, number, number, number][] => (v ? [[d, ...v]] : [])).sort((a, b) => b[0].localeCompare(a[0])) })),
    };
  }

  async rodar(agora: Date = new Date()): Promise<void> {
    if (this.rodando) return;
    this.rodando = true;
    try {
      for (const orgId of await this.fazendas.fazendasProntas()) {
        try {
          await this.fazenda(orgId, agora);
        } catch (e) {
          this.log.warn(`Fazenda ${orgId}: ${e instanceof Error ? e.message : String(e)}`);
        }
      }
    } catch (e) {
      this.log.warn(e instanceof Error ? e.message : String(e));
    } finally {
      this.rodando = false;
    }
  }

  async fazenda(orgId: string, agora: Date = new Date()): Promise<void> {
    const inicio = Date.now();
    const { partes } = await this.relevo.areas(orgId);
    const guardadas = new Map((await this.repositorio.daFazenda(orgId)).map((g) => [g.talhaoId, g]));
    const firme = new Date(agora.getTime() - DIAS_PARA_FIRMAR * 86_400_000).toISOString().slice(0, 10);
    let lidos = 0;
    for (const { talhoes, moldura } of partes) {
      const atuais = talhoes.map((talhao): { talhao: Talhao; guardada: AguaGuardada } => {
        const contorno = marcaDo(talhao);
        const antes = guardadas.get(talhao.id);
        return { talhao, guardada: antes?.contorno === contorno ? { ...antes, leituras: [...antes.leituras] } : { talhaoId: talhao.id, contorno, leituras: [] } };
      });
      const porDia = new Map<string, Passagem[]>();
      for (const p of await this.agua.passagens(moldura.caixa, DIAS_DO_HISTORICO, agora)) porDia.set(p.dia, [...(porDia.get(p.dia) ?? []), p]);
      const mudaram = new Set<AguaGuardada>();
      const gravar = async () => {
        await this.repositorio.guardar(orgId, [...mudaram]);
        mudaram.clear();
      };
      let semGravar = 0;
      try {
        for (const [dia, passagens] of porDia) {
          if (this.parar) return;
          const faltam = atuais.filter(({ guardada }) => !guardada.leituras.some((l) => l.d === dia));
          if (faltam.length === 0) continue;
          const vistos = new Map<string, AguaDoTalhao>();
          for (const passagem of passagens) for (const [id, a] of await this.agua.lerPassagem(faltam.map((f) => f.talhao), moldura.caixa, passagem)) if (a && !vistos.has(id)) vistos.set(id, a);
          lidos++;
          for (const { talhao, guardada } of faltam) {
            const a = vistos.get(talhao.id);
            if (!a && dia > firme) continue;
            guardada.leituras.push({ d: dia, v: a ? [umaCasa(a.aguaPct), umaCasa(a.molhadoPct), umaCasa(a.fechadoPct)] : null });
            mudaram.add(guardada);
          }
          if (++semGravar % DIAS_POR_GRAVACAO === 0) await gravar();
        }
      } finally {
        await gravar();
      }
    }
    if (lidos > 0) this.log.log(`fazenda ${orgId}: ${lidos} dias de imagem lidos em ${Math.round((Date.now() - inicio) / 1000)} s`);
  }
}
