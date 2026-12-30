import { PONTO_DA_AGUA, PONTO_DA_COMPARACAO, abrirPontosDaAgua, abrirRegiao, corDaAltitude, pesoNaBorda, type Agua, type GradeDeAltitude, type Poligono, type Relevo } from "@talhio/shared";
import maplibregl from "maplibre-gl";

/**
 * O relevo no mapa, montado no navegador a partir da grade de altitudes que o servidor manda. O mapa pede quadros por
 * um endereço nosso (`relevo://`) e eles são desenhados aqui, sem rede:
 * - `altura`: a altitude de cada ponto, para o terreno em 3D. Vai como a diferença para a altitude típica da região e
 *   se desfaz até zero na borda: o terreno acaba aos poucos, sem degrau, e fazenda alta não sai voando ao aumentar.
 * - `cor`: azul no baixo e vermelho no alto, só dentro dos talhões; em volta, a foto escurece e volta ao normal aos poucos.
 * - `agua`: o que a imagem de satélite viu em cada ponto dos talhões, com o mesmo escuro em volta.
 * - `nevoa`: o limite do 3D. Transparente na fazenda e escurecendo devagar, por vários quilômetros, até o preto do céu.
 */
type Regiao = GradeDeAltitude & {
  /** Em cada ponto da grade: a diferença para a altitude típica, já desfeita até zero na borda. */
  desvios: Float32Array;
  /** O retângulo dos talhões (a região sem a folga): dele para fora a névoa vai fechando. */
  miolo: [oeste: number, sul: number, leste: number, norte: number];
};
type Contorno = { poligono: Poligono; oeste: number; sul: number; leste: number; norte: number };
type Imagem = { canvas: HTMLCanvasElement; oeste: number; sul: number; leste: number; norte: number };
type Dados = { grades: Regiao[]; cores: Uint8ClampedArray; escala: Relevo["escala"]; contornos: Contorno[]; agua?: Imagem[] };
const guardados = new Map<string, Dados>();
let proximo = 1;

/** Largura, em graus, da faixa em que o relevo se desfaz (a folga que o servidor deixa em volta dos talhões). */
export const FAIXA_DA_BORDA = 0.03;
const LADO_DA_ALTURA = 256;
const LADO_DA_COR = 512;
/** Pontos de cor calculados por quadro: o resto é interpolado (a altitude muda devagar). */
const PONTOS_DE_COR = 128;
/** Cores prontas, do mais baixo ao mais alto: escolher uma da lista é bem mais barato que calcular em cada ponto. */
const TONS = 256;
/**
 * Até que zoom cada quadro é calculado; acima disso o mapa amplia. O dado tem um ponto a cada 30 m: no 12 o quadro já
 * tem essa medida, e ir além só dava mais quadros iguais para calcular a cada aproximação. A cor vai até o 15 por causa
 * do recorte no contorno do talhão.
 */
const ZOOM_DA_ALTURA = 12;
const ZOOM_DA_COR = 15;
/** A cor em que o 3D termina: a do céu. */
export const COR_DA_NEVOA = "#000000";
/**
 * Em quantos graus de latitude (uns 10 km) a névoa vai do nada ao preto. É bem mais que a folga do relevo de propósito:
 * dali em diante o terreno já é plano, e a foto continua escurecendo devagar em vez de acabar numa faixa.
 */
const ALCANCE_DA_NEVOA = 0.09;
const ZOOM_DA_NEVOA = 12;
const ESCURO_EM_VOLTA = 0.6;
/** As cores da água (vermelho, verde, azul, opacidade). Seco e planta fechada deixam a foto aparecer por baixo. */
export const CORES_DA_AGUA: Record<number, [number, number, number, number]> = {
  [PONTO_DA_AGUA.SECO]: [214, 178, 120, 150],
  [PONTO_DA_AGUA.MOLHADO]: [110, 215, 250, 245],
  [PONTO_DA_AGUA.AGUA]: [25, 95, 255, 255],
  [PONTO_DA_AGUA.ESCONDIDO]: [205, 208, 210, 225],
  [PONTO_DA_AGUA.FECHADO]: [46, 125, 62, 150],
};

/** As cores da comparação entre duas imagens: azul onde a água entrou, vermelho onde saiu. */
export const CORES_DA_COMPARACAO: Record<number, [number, number, number, number]> = {
  [PONTO_DA_COMPARACAO.SEM_AGUA]: [214, 178, 120, 150],
  [PONTO_DA_COMPARACAO.FICOU]: [140, 205, 255, 235],
  [PONTO_DA_COMPARACAO.ENTROU]: [25, 95, 255, 255],
  [PONTO_DA_COMPARACAO.SAIU]: [255, 84, 32, 255],
  [PONTO_DA_COMPARACAO.SEM_COMPARAR]: [120, 124, 126, 170],
};

const lngDe = (x: number, z: number) => (x / 2 ** z) * 360 - 180;
const latDe = (y: number, z: number) => (Math.atan(Math.sinh(Math.PI * (1 - (2 * y) / 2 ** z))) * 180) / Math.PI;
const yDe = (lat: number, z: number) => ((1 - Math.asinh(Math.tan((lat * Math.PI) / 180)) / Math.PI) / 2) * 2 ** z;

const gradesDoQuadro = (grades: Regiao[], z: number, x: number, y: number) =>
  grades.filter((g) => g.oeste < lngDe(x + 1, z) && g.oeste + g.colunas * g.passoLng > lngDe(x, z) && g.norte > latDe(y + 1, z) && g.norte - g.linhas * g.passoLat < latDe(y, z));

function prepararRegiao(grade: GradeDeAltitude): Regiao {
  const desvios = new Float32Array(grade.alturas.length);
  for (let l = 0, i = 0; l < grade.linhas; l++)
    for (let c = 0; c < grade.colunas; c++, i++) {
      desvios[i] = (grade.alturas[i]! - grade.baseM) * pesoNaBorda(grade, grade.oeste + c * grade.passoLng, grade.norte - l * grade.passoLat, FAIXA_DA_BORDA);
    }
  const leste = grade.oeste + (grade.colunas - 1) * grade.passoLng;
  const sul = grade.norte - (grade.linhas - 1) * grade.passoLat;
  return { ...grade, desvios, miolo: [grade.oeste + FAIXA_DA_BORDA, sul + FAIXA_DA_BORDA, leste - FAIXA_DA_BORDA, grade.norte - FAIXA_DA_BORDA] };
}

/**
 * Quanto cada ponto do quadro já saiu da fazenda: 0 nos talhões, subindo devagar até 1 no fim da névoa. A distância é
 * em linha reta até o retângulo dos talhões, então os cantos ficam redondos. Com duas regiões, vale a mais perto.
 */
function afastamento(grades: Regiao[], lado: number, z: number, x: number, y: number): Float32Array {
  const saida = new Float32Array(lado * lado).fill(1);
  for (const { miolo: [oeste, sul, leste, norte] } of grades) {
    const encolhe = Math.cos((((sul + norte) / 2) * Math.PI) / 180);
    const dx = Float32Array.from({ length: lado }, (_, c) => {
      const lng = lngDe(x + (c + 0.5) / lado, z);
      return Math.max(0, oeste - lng, lng - leste) * encolhe;
    });
    for (let l = 0, i = 0; l < lado; l++) {
      const lat = latDe(y + (l + 0.5) / lado, z);
      const dy = Math.max(0, sul - lat, lat - norte);
      for (let c = 0; c < lado; c++, i++) {
        const t = Math.min(1, Math.hypot(dx[c]!, dy) / ALCANCE_DA_NEVOA);
        saida[i] = Math.min(saida[i]!, t * t * (3 - 2 * t));
      }
    }
  }
  return saida;
}

/**
 * Passa por todos os pontos de um quadro que caem na grade, com o índice do ponto da grade logo acima e à esquerda e as
 * frações até o próximo. A conta de cada coluna é feita uma vez só: é o que faz o quadro sair em poucos milissegundos.
 */
function percorrer(g: Regiao, lado: number, z: number, x: number, y: number, fazer: (ponto: number, i: number, fx: number, fy: number) => void) {
  const colunas = new Int32Array(lado);
  const fracoes = new Float32Array(lado);
  for (let c = 0; c < lado; c++) {
    const gx = (lngDe(x + (c + 0.5) / lado, z) - g.oeste) / g.passoLng;
    const dentro = gx >= 0 && gx <= g.colunas - 1;
    colunas[c] = dentro ? Math.min(Math.floor(gx), g.colunas - 2) : -1;
    fracoes[c] = dentro ? gx - colunas[c]! : 0;
  }
  for (let l = 0; l < lado; l++) {
    const gy = (g.norte - latDe(y + (l + 0.5) / lado, z)) / g.passoLat;
    if (!(gy >= 0 && gy <= g.linhas - 1)) continue;
    const linha = Math.min(Math.floor(gy), g.linhas - 2);
    for (let c = 0; c < lado; c++) if (colunas[c]! >= 0) fazer(l * lado + c, linha * g.colunas + colunas[c]!, fracoes[c]!, gy - linha);
  }
}
const entre = (v: Float32Array, i: number, colunas: number, fx: number, fy: number) =>
  (v[i]! * (1 - fx) + v[i + 1]! * fx) * (1 - fy) + (v[i + colunas]! * (1 - fx) + v[i + colunas + 1]! * fx) * fy;

function quadroDeAltura({ grades }: Dados, fator: number, z: number, x: number, y: number): Promise<ImageBitmap> {
  const imagem = new ImageData(LADO_DA_ALTURA, LADO_DA_ALTURA);
  const d = imagem.data;
  // Formato "terrarium": metros + 32768, em três partes. Fora da região, altura zero.
  for (let i = 0; i < d.length; i += 4) {
    d[i] = 128;
    d[i + 3] = 255;
  }
  for (const g of gradesDoQuadro(grades, z, x, y))
    percorrer(g, LADO_DA_ALTURA, z, x, y, (ponto, i, fx, fy) => {
      const v = entre(g.desvios, i, g.colunas, fx, fy) * fator + 32768;
      d[ponto * 4] = v >> 8;
      d[ponto * 4 + 1] = v & 255;
      d[ponto * 4 + 2] = (v - Math.floor(v)) * 256;
    });
  return createImageBitmap(imagem);
}

function tela(lado: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = lado;
  return [canvas, canvas.getContext("2d")!];
}

/** Desenha só dentro dos talhões (o recorte segue o contorno de verdade em qualquer zoom) e escurece o que está em volta. */
function quadroNosTalhoes({ grades, contornos }: Dados, z: number, x: number, y: number, pintar: (f: CanvasRenderingContext2D, px: (lng: number) => number, py: (lat: number) => number) => void): Promise<ImageBitmap> {
  const [final, f] = tela(LADO_DA_COR);
  const longe = afastamento(grades, PONTOS_DE_COR, z, x, y);
  if (longe.some((v) => v < 1)) {
    const px = (lng: number) => (((lng + 180) / 360) * 2 ** z - x) * LADO_DA_COR;
    const py = (lat: number) => (yDe(lat, z) - y) * LADO_DA_COR;
    f.imageSmoothingQuality = "high";
    f.save();
    f.beginPath();
    const [oeste, leste, norte, sul] = [lngDe(x, z), lngDe(x + 1, z), latDe(y, z), latDe(y + 1, z)];
    for (const c of contornos) {
      if (c.oeste > leste || c.leste < oeste || c.sul > norte || c.norte < sul) continue;
      for (const anel of c.poligono.coordinates) {
        anel.forEach(([lng, lat], n) => {
          if (n === 0) f.moveTo(px(lng), py(lat));
          else f.lineTo(px(lng), py(lat));
        });
        f.closePath();
      }
    }
    f.clip();
    pintar(f, px, py);
    f.restore();
    const escuro = new ImageData(PONTOS_DE_COR, PONTOS_DE_COR);
    longe.forEach((v, i) => escuro.data.set([12, 20, 16, 255 * ESCURO_EM_VOLTA * (1 - v)], i * 4));
    // Numa tela só dela, nunca numa já usada: o Safari guarda o desenho acima para depois, e escrever por cima da
    // origem antes disso apagava as cores (só no iPhone; o Chrome desenha na hora).
    const [emVolta, v] = tela(PONTOS_DE_COR);
    v.putImageData(escuro, 0, 0);
    f.globalCompositeOperation = "destination-over";
    f.drawImage(emVolta, 0, 0, LADO_DA_COR, LADO_DA_COR);
  }
  return createImageBitmap(final);
}

function quadroDeCor(dados: Dados, z: number, x: number, y: number): Promise<ImageBitmap> {
  const { cores, escala } = dados;
  return quadroNosTalhoes(dados, z, x, y, (f) => {
    const cor = new ImageData(PONTOS_DE_COR, PONTOS_DE_COR);
    for (const g of gradesDoQuadro(dados.grades, z, x, y))
      percorrer(g, PONTOS_DE_COR, z, x, y, (ponto, i, fx, fy) => {
        const t = (entre(g.alturas, i, g.colunas, fx, fy) - escala.baixoM) / (escala.altoM - escala.baixoM);
        const tom = Math.round(Math.max(0, Math.min(1, t)) * (TONS - 1)) * 3;
        const p = ponto * 4;
        cor.data[p] = cores[tom]!;
        cor.data[p + 1] = cores[tom + 1]!;
        cor.data[p + 2] = cores[tom + 2]!;
        cor.data[p + 3] = 255;
      });
    const [menor, m] = tela(PONTOS_DE_COR);
    m.putImageData(cor, 0, 0);
    f.drawImage(menor, 0, 0, LADO_DA_COR, LADO_DA_COR);
  });
}

/** A água de cada região numa imagem só, um pixel por ponto: os quadros só a ampliam. */
const imagensDaAgua = (agua: Agua): Imagem[] =>
  agua.regioes.map((r) => {
    const canvas = document.createElement("canvas");
    canvas.width = r.colunas;
    canvas.height = r.linhas;
    const imagem = new ImageData(r.colunas, r.linhas);
    abrirPontosDaAgua(r).forEach((ponto, i) => {
      const cor = (agua.comparacao ? CORES_DA_COMPARACAO : CORES_DA_AGUA)[ponto];
      if (cor) imagem.data.set(cor, i * 4);
    });
    canvas.getContext("2d")!.putImageData(imagem, 0, 0);
    return { canvas, oeste: r.oeste, norte: r.norte, leste: r.oeste + r.colunas * r.passoLng, sul: r.norte - r.linhas * r.passoLat };
  });

const quadroDeAgua = (dados: Dados, z: number, x: number, y: number) =>
  quadroNosTalhoes(dados, z, x, y, (f, px, py) => {
    for (const { canvas, oeste, sul, leste, norte } of dados.agua ?? []) {
      const [x0, y0, w, h] = [px(oeste), py(norte), px(leste) - px(oeste), py(sul) - py(norte)];
      if (x0 > LADO_DA_COR || y0 > LADO_DA_COR || x0 + w < 0 || y0 + h < 0) continue;
      // De perto aparecem os pontos de 20 m como são: borrar daria uma precisão que a imagem não tem.
      f.imageSmoothingEnabled = w < canvas.width;
      f.drawImage(canvas, x0, y0, w, h);
    }
  });

function quadroDeNevoa({ grades }: Dados, z: number, x: number, y: number): Promise<ImageBitmap> {
  const imagem = new ImageData(PONTOS_DE_COR, PONTOS_DE_COR);
  afastamento(grades, PONTOS_DE_COR, z, x, y).forEach((v, i) => (imagem.data[i * 4 + 3] = 255 * v));
  return createImageBitmap(imagem);
}

maplibregl.addProtocol("relevo", async ({ url }) => {
  // relevo://altura/<versão>/<fator>/<z>/<x>/<y> ou relevo://cor/<versão>/1/<z>/<x>/<y>
  const [tipo, versao, fator, z, x, y] = url.slice("relevo://".length).split("/");
  const dados = guardados.get(versao!);
  if (!dados) throw new Error("relevo antigo");
  const quadro = [Number(z), Number(x), Number(y)] as const;
  return { data: await (tipo === "altura" ? quadroDeAltura(dados, Number(fator), ...quadro) : tipo === "nevoa" ? quadroDeNevoa(dados, ...quadro) : tipo === "agua" ? quadroDeAgua(dados, ...quadro) : quadroDeCor(dados, ...quadro)) };
});

/** Guarda o relevo para o mapa pedir os quadros e devolve as fontes prontas. `soltar` libera a memória. */
export function prepararRelevo(relevo: Relevo, contornos: Poligono[], fatorDaSombra: number) {
  const versao = String(proximo++);
  const { baixoM, altoM } = relevo.escala;
  const dados: Dados = {
    grades: relevo.regioes.map((r) => prepararRegiao(abrirRegiao(r))),
    cores: Uint8ClampedArray.from(Array.from({ length: TONS }, (_, i) => corDaAltitude(baixoM + ((altoM - baixoM) * i) / (TONS - 1), relevo.escala)).flat()),
    escala: relevo.escala,
    contornos: contornos.map((poligono) => {
      const anel = poligono.coordinates[0] ?? [];
      const lngs = anel.map((p) => p[0]!);
      const lats = anel.map((p) => p[1]!);
      return { poligono, oeste: Math.min(...lngs), leste: Math.max(...lngs), sul: Math.min(...lats), norte: Math.max(...lats) };
    }),
  };
  guardados.set(versao, dados);
  // Tudo termina na região: fora dela nenhum quadro é pedido, nem os nossos nem os da foto de satélite do 3D.
  const bounds: [number, number, number, number] = [
    Math.min(...relevo.regioes.map((r) => r.oeste)),
    Math.min(...relevo.regioes.map((r) => r.norte - (r.linhas - 1) * r.passoLat)),
    Math.max(...relevo.regioes.map((r) => r.oeste + (r.colunas - 1) * r.passoLng)),
    Math.max(...relevo.regioes.map((r) => r.norte)),
  ];
  // A foto e a névoa vão além do terreno, até o preto fechar.
  const folga = ALCANCE_DA_NEVOA - FAIXA_DA_BORDA;
  const folgaLng = ALCANCE_DA_NEVOA / Math.cos((bounds[1] * Math.PI) / 180) - FAIXA_DA_BORDA;
  const visivel: typeof bounds = [bounds[0] - folgaLng, bounds[1] - folga, bounds[2] + folgaLng, bounds[3] + folga];
  const altura = (fator: number): maplibregl.RasterDEMSourceSpecification => ({ type: "raster-dem", encoding: "terrarium", tiles: [`relevo://altura/${versao}/${fator}/{z}/{x}/{y}`], tileSize: LADO_DA_ALTURA, maxzoom: ZOOM_DA_ALTURA, bounds, attribution: "Relevo: Copernicus DEM" });
  return {
    terreno: altura(1),
    /** O mesmo relevo já aumentado, só para a sombra: numa fazenda plana a sombra do relevo real não aparece. */
    sombra: altura(fatorDaSombra),
    cor: { type: "raster", tiles: [`relevo://cor/${versao}/1/{z}/{x}/{y}`], tileSize: LADO_DA_COR, maxzoom: ZOOM_DA_COR, bounds: visivel } satisfies maplibregl.RasterSourceSpecification,
    nevoa: { type: "raster", tiles: [`relevo://nevoa/${versao}/1/{z}/{x}/{y}`], tileSize: 256, maxzoom: ZOOM_DA_NEVOA, bounds: visivel } satisfies maplibregl.RasterSourceSpecification,
    limites: visivel,
    /** A camada da água, sobre o mesmo terreno. Solta-se à parte: ela liga e desliga sem refazer o relevo. */
    agua: (agua: Agua) => {
      const daAgua = String(proximo++);
      guardados.set(daAgua, { ...dados, agua: imagensDaAgua(agua) });
      return { fonte: { type: "raster", tiles: [`relevo://agua/${daAgua}/1/{z}/{x}/{y}`], tileSize: LADO_DA_COR, maxzoom: ZOOM_DA_COR, bounds: visivel } satisfies maplibregl.RasterSourceSpecification, soltar: () => void guardados.delete(daAgua) };
    },
    soltar: () => void guardados.delete(versao),
  };
}
export type RelevoPreparado = ReturnType<typeof prepararRelevo>;
