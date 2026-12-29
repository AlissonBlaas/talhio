import { CORES_DO_RELEVO, CREDITO_DO_RELEVO, abrirRegiao, altitudeEm, corDaAltitude, lugarLivre, meioFolgado, potreirosPorAltitude, type Relevo, type TalhaoDoRelevo } from "@talhio/shared";

import { CREDITO_DA_FOTO, lerFotoDeSatelite } from "~/mapa-motor";
import { decimal } from "~/shared/lib/formato";

const MAIOR_LADO = 3600;
const MARGEM = 120;
const TOPO = 330;
const PE = 130;
/** O iPhone não desenha imagem com mais pontos que isto. */
const PONTOS_MAXIMOS = 16_000_000;
/** A cor do relevo deixa a foto aparecer um pouco por baixo; em volta, a foto escurece para os talhões se destacarem. */
const FORCA_DA_COR = 0.8;
const ESCURO_EM_VOLTA = 0.35;
const LETRA = 'Outfit, "Nunito Sans", sans-serif';

/**
 * A fazenda inteira numa imagem só, vista de cima com o norte para cima: cada talhão na cor da altitude, com a
 * altitude média, e cada potreiro (grupo) com o nome e a média dele, sobre a foto de satélite do mapa. Sai em JPEG (em
 * PNG a foto passaria de 20 MB); `emPng` é para o aplicativo que só sabe compartilhar PNG, com metade do tamanho.
 */
export async function imagemDoRelevo(relevo: Relevo, talhoes: TalhaoDoRelevo[], { emPng = false } = {}): Promise<Blob> {
  await Promise.all([document.fonts.load(`700 40px Outfit`), document.fonts.load(`600 40px Outfit`)]).catch(() => {});
  const grades = relevo.regioes.map(abrirRegiao);
  const media = new Map(relevo.talhoes.map((t) => [t.talhaoId, t.mediaM]));
  const comLeitura = talhoes.filter((t) => media.has(t.id));
  let [oeste, sul, leste, norte] = [Infinity, Infinity, -Infinity, -Infinity];
  for (const t of comLeitura)
    for (const [lng, lat] of t.contorno.coordinates[0] ?? []) {
      oeste = Math.min(oeste, lng);
      leste = Math.max(leste, lng);
      sul = Math.min(sul, lat);
      norte = Math.max(norte, lat);
    }
  if (!Number.isFinite(oeste)) throw new Error("nenhum talhão com altitude");

  // Grau de longitude mais curto que o de latitude, pela posição da fazenda.
  const achatar = Math.cos((((sul + norte) / 2) * Math.PI) / 180);
  const medidas = (e: number) => [Math.round(Math.max(1900, (leste - oeste) * achatar * e + MARGEM * 2)), Math.round((norte - sul) * e + MARGEM * 2 + TOPO + PE)] as const;
  let escala = MAIOR_LADO / Math.max((leste - oeste) * achatar, norte - sul);
  while (medidas(escala)[0] * medidas(escala)[1] > PONTOS_MAXIMOS) escala *= 0.97;
  const desenhoLargura = (leste - oeste) * achatar * escala;
  const [largura, altura] = medidas(escala);
  const esquerda = (largura - desenhoLargura) / 2;
  const x = (lng: number) => esquerda + (lng - oeste) * achatar * escala;
  const y = (lat: number) => TOPO + MARGEM + (norte - lat) * escala;

  const canvas = document.createElement("canvas");
  canvas.width = largura;
  canvas.height = altura;
  const c = canvas.getContext("2d")!;
  c.fillStyle = "#FBFAF4";
  c.fillRect(0, 0, largura, altura);

  // A foto ocupa a faixa entre o título e o rodapé, de lado a lado.
  const lngEm = (px: number) => oeste + (px - esquerda) / (achatar * escala);
  const latEm = (py: number) => norte - (py - TOPO - MARGEM) / escala;
  c.save();
  c.beginPath();
  c.rect(0, TOPO, largura, altura - TOPO - PE);
  c.clip();
  await lerFotoDeSatelite([lngEm(0), latEm(altura - PE), lngEm(largura), latEm(TOPO)], achatar * escala, (q) => {
    // Cantos em pixels inteiros: senão aparece uma linha clara entre um quadro e outro.
    const [x0, y0] = [Math.floor(x(q.oeste)), Math.floor(y(q.norte))];
    c.drawImage(q.foto, x0, y0, Math.floor(x(q.leste)) - x0, Math.floor(y(q.sul)) - y0);
  });
  c.restore();

  const caminhos = comLeitura.map((t) => {
    const caminho = new Path2D();
    let [x0, y0, x1, y1] = [Infinity, Infinity, -Infinity, -Infinity];
    for (const anel of t.contorno.coordinates) {
      anel.forEach(([lng, lat], i) => {
        const [px, py] = [x(lng), y(lat)];
        if (i === 0) caminho.moveTo(px, py);
        else caminho.lineTo(px, py);
        x0 = Math.min(x0, px);
        x1 = Math.max(x1, px);
        y0 = Math.min(y0, py);
        y1 = Math.max(y1, py);
      });
      caminho.closePath();
    }
    return { talhao: t, caminho, x0, y0, x1, y1 };
  });

  c.fillStyle = `rgba(12,20,16,${ESCURO_EM_VOLTA})`;
  c.fillRect(0, TOPO, largura, altura - TOPO - PE);

  // A cor de cada talhão: um quadro pequeno (um ponto a cada 6 px) ampliado e recortado no contorno.
  const PASSO = 6;
  for (const { caminho, x0, y0, x1, y1 } of caminhos) {
    const w = Math.max(2, Math.ceil((x1 - x0) / PASSO));
    const h = Math.max(2, Math.ceil((y1 - y0) / PASSO));
    const pontos = new ImageData(w, h);
    for (let l = 0; l < h; l++)
      for (let k = 0; k < w; k++) {
        const lng = lngEm(x0 + (k + 0.5) * PASSO);
        const lat = latEm(y0 + (l + 0.5) * PASSO);
        for (const g of grades) {
          const a = altitudeEm(g, lng, lat);
          if (a !== null) pontos.data.set([...corDaAltitude(a, relevo.escala), 255], (l * w + k) * 4);
        }
      }
    const quadro = document.createElement("canvas");
    quadro.width = w;
    quadro.height = h;
    quadro.getContext("2d")!.putImageData(pontos, 0, 0);
    c.save();
    c.clip(caminho);
    c.globalAlpha = FORCA_DA_COR;
    c.drawImage(quadro, x0, y0, w * PASSO, h * PASSO);
    c.restore();
  }
  c.strokeStyle = "#FFFFFF";
  c.lineWidth = 5;
  c.lineJoin = "round";
  for (const { caminho } of caminhos) c.stroke(caminho);

  // Primeiro a etiqueta de cada potreiro, depois a altitude de cada talhão onde sobra lugar: nada fica por cima de nada.
  c.textAlign = "center";
  c.textBaseline = "middle";
  const reservar = lugarLivre(largura);
  const porId = new Map(caminhos.map((k) => [k.talhao.id, k]));
  const potreiros = potreirosPorAltitude(comLeitura, media).filter((p) => p.ids.length > 1);
  for (const p of [...potreiros].sort((a, b) => b.areaHa - a.areaHa)) {
    const caixas = p.ids.map((id) => porId.get(id)!);
    const px = caixas.reduce((soma, k) => soma + k.x0 + k.x1, 0) / caixas.length / 2;
    const py = caixas.reduce((soma, k) => soma + k.y0 + k.y1, 0) / caixas.length / 2;
    const texto = `${p.nome} · ${decimal(p.mediaM)} m`;
    c.font = `700 34px ${LETRA}`;
    const w = c.measureText(texto).width + 36;
    const lugar = [0, -60, 60, -120, 120, -180, 180].find((desvio) => reservar(px, py + desvio, w, 56));
    if (lugar === undefined) continue;
    c.fillStyle = "rgba(21,50,31,0.9)";
    c.beginPath();
    c.roundRect(px - w / 2, py + lugar - 28, w, 56, 28);
    c.fill();
    c.fillStyle = "#FFFFFF";
    c.fillText(texto, px, py + lugar + 2);
  }
  c.lineWidth = 7;
  c.strokeStyle = "rgba(255,255,255,0.85)";
  c.fillStyle = "#15321F";
  for (const k of [...caminhos].sort((a, b) => b.talhao.areaHa - a.talhao.areaHa)) {
    const anel = (k.talhao.contorno.coordinates[0] ?? []).map(([lng, lat]): [number, number] => [x(lng), y(lat)]);
    const meio = meioFolgado(anel, k, (px, py) => c.isPointInPath(k.caminho, px, py));
    const corpo = Math.max(20, Math.min(36, meio.folga * 1.2));
    const texto = decimal(media.get(k.talhao.id)!);
    c.font = `700 ${corpo}px ${LETRA}`;
    if (!reservar(meio.x, meio.y, c.measureText(texto).width + 8, corpo + 4)) continue;
    c.strokeText(texto, meio.x, meio.y);
    c.fillText(texto, meio.x, meio.y);
  }

  c.textAlign = "left";
  c.textBaseline = "alphabetic";
  c.fillStyle = "#15321F";
  c.font = `700 84px ${LETRA}`;
  c.fillText("Altitude dos talhões", MARGEM, 140);
  c.fillStyle = "#5F564C";
  c.font = `400 38px ${LETRA}`;
  c.fillText("Altitude média, em metros: na etiqueta a do potreiro, no número solto a do talhão. Norte para cima.", MARGEM, 200);
  const barra = c.createLinearGradient(MARGEM, 0, MARGEM + 800, 0);
  CORES_DO_RELEVO.forEach((cor, i) => barra.addColorStop(i / (CORES_DO_RELEVO.length - 1), `rgb(${cor.join(",")})`));
  c.fillStyle = barra;
  c.beginPath();
  c.roundRect(MARGEM, 232, 800, 34, 17);
  c.fill();
  c.fillStyle = "#26201A";
  c.font = `600 36px ${LETRA}`;
  c.fillText(`Baixo, ${relevo.escala.baixoM} m`, MARGEM, 312);
  c.textAlign = "right";
  c.fillText(`Alto, ${relevo.escala.altoM} m`, MARGEM + 800, 312);
  c.textAlign = "left";
  c.fillStyle = "#5F564C";
  c.font = `400 24px ${LETRA}`;
  c.fillText("Um ponto a cada 30 m, com erro de alguns metros: serve para comparar talhões, não para nivelar. Feito no Talhio.", MARGEM, altura - 68);
  c.fillText(`${CREDITO_DO_RELEVO}. ${CREDITO_DA_FOTO}`, MARGEM, altura - 32, largura - MARGEM * 2);

  let pronta = canvas;
  if (emPng) {
    pronta = document.createElement("canvas");
    pronta.width = Math.round(largura / 2);
    pronta.height = Math.round(altura / 2);
    const menor = pronta.getContext("2d")!;
    menor.imageSmoothingQuality = "high";
    menor.drawImage(canvas, 0, 0, pronta.width, pronta.height);
  }
  return new Promise((certo, falha) => pronta.toBlob((b) => (b ? certo(b) : falha(new Error("imagem vazia"))), emPng ? "image/png" : "image/jpeg", 0.88));
}
