import { Inject, Injectable, Logger } from '@nestjs/common';
import type { ProvedorMaquinas } from '@talhio/deere';
import { diaLocal } from '../../shared/dia.js';
import { PROVEDOR_MAQUINAS } from './deere.tokens.js';
import { ManejosDaDeereRepository } from './manejos-da-deere.repository.js';

/** 1º de julho da safra em que `hoje` cai (a safra vai de julho a junho, como na gestão). */
export const inicioDaSafra = (hoje: string) => {
  const ano = Number(hoje.slice(0, 4));
  return `${Number(hoje.slice(5, 7)) >= 7 ? ano : ano - 1}-07-01`;
};

/**
 * Traz para o caderno de campo o que a fazenda documenta no Operations Center: plantio, aplicação, colheita e preparo
 * de cada talhão, com produto, variedade, dose real e produtividade. Roda junto com a leitura da área das operações
 * (`AreaOperacoesService`, a cada 6 h), aproveitando as listas de operações que ela acabou de ler: o que custa a mais é
 * UMA medição por operação nova ou mudada. Fazenda que não documenta nada lá não gasta chamada nenhuma além das listas,
 * que já eram lidas.
 */
@Injectable()
export class ManejosDaDeereService {
  private readonly log = new Logger('ManejosDaDeere');
  private readonly rodando = new Set<string>();

  constructor(
    @Inject(PROVEDOR_MAQUINAS) private readonly provedor: ProvedorMaquinas,
    @Inject(ManejosDaDeereRepository) private readonly repo: ManejosDaDeereRepository,
  ) {}

  /** Lê e guarda os manejos da safra atual de uma fazenda. Nunca lança: erro vira uma linha de log. */
  async fazenda(orgId: string, agora: Date = new Date()): Promise<void> {
    if (!this.provedor.manejosDasOperacoes || this.rodando.has(orgId)) return;
    this.rodando.add(orgId);
    try {
      const desde = inicioDaSafra(diaLocal(agora));
      const lidos = await this.repo.lidos(orgId, desde);
      const r = await this.provedor.manejosDasOperacoes(orgId, desde, lidos);
      const { gravados, apagados } = await this.repo.gravar(orgId, desde, r.manejos, r.existentes);
      if (r.existentes.length || apagados) {
        this.log.log(
          `Fazenda ${orgId}: ${r.existentes.length} operação(ões) de campo na safra, ${r.medicoesLidas} medição(ões) lida(s), ${gravados} manejo(s) gravado(s), ${apagados} apagado(s), ${r.falhas} falha(s)${r.faltam ? `, ${r.faltam} para a próxima rodada` : ''}`,
        );
      }
    } catch (e) {
      this.log.warn(`Fazenda ${orgId}: ${e instanceof Error ? e.message : String(e)}`);
    } finally {
      this.rodando.delete(orgId);
    }
  }
}
