import { abrirRegiao, altitudeEm, corDaAltitude, pesoNaBorda, type GradeDeAltitude, type Poligono, type Relevo } from "@talhio/shared";
import maplibregl from "maplibre-gl";

/**
 * O relevo no mapa, montado no navegador a partir da grade de altitudes que o servidor manda. O mapa pede quadros por
 * um endereço nosso (`relevo://`) e eles são desenhados aqui, sem rede:
 * - `altura`: a altitude de cada ponto, para o terreno em 3D. Vai como a diferença para a altitude típica da região e
 *   se desfaz até zero na borda: o terreno acaba aos poucos, sem degrau, e fazenda alta não sai voando ao aumentar.
 * - `cor`: azul no baixo e vermelho no alto, só dentro dos talhões; em volta, a foto escurece e volta ao normal aos poucos.
 */
type Dados = { grades: GradeDeAltitude[]; escala: Relevo["escala"]; contornos: Poligono[] };
const guardados = new Map<string, Dados>();
let proximo = 1;

/** Largura, em graus, da faixa em que o relevo se desfaz (a folga que o servidor deixa em volta dos talhões). */
const FAIXA_DA_BORDA = 0.03;
const LADO_DA_ALTURA = 256;
const LADO_DA_COR = 512;
/** Pontos de cor calculados por quadro: o resto é interpolado (a altitude muda devagar). */
const PONTOS_DE_COR = 128;
const ESCURO_EM_VOLTA = 0.6;

const lngDe = (x: number, z: number) => (x / 2 ** z) * 360 - 180;
const latDe = (y: number, z: number) => (Math.atan(Math.sinh(Math.PI * (1 - (2 * y) / 2 ** z))) * 180) / Math.PI;
const yDe = (lat: number, z: number) => ((1 - Math.asinh(Math.tan((lat * Math.PI) / 180)) / Math.PI) / 2) * 2 ** z;

const gradesDoQuadro = (grades: GradeDeAltitude[], z: number, x: number, y: number) =>
  grades.filter((g) => g.oeste < lngDe(x + 1, z) && g.oeste + g.colunas * g.passoLng > lngDe(x, z) && g.norte > latDe(y + 1, z) && g.norte - g.linhas * g.passoLat < latDe(y, z));

function quadroDeAltura({ grades }: Dados, fator: number, z: number, x: number, y: number): Promise<ImageBitmap> {
  const imagem = new ImageData(LADO_DA_ALTURA, LADO_DA_ALTURA);
  const daqui = gradesDoQuadro(grades, z, x, y);
  let i = 0;
  for (let l = 0; l < LADO_DA_ALTURA; l++) {
    const lat = latDe(y + (l + 0.5) / LADO_DA_ALTURA, z);
    for (let c = 0; c < LADO_DA_ALTURA; c++, i += 4) {
      const lng = lngDe(x + (c + 0.5) / LADO_DA_ALTURA, z);
      let altura = 0;
      for (const g of daqui) {
        const a = altitudeEm(g, lng, lat);
        if (a !== null) altura = (a - g.baseM) * fator * pesoNaBorda(g, lng, lat, FAIXA_DA_BORDA);
      }
      // Formato "terrarium": metros + 32768, em três partes.
      const v = altura + 32768;
      imagem.data[i] = v >> 8;
      imagem.data[i + 1] = v & 255;
      imagem.data[i + 2] = (v - Math.floor(v)) * 256;
      imagem.data[i + 3] = 255;
    }
  }
  return createImageBitmap(imagem);
}

function tela(lado: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = lado;
  return [canvas, canvas.getContext("2d")!];
}

function quadroDeCor({ grades, escala, contornos }: Dados, z: number, x: number, y: number): Promise<ImageBitmap> {
  const [final, f] = tela(LADO_DA_COR);
  const daqui = gradesDoQuadro(grades, z, x, y);
  if (daqui.length > 0) {
    const cor = new ImageData(PONTOS_DE_COR, PONTOS_DE_COR);
    const escuro = new ImageData(PONTOS_DE_COR, PONTOS_DE_COR);
    let i = 0;
    for (let l = 0; l < PONTOS_DE_COR; l++) {
      const lat = latDe(y + (l + 0.5) / PONTOS_DE_COR, z);
      for (let c = 0; c < PONTOS_DE_COR; c++, i += 4) {
        const lng = lngDe(x + (c + 0.5) / PONTOS_DE_COR, z);
        for (const g of daqui) {
          const a = altitudeEm(g, lng, lat);
          if (a === null) continue;
          cor.data.set([...corDaAltitude(a, escala), 255], i);
          escuro.data.set([12, 20, 16, 255 * ESCURO_EM_VOLTA * pesoNaBorda(g, lng, lat, FAIXA_DA_BORDA)], i);
        }
      }
    }
    const [menor, m] = tela(PONTOS_DE_COR);
    f.imageSmoothingQuality = "high";
    m.putImageData(cor, 0, 0);
    // A cor só entra dentro dos talhões: o recorte segue o contorno de verdade em qualquer zoom.
    f.save();
    f.beginPath();
    for (const contorno of contornos)
      for (const anel of contorno.coordinates) {
        anel.forEach(([lng, lat], n) => {
          const px = (((lng + 180) / 360) * 2 ** z - x) * LADO_DA_COR;
          const py = (yDe(lat, z) - y) * LADO_DA_COR;
          if (n === 0) f.moveTo(px, py);
          else f.lineTo(px, py);
        });
        f.closePath();
      }
    f.clip();
    f.drawImage(menor, 0, 0, LADO_DA_COR, LADO_DA_COR);
    f.restore();
    m.putImageData(escuro, 0, 0);
    f.globalCompositeOperation = "destination-over";
    f.drawImage(menor, 0, 0, LADO_DA_COR, LADO_DA_COR);
  }
  return createImageBitmap(final);
}

maplibregl.addProtocol("relevo", async ({ url }) => {
  // relevo://altura/<versão>/<fator>/<z>/<x>/<y> ou relevo://cor/<versão>/1/<z>/<x>/<y>
  const [tipo, versao, fator, z, x, y] = url.slice("relevo://".length).split("/");
  const dados = guardados.get(versao!);
  if (!dados) throw new Error("relevo antigo");
  return { data: tipo === "altura" ? await quadroDeAltura(dados, Number(fator), Number(z), Number(x), Number(y)) : await quadroDeCor(dados, Number(z), Number(x), Number(y)) };
});

/** Guarda o relevo para o mapa pedir os quadros e devolve as fontes prontas. `soltar` libera a memória. */
export function prepararRelevo(relevo: Relevo, contornos: Poligono[], fatorDaSombra: number) {
  const versao = String(proximo++);
  guardados.set(versao, { grades: relevo.regioes.map(abrirRegiao), escala: relevo.escala, contornos });
  const altura = (fator: number): maplibregl.RasterDEMSourceSpecification => ({ type: "raster-dem", encoding: "terrarium", tiles: [`relevo://altura/${versao}/${fator}/{z}/{x}/{y}`], tileSize: LADO_DA_ALTURA, maxzoom: 13, attribution: "Relevo: Copernicus DEM" });
  return {
    terreno: altura(1),
    /** O mesmo relevo já aumentado, só para a sombra: numa fazenda plana a sombra do relevo real não aparece. */
    sombra: altura(fatorDaSombra),
    cor: { type: "raster", tiles: [`relevo://cor/${versao}/1/{z}/{x}/{y}`], tileSize: LADO_DA_COR, maxzoom: 17 } satisfies maplibregl.RasterSourceSpecification,
    soltar: () => void guardados.delete(versao),
  };
}
export type RelevoPreparado = ReturnType<typeof prepararRelevo>;
