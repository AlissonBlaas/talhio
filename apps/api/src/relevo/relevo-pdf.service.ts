import { Inject, Injectable, Logger, NotFoundException, ServiceUnavailableException } from '@nestjs/common';
import { fecharPontosDaAgua, PONTO_DA_AGUA, type Agua, type DatasDaAgua, type RegiaoDaAgua, type Talhao } from '@talhio/shared';

import { TalhoesService } from '../talhoes/talhoes.service.js';
import { AguaService, compararAgua, type AguaDaRegiao } from './agua.service.js';
import { FOTO_DE_FUNDO, type FotoDeFundo } from './foto-de-fundo.js';
import { gerarPdfDoRelevo, molduraDoMapa, type Moldura, type ParteDaFazenda } from './relevo-pdf.js';
import { regioesDosTalhoes, RelevoService } from './relevo.service.js';

/** Área distante das outras ganha as páginas dela; acima disto o arquivo ficaria grande demais. */
const PARTES_MAXIMAS = 3;

const naoRespondeu = () => new ServiceUnavailableException({ codigo: 'AGUA_INDISPONIVEL', mensagem: 'A imagem de satélite da água não respondeu agora. Tente de novo em instantes.' });

/**
 * Uma região por dia, da mais nova à mais velha, cada uma só com os talhões daquele dia: assim o aplicativo antigo também
 * mostra todas as datas na legenda. O talhão que nenhuma imagem mostra vai como nuvem na mais nova.
 */
const umaPorDia = (agua: AguaDaRegiao): RegiaoDaAgua[] =>
  [...new Set(agua.diaDe.values())].sort().reverse().map((dia) => {
    const dentro = new Uint8Array(agua.pontos.length);
    for (const [id, celulas] of agua.celulas) if ((agua.diaDe.get(id) ?? agua.dia) === dia) for (const i of celulas) dentro[i] = 1;
    let [seus, vistos] = [0, 0];
    dentro.forEach((d, i) => {
      if (!d) return;
      seus++;
      if (agua.pontos[i] !== PONTO_DA_AGUA.ESCONDIDO) vistos++;
    });
    return paraOMapa({ ...agua, dia, dentro, vistoPct: (100 * vistos) / Math.max(1, seus) });
  });

/** Só os pontos dentro dos talhões vão para o mapa. */
const paraOMapa = ({ dia, vistoPct, quadro, pontos, dentro }: AguaDaRegiao): RegiaoDaAgua => ({ dia, vistoPct, ...quadro, trechos: fecharPontosDaAgua(pontos.map((v, i) => (dentro[i] ? v : PONTO_DA_AGUA.FORA))) });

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

  /** Os dias que dá para escolher no mapa: os que mostram pelo menos metade da área dos talhões. */
  async datasDaAgua(orgId: string, agora: Date = new Date()): Promise<DatasDaAgua> {
    const { partes } = await this.areas(orgId);
    const lidas = await Promise.all(partes.map(({ talhoes, moldura }) => this.imagens.datas(talhoes, moldura.caixa, agora).catch((erro: unknown) => this.semImagem(erro))));
    if (lidas.length > 0 && lidas.every((d) => d === 'indisponivel')) throw naoRespondeu();
    const areas = partes.map(({ talhoes }) => talhoes.reduce((s, t) => s + t.areaHa, 0));
    const total = areas.reduce((s, a) => s + a, 0);
    const porDia = new Map<string, number>();
    lidas.forEach((datas, k) => {
      if (datas !== 'indisponivel') for (const { dia, vistoPct } of datas) porDia.set(dia, (porDia.get(dia) ?? 0) + (total > 0 ? (vistoPct * areas[k]!) / total : 0));
    });
    return { datas: [...porDia].filter(([, visto]) => visto >= 50).sort(([a], [b]) => b.localeCompare(a)).map(([dia, vistoPct]) => ({ dia, vistoPct })) };
  }

  /** O que mudou na água à vista entre dois dias. Área que não se vê num deles fica de fora. */
  async compararAgua(orgId: string, antes: string, dia: string, agora: Date = new Date()): Promise<Agua> {
    const { partes } = await this.areas(orgId);
    const lidas = await Promise.all(partes.map(async ({ talhoes, moldura }) => ({ talhoes, era: await this.lerAgua(talhoes, moldura, agora, antes), agua: await this.lerAgua(talhoes, moldura, agora, dia) })));
    if (lidas.length > 0 && lidas.every((l) => l.era === 'indisponivel' || l.agua === 'indisponivel')) throw naoRespondeu();
    const total = { entrouHa: 0, saiuHa: 0, ficouHa: 0, comparadoHa: 0 };
    const saida: Agua = { regioes: [], talhoes: [], comparacao: { antes, depois: dia, total } };
    for (const { talhoes, era, agua } of lidas) {
      if (!era || !agua || era === 'indisponivel' || agua === 'indisponivel') continue;
      const mudanca = compararAgua(era, agua, new Map(talhoes.map((t) => [t.id, t.areaHa])));
      for (const k of ['entrouHa', 'saiuHa', 'ficouHa', 'comparadoHa'] as const) total[k] += mudanca.total[k];
      saida.regioes.push(paraOMapa({ ...agua, pontos: mudanca.pontos, vistoPct: Math.min(era.vistoPct, agua.vistoPct) }));
      saida.talhoes.push(...[...agua.porTalhao].map(([talhaoId, a]) => ({ talhaoId, agua: a, antes: era.porTalhao.get(talhaoId) ?? null, mudou: mudanca.porTalhao.get(talhaoId) ?? null })));
    }
    return saida;
  }

  /** A água dos talhões para o mapa. Sem `dia`, é a mais nova de cada talhão, a mesma leitura do PDF. */
  async agua(orgId: string, agora: Date = new Date(), dia?: string): Promise<Agua> {
    const { partes } = await this.areas(orgId);
    const lidas = await Promise.all(partes.map(({ talhoes, moldura }) => this.lerAgua(talhoes, moldura, agora, dia)));
    if (lidas.length > 0 && lidas.every((a) => a === 'indisponivel')) throw naoRespondeu();
    const comImagem = lidas.flatMap((a) => (a && a !== 'indisponivel' ? [a] : []));
    return {
      regioes: comImagem.flatMap(umaPorDia),
      talhoes: comImagem.flatMap((a) => [...a.porTalhao].map(([talhaoId, agua]) => ({ talhaoId, agua, dia: a.diaDe.get(talhaoId) }))),
    };
  }

  private lerAgua(talhoes: Talhao[], moldura: Moldura, agora: Date, dia?: string) {
    return this.imagens.daRegiao(talhoes, moldura.caixa, { agora, dia }).catch((erro: unknown) => this.semImagem(erro));
  }

  private semImagem(erro: unknown) {
    this.log.warn(`água: ${erro instanceof Error ? erro.message : String(erro)}`);
    return 'indisponivel' as const;
  }

  /** Os talhões com altitude, separados nas áreas da fazenda que ficam longe umas das outras. */
  async areas(orgId: string) {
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
