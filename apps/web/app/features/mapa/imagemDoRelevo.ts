import { CORES_DO_RELEVO, CREDITO_DO_RELEVO, abrirRegiao, altitudeEm, corDaAltitude, type Relevo } from "@talhio/shared";

import { decimal } from "~/shared/lib/formato";

import { potreirosPorAltitude, type TalhaoDoRelevo } from "./potreiros";

const MAIOR_LADO = 3600;
const MARGEM = 120;
const TOPO = 330;
const PE = 130;
const LETRA = 'Outfit, "Nunito Sans", sans-serif';

type Caixa = { x0: number; y0: number; x1: number; y1: number };
const sePegam = (a: Caixa, b: Caixa) => a.x0 < b.x1 && a.x1 > b.x0 && a.y0 < b.y1 && a.y1 > b.y0;

/** O ponto mais folgado dentro do talhão (o mais longe da borda, numa malha de 16 x 16) e essa folga, em pixels. */
function meioFolgado(anel: [number, number][], { x0, y0, x1, y1 }: Caixa, dentro: (x: number, y: number) => boolean) {
  const melhor = { x: (x0 + x1) / 2, y: (y0 + y1) / 2, folga: 0 };
  for (let l = 0; l < 16; l++)
    for (let k = 0; k < 16; k++) {
      const [px, py] = [x0 + ((k + 0.5) / 16) * (x1 - x0), y0 + ((l + 0.5) / 16) * (y1 - y0)];
      if (!dentro(px, py)) continue;
      let folga = Infinity;
      for (let i = 1; i < anel.length; i++) {
        const [ax, ay] = anel[i - 1]!;
        const [bx, by] = anel[i]!;
        const t = Math.max(0, Math.min(1, ((px - ax) * (bx - ax) + (py - ay) * (by - ay)) / ((bx - ax) ** 2 + (by - ay) ** 2 || 1)));
        folga = Math.min(folga, Math.hypot(px - ax - t * (bx - ax), py - ay - t * (by - ay)));
      }
      if (folga > melhor.folga) Object.assign(melhor, { x: px, y: py, folga });
    }
  return melhor;
}

/**
 * A fazenda inteira numa imagem só, vista de cima com o norte para cima: cada talhão na cor da altitude, com a
 * altitude média, e cada potreiro (grupo) com o nome e a média dele. Sem a foto de satélite, para imprimir e mandar no WhatsApp com leitura fácil.
 */
export async function imagemDoRelevo(relevo: Relevo, talhoes: TalhaoDoRelevo[]): Promise<Blob> {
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
  const escala = MAIOR_LADO / Math.max((leste - oeste) * achatar, norte - sul);
  const desenhoLargura = (leste - oeste) * achatar * escala;
  const largura = Math.round(Math.max(1900, desenhoLargura + MARGEM * 2));
  const altura = Math.round((norte - sul) * escala + TOPO + PE);
  const esquerda = (largura - desenhoLargura) / 2;
  const x = (lng: number) => esquerda + (lng - oeste) * achatar * escala;
  const y = (lat: number) => TOPO + (norte - lat) * escala;

  const canvas = document.createElement("canvas");
  canvas.width = largura;
  canvas.height = altura;
  const c = canvas.getContext("2d")!;
  c.fillStyle = "#FBFAF4";
  c.fillRect(0, 0, largura, altura);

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

  // A cor de cada talhão: um quadro pequeno (um ponto a cada 6 px) ampliado e recortado no contorno.
  const PASSO = 6;
  for (const { caminho, x0, y0, x1, y1 } of caminhos) {
    const w = Math.max(2, Math.ceil((x1 - x0) / PASSO));
    const h = Math.max(2, Math.ceil((y1 - y0) / PASSO));
    const pontos = new ImageData(w, h);
    for (let l = 0; l < h; l++)
      for (let k = 0; k < w; k++) {
        const lng = oeste + (x0 + (k + 0.5) * PASSO - esquerda) / (achatar * escala);
        const lat = norte - (y0 + (l + 0.5) * PASSO - TOPO) / escala;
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
  const ocupados: Caixa[] = [];
  const reservar = (px: number, py: number, w: number, h: number) => {
    const caixa = { x0: px - w / 2, y0: py - h / 2, x1: px + w / 2, y1: py + h / 2 };
    if (caixa.x0 < 0 || caixa.x1 > largura || ocupados.some((o) => sePegam(o, caixa))) return false;
    ocupados.push(caixa);
    return true;
  };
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
  c.fillText(CREDITO_DO_RELEVO, MARGEM, altura - 32, largura - MARGEM * 2);

  return new Promise((certo, falha) => canvas.toBlob((b) => (b ? certo(b) : falha(new Error("imagem vazia"))), "image/png"));
}
