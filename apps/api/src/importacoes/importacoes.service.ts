import { BadRequestException, Inject, Injectable, type OnModuleInit } from '@nestjs/common';
import { DxfInvalido, lerDxf, zonaUtmDe, lerArquivosGen4, lerKml, lerShapefile, ShapefileInvalido, type FazendaImportada, type ProvedorMaquinas } from '@talhio/deere';
import { contornoSeCruza, type Importacao, type ResultadoImportacao } from '@talhio/shared';
import { strFromU8, unzipSync } from 'fflate';
import { PROVEDOR_MAQUINAS } from '../integracoes/deere/deere.tokens.js';
import { ImportacoesRepository } from './importacoes.repository.js';

const nomeBase = (caminho: string) => caminho.split(/[\\/]/).pop() ?? caminho;
const ehTexto = (nome: string) => /\.(xml|gjson|json|geojson|kml)$/i.test(nome);
const ehKml = (nome: string) => /\.kml$/i.test(nome);
const ehDxf = (nome: string) => /\.dxf$/i.test(nome);
const ehDwg = (nome: string) => /\.dwg$/i.test(nome);
/** As partes do Shapefile que interessam: o desenho (.shp), os nomes (.dbf) e a projeção (.prj, texto). */
const ehShapefile = (nome: string) => /\.(shp|dbf)$/i.test(nome);
const ehPrj = (nome: string) => /\.prj$/i.test(nome);
const MOTIVO_CRUZADO = 'O contorno cruza a si mesmo (parece um arquivo de linhas, não de limites). Corrija o desenho e importe de novo.';
/** Arquivos que só existem na exportação para o monitor GS3 2630 (formato binário). */
/** O CAD costuma gravar o DXF em Latin-1 (Windows), não em UTF-8: sem isso "GALPÃO" chegaria com o acento quebrado. */
function textoDoCad(bytes: Uint8Array): string {
  const utf8 = Buffer.from(bytes).toString('utf8');
  return utf8.includes('\uFFFD') ? Buffer.from(bytes).toString('latin1') : utf8;
}

const ehGs3 = (nome: string) => /\.(fdshape|fddata|fds|spatialcatalog)$/i.test(nome);

/** Maior arquivo aceito dentro do zip, já descompactado. Os reais têm menos de 1 MB. */
const MAX_BYTES_POR_ARQUIVO = 20 * 1024 * 1024;

const invalido = (codigo: string, mensagem: string) => new BadRequestException({ codigo, mensagem });

@Injectable()
export class ImportacoesService implements OnModuleInit {
  constructor(
    @Inject(PROVEDOR_MAQUINAS) private readonly provedor: ProvedorMaquinas,
    @Inject(ImportacoesRepository) private readonly importadas: ImportacoesRepository,
  ) {}

  /** Ao subir, devolve ao provedor as fazendas importadas antes (elas ficam no banco). */
  async onModuleInit(): Promise<void> {
    for (const { orgId, dados } of await this.importadas.todas()) {
      await this.provedor.importarFazenda(orgId, dados, { aoSubir: true });
    }
  }

  /** Importa talhões e linhas da exportação para o monitor John Deere Geração 4. */
  async importarGen4(orgId: string, dados: Importacao): Promise<ResultadoImportacao> {
    const binarios = new Map<string, Uint8Array>();
    const arquivos = this.abrir(dados, binarios);
    const nomes = [...arquivos.keys()];

    // KML/KMZ (Google Earth e outros programas de mapa): só talhões, somados ao que a fazenda já tem.
    if (!nomes.some((n) => n.toLowerCase() === 'masterdata.xml') && nomes.some(ehKml)) return this.importarKml(orgId, nomes.filter(ehKml).map((n) => arquivos.get(n)!));

    // DXF (o desenho do CAD, com as coordenadas do levantamento): entra como o KML, somando.
    if (!nomes.some((n) => n.toLowerCase() === 'masterdata.xml') && nomes.some(ehDxf)) return this.importarDxf(orgId, nomes.filter(ehDxf).map((n) => arquivos.get(n)!));
    if (!nomes.some((n) => n.toLowerCase() === 'masterdata.xml') && dados.arquivos.some((a) => ehDwg(a.nome))) {
      throw invalido('FORMATO_DWG', 'O arquivo .dwg do CAD não dá para ler direto. No programa de CAD, use "Salvar como" e escolha DXF; depois envie o .dxf aqui.');
    }

    // Shapefile (o formato em que o Operations Center exporta os limites): entra como o KML, somando.
    if (!nomes.some((n) => n.toLowerCase() === 'masterdata.xml') && nomes.some((n) => /\.shp$/i.test(n))) return this.importarShapefile(orgId, arquivos, binarios);

    if (!nomes.some((n) => n.toLowerCase() === 'masterdata.xml')) {
      if (nomes.some(ehGs3) || dados.arquivos.some((a) => ehGs3(a.nome))) {
        throw invalido('FORMATO_GS3', 'Este arquivo é do monitor GS3 2630, que ainda não conseguimos ler. Envie a exportação feita para o monitor Geração 4.');
      }
      throw invalido('ARQUIVO_NAO_RECONHECIDO', 'Não reconheci o arquivo. Envie um .kml, .kmz, .dxf (do CAD) ou Shapefile (.zip com .shp e .dbf) com os talhões, ou o .zip da pasta exportada para o monitor Geração 4.');
    }

    let fazenda: FazendaImportada;
    try {
      fazenda = lerArquivosGen4(arquivos);
    } catch {
      throw invalido('ARQUIVO_NAO_RECONHECIDO', 'Não consegui ler o MasterData.xml. Confira se o arquivo não está corrompido.');
    }
    if (fazenda.talhoes.length === 0) {
      throw invalido('SEM_TALHOES', 'O arquivo não tem nenhum talhão com contorno. Confira se os arquivos .gjson da pasta SpatialFiles foram enviados junto.');
    }
    const recusados = this.tirarCruzados(fazenda);

    await this.provedor.importarFazenda(orgId, fazenda);
    await this.importadas.salvar(orgId, fazenda);

    const passadasDo = (talhaoId: string) => fazenda.linhas.filter((l) => l.talhaoId === talhaoId).reduce((s, l) => s + (l.passadas?.length ?? 0), 0);
    return {
      fazendaNome: fazenda.cliente,
      talhoes: fazenda.talhoes.map((t) => ({ id: t.id, nome: t.nome, areaHa: t.areaHa, passadas: passadasDo(t.id) })),
      totalLinhas: fazenda.linhas.length,
      totalPassadas: fazenda.linhas.reduce((s, l) => s + (l.passadas?.length ?? 0), 0),
      ...(recusados.length ? { recusados } : {}),
    };
  }

  /**
   * Tira da fazenda lida os talhões cujo contorno cruza a si mesmo (e as linhas deles) e devolve a lista, para a tela
   * dizer quais ficaram de fora. Se TODOS estão cruzados, recusa o arquivo: nada entraria.
   */
  private tirarCruzados(fazenda: FazendaImportada): { nome: string; motivo: string }[] {
    const cruzados = fazenda.talhoes.filter((t) => contornoSeCruza(t.contorno));
    if (cruzados.length === 0) return [];
    if (cruzados.length === fazenda.talhoes.length) {
      throw invalido('CONTORNO_CRUZADO', cruzados.length === 1 ? `O contorno de "${cruzados[0]!.nome}" cruza a si mesmo. Parece um arquivo de linhas, não de limites de talhão.` : 'Todos os contornos do arquivo cruzam a si mesmos. Parece um arquivo de linhas, não de limites de talhão.');
    }
    const ids = new Set(cruzados.map((t) => t.id));
    fazenda.talhoes = fazenda.talhoes.filter((t) => !ids.has(t.id));
    fazenda.linhas = fazenda.linhas.filter((l) => !l.talhaoId || !ids.has(l.talhaoId));
    return cruzados.map((t) => ({ nome: t.nome, motivo: MOTIVO_CRUZADO }));
  }

  private async importarShapefile(orgId: string, arquivos: Map<string, string>, binarios: Map<string, Uint8Array>): Promise<ResultadoImportacao> {
    const semExtensao = (nome: string) => nome.replace(/\.[^.]+$/, '').toLowerCase();
    const lida: FazendaImportada = { cliente: 'Fazenda', talhoes: [], linhas: [] };
    for (const [nome, shp] of binarios) {
      if (!/\.shp$/i.test(nome)) continue;
      const irmao = (extensao: RegExp) => [...binarios.keys(), ...arquivos.keys()].find((n) => extensao.test(n) && semExtensao(n) === semExtensao(nome));
      const dbf = irmao(/\.dbf$/i);
      const prj = irmao(/\.prj$/i);
      try {
        const parte = lerShapefile(shp, dbf ? binarios.get(dbf) : null, prj ? arquivos.get(prj) : null);
        if (lida.talhoes.length === 0) lida.cliente = parte.cliente;
        lida.talhoes.push(...parte.talhoes);
      } catch (erro) {
        const motivo = erro instanceof ShapefileInvalido ? erro.motivo : 'nao-e-shapefile';
        // Arquivo de pontos ou de linhas no meio dos outros não derruba a importação: só não traz talhão.
        if (motivo === 'sem-poligonos') continue;
        if (motivo === 'em-metros') throw invalido('SHAPEFILE_EM_METROS', `"${nome}" está em coordenadas em metros (projeção UTM ou parecida). Exporte em graus, no sistema WGS84 (latitude e longitude), e envie de novo.`);
        throw invalido('ARQUIVO_NAO_RECONHECIDO', `Não consegui ler "${nome}". Confira se o Shapefile não está corrompido.`);
      }
    }
    if (lida.talhoes.length === 0) throw invalido('SEM_TALHOES', 'O Shapefile não tem nenhum polígono. Os talhões precisam estar como área fechada, não como linha ou ponto.');
    return this.somar(orgId, lida);
  }

  /**
   * Talhões de um KML (e de um Shapefile, por `somar`). Diferente da pasta do monitor, NÃO substitui o que já foi importado: entra junto. Talhão com o
   * mesmo nome de um já importado troca só o contorno e mantém o id, para as linhas e os planos dele continuarem valendo.
   */
  /**
   * O DXF traz o desenho em metros (UTM) e não diz a zona. Ela sai de onde a fazenda já está: um talhão que já
   * existe ou, sem nenhum, a posição de uma máquina. Depois de converter, os talhões têm de cair perto desse lugar;
   * senão o desenho está em coordenadas locais (começando do zero) ou em outro sistema, e nada é importado.
   */
  private async importarDxf(orgId: string, textos: string[]): Promise<ResultadoImportacao> {
    const referencia = await this.ondeFicaAFazenda(orgId);
    const lida: FazendaImportada = { cliente: 'Fazenda', talhoes: [], linhas: [] };
    for (const texto of textos) {
      try {
        lida.talhoes.push(...lerDxf(texto, referencia ? { zona: zonaUtmDe(referencia[0]), sul: referencia[1] < 0 } : {}).talhoes);
      } catch (erro) {
        const motivo = erro instanceof DxfInvalido ? erro.motivo : 'nao-e-dxf';
        if (motivo === 'sem-zona') {
          throw invalido('DXF_SEM_REFERENCIA', 'O desenho está em metros (UTM) e ainda não sei em que região a fazenda fica. Conecte a John Deere ou importe um talhão em KML primeiro, e envie o DXF de novo.');
        }
        if (motivo === 'nao-e-dxf') throw invalido('ARQUIVO_NAO_RECONHECIDO', 'Não consegui ler o DXF. No programa de CAD, salve como DXF em texto (ASCII), não binário, e envie de novo.');
        // 'sem-poligonos': este arquivo não tem linha fechada; outro do mesmo envio pode ter.
      }
    }
    if (lida.talhoes.length === 0) {
      throw invalido('SEM_TALHOES', 'O DXF não tem nenhuma linha fechada com tamanho de talhão. Cada talhão precisa ser uma polilinha FECHADA no desenho (linhas soltas que só encostam não contam).');
    }
    if (referencia) {
      const longe = lida.talhoes.filter((t) => Math.hypot((t.contorno[0]![0] - referencia[0]) * 96, (t.contorno[0]![1] - referencia[1]) * 111) > 300);
      if (longe.length === lida.talhoes.length) {
        throw invalido('DXF_FORA_DO_LUGAR', 'Os talhões do desenho caíram a mais de 300 km da fazenda. O DXF parece estar em coordenadas locais (começando do zero) ou em outro sistema. Peça o desenho em UTM (SIRGAS 2000 ou WGS84), como sai do levantamento.');
      }
    }
    return this.somar(orgId, lida);
  }

  /** Um ponto (lng, lat) dentro da fazenda: de um talhão que já existe ou, sem nenhum, de uma máquina com posição. */
  private async ondeFicaAFazenda(orgId: string): Promise<[number, number] | null> {
    const talhoes = await this.provedor.listarTalhoes(orgId).catch(() => []);
    const canto = talhoes[0]?.contorno[0];
    if (canto) return [canto[0], canto[1]];
    const maquinas = await this.provedor.listarMaquinas(orgId).catch(() => []);
    for (const m of maquinas) {
      const posicao = await this.provedor.ultimaPosicao(orgId, m.id).catch(() => null);
      if (posicao) return [posicao.lng, posicao.lat];
    }
    return null;
  }

  private async importarKml(orgId: string, textos: string[]): Promise<ResultadoImportacao> {
    let lida: FazendaImportada;
    try {
      lida = lerKml(textos);
    } catch {
      throw invalido('ARQUIVO_NAO_RECONHECIDO', 'Não consegui ler o KML. Confira se o arquivo não está corrompido.');
    }
    if (lida.talhoes.length === 0) {
      throw invalido('SEM_TALHOES', 'O KML não tem nenhum polígono. Os talhões precisam estar desenhados como polígono (área fechada), não como linha ou marcador.');
    }
    return this.somar(orgId, lida);
  }

  /** Soma os talhões lidos ao que a fazenda já tinha importado (mesmo nome = troca o contorno e mantém o id). */
  private async somar(orgId: string, lida: FazendaImportada): Promise<ResultadoImportacao> {
    const recusados = this.tirarCruzados(lida);
    const atual = await this.importadas.buscar(orgId);
    const chave = (nome: string) => nome.trim().toLowerCase();
    const novos = new Map(lida.talhoes.map((t) => [chave(t.nome), t]));
    const jaExistiam = new Set<string>();
    const talhoes = (atual?.talhoes ?? []).map((t) => {
      const novo = novos.get(chave(t.nome));
      if (!novo) return t;
      jaExistiam.add(chave(t.nome));
      return { ...novo, id: t.id, cultura: t.cultura };
    });
    for (const [nome, t] of novos) if (!jaExistiam.has(nome)) talhoes.push(t);
    const fazenda: FazendaImportada = { cliente: atual?.cliente ?? lida.cliente, talhoes, linhas: atual?.linhas ?? [] };

    await this.provedor.importarFazenda(orgId, fazenda);
    await this.importadas.salvar(orgId, fazenda);

    const entraram = talhoes.filter((t) => novos.has(chave(t.nome)));
    return { fazendaNome: fazenda.cliente, talhoes: entraram.map((t) => ({ id: t.id, nome: t.nome, areaHa: t.areaHa, passadas: 0 })), totalLinhas: 0, totalPassadas: 0, ...(recusados.length ? { recusados } : {}) };
  }

  /** Junta os arquivos enviados (abrindo os .zip) num mapa nome -> texto. Só o nome do arquivo conta. */
  private abrir(dados: Importacao, binarios?: Map<string, Uint8Array>): Map<string, string> {
    const arquivos = new Map<string, string>();
    for (const arquivo of dados.arquivos) {
      const bytes = new Uint8Array(Buffer.from(arquivo.conteudoBase64, 'base64'));
      // O .kmz é um zip com um .kml dentro.
      if (/\.(zip|kmz)$/i.test(arquivo.nome)) {
        let conteudo: Record<string, Uint8Array>;
        try {
          // Só abre o que interessa: evita gastar memória com arquivo que não vamos ler.
          // E nada gigante: um zip pequeno pode esconder um arquivo enorme ("bomba de zip").
          conteudo = unzipSync(bytes, { filter: (f) => (ehTexto(f.name) || ehDxf(f.name) || ehGs3(f.name) || ehShapefile(f.name) || ehPrj(f.name)) && f.originalSize <= MAX_BYTES_POR_ARQUIVO });
        } catch {
          throw invalido('ZIP_INVALIDO', `Não consegui abrir "${arquivo.nome}". Confira se é um arquivo .zip ou .kmz válido.`);
        }
        for (const [caminho, bytesDoArquivo] of Object.entries(conteudo)) {
          // Ignora os arquivos ocultos que o macOS põe dentro do zip.
          if (caminho.includes('__MACOSX') || nomeBase(caminho).startsWith('._')) continue;
          if (ehShapefile(caminho)) binarios?.set(nomeBase(caminho), bytesDoArquivo);
          arquivos.set(nomeBase(caminho), ehDxf(caminho) ? textoDoCad(bytesDoArquivo) : ehTexto(caminho) || ehPrj(caminho) ? strFromU8(bytesDoArquivo) : '');
        }
      } else if (ehDxf(arquivo.nome)) {
        arquivos.set(nomeBase(arquivo.nome), textoDoCad(bytes));
      } else if (ehTexto(arquivo.nome) || ehPrj(arquivo.nome)) {
        arquivos.set(nomeBase(arquivo.nome), Buffer.from(bytes).toString('utf8'));
      } else if (ehShapefile(arquivo.nome)) {
        binarios?.set(nomeBase(arquivo.nome), bytes);
        arquivos.set(nomeBase(arquivo.nome), '');
      }
    }
    return arquivos;
  }
}
