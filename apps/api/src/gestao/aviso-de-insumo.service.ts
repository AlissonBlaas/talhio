import { Inject, Injectable, Logger, type OnApplicationBootstrap, type OnApplicationShutdown } from '@nestjs/common';
import { emFalta, type InsumoDoEstoque } from '@talhio/shared';
import { AjustesRepository } from '../ajustes/ajustes.repository.js';
import { CONFIG, type Config } from '../core/config.js';
import { DemonstracaoService } from '../demonstracao/demonstracao.service.js';
import { NotificacoesRepository } from '../notificacoes/notificacoes.repository.js';
import { NotificacoesService } from '../notificacoes/notificacoes.service.js';
import { WhatsappService } from '../whatsapp/whatsapp.service.js';
import { avisoDoInsumo, textoDoAvisoDeInsumo } from './aviso-de-insumo.js';
import { GestaoRepository } from './gestao.repository.js';
import { GestaoService } from './gestao.service.js';

const MIN = 60_000;
const INTERVALO_MS = 15 * MIN;
/** Saiu da falta e voltou: o mesmo insumo não avisa de novo antes disto (dose do plano mexida, compra corrigida...). */
export const INTERVALO_ENTRE_AVISOS_MS = 24 * 60 * MIN;
/** Só avisa de dia, em Brasília: falta que aparece de madrugada avisa às 7h. */
export const HORA_INICIAL = 7;
export const HORA_FINAL = 20;

const horaEmBrasilia = (agora: Date) => Number(new Intl.DateTimeFormat('en-US', { timeZone: 'America/Sao_Paulo', hour: '2-digit', hourCycle: 'h23' }).format(agora));

/**
 * Avisa quando um insumo vai faltar: saldo abaixo do que os planos ainda vão usar, ou abaixo do mínimo cadastrado. Só
 * insumo com compra lançada (sem compra o Talhio não sabe quanto tem). Cada falta vira UMA notificação (aba e push, pela
 * chave `insumo:<id>`, com o tipo `combustivel-baixo` porque o app antigo recusa tipo novo) e, com o ajuste ligado, uma
 * mensagem no grupo do WhatsApp com todos os que entraram em falta na rodada. A notificação se fecha sozinha quando o
 * saldo volta a cobrir (compra lançada, plano mudado). Nunca derruba a API.
 */
@Injectable()
export class AvisoDeInsumoService implements OnApplicationBootstrap, OnApplicationShutdown {
  private readonly log = new Logger('AvisoDeInsumo');
  private relogio?: NodeJS.Timeout;
  private rodando = false;

  constructor(
    @Inject(CONFIG) private readonly config: Config,
    @Inject(GestaoService) private readonly gestao: GestaoService,
    @Inject(GestaoRepository) private readonly repositorio: GestaoRepository,
    @Inject(NotificacoesRepository) private readonly notificacoes: NotificacoesRepository,
    @Inject(NotificacoesService) private readonly servico: NotificacoesService,
    @Inject(WhatsappService) private readonly whatsapp: WhatsappService,
    @Inject(AjustesRepository) private readonly ajustes: AjustesRepository,
    @Inject(DemonstracaoService) private readonly demonstracao: DemonstracaoService,
  ) {}

  onApplicationBootstrap(): void {
    // Mesma chave dos outros alertas: só em produção (John Deere de verdade) e com os alertas ligados.
    if (this.config.deereProvedor !== 'deere' || !this.config.pushAlertas) return;
    this.relogio = setInterval(() => void this.rodar(), INTERVALO_MS);
    this.relogio.unref();
  }

  onApplicationShutdown(): void {
    if (this.relogio) clearInterval(this.relogio);
  }

  async rodar(agora: Date = new Date()): Promise<void> {
    const hora = horaEmBrasilia(agora);
    if (hora < HORA_INICIAL || hora >= HORA_FINAL || this.rodando) return;
    this.rodando = true;
    try {
      for (const orgId of await this.repositorio.fazendasComCompras()) {
        if (this.demonstracao.ehDemo(orgId)) continue;
        try {
          await this.verificar(orgId, agora);
        } catch (e) {
          this.log.warn(`Fazenda ${orgId}: ${e instanceof Error ? e.message : String(e)}`);
        }
      }
    } finally {
      this.rodando = false;
    }
  }

  /** Abre o aviso dos insumos que entraram em falta, fecha o dos que saíram e manda os novos ao grupo. Devolve os novos. */
  async verificar(orgId: string, agora: Date): Promise<InsumoDoEstoque[]> {
    const estoque = await this.gestao.estoque(orgId, agora.getTime());
    const faltando = new Map(estoque.filter(emFalta).map((i) => [`insumo:${i.id}`, i]));
    const abertas = (await this.notificacoes.abertas(orgId, 'combustivel-baixo')).filter((a) => a.chave.startsWith('insumo:'));
    const jaAbertas = new Set<string>();
    for (const a of abertas) {
      // Saiu da falta, ou o insumo foi apagado: o aviso se fecha.
      if (faltando.has(a.chave)) jaAbertas.add(a.chave);
      else await this.notificacoes.resolver(orgId, a.id, agora);
    }

    const novos: InsumoDoEstoque[] = [];
    for (const [chave, insumo] of faltando) {
      if (jaAbertas.has(chave)) continue;
      const ultima = await this.notificacoes.ultimaDaChave(orgId, chave);
      if (ultima && agora.getTime() - ultima.criadaEm.getTime() < INTERVALO_ENTRE_AVISOS_MS) continue;
      const aviso = avisoDoInsumo(insumo);
      const criada = await this.servico.emitir(orgId, { id: `${chave}:${agora.getTime()}`, chave, tipo: 'combustivel-baixo', maquinaId: null, maquinaNome: null, destino: 'estoque', textoOriginal: '', criadaEm: agora, ...aviso });
      if (criada) novos.push(insumo);
    }
    if (novos.length) await this.avisarGrupo(orgId, novos);
    return novos;
  }

  private async avisarGrupo(orgId: string, novos: InsumoDoEstoque[]): Promise<void> {
    const texto = textoDoAvisoDeInsumo(novos);
    if (!texto || !(await this.ajustes.ler(orgId)).avisoDeInsumoNoGrupo) return;
    try {
      // Sem grupo escolhido (ou WhatsApp desconectado) não é erro: a notificação já foi para a aba e o push.
      if (!(await this.whatsapp.estado(orgId)).grupo) return;
      await this.whatsapp.notificarGrupo(orgId, texto);
      this.log.log(`Insumo acabando avisado no grupo: fazenda ${orgId}, ${novos.map((i) => i.nome).join(', ')}`);
    } catch (e) {
      this.log.warn(`Aviso de insumo no grupo da fazenda ${orgId} não saiu: ${e instanceof Error ? e.message : String(e)}`);
    }
  }
}
