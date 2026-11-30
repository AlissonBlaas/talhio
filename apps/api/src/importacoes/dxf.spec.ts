import { Test } from '@nestjs/testing';
import { DxfInvalido, FakeProvedor, lerDxf, utmParaGraus, zonaUtmDe } from '@talhio/deere';
import { BANCO } from '../banco/banco.module.js';
import { criarBancoDeTeste } from '../banco/banco-de-teste.js';
import { PROVEDOR_MAQUINAS } from '../integracoes/deere/deere.tokens.js';
import { ImportacoesRepository } from './importacoes.repository.js';
import { ImportacoesService } from './importacoes.service.js';

/** Um quadrado de `lado` metros com o canto de baixo à esquerda em (leste, norte), como LWPOLYLINE fechada. */
const quadrado = (leste: number, norte: number, lado: number, camada = 'TALHOES') =>
  ['0', 'LWPOLYLINE', '8', camada, '90', '4', '70', '1', '10', leste, '20', norte, '10', leste + lado, '20', norte, '10', leste + lado, '20', norte + lado, '10', leste, '20', norte + lado].join('\n');
const texto = (leste: number, norte: number, escrito: string) => ['0', 'TEXT', '8', 'NOMES', '10', leste, '20', norte, '40', '5', '1', escrito].join('\n');
const dxf = (...entidades: string[]) => ['0', 'SECTION', '2', 'HEADER', '0', 'ENDSEC', '0', 'SECTION', '2', 'ENTITIES', ...entidades, '0', 'ENDSEC', '0', 'EOF'].join('\n');

describe('DXF do CAD', () => {
  it('UTM para graus confere com a conversão oficial (SIRGAS 2000, zonas 22S e 21S), com erro abaixo de 1 cm', () => {
    // Pares gerados com a biblioteca PROJ (EPSG:4674 -> EPSG:31982 e 31981).
    const pares: [number, number, number, number, number][] = [
      [373330.726, 6484788.991, 22, -52.3376, -31.7654],
      [357546.074, 6514008.904, 22, -52.5, -31.5],
      [220522.829, 6666584.753, 22, -53.9, -30.1],
      [760418.847, 6300863.069, 22, -48.2, -33.4],
      [674140.313, 6713100.766, 21, -55.2, -29.7],
    ];
    for (const [leste, norte, zona, lng, lat] of pares) {
      const [l, f] = utmParaGraus(leste, norte, zona, true);
      expect(Math.abs(l - lng)).toBeLessThan(1e-7);
      expect(Math.abs(f - lat)).toBeLessThan(1e-7);
    }
    expect(zonaUtmDe(-52.3)).toBe(22);
    expect(zonaUtmDe(-55.2)).toBe(21);
  });

  it('cada linha fechada vira talhão, com o nome escrito dentro dela, a área certa e o lugar certo', () => {
    const lida = lerDxf(
      dxf(
        quadrado(373000, 6484000, 500), // 25 ha
        texto(373250, 6484250, 'GALPÃO - Q1'),
        quadrado(373600, 6484000, 300), // 9 ha, sem texto
        quadrado(373000, 6484600, 10), // 0,01 ha: símbolo do desenho, não talhão
        ['0', 'LWPOLYLINE', '8', 'CERCAS', '90', '3', '70', '0', '10', '373000', '20', '6485000', '10', '373100', '20', '6485000', '10', '373100', '20', '6485100'].join('\n'), // aberta
      ),
      { zona: 22, sul: true },
    );
    expect(lida.talhoes.map((t) => [t.nome, t.areaHa])).toEqual([
      ['GALPÃO - Q1', 25],
      ['TALHOES 1', 9],
    ]);
    const [lng, lat] = lida.talhoes[0]!.contorno[0]!;
    expect(lng).toBeCloseTo(-52.3411, 3);
    expect(lat).toBeCloseTo(-31.7725, 3);
    // Contorno fechado: o último ponto repete o primeiro.
    expect(lida.talhoes[0]!.contorno.at(-1)).toEqual(lida.talhoes[0]!.contorno[0]);
  });

  it('o texto dá nome ao menor contorno que o contém; POLYLINE antiga e MTEXT com formatação também são lidos', () => {
    const antiga = ['0', 'POLYLINE', '8', 'TALHOES', '70', '1', '0', 'VERTEX', '10', '374000', '20', '6484000', '0', 'VERTEX', '10', '374400', '20', '6484000', '0', 'VERTEX', '10', '374400', '20', '6484400', '0', 'VERTEX', '10', '374000', '20', '6484400', '0', 'SEQEND'].join('\n');
    const mtext = ['0', 'MTEXT', '8', 'NOMES', '10', '374200', '20', '6484200', '1', '{\\fArial|b1;\\H3.5;05 Mario Serpa}'].join('\n');
    const lida = lerDxf(dxf(quadrado(372900, 6483900, 2000, 'QUARTEIRAO'), quadrado(373000, 6484000, 500), texto(373250, 6484250, 'Q1'), antiga, mtext), { zona: 22 });
    expect(lida.talhoes.map((t) => t.nome).sort()).toEqual(['05 Mario Serpa', 'Q1', 'QUARTEIRAO 1']);
  });

  it('desenho em metros sem zona, arquivo sem linha fechada e arquivo que não é DXF dizem o que falta', () => {
    expect(() => lerDxf(dxf(quadrado(373000, 6484000, 500)))).toThrow(DxfInvalido);
    expect(() => lerDxf(dxf(texto(1, 1, 'só texto')), { zona: 22 })).toThrowError(expect.objectContaining({ motivo: 'sem-poligonos' }));
    expect(() => lerDxf('isto não é um desenho', { zona: 22 })).toThrowError(expect.objectContaining({ motivo: 'nao-e-dxf' }));
    // Desenho que já está em graus é usado como está, sem zona.
    // (a área geodésica desse quadrado de 500 m é 25,01 ha: conferido com a biblioteca PROJ)
    const emGraus = lerDxf(dxf(['0', 'LWPOLYLINE', '8', 'T', '90', '4', '70', '1', '10', '-52.34', '20', '-31.77', '10', '-52.335', '20', '-31.77', '10', '-52.335', '20', '-31.765', '10', '-52.34', '20', '-31.765'].join('\n')));
    expect(emGraus.talhoes[0]!.contorno[0]).toEqual([-52.34, -31.77]);
  });

  describe('pela importação', () => {
    const b64 = (texto: string, codificacao: BufferEncoding = 'utf8') => Buffer.from(texto, codificacao).toString('base64');
    async function montar() {
      const provedor = new FakeProvedor();
      const modulo = await Test.createTestingModule({
        providers: [ImportacoesService, ImportacoesRepository, { provide: PROVEDOR_MAQUINAS, useValue: provedor }, { provide: BANCO, useValue: await criarBancoDeTeste() }],
      }).compile();
      await modulo.init();
      return { service: modulo.get(ImportacoesService), provedor };
    }

    it('o .dxf é importado; a zona sai de onde a fazenda fica; acento em Latin-1 chega certo', async () => {
      const { service, provedor } = await montar();
      const [lng, lat] = (await provedor.listarTalhoes())[0]!.contorno[0]!;
      // Um talhão desenhado a 1 km do primeiro talhão da fazenda de exemplo, nas coordenadas UTM da zona dela.
      const zona = zonaUtmDe(lng);
      const meridiano = zona * 6 - 183;
      const leste = Math.round(500_000 + (lng - meridiano) * 111_320 * Math.cos((lat * Math.PI) / 180) * 0.9996) + 1000;
      const norte = Math.round(10_000_000 + lat * 110_574 * 0.9996);
      const r = await service.importarGen4('org-demo', { arquivos: [{ nome: 'quarteirao.dxf', conteudoBase64: b64(dxf(quadrado(leste, norte, 400), texto(leste + 200, norte + 200, 'GALPÃO - Q3')), 'latin1') }] });
      expect(r.talhoes.map((t) => [t.nome, t.areaHa])).toEqual([['GALPÃO - Q3', 16]]);
      expect((await provedor.listarTalhoes()).map((t) => t.nome)).toContain('GALPÃO - Q3');
    });

    it('desenho em coordenadas locais (começando do zero) é recusado, e o .dwg pede para salvar como DXF', async () => {
      const { service } = await montar();
      await expect(service.importarGen4('org-demo', { arquivos: [{ nome: 'local.dxf', conteudoBase64: b64(dxf(quadrado(1000, 1000, 500))) }] })).rejects.toMatchObject({ response: { codigo: 'DXF_FORA_DO_LUGAR' } });
      await expect(service.importarGen4('org-demo', { arquivos: [{ nome: 'mapa.dwg', conteudoBase64: b64('AC1032') }] })).rejects.toMatchObject({ response: { codigo: 'FORMATO_DWG' } });
    });
  });
});
