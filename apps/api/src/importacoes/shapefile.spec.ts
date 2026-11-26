import { Test } from '@nestjs/testing';
import { FakeProvedor, lerShapefile, ShapefileInvalido } from '@talhio/deere';
import { contornoSeCruza, ResultadoImportacaoSchema } from '@talhio/shared';
import { strToU8, zipSync } from 'fflate';
import { BANCO } from '../banco/banco.module.js';
import { criarBancoDeTeste } from '../banco/banco-de-teste.js';
import { PROVEDOR_MAQUINAS } from '../integracoes/deere/deere.tokens.js';
import { ImportacoesRepository } from './importacoes.repository.js';
import { ImportacoesService } from './importacoes.service.js';

type Anel = [number, number][];
/** Um .shp só de polígonos: cada registro é uma lista de anéis (o de fora no sentido horário, como manda o formato). */
function shp(registros: Anel[][]): Uint8Array {
  const partes: Uint8Array[] = [];
  registros.forEach((aneis, i) => {
    const pontos = aneis.flat();
    const conteudo = new DataView(new ArrayBuffer(44 + aneis.length * 4 + pontos.length * 16));
    conteudo.setInt32(0, 5, true);
    conteudo.setInt32(36, aneis.length, true);
    conteudo.setInt32(40, pontos.length, true);
    let de = 0;
    aneis.forEach((a, k) => {
      conteudo.setInt32(44 + k * 4, de, true);
      de += a.length;
    });
    pontos.forEach(([x, y], k) => {
      conteudo.setFloat64(44 + aneis.length * 4 + k * 16, x, true);
      conteudo.setFloat64(44 + aneis.length * 4 + k * 16 + 8, y, true);
    });
    const cabeca = new DataView(new ArrayBuffer(8));
    cabeca.setInt32(0, i + 1, false);
    cabeca.setInt32(4, conteudo.byteLength / 2, false);
    partes.push(new Uint8Array(cabeca.buffer), new Uint8Array(conteudo.buffer));
  });
  const inicio = new DataView(new ArrayBuffer(100));
  inicio.setInt32(0, 9994, false);
  inicio.setInt32(28, 1000, true);
  inicio.setInt32(32, 5, true);
  const tudo = new Uint8Array(100 + partes.reduce((n, p) => n + p.length, 0));
  tudo.set(new Uint8Array(inicio.buffer), 0);
  let p = 100;
  for (const parte of partes) {
    tudo.set(parte, p);
    p += parte.length;
  }
  return tudo;
}

/** Um .dbf com uma coluna de texto. */
function dbf(coluna: string, valores: string[]): Uint8Array {
  const TAM = 30;
  const bytes = new Uint8Array(32 + 32 + 1 + valores.length * (1 + TAM));
  const v = new DataView(bytes.buffer);
  bytes[0] = 3;
  v.setUint32(4, valores.length, true);
  v.setUint16(8, 65, true);
  v.setUint16(10, 1 + TAM, true);
  bytes.set(strToU8(coluna), 32);
  bytes[32 + 11] = 0x43;
  bytes[32 + 16] = TAM;
  bytes[64] = 0x0d;
  valores.forEach((valor, i) => {
    bytes[65 + i * (1 + TAM)] = 0x20;
    bytes.set(strToU8(valor.padEnd(TAM)), 65 + i * (1 + TAM) + 1);
  });
  return bytes;
}

// Sentido horário (o anel de fora): sobe, vai para a direita, desce.
const QUADRA: Anel = [[-52.1, -33.1], [-52.1, -33.09], [-52.09, -33.09], [-52.09, -33.1], [-52.1, -33.1]];
const VIZINHA: Anel = QUADRA.map(([x, y]) => [x + 0.02, y]);
// Buraco: sentido anti-horário, dentro da quadra.
const BURACO: Anel = [[-52.097, -33.097], [-52.094, -33.097], [-52.094, -33.094], [-52.097, -33.094], [-52.097, -33.097]];
// Cantos ligados em "gravata": dois lados se cortam no meio. Torta de propósito: na gravata perfeita as duas metades
// se anulam e a área dá zero (e polígono sem área já é descartado na leitura); a que engana é a que ainda tem área.
const GRAVATA: Anel = [[-52.1, -33.1], [-52.09, -33.09], [-52.09, -33.1], [-52.1, -33.097], [-52.1, -33.1]];

describe('contornoSeCruza', () => {
  it('borda que dá a volta não cruza; gravata, lado por cima de lado e canto no meio de outro lado cruzam', () => {
    expect(contornoSeCruza(QUADRA)).toBe(false);
    expect(contornoSeCruza(QUADRA.slice(0, -1))).toBe(false); // anel aberto também vale
    expect(contornoSeCruza(GRAVATA)).toBe(true);
    // Vai, volta pelo mesmo caminho e segue: o desenho passa duas vezes pelo mesmo lugar.
    expect(contornoSeCruza([[0, 0], [2, 0], [1, 0], [1, 1], [0, 1]])).toBe(true);
    // Em "L", com um canto de dentro: é um talhão normal.
    expect(contornoSeCruza([[0, 0], [2, 0], [2, 1], [1, 1], [1, 2], [0, 2]])).toBe(false);
    // Ponto repetido em seguida não é cruzamento.
    expect(contornoSeCruza([[0, 0], [1, 0], [1, 0], [1, 1], [0, 1], [0, 0]])).toBe(false);
    expect(contornoSeCruza([[0, 0], [1, 0], [0, 1]])).toBe(false);
  });
});

describe('lerShapefile', () => {
  it('cada polígono vira um talhão com o nome do .dbf; buraco fica de fora e registro com duas áreas vira dois', () => {
    const lida = lerShapefile(shp([[QUADRA, BURACO], [VIZINHA, VIZINHA.map(([x, y]) => [x + 0.02, y] as [number, number])]]), dbf('NAME', ['T 01', 'T 02']));
    expect(lida.talhoes.map((t) => t.nome)).toEqual(['T 01', 'T 02 (1)', 'T 02 (2)']);
    expect(lida.talhoes[0]!.areaHa).toBeGreaterThan(90);
    expect(lida.talhoes[0]!.contorno).toHaveLength(5);
    expect(lida.talhoes[0]!.id).toMatch(/^shp-/);
    // Sem .dbf os talhões entram numerados.
    expect(lerShapefile(shp([[QUADRA]])).talhoes[0]!.nome).toBe('Talhão 1');
  });

  it('recusa arquivo em metros (pela projeção ou pelas coordenadas) e o que não é shapefile', () => {
    const motivo = (fazer: () => unknown) => {
      try {
        fazer();
      } catch (e) {
        return e instanceof ShapefileInvalido ? e.motivo : 'outro erro';
      }
      return 'passou';
    };
    expect(motivo(() => lerShapefile(shp([[QUADRA]]), null, 'PROJCS["SIRGAS 2000 / UTM zone 22S",GEOGCS[...]]'))).toBe('em-metros');
    expect(motivo(() => lerShapefile(shp([[QUADRA.map(([x, y]) => [x * 10_000, y * 100_000] as [number, number])]])))).toBe('em-metros');
    expect(motivo(() => lerShapefile(strToU8('isto não é um shapefile '.repeat(10))))).toBe('nao-e-shapefile');
    expect(motivo(() => lerShapefile(shp([])))).toBe('sem-poligonos');
    // Projeção em graus (a que o Operations Center exporta) passa.
    expect(lerShapefile(shp([[QUADRA]]), null, 'GEOGCS["GCS_WGS_1984",DATUM["D_WGS_1984"]]').talhoes).toHaveLength(1);
  });
});

describe('ImportacoesService: shapefile e contorno cruzado', () => {
  const b64 = (bytes: Uint8Array) => Buffer.from(bytes).toString('base64');
  const montar = async () => {
    const banco = await criarBancoDeTeste();
    const modulo = await Test.createTestingModule({
      providers: [ImportacoesService, ImportacoesRepository, { provide: PROVEDOR_MAQUINAS, useValue: new FakeProvedor() }, { provide: BANCO, useValue: banco }],
    }).compile();
    await modulo.init();
    return { service: modulo.get(ImportacoesService), repositorio: new ImportacoesRepository(banco) };
  };
  const kml = (marcadores: [string, Anel][]) =>
    b64(strToU8(`<kml><Document><name>Granja</name>${marcadores.map(([nome, anel]) => `<Placemark><name>${nome}</name><Polygon><outerBoundaryIs><LinearRing><coordinates>${anel.map((p) => p.join(',')).join(' ')}</coordinates></LinearRing></outerBoundaryIs></Polygon></Placemark>`).join('')}</Document></kml>`));

  it('importa o .zip do shapefile (o que o Operations Center exporta) e soma ao que já havia', async () => {
    const { service, repositorio } = await montar();
    await service.importarGen4('org-demo', { arquivos: [{ nome: 'antes.kml', conteudoBase64: kml([['JÁ EXISTIA', VIZINHA]]) }] });
    const zip = b64(zipSync({ 'Limites/talhoes.shp': shp([[QUADRA]]), 'Limites/talhoes.dbf': dbf('FIELD_NAME', ['VARZEA 3']), 'Limites/talhoes.prj': strToU8('GEOGCS["GCS_WGS_1984"]'), 'Limites/talhoes.shx': new Uint8Array(100) }));
    const r = ResultadoImportacaoSchema.parse(await service.importarGen4('org-demo', { arquivos: [{ nome: 'limites.zip', conteudoBase64: zip }] }));
    expect(r.talhoes.map((t) => t.nome)).toEqual(['VARZEA 3']);
    expect(r.recusados).toBeUndefined();
    expect((await repositorio.buscar('org-demo'))?.talhoes.map((t) => t.nome)).toEqual(['JÁ EXISTIA', 'VARZEA 3']);
    // Os três arquivos soltos, sem zip, também servem.
    const soltos = await service.importarGen4('org-demo', { arquivos: [{ nome: 'a.shp', conteudoBase64: b64(shp([[QUADRA.map(([x, y]) => [x - 0.05, y] as [number, number])]])) }, { nome: 'a.dbf', conteudoBase64: b64(dbf('NOME', ['SOLTO'])) }] });
    expect(soltos.talhoes.map((t) => t.nome)).toEqual(['SOLTO']);
  });

  it('shapefile em metros é recusado com a explicação, e nada muda', async () => {
    const { service, repositorio } = await montar();
    const zip = b64(zipSync({ 't.shp': shp([[QUADRA]]), 't.prj': strToU8('PROJCS["UTM 22S"]') }));
    await expect(service.importarGen4('org-demo', { arquivos: [{ nome: 't.zip', conteudoBase64: zip }] })).rejects.toMatchObject({ response: { codigo: 'SHAPEFILE_EM_METROS' } });
    expect(await repositorio.buscar('org-demo')).toBeNull();
  });

  it('contorno que cruza a si mesmo fica de fora e a resposta diz qual; os outros entram', async () => {
    const { service, repositorio } = await montar();
    const r = ResultadoImportacaoSchema.parse(await service.importarGen4('org-demo', { arquivos: [{ nome: 'granja.kml', conteudoBase64: kml([['T BOM', QUADRA], ['LINHAS DE PLANTIO', GRAVATA]]) }] }));
    expect(r.talhoes.map((t) => t.nome)).toEqual(['T BOM']);
    expect(r.recusados).toEqual([{ nome: 'LINHAS DE PLANTIO', motivo: expect.stringContaining('cruza a si mesmo') }]);
    expect((await repositorio.buscar('org-demo'))?.talhoes.map((t) => t.nome)).toEqual(['T BOM']);
  });

  it('arquivo em que todo contorno se cruza é recusado inteiro', async () => {
    const { service } = await montar();
    await expect(service.importarGen4('org-demo', { arquivos: [{ nome: 'linhas.kml', conteudoBase64: kml([['LINHAS DE PLANTIO', GRAVATA]]) }] })).rejects.toMatchObject({ response: { codigo: 'CONTORNO_CRUZADO' } });
  });
});
