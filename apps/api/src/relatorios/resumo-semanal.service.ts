import { Inject, Injectable, Logger, Optional, type OnApplicationBootstrap, type OnApplicationShutdown } from '@nestjs/common';
import { AjustesRepository } from '../ajustes/ajustes.repository.js';
import { CONFIG, type Config } from '../core/config.js';
import { DemonstracaoService } from '../demonstracao/demonstracao.service.js';
import { WhatsappService } from '../whatsapp/whatsapp.service.js';
import { somarDias } from './periodos.js';
import { gerarPdfDoRelatorio, nomeDoArquivoPdf } from './relatorio-pdf.js';
import { RelatoriosEnvioService } from './relatorios-envio.service.js';
import { RelatoriosService } from './relatorios.service.js';
import { textoDoRelatorioParaWhatsapp } from './texto-whatsapp.js';

const INTERVALO_MS = 10 * 60 * 1000;
/** Segunda-feira, das 7h às 20h de Brasília. A janela larga cobre a API fora do ar de manhã; passou disso, a semana fica sem resumo. */
const HORA_INICIAL = 7;
const HORA_FINAL = 20;
const RODAPE = '_Resumo automático de toda segunda-feira. Para desligar: Configurações > Relatórios, no aplicativo._';

/** Dia (AAAA-MM-DD), hora e dia da semana em Brasília. */
export function agoraEmBrasilia(agora: Date): { dia: string; hora: number; segunda: boolean } {
  const partes = Object.fromEntries(
    new Intl.DateTimeFormat('en-US', { timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', hourCycle: 'h23', weekday: 'short' }).formatToParts(agora).map((p) => [p.type, p.value]),
  );
  return { dia: `${partes.year}-${partes.month}-${partes.day}`, hora: Number(partes.hour), segunda: partes.weekday === 'Mon' };
}

/**
 * Resumo da semana no grupo do WhatsApp, sem ninguém pedir: toda segunda de manhã vai o relatório da semana que
 * fechou no domingo (segunda a domingo), o mesmo PDF e o mesmo texto do botão "Enviar ao grupo".
 * Só para fazenda com grupo escolhido e com o ajuste ligado (é o padrão). Semana sem nenhuma hora de máquina não
 * manda nada: relatório vazio é ruído. Uma vez por semana por fazenda, mesmo que a API reinicie.
 */
@Injectable()
export class ResumoSemanalService implements OnApplicationBootstrap, OnApplicationShutdown {
  private readonly log = new Logger(ResumoSemanalService.name);
  private relogio?: NodeJS.Timeout;
  private rodando = false;

  constructor(
    @Inject(CONFIG) private readonly config: Config,
    @Inject(RelatoriosService) private readonly relatorios: RelatoriosService,
    @Inject(WhatsappService) private readonly whatsapp: WhatsappService,
    @Inject(AjustesRepository) private readonly ajustes: AjustesRepository,
    @Inject(DemonstracaoService) private readonly demonstracao: DemonstracaoService,
    @Optional() @Inject(RelatoriosEnvioService) private readonly envio?: RelatoriosEnvioService,
  ) {}

  onApplicationBootstrap(): void {
    // Só com a John Deere de verdade: com os dados de exemplo o resumo seria inventado.
    if (this.config.deereProvedor !== 'deere') return;
    this.relogio = setInterval(() => void this.rodar(), INTERVALO_MS);
    this.relogio.unref();
  }

  onApplicationShutdown(): void {
    if (this.relogio) clearInterval(this.relogio);
  }

  /** Devolve as fazendas que receberam o resumo nesta rodada. */
  async rodar(agora: Date = new Date()): Promise<string[]> {
    const { dia, hora, segunda } = agoraEmBrasilia(agora);
    if (!segunda || hora < HORA_INICIAL || hora >= HORA_FINAL || this.rodando) return [];
    this.rodando = true;
    const enviados: string[] = [];
    try {
      for (const orgId of await this.whatsapp.fazendasComGrupo()) {
        try {
          if (await this.enviar(orgId, dia, agora)) enviados.push(orgId);
        } catch (e) {
          // Fica sem marcar: a próxima rodada (10 min) tenta de novo, até o fim da janela.
          this.log.warn(`Resumo semanal da fazenda ${orgId} não saiu: ${e instanceof Error ? e.message : String(e)}`);
        }
      }
    } finally {
      this.rodando = false;
    }
    return enviados;
  }

  private async enviar(orgId: string, segunda: string, agora: Date): Promise<boolean> {
    if (this.demonstracao.ehDemo(orgId)) return false;
    if (!(await this.ajustes.ler(orgId)).resumoSemanal) return false;
    if ((await this.ajustes.resumoSemanalEm(orgId)) === segunda) return false;
    // Sem grupo escolhido (ou WhatsApp caído) não é erro: só não tem para onde mandar agora.
    if (!(await this.whatsapp.estado(orgId)).grupo) return false;

    const relatorio = await this.relatorios.montar(orgId, 'semana', somarDias(segunda, -1), agora);
    if (relatorio.indicadores.horas.valor <= 0) {
      await this.ajustes.marcarResumoSemanal(orgId, segunda);
      return false;
    }
    const arquivo = await gerarPdfDoRelatorio(relatorio);
    await this.whatsapp.notificarGrupo(orgId, `${textoDoRelatorioParaWhatsapp(relatorio)}\n\n${RODAPE}`, { arquivo, nome: nomeDoArquivoPdf(relatorio), tipo: 'application/pdf' });
    await this.ajustes.marcarResumoSemanal(orgId, segunda);
    await this.envio?.enviarInsumos(orgId, relatorio);
    this.log.log(`Resumo semanal enviado: fazenda ${orgId}, semana até ${somarDias(segunda, -1)}`);
    return true;
  }
}
