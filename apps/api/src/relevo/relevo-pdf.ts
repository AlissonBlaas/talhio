import { crc32, deflateSync } from 'node:zlib';
import { abrirRegiao, altitudeEm, corDaAltitude, CORES_DO_RELEVO, CREDITO_DA_AGUA, CREDITO_DO_RELEVO, lavouraFechada, lugarLivre, meioFolgado, potreirosPorAltitude, type AguaDoTalhao, type Relevo, type TalhaoDoRelevo } from '@talhio/shared';
import PDFDocument from 'pdfkit';

import { diaLocal, FUSO } from '../shared/dia.js';
import { COR, desenharMarca, registrarFontes } from '../shared/pdf-da-marca.js';
import { AGUA, ESCONDIDO, MOLHADO, type AguaDaRegiao } from './agua.service.js';
import { CREDITO_DA_FOTO, type QuadroDaFoto } from './foto-de-fundo.js';

const M = 28;
const TOPO = 92;
const PE = 76;
const A4 = [595.28, 841.89] as const;
/** A folha dos mapas tem a largura do A4 deitado e a altura que a fazenda pede: nos dois tamanhos de A4 ela sairia miúda. */
const LARGURA_DO_MAPA = 841.89;
const ALTURAS_DO_MAPA = [595.28, 1190.55] as const;
/** Nitidez da foto de fundo: pontos da foto por ponto do papel (72 por polegada). */
const NITIDEZ = 3;
const COR_DA_AGUA: Record<number, [number, number, number]> = { [AGUA]: [25, 95, 255], [MOLHADO]: [110, 215, 250], [ESCONDIDO]: [205, 208, 210] };

type Caixa = { oeste: number; sul: number; leste: number; norte: number };
/** O papel e o pedaço do mapa que ele mostra. */
export type Moldura = { papel: [number, number]; caixa: Caixa; pontosPorGrau: { lng: number; lat: number }; pixelsPorGrau: number };
export type ParteDaFazenda = { talhoes: TalhaoDoRelevo[]; moldura: Moldura; foto: QuadroDaFoto[]; agua: AguaDaRegiao | null | 'indisponivel' };

/** O papel em que os talhões ocupam a folha, com a faixa do mapa cheia de lado a lado. */
export function molduraDoMapa(talhoes: Pick<TalhaoDoRelevo, 'contorno'>[]): Moldura {
  const pontos = talhoes.flatMap((t) => t.contorno.coordinates[0] ?? []);
  let [oeste, sul, leste, norte] = [Infinity, Infinity, -Infinity, -Infinity];
  for (const [lng, lat] of pontos) {
    oeste = Math.min(oeste, lng);
    leste = Math.max(leste, lng);
    sul = Math.min(sul, lat);
    norte = Math.max(norte, lat);
  }
  const meio = { lng: (oeste + leste) / 2, lat: (sul + norte) / 2 };
  const achatar = Math.cos((meio.lat * Math.PI) / 180);
  // Um talhão só não ocupa o papel inteiro: a foto em volta diz onde ele fica.
  const largura = Math.max((leste - oeste) * achatar, 0.004);
  const altura = Math.max(norte - sul, 0.004);
  const util = LARGURA_DO_MAPA - M * 2;
  const papel: [number, number] = [LARGURA_DO_MAPA, Math.max(ALTURAS_DO_MAPA[0], Math.min(ALTURAS_DO_MAPA[1], (util * altura) / largura + M * 2 + TOPO + PE))];
  const lat = Math.min(util / largura, (papel[1] - TOPO - PE - M * 2) / altura);
  const lng = lat * achatar;
  const [w, h] = [papel[0] / lng / 2, (papel[1] - TOPO - PE) / lat / 2];
  return { papel, caixa: { oeste: meio.lng - w, leste: meio.lng + w, sul: meio.lat - h, norte: meio.lat + h }, pontosPorGrau: { lng, lat }, pixelsPorGrau: lng * NITIDEZ };
}

/** PNG sem transparência, com três valores (vermelho, verde, azul) por ponto. */
export function png(rgb: Uint8Array, w: number, h: number): Buffer {
  const bloco = (tipo: string, corpo: Buffer) => {
    const miolo = Buffer.concat([Buffer.from(tipo, 'latin1'), corpo]);
    const saida = Buffer.alloc(miolo.length + 8);
    saida.writeUInt32BE(corpo.length, 0);
    miolo.copy(saida, 4);
    saida.writeUInt32BE(crc32(miolo), miolo.length + 4);
    return saida;
  };
  const cabeca = Buffer.alloc(13);
  cabeca.writeUInt32BE(w, 0);
  cabeca.writeUInt32BE(h, 4);
  cabeca.set([8, 2, 0, 0, 0], 8);
  // Cada linha guarda a diferença para o ponto da esquerda (filtro 1): foto comprime bem melhor.
  const linhas = Buffer.alloc((w * 3 + 1) * h);
  for (let y = 0; y < h; y++) {
    const i = y * (w * 3 + 1);
    linhas[i] = 1;
    for (let x = 0; x < w * 3; x++) linhas[i + 1 + x] = rgb[y * w * 3 + x]! - (x >= 3 ? rgb[y * w * 3 + x - 3]! : 0);
  }
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), bloco('IHDR', cabeca), bloco('IDAT', deflateSync(linhas)), bloco('IEND', Buffer.alloc(0))]);
}

const numero = (v: number, casas = 0) => v.toLocaleString('pt-BR', { minimumFractionDigits: casas, maximumFractionDigits: casas });
const porCento = (v: number) => (v > 0 && v < 1 ? '<1%' : `${numero(v)}%`);
const porExtenso = (dia: string) => new Date(`${dia}T12:00:00Z`).toLocaleDateString('pt-BR', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });

/**
 * O PDF do relevo e da água: para cada parte da fazenda, o mapa da altitude sobre a foto de satélite e o mapa da água na
 * última imagem que dá para ver; depois os potreiros e os talhões, do mais alto ao mais baixo.
 */
export async function gerarPdfDoRelevo(relevo: Relevo, partes: ParteDaFazenda[], agora: Date): Promise<Buffer> {
  const doc = new PDFDocument({ autoFirstPage: false, margin: 0, bufferPages: true, info: { Title: 'Relevo e água dos talhões', Author: 'Talhio' } });
  registrarFontes(doc);
  const pedacos: Buffer[] = [];
  doc.on('data', (p: Buffer) => pedacos.push(p));
  const pronto = new Promise<Buffer>((certo, falha) => {
    doc.on('end', () => certo(Buffer.concat(pedacos)));
    doc.on('error', falha);
  });
  const grades = relevo.regioes.map(abrirRegiao);
  const altitude = new Map(relevo.talhoes.map((t) => [t.talhaoId, t]));
  const media = new Map(relevo.talhoes.map((t) => [t.talhaoId, t.mediaM]));
  const hoje = diaLocal(agora);

  const linha = (texto: string, x: number, y: number, fonte: string, corpo: number, cor: string, opcoes: PDFKit.Mixins.TextOptions = {}) => doc.font(fonte).fontSize(corpo).fillColor(cor).text(texto, x, y, { lineBreak: false, ...opcoes });
  const cabecalho = (titulo: string, apoio: string) => {
    desenharMarca(doc, M, 18, 30);
    linha(titulo, M + 40, 15, 'titulo', 19, COR.mata);
    doc.font('texto').fontSize(9.5).fillColor(COR.suave).text(apoio, M + 40, 38, { width: doc.page.width - M * 2 - 40 });
  };
  const legenda = (itens: [string, [number, number, number]][], x: number, y: number) => {
    for (const [texto, cor] of itens) {
      doc.circle(x + 5, y + 6, 5).fillColor(cor).fill();
      linha(texto, x + 14, y, 'semi', 9.5, COR.tinta);
      x += 14 + doc.widthOfString(texto) + 18;
    }
  };

  /** A página de um mapa: papel, foto embaixo, contornos em cima. Devolve como passar de graus para o papel. */
  const mapa = ({ talhoes, moldura }: ParteDaFazenda, fundo: (x: (lng: number) => number, y: (lat: number) => number) => void, dentro: (x: (lng: number) => number, y: (lat: number) => number) => void) => {
    const { papel, caixa, pontosPorGrau } = moldura;
    doc.addPage({ size: papel, margin: 0 });
    doc.rect(0, 0, ...papel).fill(COR.papel);
    const x = (lng: number) => (lng - caixa.oeste) * pontosPorGrau.lng;
    const y = (lat: number) => TOPO + (caixa.norte - lat) * pontosPorGrau.lat;
    const altura = papel[1] - TOPO - PE;
    const tracar = (t: TalhaoDoRelevo) => {
      for (const anel of t.contorno.coordinates) {
        anel.forEach(([lng, lat], i) => (i === 0 ? doc.moveTo(x(lng), y(lat)) : doc.lineTo(x(lng), y(lat))));
        doc.closePath();
      }
    };
    doc.save();
    doc.rect(0, TOPO, papel[0], altura).clip();
    doc.rect(0, TOPO, papel[0], altura).fill('#1B241E');
    fundo(x, y);
    doc.save();
    talhoes.forEach(tracar);
    doc.clip();
    dentro(x, y);
    doc.restore();
    talhoes.forEach(tracar);
    doc.lineWidth(0.7).lineJoin('round').strokeColor('#FFFFFF').stroke();
    doc.restore();
    const caixas = new Map(
      talhoes.map((t) => {
        const anel = (t.contorno.coordinates[0] ?? []).map(([lng, lat]): [number, number] => [x(lng), y(lat)]);
        const xs = anel.map((p) => p[0]);
        const ys = anel.map((p) => p[1]);
        return [t.id, { anel, x0: Math.min(...xs), y0: Math.min(...ys), x1: Math.max(...xs), y1: Math.max(...ys) }];
      }),
    );
    const livre = lugarLivre(papel[0]);
    return {
      papel,
      /** O nome do potreiro no meio dos talhões dele, onde não cobre outro nome. */
      etiqueta: (ids: string[], texto: string) => {
        const deles = ids.flatMap((id) => caixas.get(id) ?? []);
        const px = deles.reduce((s, k) => s + k.x0 + k.x1, 0) / deles.length / 2;
        const py = deles.reduce((s, k) => s + k.y0 + k.y1, 0) / deles.length / 2;
        doc.font('rotulo').fontSize(6.8);
        const w = doc.widthOfString(texto) + 9;
        const desvio = [0, -12, 12, -24, 24, -36, 36].find((d) => livre(px, py + d, w, 11.5));
        if (desvio === undefined) return;
        doc.save().fillOpacity(0.88).roundedRect(px - w / 2, py + desvio - 5.75, w, 11.5, 5.75).fill(COR.mata).restore();
        linha(texto, px - w / 2 + 4.5, py + desvio - 4.3, 'rotulo', 6.8, '#FFFFFF');
      },
      /** Um número dentro do talhão, se couber. */
      numeroNo: (id: string, texto: string) => {
        const k = caixas.get(id);
        if (!k) return;
        const meio = meioFolgado(k.anel, k, (px, py) => dentroDoAnel(k.anel, px, py));
        const corpo = Math.max(3.6, Math.min(6.4, meio.folga * 1.2));
        const w = doc.font('rotulo').fontSize(corpo).widthOfString(texto);
        if (!livre(meio.x, meio.y, w + 1.5, corpo + 1)) return;
        const [tx, ty] = [meio.x - w / 2, meio.y - corpo * 0.62];
        doc.save().lineWidth(1.3).strokeColor('#FFFFFF').strokeOpacity(0.85).text(texto, tx, ty, { lineBreak: false, stroke: true, fill: false }).restore();
        linha(texto, tx, ty, 'rotulo', corpo, COR.mata);
      },
    };
  };
  const rodape = (papel: [number, number], textos: string[]) => {
    let y = papel[1] - PE + 9;
    for (const [i, texto] of textos.entries()) {
      doc.font(i === 0 ? 'semi' : 'texto').fontSize(i === 0 ? 8.6 : 7).fillColor(i === 0 ? COR.tinta : COR.suave).text(texto, M, y, { width: papel[0] - M * 2 });
      y = doc.y + 1.5;
    }
  };

  for (const parte of partes) {
    const { talhoes, moldura, foto, agua } = parte;
    const potreiros = potreirosPorAltitude(talhoes, media);
    const porArea = [...potreiros].sort((a, b) => b.areaHa - a.areaHa);
    const talhoesPorArea = [...talhoes].sort((a, b) => b.areaHa - a.areaHa);

    const doRelevo = mapa(
      parte,
      (x, y) => {
        // Um fio a mais em cada lado: sem isto alguns leitores mostram uma linha entre um quadro e outro.
        for (const q of foto) doc.image(q.foto, x(q.oeste), y(q.norte), { width: x(q.leste) - x(q.oeste) + 0.3, height: y(q.sul) - y(q.norte) + 0.3 });
        doc.save().fillOpacity(0.3).rect(0, 0, ...moldura.papel).fill('#0C1410').restore();
      },
      (x, y) => {
        const { oeste, norte, leste, sul } = moldura.caixa;
        const [w, h] = [Math.round(moldura.papel[0] / 1.2), Math.round((moldura.papel[1] - TOPO - PE) / 1.2)];
        const rgb = new Uint8Array(w * h * 3);
        for (let l = 0; l < h; l++)
          for (let c = 0; c < w; c++) {
            const lng = oeste + ((c + 0.5) / w) * (leste - oeste);
            const lat = norte - ((l + 0.5) / h) * (norte - sul);
            for (const g of grades) {
              const a = altitudeEm(g, lng, lat);
              if (a !== null) rgb.set(corDaAltitude(a, relevo.escala), (l * w + c) * 3);
            }
          }
        doc.save().fillOpacity(0.8).image(png(rgb, w, h), x(oeste), y(norte), { width: x(leste) - x(oeste), height: y(sul) - y(norte) }).restore();
      },
    );
    for (const p of porArea) if (p.ids.length > 1) doRelevo.etiqueta(p.ids, `${p.nome} · ${numero(p.mediaM, 1)} m`);
    for (const t of talhoesPorArea) doRelevo.numeroNo(t.id, numero(media.get(t.id)!, 1));
    cabecalho('Relevo dos talhões', 'Altitude média, em metros: na etiqueta a do potreiro, no número solto a do talhão. Norte para cima.');
    const barra = doc.linearGradient(M + 40, 0, M + 260, 0);
    CORES_DO_RELEVO.forEach((cor, i) => barra.stop(i / (CORES_DO_RELEVO.length - 1), `#${cor.map((v) => v.toString(16).padStart(2, '0')).join('')}`));
    doc.roundedRect(M + 40, 57, 220, 10, 5).fill(barra);
    linha(`Baixo, ${relevo.escala.baixoM} m`, M + 40, 71, 'semi', 9, COR.tinta);
    linha(`Alto, ${relevo.escala.altoM} m`, M + 160, 71, 'semi', 9, COR.tinta, { width: 100, align: 'right' });
    rodape(moldura.papel, ['Não é uma medida exata: a altitude tem um ponto a cada 30 m, com erro de alguns metros. Serve para comparar talhões, não para nivelar nem marcar taipa.', `A foto de fundo só mostra o lugar: junta imagens de dias diferentes e não é de hoje. ${CREDITO_DA_FOTO}. ${CREDITO_DO_RELEVO}.`]);

    if (agua && agua !== 'indisponivel') {
      const { quadro: q, pontos } = agua;
      const [w, h] = [q.colunas, q.linhas];
      const daFoto = new Uint8Array(w * h * 3);
      const clara = clarearFoto(agua);
      const comAgua = new Uint8Array(w * h * 3);
      for (let i = 0; i < pontos.length; i++) {
        const natural = [0, 1, 2].map((c) => clara(c, i)) as [number, number, number];
        // Em volta a foto fica mais escura, para os talhões se destacarem.
        daFoto.set(natural.map((v) => v * 0.6), i * 3);
        comAgua.set(COR_DA_AGUA[pontos[i]!] ?? natural, i * 3);
      }
      const lugar = (x: (lng: number) => number, y: (lat: number) => number) => [x(q.oeste), y(q.norte), { width: x(q.oeste + w * q.passoLng) - x(q.oeste), height: y(q.norte - h * q.passoLat) - y(q.norte) }] as const;
      const imagens = [...new Set(agua.diaDe.values())].sort().reverse();
      const atras = Math.max(0, Math.round((Date.parse(hoje) - Date.parse(agua.dia)) / 86_400_000));
      const quando = atras === 0 ? 'hoje' : atras === 1 ? 'ontem' : `há ${atras} dias`;
      const [umaSo, maisVelha] = [imagens.length === 1, imagens.at(-1)!];
      const daAgua = mapa(
        parte,
        (x, y) => doc.image(png(daFoto, w, h), ...lugar(x, y)),
        (x, y) => doc.image(png(comAgua, w, h), ...lugar(x, y)),
      );
      const area = new Map(talhoes.map((t) => [t.id, t.areaHa]));
      for (const p of porArea) {
        const doPotreiro = juntar(p.ids, agua, area);
        daAgua.etiqueta(p.ids, doPotreiro && lavouraFechada(doPotreiro) ? p.nome : `${p.nome} · ${doPotreiro ? porCento(doPotreiro.aguaPct) : 'nuvem'}`);
      }
      cabecalho('Água nos talhões', `${umaSo ? `Imagem de satélite do dia ${porExtenso(agua.dia)} (${quando})` : `A imagem sem nuvem mais nova de cada talhão, de ${porExtenso(maisVelha)} a ${porExtenso(agua.dia)}`}. Na etiqueta, a parte do potreiro com água à vista; sem número, a lavoura já fechou e esconde a água.`);
      legenda([['Água à vista', COR_DA_AGUA[AGUA]!], ['Solo molhado', COR_DA_AGUA[MOLHADO]!], ['Escondido por nuvem', COR_DA_AGUA[ESCONDIDO]!]], M + 40, 64);
      rodape(moldura.papel, [`Não é muito preciso: ${umaSo ? `a imagem é do dia ${porExtenso(agua.dia)}` : 'talhões vizinhos podem ser de dias diferentes (o dia de cada um está na lista)'} e a água pode ter mudado depois. Mostra o que se via de cima ${umaSo ? 'naquele dia' : 'no dia de cada um'}, seja chuva ou irrigação.`, `Um ponto a cada ${Math.round(q.passoLat * 111_320)} m. A lavoura já fechada esconde a água embaixo dela, e a nuvem esconde tudo (${porCento(agua.vistoPct)} da área dos talhões estava à vista). ${CREDITO_DA_AGUA}.`]);
    }
  }

  // As listas, do mais alto ao mais baixo.
  const [L, A] = A4;
  const larguraUtil = L - M * 2;
  const todos = partes.flatMap((p) => p.talhoes);
  const area = new Map(todos.map((t) => [t.id, t.areaHa]));
  const aguaDe = new Map(partes.flatMap((p) => (p.agua && p.agua !== 'indisponivel' ? p.talhoes.map((t) => [t.id, p.agua as AguaDaRegiao] as const) : [])));
  const aguaDos = (ids: string[]) => {
    const imagem = aguaDe.get(ids[0]!);
    return imagem ? juntar(ids, imagem, area) : null;
  };
  const diasDos = (ids: string[]) => [...new Set(ids.flatMap((id) => aguaDe.get(id)?.diaDe.get(id) ?? []))].sort();
  const dias = diasDos(todos.map((t) => t.id));
  const semAgua = partes.some((p) => p.agua === 'indisponivel') ? 'A imagem de satélite da água não respondeu agora: gere o PDF de novo mais tarde.' : partes.some((p) => p.agua === null) ? 'Água sem leitura: nenhuma imagem dos últimos 45 dias mostra os talhões sem nuvem.' : null;
  const apoio = [dias.length > 0 ? `Água na imagem ${dias.length === 1 ? `de ${porExtenso(dias[0]!)}` : 'mais nova de cada um, com o dia ao lado'}: não é muito precisa e pode ter mudado depois. "Fechada" = a lavoura esconde a água.` : null, semAgua].filter(Boolean).join(' ');

  type Coluna = { nome: string; x: number; w: number };
  let y = 0;
  const pagina = (titulo: string) => {
    doc.addPage({ size: [...A4], margin: 0 });
    doc.rect(0, 0, L, A).fill(COR.papel);
    cabecalho(titulo, apoio || 'Altitude média de cada um, em metros.');
    y = Math.max(66, doc.y + 8);
  };
  const cabeca = (colunas: Coluna[]) => {
    doc.roundedRect(M, y, larguraUtil, 19, 9.5).fill(COR.mata);
    colunas.forEach((c, i) => linha(c.nome, M + c.x, y + 5, 'rotulo', 8.5, COR.algodao, { width: c.w, align: i < 2 ? 'left' : 'right' }));
    y += 23;
  };
  const tabela = (titulo: string, colunas: Coluna[], linhas: { cor: number; celulas: string[] }[]) => {
    pagina(titulo);
    cabeca(colunas);
    linhas.forEach(({ cor, celulas }, i) => {
      if (y + 16 > A - 40) {
        pagina(titulo);
        cabeca(colunas);
      }
      if (i % 2 === 0) doc.roundedRect(M, y - 1.5, larguraUtil, 15.5, 7.75).fill(COR.algodao);
      celulas.forEach((texto, c) => linha(texto, M + colunas[c]!.x, y + 1, c === 1 ? 'semi' : 'texto', 9, COR.tinta, { width: colunas[c]!.w, height: 12, ellipsis: true, align: c < 2 ? 'left' : 'right' }));
      doc.circle(M + 40, y + 6, 4.5).fillColor(corDaAltitude(cor, relevo.escala)).fill();
      y += 15.5;
    });
  };
  const colunas: Coluna[] = [
    { nome: '', x: 10, w: 22 },
    { nome: 'Nome', x: 52, w: 132 },
    { nome: 'Área', x: 184, w: 52 },
    { nome: 'Média', x: 238, w: 42 },
    { nome: 'Menor e maior', x: 282, w: 72 },
    { nome: 'Com água', x: 356, w: 50 },
    { nome: 'Molhado', x: 408, w: 48 },
    { nome: 'Imagem de', x: 458, w: 68 },
  ];
  const diaEMes = (dia: string) => dia.slice(5).split('-').reverse().join('/');
  const daAgua = (ids: string[]) => {
    const a = aguaDos(ids);
    if (!a) return ['—', '—', '—'];
    const dele = diasDos(ids);
    const imagem = dele.length > 1 ? `${diaEMes(dele[0]!)} a ${diaEMes(dele.at(-1)!)}` : diaEMes(dele[0]!);
    return [...(lavouraFechada(a) ? ['fechada', '—'] : [porCento(a.aguaPct), porCento(a.molhadoPct)]), imagem];
  };
  const potreiros = potreirosPorAltitude(todos, media);
  if (potreiros.length > 1 && potreiros.some((p) => p.ids.length > 1))
    tabela(
      'Potreiros, do mais alto ao mais baixo',
      colunas,
      potreiros.map((p, i) => {
        const deles = p.ids.map((id) => altitude.get(id)!);
        return { cor: p.mediaM, celulas: [String(i + 1), p.nome, `${numero(p.areaHa, 1)} ha`, `${numero(p.mediaM, 1)} m`, `${numero(Math.min(...deles.map((d) => d.minM)), 1)} a ${numero(Math.max(...deles.map((d) => d.maxM)), 1)} m`, ...daAgua(p.ids)] };
      }),
    );
  tabela(
    'Talhões, do mais alto ao mais baixo',
    colunas,
    [...todos]
      .sort((a, b) => media.get(b.id)! - media.get(a.id)! || a.nome.localeCompare(b.nome, 'pt-BR'))
      .map((t, i) => {
        const d = altitude.get(t.id)!;
        return { cor: d.mediaM, celulas: [String(i + 1), t.nome, `${numero(t.areaHa, 1)} ha`, `${numero(d.mediaM, 1)} m`, `${numero(d.minM, 1)} a ${numero(d.maxM, 1)} m`, ...daAgua([t.id])] };
      }),
  );

  const gerado = agora.toLocaleString('pt-BR', { timeZone: FUSO, dateStyle: 'short', timeStyle: 'short' });
  const { start, count } = doc.bufferedPageRange();
  for (let i = 0; i < count; i++) {
    doc.switchToPage(start + i);
    const texto = `Gerado pelo Talhio em ${gerado}  ·  Página ${i + 1} de ${count}`;
    linha(texto, M, doc.page.height - 16, 'texto', 7, COR.suave, { width: doc.page.width - M * 2, align: 'right' });
  }
  doc.end();
  return pronto;
}

function dentroDoAnel(anel: [number, number][], px: number, py: number): boolean {
  let dentro = false;
  for (let i = 0, j = anel.length - 1; i < anel.length; j = i++) {
    const [xi, yi] = anel[i]!;
    const [xj, yj] = anel[j]!;
    if (yi > py !== yj > py && px < ((xj - xi) * (py - yi)) / (yj - yi) + xi) dentro = !dentro;
  }
  return dentro;
}

/** A água de vários talhões juntos, pesada pela área. Nulo = todos escondidos por nuvem. */
function juntar(ids: string[], agua: AguaDaRegiao, area: Map<string, number>): AguaDoTalhao | null {
  let [peso, comAgua, molhado, coberto] = [0, 0, 0, 0];
  for (const id of ids) {
    const lido = agua.porTalhao.get(id);
    if (!lido) continue;
    const ha = Math.max(area.get(id) ?? 0, 0.01);
    peso += ha;
    comAgua += lido.aguaPct * ha;
    molhado += lido.molhadoPct * ha;
    coberto += lido.fechadoPct * ha;
  }
  return peso === 0 ? null : { aguaPct: comAgua / peso, molhadoPct: molhado / peso, fechadoPct: coberto / peso };
}

/** A foto do dia com o contraste aberto (ela vem escura), medido só onde não há nuvem. */
function clarearFoto({ foto, pontos }: AguaDaRegiao): (camada: number, i: number) => number {
  const amostra: number[] = [];
  for (let i = 0; i < pontos.length; i += 23) if (pontos[i] !== ESCONDIDO) amostra.push((foto[0]![i]! + foto[1]![i]! + foto[2]![i]!) / 3);
  amostra.sort((a, b) => a - b);
  const baixo = (amostra[Math.floor(amostra.length * 0.01)] ?? 0) * 0.7;
  const alto = (amostra[Math.floor(amostra.length * 0.97)] ?? 255) * 1.12;
  return (camada, i) => 255 * Math.max(0, Math.min(1, (foto[camada]![i]! - baixo) / Math.max(1, alto - baixo))) ** 0.78;
}
