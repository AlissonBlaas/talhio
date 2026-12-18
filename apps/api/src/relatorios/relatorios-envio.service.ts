import { Inject, Injectable, Logger, Optional } from '@nestjs/common';
import type { EnvioAoGrupo, Periodo, Relatorio } from '@talhio/shared';
import { GestaoService } from '../gestao/gestao.service.js';
import { WhatsappService } from '../whatsapp/whatsapp.service.js';
import { gerarPdfDoRelatorio, nomeDoArquivoPdf } from './relatorio-pdf.js';
import { RelatoriosService } from './relatorios.service.js';
import { textoDoRelatorioParaWhatsapp } from './texto-whatsapp.js';

/**
 * Manda o relatório ao grupo do WhatsApp da fazenda: o PDF, com o resumo em texto como legenda, e logo depois o
 * estoque de insumos (18/12, pedido do Alisson), só dos que têm compra lançada.
 */
@Injectable()
export class RelatoriosEnvioService {
  private readonly log = new Logger('Relatorios');

  constructor(
    @Inject(RelatoriosService) private readonly relatorios: RelatoriosService,
    @Inject(WhatsappService) private readonly whatsapp: WhatsappService,
    @Optional() @Inject(GestaoService) private readonly gestao?: GestaoService,
  ) {}

  async enviarAoGrupo(orgId: string, periodo: Periodo, data?: string, maquinaIds?: string[], de?: string): Promise<EnvioAoGrupo> {
    // Confere antes de montar o PDF: sem WhatsApp ou sem grupo, responde logo com o motivo.
    await this.whatsapp.exigirGrupo(orgId);
    const relatorio = await this.relatorios.montar(orgId, periodo, data, undefined, maquinaIds, de);
    const arquivo = await gerarPdfDoRelatorio(relatorio);
    const enviado = await this.whatsapp.notificarGrupo(orgId, textoDoRelatorioParaWhatsapp(relatorio), { arquivo, nome: nomeDoArquivoPdf(relatorio), tipo: 'application/pdf' });
    await this.enviarInsumos(orgId, relatorio);
    return enviado;
  }

  /**
   * O estoque de insumos, numa mensagem à parte, depois do relatório. Relatório só de algumas máquinas não leva (o
   * estoque é da fazenda inteira). Falha aqui fica no log e não desfaz o envio do relatório, que já saiu.
   */
  async enviarInsumos(orgId: string, relatorio: Relatorio): Promise<void> {
    if (!this.gestao || relatorio.soMaquinas) return;
    try {
      const texto = await this.gestao.textoParaWhatsapp(orgId, relatorio.inicio, relatorio.fim);
      if (texto) await this.whatsapp.notificarGrupo(orgId, texto);
    } catch (e) {
      this.log.warn(`insumos não foram junto do relatório (fazenda ${orgId}): ${e instanceof Error ? e.message : String(e)}`);
    }
  }
}
