import { Inject, Injectable, Logger, NotFoundException, ServiceUnavailableException } from '@nestjs/common';
import { fecharPontosDaAgua, PONTO_DA_AGUA, type Agua, type Talhao } from '@talhio/shared';

import { TalhoesService } from '../talhoes/talhoes.service.js';
import { AguaService } from './agua.service.js';
import { FOTO_DE_FUNDO, type FotoDeFundo } from './foto-de-fundo.js';
import { gerarPdfDoRelevo, molduraDoMapa, type Moldura, type ParteDaFazenda } from './relevo-pdf.js';
import { regioesDosTalhoes, RelevoService } from './relevo.service.js';

/** Área distante das outras ganha as páginas dela; acima disto o arquivo ficaria grande demais. */
const PARTES_MAXIMAS = 3;

/** Junta o que o PDF do relevo e da água mostra: altitude, foto de fundo e a última imagem do dia que dá para ver. */
@Injectable()
export class RelevoPdfService {
  private readonly log = new Logger('RelevoPdf');

  constructor(
    @Inject(TalhoesService) private readonly talhoes: TalhoesService,
    @Inject(RelevoService) private readonly relevo: RelevoService,
    @Inject(AguaService) private readonly imagens: AguaService,
    @Inject(FOTO_DE_FUNDO) private readonly fundo: FotoDeFundo,
  ) {}

  async gerar(orgId: string, agora: Date = new Date()): Promise<Buffer> {
    const inicio = Date.now();
    const { relevo, partes: areas, quantos } = await this.areas(orgId);
    if (quantos === 0) throw new NotFoundException({ codigo: 'SEM_TALHOES', mensagem: 'Desenhe ou importe um talhão para gerar o PDF do relevo.' });
    const partes = await Promise.all(
      areas.map(async ({ talhoes, moldura }): Promise<ParteDaFazenda> => {
        const [foto, agua] = await Promise.all([
          this.fundo.ler(moldura.caixa, moldura.pixelsPorGrau).catch((erro: unknown) => {
            this.log.warn(`foto de fundo: ${erro instanceof Error ? erro.message : String(erro)}`);
            throw new ServiceUnavailableException({ codigo: 'FOTO_INDISPONIVEL', mensagem: 'A foto de satélite não respondeu agora. Tente de novo em instantes.' });
          }),
          // Sem a imagem do dia, o PDF do relevo sai do mesmo jeito e diz que a água não foi lida.
          this.lerAgua(talhoes, moldura, agora),
        ]);
        return { talhoes, moldura, foto, agua };
      }),
    );
    const arquivo = await gerarPdfDoRelevo(relevo, partes, agora);
    this.log.log(`${quantos} talhões em ${Date.now() - inicio} ms, ${Math.round(arquivo.length / 1024)} kB`);
    return arquivo;
  }

  /** A água dos talhões para o mapa: a mesma leitura do PDF, para os dois mostrarem o mesmo dia e os mesmos números. */
  async agua(orgId: string, agora: Date = new Date()): Promise<Agua> {
    const { partes } = await this.areas(orgId);
    const lidas = await Promise.all(partes.map(({ talhoes, moldura }) => this.lerAgua(talhoes, moldura, agora)));
    if (lidas.length > 0 && lidas.every((a) => a === 'indisponivel')) throw new ServiceUnavailableException({ codigo: 'AGUA_INDISPONIVEL', mensagem: 'A imagem de satélite da água não respondeu agora. Tente de novo em instantes.' });
    const comImagem = lidas.flatMap((a) => (a && a !== 'indisponivel' ? [a] : []));
    return {
      regioes: comImagem.map(({ dia, vistoPct, quadro, pontos, dentro }) => ({ dia, vistoPct, ...quadro, trechos: fecharPontosDaAgua(pontos.map((v, i) => (dentro[i] ? v : PONTO_DA_AGUA.FORA))) })),
      talhoes: comImagem.flatMap((a) => [...a.porTalhao].map(([talhaoId, agua]) => ({ talhaoId, agua }))),
    };
  }

  private lerAgua(talhoes: Talhao[], moldura: Moldura, agora: Date) {
    return this.imagens.daRegiao(talhoes, moldura.caixa, agora).catch((erro: unknown) => {
      this.log.warn(`água: ${erro instanceof Error ? erro.message : String(erro)}`);
      return 'indisponivel' as const;
    });
  }

  /** Os talhões com altitude, separados nas áreas da fazenda que ficam longe umas das outras. */
  private async areas(orgId: string) {
    const [todos, relevo] = await Promise.all([this.talhoes.listar(orgId), this.relevo.daFazenda(orgId)]);
    const comLeitura = new Set(relevo.talhoes.map((t) => t.talhaoId));
    const talhoes = todos.filter((t) => comLeitura.has(t.id));
    const partes = regioesDosTalhoes(talhoes)
      .slice(0, PARTES_MAXIMAS)
      .map((r) => {
        const daqui = talhoes.filter((t) => {
          const [lng, lat] = t.contorno.coordinates[0]![0]!;
          return lng >= r.oeste && lng <= r.leste && lat >= r.sul && lat <= r.norte;
        });
        return { talhoes: daqui, moldura: molduraDoMapa(daqui) };
      });
    return { relevo, partes, quantos: talhoes.length };
  }
}
