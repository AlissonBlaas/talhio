import { Inject, Injectable, Logger, NotFoundException, ServiceUnavailableException } from '@nestjs/common';

import { TalhoesService } from '../talhoes/talhoes.service.js';
import { AguaService } from './agua.service.js';
import { FOTO_DE_FUNDO, type FotoDeFundo } from './foto-de-fundo.js';
import { gerarPdfDoRelevo, molduraDoMapa, type ParteDaFazenda } from './relevo-pdf.js';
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
    @Inject(AguaService) private readonly agua: AguaService,
    @Inject(FOTO_DE_FUNDO) private readonly fundo: FotoDeFundo,
  ) {}

  async gerar(orgId: string, agora: Date = new Date()): Promise<Buffer> {
    const inicio = Date.now();
    const [todos, relevo] = await Promise.all([this.talhoes.listar(orgId), this.relevo.daFazenda(orgId)]);
    const comLeitura = new Set(relevo.talhoes.map((t) => t.talhaoId));
    const talhoes = todos.filter((t) => comLeitura.has(t.id));
    if (talhoes.length === 0) throw new NotFoundException({ codigo: 'SEM_TALHOES', mensagem: 'Desenhe ou importe um talhão para gerar o PDF do relevo.' });
    const partes = await Promise.all(
      regioesDosTalhoes(talhoes)
        .slice(0, PARTES_MAXIMAS)
        .map(async (r): Promise<ParteDaFazenda> => {
          const daqui = talhoes.filter((t) => {
            const [lng, lat] = t.contorno.coordinates[0]![0]!;
            return lng >= r.oeste && lng <= r.leste && lat >= r.sul && lat <= r.norte;
          });
          const moldura = molduraDoMapa(daqui);
          const [foto, agua] = await Promise.all([
            this.fundo.ler(moldura.caixa, moldura.pixelsPorGrau).catch((erro: unknown) => {
              this.log.warn(`foto de fundo: ${erro instanceof Error ? erro.message : String(erro)}`);
              throw new ServiceUnavailableException({ codigo: 'FOTO_INDISPONIVEL', mensagem: 'A foto de satélite não respondeu agora. Tente de novo em instantes.' });
            }),
            // Sem a imagem do dia, o PDF do relevo sai do mesmo jeito e diz que a água não foi lida.
            this.agua.daRegiao(daqui, moldura.caixa, agora).catch((erro: unknown) => {
              this.log.warn(`água: ${erro instanceof Error ? erro.message : String(erro)}`);
              return 'indisponivel' as const;
            }),
          ]);
          return { talhoes: daqui, moldura, foto, agua };
        }),
    );
    const arquivo = await gerarPdfDoRelevo(relevo, partes, agora);
    this.log.log(`${talhoes.length} talhões em ${Date.now() - inicio} ms, ${Math.round(arquivo.length / 1024)} kB`);
    return arquivo;
  }
}
