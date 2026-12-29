import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { NOME_DA_OPERACAO_DO_PLANO, type Relatorio } from '@talhio/shared';
import PDFDocument from 'pdfkit';
import { FUSO } from '../shared/dia.js';

/** Cores da marca, as mesmas do aplicativo e do site. */
const COR = { mata: '#15321F', milho: '#E7B31F', folha: '#3F7A2C', algodao: '#F1F2EC', papel: '#FBFAF4', giz: '#D6D9CC', tinta: '#26201A', suave: '#5F564C', alerta: '#B42318' } as const;

/**
 * Cor de cada operação na rosca: segue a operação, nunca a posição na lista, e lembra as cores do mapa (plantio laranja,
 * pulverização azul, colheita verde). Separáveis também para quem não distingue verde e vermelho; o nome vai sempre ao lado.
 */
const COR_DA_OPERACAO = { preparo: '#94501A', adubacao: '#8E6BBF', plantio: '#E07B2A', pulverizacao: '#3F8FD0', colheita: COR.folha } as const;

const require = createRequire(import.meta.url);
const arquivoDeFonte = (pacote: string, nome: string) => join(dirname(require.resolve(`${pacote}/package.json`)), 'files', nome);

/** Outfit nos títulos e Nunito Sans no texto. Se os arquivos faltarem, cai para a Helvetica embutida. */
function registrarFontes(doc: PDFKit.PDFDocument) {
  try {
    doc.registerFont('titulo', arquivoDeFonte('@fontsource/outfit', 'outfit-latin-800-normal.woff'));
    doc.registerFont('rotulo', arquivoDeFonte('@fontsource/outfit', 'outfit-latin-700-normal.woff'));
    doc.registerFont('texto', arquivoDeFonte('@fontsource/nunito-sans', 'nunito-sans-latin-400-normal.woff'));
    doc.registerFont('semi', arquivoDeFonte('@fontsource/nunito-sans', 'nunito-sans-latin-600-normal.woff'));
  } catch {
    doc.registerFont('titulo', 'Helvetica-Bold');
    doc.registerFont('rotulo', 'Helvetica-Bold');
    doc.registerFont('texto', 'Helvetica');
    doc.registerFont('semi', 'Helvetica-Bold');
  }
}

const numero = (v: number, casas = 0) => v.toLocaleString('pt-BR', { maximumFractionDigits: casas });
const ha = (v: number) => `${numero(v, v < 100 ? 1 : 0)} ha`;
function duracao(min: number) {
  const h = Math.floor(min / 60);
  const m = Math.round(min % 60);
  return h === 0 ? `${m} min` : m === 0 ? `${h} h` : `${h}h${String(m).padStart(2, '0')}`;
}
const data = (dia: string, opcoes: Intl.DateTimeFormatOptions) => new Date(`${dia}T12:00:00Z`).toLocaleDateString('pt-BR', { ...opcoes, timeZone: 'UTC' });
const semTipo = (nome: string) => nome.replace(/^(Trator|Pulverizador|Colheitadeira)\s+/, '');

/**
 * A figura de um talhão num quadrado de `lado` pontos: o contorno e, recortado por ele, o chão coberto (a mesma
 * miniatura que o app desenha). Faixas de células vizinhas na mesma linha saem como um retângulo só.
 */
function desenharTalhao(doc: PDFKit.PDFDocument, t: Relatorio['talhoesTrabalhados'][number], x0: number, y0: number, lado: number): void {
  const lngs = t.contorno.map((p) => p[0]);
  const lats = t.contorno.map((p) => p[1]);
  const lngMin = Math.min(...lngs);
  const latMin = Math.min(...lats);
  const latMax = Math.max(...lats);
  // Um grau de longitude é mais curto que um de latitude: sem isto o talhão sairia esticado para os lados.
  const achatar = Math.cos((((latMin + latMax) / 2) * Math.PI) / 180);
  const larguraDoTalhao = (Math.max(...lngs) - lngMin) * achatar;
  const alturaDoTalhao = latMax - latMin;
  if (!(larguraDoTalhao > 0) || !(alturaDoTalhao > 0)) return;
  const escala = (lado - 4) / Math.max(larguraDoTalhao, alturaDoTalhao);
  const px = (lng: number) => x0 + 2 + (lado - 4 - larguraDoTalhao * escala) / 2 + (lng - lngMin) * achatar * escala;
  const py = (lat: number) => y0 + 2 + (lado - 4 - alturaDoTalhao * escala) / 2 + (latMax - lat) * escala;
  const contorno = () => {
    t.contorno.forEach(([lng, lat], i) => (i === 0 ? doc.moveTo(px(lng), py(lat)) : doc.lineTo(px(lng), py(lat))));
    return doc.closePath();
  };
  contorno().fill(COR.giz);
  const m = t.miniatura;
  if (m) {
    const bits = Buffer.from(m.mapa, 'base64');
    const coberta = (l: number, c: number) => ((bits[(l * m.colunas + c) >> 3] ?? 0) & (1 << ((l * m.colunas + c) & 7))) !== 0;
    doc.save();
    contorno().clip();
    for (let l = 0; l < m.linhas; l++) {
      for (let c = 0; c < m.colunas; c++) {
        if (!coberta(l, c)) continue;
        let fim = c;
        while (fim + 1 < m.colunas && coberta(l, fim + 1)) fim++;
        doc.rect(px(m.lng0 + c * m.lngPorCelula), py(m.lat0 + (l + 1) * m.latPorCelula), (fim - c + 1) * m.lngPorCelula * achatar * escala + 0.4, m.latPorCelula * escala + 0.4).fill(COR.folha);
        c = fim;
      }
    }
    doc.restore();
  }
  contorno().lineWidth(1).strokeColor(COR.mata).stroke();
}

export const TITULO_DO_PERIODO = { dia: 'Relatório do dia', semana: 'Relatório da semana', mes: 'Relatório do mês', intervalo: 'Relatório do período' } as const;

/** "terça-feira, 10 de novembro de 2026", "4 a 10 de novembro de 2026" ou "novembro de 2026". */
export function rotuloDoPeriodoPdf(r: Pick<Relatorio, 'periodo' | 'inicio' | 'fim'>): string {
  if (r.periodo === 'dia') return data(r.fim, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
  if (r.periodo === 'mes') return data(r.inicio, { month: 'long', year: 'numeric' }) + ` · dias ${Number(r.inicio.slice(8))} a ${Number(r.fim.slice(8))}`;
  if (r.inicio === r.fim) return data(r.fim, { day: 'numeric', month: 'long', year: 'numeric' });
  const mesmoMes = r.inicio.slice(0, 7) === r.fim.slice(0, 7);
  // Período livre que vira o ano mostra o ano nas duas pontas.
  const comeco = mesmoMes ? String(Number(r.inicio.slice(8))) : data(r.inicio, r.inicio.slice(0, 4) === r.fim.slice(0, 4) ? { day: 'numeric', month: 'long' } : { day: 'numeric', month: 'long', year: 'numeric' });
  return `${comeco} a ${data(r.fim, { day: 'numeric', month: 'long', year: 'numeric' })}`;
}

/** Símbolo do Talhio: quatro passadas num quadrado de milho (três feitas, uma por fazer). */
function desenharMarca(doc: PDFKit.PDFDocument, x: number, y: number, tamanho: number) {
  const k = tamanho / 24;
  const p = (a: number, b: number): [number, number] => [x + a * k, y + b * k];
  doc.save();
  doc.roundedRect(x + k, y + k, 22 * k, 22 * k, 7 * k).fill(COR.milho);
  doc.lineWidth(2.2 * k).lineCap('round').strokeColor(COR.mata);
  for (const [a, b, c, d] of [
    [4.5, 19.5, 9, 4.5],
    [8.5, 19.5, 13, 4.5],
    [12.5, 19.5, 17, 4.5],
  ] as const) doc.moveTo(...p(a, b)).lineTo(...p(c, d)).stroke();
  doc.dash(0.1, { space: 3.6 * k }).moveTo(...p(16.5, 19.5)).lineTo(...p(20, 7.5)).stroke().undash();
  doc.restore();
}

/** Um pedaço de círculo, de `de` a `ate` (0 a 1, a partir do alto, no sentido do relógio), pronto para o traço. */
function arco(doc: PDFKit.PDFDocument, cx: number, cy: number, raio: number, de: number, ate: number) {
  const ponto = (t: number) => `${(cx + raio * Math.sin(t * 2 * Math.PI)).toFixed(3)} ${(cy - raio * Math.cos(t * 2 * Math.PI)).toFixed(3)}`;
  return doc.path(`M ${ponto(de)} A ${raio} ${raio} 0 ${ate - de > 0.5 ? 1 : 0} 1 ${ponto(ate)}`);
}

/** Anel com a fatia de um total e o número no meio, o mesmo desenho do aplicativo e do painel. `pct` nulo = sem leitura. */
function desenharAnel(doc: PDFKit.PDFDocument, cx: number, cy: number, raio: number, pct: number | null, cor: string) {
  const traco = raio * 0.32;
  const meio = raio - traco / 2;
  const fatia = Math.min(100, Math.max(0, pct ?? 0)) / 100;
  doc.save();
  doc.lineWidth(traco).circle(cx, cy, meio).strokeColor(COR.giz).stroke();
  if (fatia >= 0.995) doc.circle(cx, cy, meio).strokeColor(cor).stroke();
  // As pontas redondas somam meio traço de cada lado: a fatia é encurtada para o anel não parecer mais cheio do que é.
  else if (fatia > 0) {
    const ponta = traco / 2 / (2 * Math.PI * meio);
    const redonda = fatia > ponta * 2;
    arco(doc, cx, cy, meio, redonda ? ponta : 0, redonda ? fatia - ponta : fatia).lineCap(redonda ? 'round' : 'butt').strokeColor(cor).stroke();
  }
  doc.restore();
  const texto = pct === null ? '—' : pct > 0 && pct < 1 ? '<1%' : `${numero(pct)}%`;
  const corpo = raio * 0.5;
  doc.font('titulo').fontSize(corpo).fillColor(COR.tinta).text(texto, cx - raio, cy - corpo * 0.62, { width: raio * 2, align: 'center', lineBreak: false });
}

/** Rosca dividida em partes, com um respiro entre elas. O texto do meio (o total) fica com quem chama. */
function desenharRosca(doc: PDFKit.PDFDocument, cx: number, cy: number, raio: number, partes: { valor: number; cor: string }[]) {
  const traco = raio * 0.32;
  const meio = raio - traco / 2;
  const visiveis = partes.filter((p) => p.valor > 0);
  const total = visiveis.reduce((soma, p) => soma + p.valor, 0);
  doc.save();
  doc.lineWidth(traco).lineCap('butt');
  if (visiveis.length <= 1) doc.circle(cx, cy, meio).strokeColor(visiveis[0]?.cor ?? COR.giz).stroke();
  else {
    const respiro = 1 / (2 * Math.PI * meio);
    let de = 0;
    for (const p of visiveis) {
      const ate = de + p.valor / total;
      if (ate - de > respiro * 2) arco(doc, cx, cy, meio, de + respiro, ate - respiro).strokeColor(p.cor).stroke();
      else arco(doc, cx, cy, meio, de, ate).strokeColor(p.cor).stroke();
      de = ate;
    }
  }
  doc.restore();
}

const variacao = (valor: number, anterior: number) => (anterior > 0 ? Math.round(((valor - anterior) / anterior) * 100) : null);

/**
 * PDF do relatório: cabeçalho com a marca, resumo, indicadores, gráfico por dia e por máquina.
 * Todos os números vêm prontos do `Relatorio`; aqui só se desenha.
 */
export function gerarPdfDoRelatorio(r: Relatorio, agora = new Date()): Promise<Buffer> {
  const doc = new PDFDocument({ size: 'A4', margin: 0, bufferPages: true, info: { Title: `${TITULO_DO_PERIODO[r.periodo]} · ${r.fazendaNome}`, Author: 'Talhio' } });
  registrarFontes(doc);
  const partes: Buffer[] = [];
  doc.on('data', (p: Buffer) => partes.push(p));
  const pronto = new Promise<Buffer>((resolve, reject) => {
    doc.on('end', () => resolve(Buffer.concat(partes)));
    doc.on('error', reject);
  });

  const L = doc.page.width;
  const M = 40;
  const largura = L - M * 2;
  const fundoDaPagina = () => doc.rect(0, 0, L, doc.page.height).fill(COR.algodao);
  fundoDaPagina();
  doc.on('pageAdded', fundoDaPagina);

  // Cabeçalho verde com cantos de baixo arredondados.
  doc.roundedRect(0, -30, L, 175, 30).fill(COR.mata);
  desenharMarca(doc, M, 30, 30);
  doc.font('titulo').fontSize(22).fillColor(COR.algodao).text('talhio', M + 40, 34, { lineBreak: false });
  doc.font('semi').fontSize(10).fillColor('#CFDCC9').text(TITULO_DO_PERIODO[r.periodo], M, 38, { width: largura, align: 'right' });
  // Nome comprido ("Granja Mangueira Agropecuária") não é cortado: a letra diminui até caber. Só abaixo de 16 entra "…".
  doc.font('titulo');
  let corpoDoNome = 30;
  while (corpoDoNome > 16 && doc.fontSize(corpoDoNome).widthOfString(r.fazendaNome) > largura) corpoDoNome -= 1;
  doc.fontSize(corpoDoNome).fillColor(COR.algodao).text(r.fazendaNome, M, 80 + (30 - corpoDoNome) * 0.6, { width: largura, lineBreak: false, ellipsis: true });
  const rotulo = rotuloDoPeriodoPdf(r);
  // Relatório só de algumas máquinas: o período divide a linha com a lista delas.
  const soMaquinas = r.soMaquinas ? ` · Só: ${r.soMaquinas.map((m) => m.nome).join(', ')}` : '';
  doc.font('texto').fontSize(12).fillColor('#CFDCC9').text(rotulo.charAt(0).toUpperCase() + rotulo.slice(1) + soMaquinas, M, 120, { width: largura, height: 16, lineBreak: false, ellipsis: true });

  let y = 165;
  const cabe = (altura: number) => {
    if (y + altura > doc.page.height - 60) {
      doc.addPage();
      y = 40;
    }
  };
  /** `precisa`: o que tem de caber junto do título (cabeçalho da tabela e duas linhas, por padrão), para ele nunca ficar sozinho no pé da página. */
  const titulo = (texto: string, precisa = 110) => {
    cabe(Math.min(precisa, 640));
    doc.font('rotulo').fontSize(12.5).fillColor(COR.tinta).text(texto, M, y, { lineBreak: false });
    y += 22;
  };
  /**
   * O relatório é dividido em blocos numerados, cada um com UM assunto (números, dia a dia, máquinas, equipe, planos,
   * talhões): a faixa verde abre o bloco e diz do que ele trata; `titulo` nomeia cada parte dentro dele.
   */
  let secoes = 0;
  const secao = (nome: string, apoio: string, precisa = 190) => {
    if (secoes > 0) y += 12;
    cabe(Math.min(precisa, 640));
    secoes += 1;
    doc.roundedRect(M, y, largura, 32, 12).fill(COR.mata);
    doc.roundedRect(M + 8, y + 6, 20, 20, 7).fill(COR.milho);
    doc.font('titulo').fontSize(11).fillColor(COR.mata).text(String(secoes), M + 8, y + 9.5, { width: 20, align: 'center', lineBreak: false });
    doc.font('titulo').fontSize(13.5).fillColor(COR.algodao).text(nome, M + 38, y + 7.5, { lineBreak: false });
    const larguraDoNome = doc.widthOfString(nome);
    doc.font('texto').fontSize(9).fillColor('#CFDCC9').text(apoio, M + 38 + larguraDoNome + 12, y + 11, { width: largura - 38 - larguraDoNome - 26, align: 'right', lineBreak: false, ellipsis: true });
    y += 32 + 14;
  };
  /** Um texto numa linha só dentro de `w`: a letra diminui até caber (nada quebra de linha nem sai da caixa). */
  const umaLinha = (texto: string, fonte: string, tamanho: number, cor: string, x: number, yDoTexto: number, w: number) => {
    let corpo = tamanho;
    doc.font(fonte);
    while (corpo > 6 && doc.fontSize(corpo).widthOfString(texto) > w) corpo -= 0.5;
    doc.fontSize(corpo).fillColor(cor).text(texto, x, yDoTexto + (tamanho - corpo) * 0.7, { lineBreak: false });
  };
  /** Cartão de papel a partir do `y` atual: o fundo de um gráfico ou de uma lista. */
  const cartao = (x: number, w: number, h: number) => doc.roundedRect(x, y, w, h, 16).fillAndStroke(COR.papel, COR.giz);

  // Resumo em cartão de papel.
  const alturaResumo = doc.font('texto').fontSize(12).heightOfString(r.resumo, { width: largura - 40, lineGap: 3 }) + 36;
  doc.roundedRect(M, y, largura, alturaResumo, 18).fillAndStroke(COR.papel, COR.giz);
  doc.fillColor(COR.tinta).font('texto').fontSize(12).text(r.resumo, M + 20, y + 18, { width: largura - 40, lineGap: 3 });
  y += alturaResumo + 20;

  // Para olhar primeiro: até três frases escolhidas pelo servidor, num cartão só delas.
  if (r.destaques.length > 0) {
    const COR_DO_TOM = { atencao: COR.milho, bom: COR.folha, info: COR.suave } as const;
    const alturas = r.destaques.map((d) => doc.font('texto').fontSize(10.5).heightOfString(d.texto, { width: largura - 48, lineGap: 2 }));
    const alturaDoCartao = 14 + 22 + alturas.reduce((soma, a) => soma + a + 8, 0) + 6;
    cabe(alturaDoCartao);
    cartao(M, largura, alturaDoCartao);
    const y0 = y;
    doc.font('rotulo').fontSize(12).fillColor(COR.tinta).text('Para olhar primeiro', M + 16, y + 14, { lineBreak: false });
    y += 36;
    r.destaques.forEach((d, i) => {
      const altura = alturas[i]!;
      doc.roundedRect(M + 16, y + 1, 5, Math.max(10, altura - 2), 2.5).fill(COR_DO_TOM[d.tom]);
      doc.font('texto').fontSize(10.5).fillColor(COR.tinta).text(d.texto, M + 32, y, { width: largura - 48, lineGap: 2 });
      y += altura + 8;
    });
    y = y0 + alturaDoCartao + 18;
  }

  // Indicadores: quatro blocos lado a lado.
  const { areaHa, horas, consumoLPorHa, consumoLPorHora, paradoMin, litros, areaForaDosTalhoesHa } = r.indicadores;
  const contra = r.periodo === 'dia' ? 'dia anterior' : r.periodo === 'semana' ? '7 dias antes' : r.periodo === 'intervalo' ? 'período anterior' : 'mês anterior';
  secao('Números do período', `Comparados com: ${contra}`, 46 + 78 * 2 + 10 + 20);
  const pct = (v: number, a: number, menorEMelhor = false) => {
    const p = variacao(v, a);
    if (p === null) return { texto: 'sem comparação', bom: true };
    return { texto: `${p > 0 ? '+' : ''}${p}% vs ${contra}`, bom: menorEMelhor ? p <= 0 : p >= 0 };
  };
  const semLeitura = { texto: 'sem leitura', bom: true };
  const comparar = (v: { valor: number | null; anterior: number | null }) => (v.valor !== null && v.anterior !== null ? pct(v.valor, v.anterior, true) : v.valor === null ? semLeitura : { texto: 'sem comparação', bom: true });
  const foraHa = Math.min(areaHa.valor, areaForaDosTalhoesHa);
  // Litros estimados pela queda do tanque (não lidos do motor) saem marcados em todo lugar em que aparecem.
  const est = r.combustivelEstimado ? ' (estimado)' : '';
  const indicadores = [
    { nome: 'Área trabalhada', valor: ha(areaHa.valor), ...pct(areaHa.valor, areaHa.anterior) },
    { nome: 'Horas de máquina', valor: `${numero(horas.valor, horas.valor < 100 ? 1 : 0)} h`, ...pct(horas.valor, horas.anterior) },
    { nome: `Combustível usado${est}`, valor: litros.valor === null ? '—' : `${numero(litros.valor)} L`, ...comparar(litros) },
    { nome: 'Tempo parado', valor: duracao(paradoMin.valor), ...pct(paradoMin.valor, paradoMin.anterior, true) },
    { nome: `Litros por hectare${est}`, valor: consumoLPorHa.valor === null ? '—' : `${numero(consumoLPorHa.valor, 1)} L`, ...comparar(consumoLPorHa) },
    { nome: `Litros por hora${est}`, valor: consumoLPorHora.valor === null ? '—' : `${numero(consumoLPorHora.valor, 1)} L`, ...comparar(consumoLPorHora) },
    { nome: 'Área dentro dos talhões', valor: ha(Math.max(0, areaHa.valor - foraHa)), texto: 'com contorno', bom: true },
    { nome: 'Área fora dos talhões', valor: ha(foraHa), texto: foraHa > 0 ? 'sem contorno' : 'nenhuma', bom: true },
  ];
  const gap = 10;
  const larguraBloco = (largura - gap * 3) / 4;
  indicadores.forEach((item, i) => {
    const x = M + (i % 4) * (larguraBloco + gap);
    const linha = Math.floor(i / 4);
    const y0 = y + linha * (78 + gap);
    doc.roundedRect(x, y0, larguraBloco, 78, 16).fillAndStroke(COR.papel, COR.giz);
    umaLinha(item.nome, 'texto', 9, COR.suave, x + 12, y0 + 12, larguraBloco - 24);
    umaLinha(item.valor, 'titulo', 20, COR.tinta, x + 12, y0 + 28, larguraBloco - 24);
    umaLinha(item.texto, 'semi', 8.5, item.bom ? COR.folha : COR.alerta, x + 12, y0 + 56, larguraBloco - 24);
  });
  y += 78 * 2 + gap + 16;

  // Tempo e área em rosca: do total, quanto foi trabalho e quanto foi parada; quanto caiu dentro e fora dos talhões.
  const paradoH = paradoMin.valor / 60;
  const parteDe = (v: number, total: number) => {
    const p = (v / total) * 100;
    return p > 0 && p < 1 ? '<1%' : `${numero(p)}%`;
  };
  const roscas = [
    // Se a parada passa do total de horas, as duas vieram de leituras diferentes: melhor não desenhar.
    ...(horas.valor > 0 && paradoH <= horas.valor
      ? [
          {
            nome: 'Tempo de máquina',
            centro: `${numero(horas.valor, horas.valor < 100 ? 1 : 0)} h`,
            total: horas.valor,
            partes: [
              // Não é "trabalhando": inclui transporte e horas ligadas sem posição lida.
              { nome: 'Demais horas ligada', valor: horas.valor - paradoH, texto: duracao(Math.round((horas.valor - paradoH) * 60)), cor: COR.folha },
              { nome: 'Parada, motor ligado', valor: paradoH, texto: duracao(paradoMin.valor), cor: COR.milho },
            ],
          },
        ]
      : []),
    ...(areaHa.valor > 0
      ? [
          {
            nome: 'Onde foi o trabalho',
            centro: ha(areaHa.valor),
            total: areaHa.valor,
            partes: [
              { nome: 'Dentro dos talhões', valor: areaHa.valor - foraHa, texto: ha(areaHa.valor - foraHa), cor: COR.folha },
              { nome: 'Fora dos talhões', valor: foraHa, texto: ha(foraHa), cor: COR.milho },
            ],
          },
        ]
      : []),
  ];
  if (roscas.length > 0) {
    const ALTURA_DA_ROSCA = 124;
    cabe(ALTURA_DA_ROSCA);
    const w = (largura - gap) / 2;
    roscas.forEach((g, i) => {
      const x = M + i * (w + gap);
      cartao(x, w, ALTURA_DA_ROSCA);
      doc.font('rotulo').fontSize(11.5).fillColor(COR.tinta).text(g.nome, x + 16, y + 14, { lineBreak: false });
      const raio = 37;
      const cx = x + 16 + raio;
      const cy = y + 36 + raio;
      desenharRosca(doc, cx, cy, raio, g.partes);
      const larguraDoCentro = doc.font('titulo').fontSize(10.5).widthOfString(g.centro);
      umaLinha(g.centro, 'titulo', 10.5, COR.tinta, cx - Math.min(larguraDoCentro, 40) / 2, cy - 6.5, 40);
      g.partes.forEach((p, n) => {
        const tx = cx + raio + 16;
        const ty = y + 42 + n * 36;
        doc.roundedRect(tx, ty + 1.5, 8, 8, 2.5).fill(p.cor);
        umaLinha(p.nome, 'texto', 9, COR.suave, tx + 14, ty, x + w - tx - 26);
        umaLinha(`${p.texto} · ${parteDe(p.valor, g.total)}`, 'rotulo', 11.5, COR.tinta, tx + 14, ty + 12, x + w - tx - 26);
      });
    });
    y += ALTURA_DA_ROSCA + 16;
  }

  // Custo e rendimento: o que custou em reais (em destaque) e a medida embaixo. Só as caixas que têm número.
  const { marchaLenta, custo, rendimento } = r.indicadores;
  const reais = (valor: number, casas = 0) => valor.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL', minimumFractionDigits: casas, maximumFractionDigits: casas });
  // A comparação é a dos indicadores de cima (dia, 7 dias ou mês anterior). O custo varia igual aos litros: o preço é um só.
  const semComparacao = { variacao: null as string | null, bom: true };
  const contraAntes = (par: { valor: number | null; anterior: number | null }, menorEMelhor: boolean) => {
    if (par.valor === null || par.anterior === null) return semComparacao;
    const p = pct(par.valor, par.anterior, menorEMelhor);
    return p.texto === 'sem comparação' ? semComparacao : { variacao: p.texto, bom: p.bom };
  };
  const caixasDeCusto = [
    ...(custo.diesel !== null && litros.valor !== null ? [{ nome: 'Custo do diesel', valor: reais(custo.diesel), texto: `${numero(litros.valor)} L no período`, ...contraAntes(litros, true) }] : []),
    ...(custo.porHectare !== null && consumoLPorHa.valor !== null ? [{ nome: 'Custo por hectare', valor: reais(custo.porHectare, 2), texto: `${numero(consumoLPorHa.valor, 1)} L por hectare`, ...contraAntes(consumoLPorHa, true) }] : []),
    ...(marchaLenta.litrosOciosos !== null
      ? [
          {
            nome: 'Parada com motor ligado',
            valor: `${numero(marchaLenta.litrosOciosos)} L`,
            texto: custo.marchaLenta !== null ? `${reais(custo.marchaLenta)} em diesel` : 'de diesel',
            ...contraAntes({ valor: marchaLenta.litrosOciosos, anterior: marchaLenta.litrosOciososAnterior }, true),
          },
        ]
      : []),
    ...(rendimento.valor !== null ? [{ nome: 'Rendimento', valor: `${numero(rendimento.valor, 1)} ha`, texto: 'por hora de máquina', ...contraAntes(rendimento, false) }] : []),
  ];
  if (caixasDeCusto.length > 0) {
    const alturaDaCaixa = caixasDeCusto.some((c) => c.variacao) ? 90 : 78;
    titulo('Custo e rendimento', 22 + alturaDaCaixa + 8);
    // O preço usado na conta vai na linha do título: embaixo das caixas ele sobrava sozinho na página seguinte.
    if (r.precoDoDiesel !== null && custo.diesel !== null) doc.font('texto').fontSize(8).fillColor(COR.suave).text(`Diesel a ${reais(r.precoDoDiesel, 2)} por litro, preço informado pela fazenda.`, M, y - 17, { width: largura, align: 'right', lineBreak: false });
    caixasDeCusto.forEach((item, i) => {
      const x = M + i * (larguraBloco + gap);
      doc.roundedRect(x, y, larguraBloco, alturaDaCaixa, 16).fillAndStroke(COR.papel, COR.giz);
      if (item.variacao) umaLinha(item.variacao, 'semi', 8.5, item.bom ? COR.folha : COR.alerta, x + 12, y + 70, larguraBloco - 24);
      umaLinha(item.nome, 'texto', 9, COR.suave, x + 12, y + 12, larguraBloco - 24);
      umaLinha(item.valor, 'titulo', 20, COR.tinta, x + 12, y + 28, larguraBloco - 24);
      umaLinha(item.texto, 'texto', 8.5, COR.suave, x + 12, y + 56, larguraBloco - 24);
    });
    y += alturaDaCaixa + 16;
  }

  // Espaço do nome antes das barras dos turnos.
  const colunaNome = 120;

  /**
   * Uma linha de ranking: nome, trilho e barra, número. A maior da lista sai em milho e as outras em folha, como no
   * aplicativo. `x` e `w` dizem onde cabe a linha inteira; não mexe no `y`.
   */
  const linhaDeBarra = (b: { nome: string; valor: number; maior: number; texto: string; primeira: boolean; x: number; w: number; wNome: number; wValor: number; grossura: number }) => {
    const xTrilho = b.x + b.wNome;
    const wTrilho = b.w - b.wNome - b.wValor;
    doc.font('semi').fontSize(9.5).fillColor(COR.tinta).text(b.nome, b.x, y + 1, { width: b.wNome - 8, height: 12, lineBreak: false, ellipsis: true });
    const yBarra = y + 7 - b.grossura / 2;
    doc.roundedRect(xTrilho, yBarra, wTrilho, b.grossura, b.grossura / 2).fill(COR.giz);
    if (b.valor > 0) doc.roundedRect(xTrilho, yBarra, Math.max(b.grossura, (b.valor / b.maior) * wTrilho), b.grossura, b.grossura / 2).fill(b.primeira ? COR.milho : COR.folha);
    doc.font('rotulo').fontSize(9.5).fillColor(COR.tinta).text(b.texto, xTrilho + wTrilho, y + 1, { width: b.wValor, align: 'right', lineBreak: false });
  };

  // Bloco "Dia a dia": um cartão por medida, todos com a mesma cara (escala à esquerda, dias embaixo, legenda no pé).
  type GraficoPorDia = { x: number; w: number; nome: string; nota: string; valores: (number | null)[]; cor: string; topoDe: (maximo: number) => number; formata: (v: number) => string; altura: number; ultimoEmDestaque?: boolean };
  const ALTURA_DO_GRAFICO = (altura: number) => 14 + 24 + altura + 18 + 16 + 10;
  const graficoPorDia = (g: GraficoPorDia) => {
    cartao(g.x, g.w, ALTURA_DO_GRAFICO(g.altura));
    doc.font('rotulo').fontSize(11.5).fillColor(COR.tinta).text(g.nome, g.x + 16, y + 14, { lineBreak: false });
    const base = y + 14 + 24 + g.altura;
    const topo = g.topoDe(Math.max(1, ...g.valores.map((v) => v ?? 0)));
    const esquerda = g.x + 16 + 38;
    const larguraGrafico = g.w - 32 - 38;
    doc.lineWidth(0.5);
    const divisoes = g.altura >= 90 ? 4 : 2;
    for (let i = 0; i <= divisoes; i++) {
      const gy = base - (g.altura * i) / divisoes;
      doc.moveTo(esquerda, gy).lineTo(esquerda + larguraGrafico, gy).strokeColor(COR.giz).stroke();
      doc.font('texto').fontSize(7.5).fillColor(COR.suave).text(g.formata((topo * i) / divisoes), g.x + 12, gy - 4, { width: 36, align: 'right', lineBreak: false });
    }
    const faixa = larguraGrafico / g.valores.length;
    const coluna = Math.min(20, faixa * 0.62);
    const cadaQuantos = Math.ceil(g.valores.length / (larguraGrafico > 300 ? 14 : 8));
    g.valores.forEach((v, i) => {
      const x = esquerda + i * faixa + (faixa - coluna) / 2;
      const h = ((v ?? 0) / topo) * g.altura;
      const ultimo = i === g.valores.length - 1;
      if (h > 0) doc.roundedRect(x, base - h, coluna, h, Math.min(3, coluna / 2, h / 2)).fill(ultimo && g.ultimoEmDestaque ? COR.milho : g.cor);
      // O último dia só leva o número se não encostar no anterior.
      if (i % cadaQuantos === 0 || (ultimo && (g.valores.length - 1) % cadaQuantos >= cadaQuantos / 2)) {
        doc.font('texto').fontSize(7.5).fillColor(COR.suave).text(String(Number(r.porDia[i]!.dia.slice(8))), x - 8, base + 5, { width: coluna + 16, align: 'center', lineBreak: false });
      }
    });
    doc.font('texto').fontSize(8).fillColor(COR.suave).text(g.nota, g.x + 16, base + 20, { width: g.w - 32, lineBreak: false, ellipsis: true });
  };
  const redondo = (maximo: number) => {
    const passo = 10 ** Math.floor(Math.log10(maximo));
    return Math.ceil(maximo / (passo / 2)) * (passo / 2);
  };
  if (r.porDia.length > 1) {
    const dias = r.porDia.length;
    secao('Dia a dia', `${dias} dias · o número embaixo de cada coluna é o dia do mês`, 46 + ALTURA_DO_GRAFICO(100));
    graficoPorDia({ x: M, w: largura, nome: 'Área trabalhada por dia', nota: `Hectares por dia.${r.periodo !== 'dia' ? ' O último dia aparece em amarelo.' : ''}`, valores: r.porDia.map((d) => d.areaHa), cor: COR.folha, topoDe: redondo, formata: (v) => numero(v), altura: 100, ultimoEmDestaque: true });
    y += ALTURA_DO_GRAFICO(100) + 12;
    const temLitros = r.porDia.some((d) => d.litros !== null);
    const temParado = r.porDia.some((d) => d.paradoMin > 0);
    const combustivel = { nome: 'Combustível por dia', nota: `Litros por dia.${r.porDia.some((d) => d.litros === null) ? ' Dia sem coluna = sem leitura.' : ''}`, valores: r.porDia.map((d) => d.litros), cor: COR.mata, topoDe: redondo, formata: (v: number) => `${numero(v)} L`, altura: 64 };
    const parado = { nome: 'Tempo parado por dia', nota: 'Motor ligado e máquina parada, por dia.', valores: r.porDia.map((d) => d.paradoMin), cor: COR.milho, topoDe: (m: number) => (m <= 60 ? Math.ceil(m / 20) * 20 : Math.ceil(m / 60) * 60), formata: duracao, altura: 64 };
    // Até um mês, os dois cabem lado a lado; período mais longo, cada um ocupa a largura toda.
    if (temLitros && temParado && dias <= 31) {
      cabe(ALTURA_DO_GRAFICO(64));
      const metade = (largura - 12) / 2;
      graficoPorDia({ ...combustivel, x: M, w: metade });
      graficoPorDia({ ...parado, x: M + metade + 12, w: metade });
      y += ALTURA_DO_GRAFICO(64) + 12;
    } else {
      for (const g of [...(temLitros ? [combustivel] : []), ...(temParado ? [parado] : [])]) {
        cabe(ALTURA_DO_GRAFICO(64));
        graficoPorDia({ ...g, x: M, w: largura });
        y += ALTURA_DO_GRAFICO(64) + 12;
      }
    }
  }

  // Bloco "Máquinas": as barras num cartão, depois a tabela com tudo e o diesel gasto parada.
  type RankingDeMaquinas = { nome: string; itens: { nome: string; valor: number; texto: string }[] };
  const ranking = (nome: string, valor: (m: Relatorio['porMaquina'][number]) => number | null, texto: (m: Relatorio['porMaquina'][number]) => string): RankingDeMaquinas => ({
    nome,
    itens: r.porMaquina
      .map((m) => ({ nome: semTipo(m.nome), valor: valor(m) ?? 0, texto: texto(m) }))
      .filter((m) => m.valor > 0)
      .sort((a, b) => b.valor - a.valor),
  });
  // Com uma máquina só não há o que comparar: vale a tabela.
  const rankings =
    r.porMaquina.length < 2
      ? []
      : [
          ranking('Hectares', (m) => m.areaHa, (m) => ha(m.areaHa)),
          ranking('Horas', (m) => m.horas, (m) => `${numero(m.horas, 1)} h`),
          ranking('Diesel', (m) => m.litros, (m) => `${numero(m.litros ?? 0)} L${m.litrosEstimados ? '*' : ''}`),
          ranking('Tempo parada, motor ligado', (m) => m.paradoMin, (m) => duracao(m.paradoMin)),
        ].filter((g) => g.itens.length > 0);
  const NO_RANKING = 6;
  const alturaDoRanking = 14 + 24 + Math.min(NO_RANKING, Math.max(0, ...rankings.map((g) => g.itens.length))) * 20 + (rankings.some((g) => g.itens.length > NO_RANKING) ? 14 : 0) + 8;
  secao('Máquinas', `${r.porMaquina.length} ${r.porMaquina.length === 1 ? 'máquina' : 'máquinas'} no período`, 46 + (rankings.length > 0 ? alturaDoRanking : 90));
  if (r.porMaquina.length === 0) {
    doc.font('texto').fontSize(10.5).fillColor(COR.suave).text('Nenhuma máquina trabalhou no período.', M, y, { lineBreak: false });
    y += 24;
  }
  // Um cartão por medida, dois por linha: quem fez mais em cima. O que não couber está na tabela logo abaixo.
  for (let i = 0; i < rankings.length; i += 2) {
    cabe(alturaDoRanking);
    const inicio = y;
    const par = rankings.slice(i, i + 2);
    const w = par.length === 2 ? (largura - 12) / 2 : largura;
    par.forEach((g, n) => {
      const x = M + n * (w + 12);
      y = inicio;
      cartao(x, w, alturaDoRanking);
      doc.font('rotulo').fontSize(11.5).fillColor(COR.tinta).text(g.nome, x + 16, y + 14, { lineBreak: false });
      y += 38;
      g.itens.slice(0, NO_RANKING).forEach((m, k) => {
        linhaDeBarra({ ...m, maior: g.itens[0]!.valor, primeira: k === 0, x: x + 16, w: w - 32, wNome: 78, wValor: 54, grossura: 7 });
        y += 20;
      });
      if (g.itens.length > NO_RANKING) doc.font('texto').fontSize(8).fillColor(COR.suave).text(`Mais ${g.itens.length - NO_RANKING} na tabela abaixo.`, x + 16, y + 1, { lineBreak: false });
    });
    y = inicio + alturaDoRanking + 12;
  }

  // Tabela completa por máquina: tudo que o servidor sabe de cada uma no período.
  y += 6;
  titulo('Detalhe por máquina', 110);
  const col = [
    { nome: 'Máquina', x: 0, w: 118, alinha: 'left' as const },
    { nome: 'Área', x: 118, w: 62, alinha: 'right' as const },
    { nome: 'Horas', x: 180, w: 52, alinha: 'right' as const },
    { nome: 'Litros', x: 232, w: 62, alinha: 'right' as const },
    { nome: 'L/ha', x: 294, w: 56, alinha: 'right' as const },
    { nome: 'L/h', x: 350, w: 56, alinha: 'right' as const },
    { nome: 'Parado', x: 406, w: largura - 406, alinha: 'right' as const },
  ];
  const cabecalhoDaTabela = () => {
    doc.roundedRect(M, y, largura, 20, 10).fill(COR.mata);
    col.forEach((c) => doc.font('rotulo').fontSize(9).fillColor(COR.algodao).text(c.nome, M + c.x + (c.alinha === 'left' ? 12 : 0), y + 6, { width: c.w - (c.alinha === 'left' ? 12 : 10), align: c.alinha, lineBreak: false }));
    y += 24;
  };
  cabe(60);
  cabecalhoDaTabela();
  const celulas = (m: Relatorio['porMaquina'][number]) => [
    semTipo(m.nome),
    ha(m.areaHa),
    `${numero(m.horas, 1)} h`,
    m.litros === null ? '—' : `${numero(m.litros)} L${m.litrosEstimados ? '*' : ''}`,
    m.consumoLPorHa === null ? '—' : numero(m.consumoLPorHa, 1),
    m.consumoLPorHora === null ? '—' : numero(m.consumoLPorHora, 1),
    duracao(m.paradoMin),
  ];
  r.porMaquina.forEach((m, i) => {
    if (y + 20 > doc.page.height - 60) {
      doc.addPage();
      y = 40;
      cabecalhoDaTabela();
    }
    if (i % 2 === 0) doc.roundedRect(M, y - 2, largura, 18, 9).fill(COR.papel);
    celulas(m).forEach((texto, c) => doc.font(c === 0 ? 'semi' : 'texto').fontSize(9.5).fillColor(COR.tinta).text(texto, M + col[c]!.x + (c === 0 ? 12 : 0), y + 2, { width: col[c]!.w - (c === 0 ? 12 : 10), align: col[c]!.alinha, height: 12, lineBreak: false, ellipsis: true }));
    y += 18;
  });
  const total = r.indicadores;
  doc.font('semi').fontSize(9.5).fillColor(COR.tinta);
  doc.moveTo(M, y + 1).lineTo(M + largura, y + 1).lineWidth(0.6).strokeColor(COR.giz).stroke();
  [
    'Total',
    ha(total.areaHa.valor),
    `${numero(total.horas.valor, 1)} h`,
    total.litros.valor === null ? '—' : `${numero(total.litros.valor)} L`,
    total.consumoLPorHa.valor === null ? '—' : numero(total.consumoLPorHa.valor, 1),
    total.consumoLPorHora.valor === null ? '—' : numero(total.consumoLPorHora.valor, 1),
    duracao(total.paradoMin.valor),
  ].forEach((texto, c) => doc.font('rotulo').fontSize(9.5).fillColor(COR.tinta).text(texto, M + col[c]!.x + (c === 0 ? 12 : 0), y + 6, { width: col[c]!.w - (c === 0 ? 12 : 10), align: col[c]!.alinha, lineBreak: false }));
  y += 26;
  cabe(30);
  doc.font('texto').fontSize(8).fillColor(COR.suave).text('"—" quer dizer sem leitura de combustível (não é zero litro). L/ha e L/h são litros por hectare e por hora de máquina.', M, y, { width: largura });
  y += 22;
  if (r.combustivelEstimado) {
    cabe(30);
    doc.font('texto').fontSize(8).fillColor(COR.suave).text('* Combustível ESTIMADO pela queda do nível do tanque, não lido do motor: pode diferir do que o monitor da máquina mostra.', M, y - 8, { width: largura });
    y += 14;
  }
  if (r.combustivelDesde) {
    cabe(30);
    doc.font('texto').fontSize(8).fillColor(COR.suave).text(`* Combustível lido do motor a partir das ${r.combustivelDesde}: o que a máquina gastou antes dessa leitura não entra na conta.`, M, y - 8, { width: largura });
    y += 14;
  }

  // Diesel com a máquina parada: uma frase e, depois, quem mais gastou assim. Só quando o motor separa o consumo por estado.
  const paradas = r.porMaquina.filter((m) => (m.litrosOciosos ?? 0) > 0).sort((a, b) => (b.litrosOciosos ?? 0) - (a.litrosOciosos ?? 0));
  if (marchaLenta.litrosOciosos !== null) {
    const NAS_BARRAS = 12;
    const mostradas = paradas.slice(0, NAS_BARRAS);
    const outras = paradas.slice(NAS_BARRAS);
    const pctParado = marchaLenta.parteDoConsumoPct;
    const altura = 14 + 24 + 98 + (paradas.length > 0 ? 24 + mostradas.length * 20 + (outras.length > 0 ? 16 : 0) : 0) + (pctParado !== null ? 18 : 0) + 8;
    y += 6;
    cabe(altura);
    const inicio = y;
    cartao(M, largura, altura);
    doc.font('rotulo').fontSize(13).fillColor(COR.tinta).text('Diesel com a máquina parada', M + 18, y + 14, { lineBreak: false });
    y += 38;
    const xTexto = pctParado !== null ? M + 18 + 72 + 22 : M + 18;
    if (pctParado !== null) {
      desenharAnel(doc, M + 18 + 36, y + 36, 36, pctParado, COR.milho);
      doc.font('texto').fontSize(8.5).fillColor(COR.suave).text('do diesel', M + 18, y + 75, { width: 72, align: 'center', lineBreak: false });
    }
    doc.font('titulo').fontSize(24).fillColor(COR.tinta).text(`${numero(marchaLenta.litrosOciosos)} L`, xTexto, y + 10, { lineBreak: false });
    const emReais = custo.marchaLenta !== null ? ` (${reais(custo.marchaLenta)})` : '';
    const emHoras = marchaLenta.horasOciosas !== null ? `, em ${duracao(Math.round(marchaLenta.horasOciosas * 60))}` : '';
    umaLinha(`gastos com o motor ligado e a máquina parada${emHoras}${emReais}.`, 'texto', 11, COR.tinta, xTexto, y + 42, M + largura - 18 - xTexto);
    y += 98;
    if (paradas.length > 0) {
      doc.font('rotulo').fontSize(10.5).fillColor(COR.tinta).text('Quem mais gastou assim', M + 18, y + 4, { lineBreak: false });
      y += 24;
      mostradas.forEach((m, k) => {
        linhaDeBarra({ nome: semTipo(m.nome), valor: m.litrosOciosos ?? 0, maior: paradas[0]!.litrosOciosos ?? 1, texto: `${numero(m.litrosOciosos ?? 0)} L`, primeira: k === 0, x: M + 18, w: largura - 36, wNome: 130, wValor: 60, grossura: 9 });
        y += 20;
      });
      if (outras.length > 0) {
        doc.font('texto').fontSize(8.5).fillColor(COR.suave).text(`Outras ${outras.length}: ${numero(outras.reduce((soma, m) => soma + (m.litrosOciosos ?? 0), 0))} L somadas.`, M + 18, y + 1, { lineBreak: false });
        y += 16;
      }
    }
    if (pctParado !== null) doc.font('texto').fontSize(8).fillColor(COR.suave).text('A porcentagem vale para os dias em que a máquina informou o consumo separado por estado.', M + 18, y + 3, { lineBreak: false });
    y = inicio + altura + 14;
  }

  // Bloco "Equipe e turnos".
  if (r.porOperador.length > 0 || r.porTurno.length > 0) secao('Equipe e turnos', 'Pela escala e pelo caminho das máquinas', 160);

  // Por operador, pela escala: só os dias em que a máquina teve um operador só.
  if (r.porOperador.length > 0) {
    y += 4;
    titulo('Por operador');
    const colOp = [
      { nome: 'Operador', x: 0, w: 150, alinha: 'left' as const },
      { nome: 'Dias', x: 150, w: 40, alinha: 'right' as const },
      { nome: 'Área', x: 190, w: 66, alinha: 'right' as const },
      { nome: 'Horas', x: 256, w: 56, alinha: 'right' as const },
      { nome: 'L/ha', x: 312, w: 50, alinha: 'right' as const },
      { nome: 'ha/h', x: 362, w: 50, alinha: 'right' as const },
      { nome: 'Parado', x: 412, w: largura - 412, alinha: 'right' as const },
    ];
    const cabecalhoOp = () => {
      doc.roundedRect(M, y, largura, 20, 10).fill(COR.mata);
      colOp.forEach((c) => doc.font('rotulo').fontSize(9).fillColor(COR.algodao).text(c.nome, M + c.x + (c.alinha === 'left' ? 12 : 0), y + 6, { width: c.w - (c.alinha === 'left' ? 12 : 10), align: c.alinha, lineBreak: false }));
      y += 24;
    };
    cabe(60);
    cabecalhoOp();
    r.porOperador.forEach((o, i) => {
      if (y + 20 > doc.page.height - 60) {
        doc.addPage();
        y = 40;
        cabecalhoOp();
      }
      if (i % 2 === 0) doc.roundedRect(M, y - 2, largura, 18, 9).fill(COR.papel);
      [o.operador, String(o.dias), ha(o.areaHa), `${numero(o.horas, 1)} h`, o.consumoLPorHa === null ? '—' : numero(o.consumoLPorHa, 1), o.rendimento === null ? '—' : numero(o.rendimento, 1), duracao(o.paradoMin)].forEach((texto, c) =>
        doc.font(c === 0 ? 'semi' : 'texto').fontSize(9.5).fillColor(COR.tinta).text(texto, M + colOp[c]!.x + (c === 0 ? 12 : 0), y + 2, { width: colOp[c]!.w - (c === 0 ? 12 : 10), align: colOp[c]!.alinha, lineBreak: false, ellipsis: true }),
      );
      y += 18;
    });
    y += 6;
    const fora = [
      ...(r.foraDosOperadores.diasDivididos > 0 ? [`${r.foraDosOperadores.diasDivididos} com mais de um operador`] : []),
      ...(r.foraDosOperadores.diasSemEscala > 0 ? [`${r.foraDosOperadores.diasSemEscala} sem escala`] : []),
    ];
    const nota = `Pela escala: conta os dias em que a máquina teve um operador só. Máquinas e serviços diferentes mudam o resultado.${fora.length ? ` Ficaram de fora: ${fora.join(' e ')} (dias de máquina).` : ''}`;
    cabe(30);
    doc.font('texto').fontSize(8).fillColor(COR.suave).text(nota, M, y, { width: largura });
    y += doc.heightOfString(nota, { width: largura }) + 14;
  }

  // Por turno: manhã, tarde e noite lado a lado, pelos dias que têm o caminho separado por turno.
  if (r.porTurno.length > 0) {
    y += 4;
    const NOME_DO_TURNO = { manha: 'Manhã (5h às 12h)', tarde: 'Tarde (12h às 18h)', noite: 'Noite (18h às 5h)' } as const;
    // Uma barra por turno, dividida pelo que a máquina fazia; todas na mesma escala, para comparar o tamanho também.
    const ESTADOS = [
      { nome: 'Trabalhando', cor: COR.folha, h: (t: Relatorio['porTurno'][number]) => t.trabalhandoH },
      { nome: 'Parada, motor ligado', cor: COR.milho, h: (t: Relatorio['porTurno'][number]) => t.ociosoH },
      { nome: 'Transporte', cor: '#3F8FD0', h: (t: Relatorio['porTurno'][number]) => t.transporteH },
    ];
    const horasDoTurno = (t: Relatorio['porTurno'][number]) => t.trabalhandoH + t.ociosoH + t.transporteH;
    const maiorTurno = Math.max(0.1, ...r.porTurno.map(horasDoTurno));
    const alturaDosTurnos = 14 + 24 + r.porTurno.length * 24 + 20 + 8;
    cabe(alturaDosTurnos + 24 + r.porTurno.length * 18 + 40);
    const inicioDosTurnos = y;
    cartao(M, largura, alturaDosTurnos);
    doc.font('rotulo').fontSize(11.5).fillColor(COR.tinta).text('Horas por turno', M + 16, y + 14, { lineBreak: false });
    y += 38;
    r.porTurno.forEach((t) => {
      doc.font('semi').fontSize(9.5).fillColor(COR.tinta).text(NOME_DO_TURNO[t.turno], M + 16, y + 2, { lineBreak: false });
      const wTrilho = largura - 32 - colunaNome - 56;
      const wBarra = (horasDoTurno(t) / maiorTurno) * wTrilho;
      if (wBarra > 0) {
        let x = M + 16 + colunaNome;
        doc.save();
        doc.roundedRect(x, y + 1, wBarra, 13, Math.min(5, wBarra / 2)).clip();
        for (const e of ESTADOS) {
          const w = (e.h(t) / horasDoTurno(t)) * wBarra;
          doc.rect(x, y + 1, Math.max(0, w - 1.5), 13).fill(e.cor);
          x += w;
        }
        doc.restore();
      }
      doc.font('rotulo').fontSize(9.5).fillColor(COR.tinta).text(`${numero(horasDoTurno(t), 1)} h`, M + largura - 16 - 56, y + 2, { width: 56, align: 'right', lineBreak: false });
      y += 24;
    });
    let xLegenda = M + 16 + colunaNome;
    for (const e of ESTADOS) {
      doc.roundedRect(xLegenda, y + 3, 8, 8, 2.5).fill(e.cor);
      doc.font('texto').fontSize(8.5).fillColor(COR.suave).text(e.nome, xLegenda + 12, y + 1.5, { lineBreak: false });
      xLegenda += 12 + doc.widthOfString(e.nome) + 16;
    }
    y = inicioDosTurnos + alturaDosTurnos + 12;
    const colT = [
      { nome: 'Turno', x: 0, w: 130, alinha: 'left' as const },
      { nome: 'Trabalhando', x: 130, w: 76, alinha: 'right' as const },
      { nome: 'Parada', x: 206, w: 84, alinha: 'right' as const },
      { nome: 'Transporte', x: 290, w: 66, alinha: 'right' as const },
      { nome: 'Área', x: 356, w: 62, alinha: 'right' as const },
      { nome: 'ha/h', x: 418, w: largura - 418, alinha: 'right' as const },
    ];
    doc.roundedRect(M, y, largura, 20, 10).fill(COR.mata);
    colT.forEach((c) => doc.font('rotulo').fontSize(9).fillColor(COR.algodao).text(c.nome, M + c.x + (c.alinha === 'left' ? 12 : 0), y + 6, { width: c.w - (c.alinha === 'left' ? 12 : 10), align: c.alinha, lineBreak: false }));
    y += 24;
    r.porTurno.forEach((t, i) => {
      if (i % 2 === 0) doc.roundedRect(M, y - 2, largura, 18, 9).fill(COR.papel);
      [NOME_DO_TURNO[t.turno], `${numero(t.trabalhandoH, 1)} h`, `${numero(t.ociosoH, 1)} h${t.parteOciosaPct !== null ? ` (${t.parteOciosaPct}%)` : ''}`, `${numero(t.transporteH, 1)} h`, ha(t.areaHa), t.rendimento === null ? '—' : numero(t.rendimento, 1)].forEach((texto, c) =>
        doc.font(c === 0 ? 'semi' : 'texto').fontSize(9.5).fillColor(COR.tinta).text(texto, M + colT[c]!.x + (c === 0 ? 12 : 0), y + 2, { width: colT[c]!.w - (c === 0 ? 12 : 10), align: colT[c]!.alinha, height: 12, ellipsis: true }),
      );
      y += 18;
    });
    y += 6;
    cabe(30);
    doc.font('texto').fontSize(8).fillColor(COR.suave).text('Pelo caminho das máquinas, somando os dias que têm essa separação guardada. "Parada" é com o motor ligado; ha/h é por hora trabalhando.', M, y, { width: largura });
    y += 26;
  }

  // Planejado contra realizado, por plano.
  const planosDoRelatorio = [...r.andamentoDosPlanos, ...(r.andamentoDoPreparo ?? [])].sort((a, b) => b.dataInicio.localeCompare(a.dataInicio));
  if (planosDoRelatorio.length > 0 || r.porOperacao.length > 0) secao('Planos e operações', 'O planejado contra o que as máquinas fizeram', 160);
  if (planosDoRelatorio.length > 0) {
    y += 4;
    const ALTURA_DO_PLANO = 84;
    titulo('Planejado e realizado', 22 + ALTURA_DO_PLANO);
    const diaCurto = (d: string) => `${d.slice(8, 10)}/${d.slice(5, 7)}`;
    const w = (largura - 12) / 2;
    planosDoRelatorio.forEach((p, i) => {
      const naEsquerda = i % 2 === 0;
      if (naEsquerda) cabe(ALTURA_DO_PLANO);
      const x = M + (naEsquerda ? 0 : w + 12);
      cartao(x, w, ALTURA_DO_PLANO);
      desenharAnel(doc, x + 14 + 27, y + ALTURA_DO_PLANO / 2, 27, p.feitaHa === null ? null : p.feitoPct, COR.folha);
      const tx = x + 14 + 54 + 14;
      const tw = x + w - 12 - tx;
      const linhaDoPlano = (texto: string, fonte: string, corpo: number, cor: string, dy: number) => umaLinha(texto, fonte, corpo, cor, tx, y + dy, tw);
      linhaDoPlano(NOME_DA_OPERACAO_DO_PLANO[p.operacao] + (p.cultura ? ` · ${p.cultura}` : ''), 'rotulo', 11, COR.tinta, 12);
      doc.font('texto').fontSize(9).fillColor(COR.suave).text(p.talhoes.join(', '), tx, y + 27, { width: tw, height: 12, lineBreak: false, ellipsis: true });
      linhaDoPlano(p.feitaHa === null ? `${ha(p.planejadaHa)} planejados · sem medida` : `${ha(p.feitaHa)} de ${ha(p.planejadaHa)}`, 'semi', 9.5, COR.tinta, 42);
      const ritmo = p.feitaHa === null ? [] : [`${p.diasTrabalhados} ${p.diasTrabalhados === 1 ? 'dia' : 'dias'}`, ...(p.ritmoDiarioHa !== null ? [`${numero(p.ritmoDiarioHa, 1)} ha/dia`] : []), ...(p.previsaoDeTermino ? [`termina em ${diaCurto(p.previsaoDeTermino)}`] : [])];
      linhaDoPlano(ritmo.length > 0 ? ritmo.join(' · ') : `Começou em ${diaCurto(p.dataInicio)}`, 'texto', 9, COR.suave, 57);
      if (!naEsquerda || i === planosDoRelatorio.length - 1) y += ALTURA_DO_PLANO + 10;
    });
    const nota1 = 'Feito: chão que as máquinas do plano cobriram nos talhões dele desde o começo do plano (caminho x largura do implemento). "—" = sem passada registrada ou sem largura informada. Previsão: o que falta dividido pela média dos dias trabalhados, supondo trabalho todo dia.';
    cabe(30);
    doc.font('texto').fontSize(8).fillColor(COR.suave).text(nota1, M, y, { width: largura });
    y += doc.heightOfString(nota1, { width: largura }) + 16;
  }

  // Hectares por operação, a partir dos planos salvos.
  const nomeDaOperacao = NOME_DA_OPERACAO_DO_PLANO;
  if (r.porOperacao.length > 0) {
    const totalDasOperacoes = r.porOperacao.reduce((soma, o) => soma + o.areaHa, 0);
    const operacoes = r.porOperacao.map((o) => {
      const tipo = o.tipo ?? o.operacao;
      const apoio = [...(o.consumoLPorHa !== null ? [`${numero(o.consumoLPorHa, 1)} L/ha`] : []), ...(o.custoPorHectare !== null ? [`${reais(o.custoPorHectare, 2)}/ha`] : [])].join(' · ');
      return { nome: tipo ? nomeDaOperacao[tipo] : 'Máquinas sem plano', valor: o.areaHa, cor: tipo ? COR_DA_OPERACAO[tipo] : '#A9AE9F', apoio };
    });
    const altura = 14 + 24 + Math.max(104, operacoes.length * 22) + 22 + 6;
    cabe(altura);
    const inicio = y;
    cartao(M, largura, altura);
    doc.font('rotulo').fontSize(11.5).fillColor(COR.tinta).text('Hectares por operação', M + 16, y + 14, { lineBreak: false });
    y += 38;
    const RAIO = 50;
    const cx = M + 24 + RAIO;
    const cy = y + RAIO;
    desenharRosca(doc, cx, cy, RAIO, operacoes);
    const centro = ha(totalDasOperacoes);
    const wCentro = Math.min(60, doc.font('titulo').fontSize(13).widthOfString(centro));
    umaLinha(centro, 'titulo', 13, COR.tinta, cx - wCentro / 2, cy - 8, 60);
    const xLista = cx + RAIO + 28;
    const wLista = M + largura - 18 - xLista;
    let yLinha = y + Math.max(0, (100 - operacoes.length * 22) / 2);
    operacoes.forEach((o) => {
      doc.roundedRect(xLista, yLinha + 3, 9, 9, 3).fill(o.cor);
      doc.font('semi').fontSize(10).fillColor(COR.tinta).text(o.nome, xLista + 16, yLinha + 1, { lineBreak: false });
      if (o.apoio) umaLinha(o.apoio, 'texto', 8.5, COR.suave, xLista + 130, yLinha + 2, wLista - 130 - 96);
      doc.font('rotulo').fontSize(10).fillColor(COR.tinta).text(`${ha(o.valor)}${totalDasOperacoes > 0 ? ` · ${parteDe(o.valor, totalDasOperacoes)}` : ''}`, xLista, yLinha + 1, { width: wLista, align: 'right', lineBreak: false });
      yLinha += 22;
    });
    doc.font('texto').fontSize(8).fillColor(COR.suave).text('Pela operação do plano salvo para cada máquina em cada dia.', M + 16, inicio + altura - 18, { lineBreak: false });
    y = inicio + altura + 14;
  }

  if (r.talhoesTrabalhados.length > 0 || r.coberturaDosTalhoes.length > 0) secao('Talhões', 'Por onde as máquinas passaram no período', 170);

  // Talhões trabalhados: a figura de cada talhão (contorno e, em verde, por onde as máquinas passaram), em duas colunas.
  if (r.talhoesTrabalhados.length > 0) {
    y += 4;
    const LADO = 66;
    const ALTURA = LADO + 14;
    titulo('Talhões trabalhados', 26 + ALTURA);
    const colunaW = (largura - 16) / 2;
    r.talhoesTrabalhados.forEach((t, i) => {
      const naEsquerda = i % 2 === 0;
      if (naEsquerda) cabe(ALTURA);
      const x0 = M + (naEsquerda ? 0 : colunaW + 16);
      desenharTalhao(doc, t, x0, y, LADO);
      const tx = x0 + LADO + 10;
      const tw = colunaW - LADO - 10;
      doc.font('semi').fontSize(10.5).fillColor(COR.tinta).text(t.nome, tx, y + 4, { width: tw, height: 13, ellipsis: true, lineBreak: false });
      doc
        .font('semi')
        .fontSize(9.5)
        .fillColor(t.cobertaHa !== null ? COR.folha : COR.suave)
        .text(t.cobertaHa !== null ? `${ha(t.cobertaHa)} de ${ha(t.areaHa)} · ${t.cobertaPct}%` : `${ha(t.areaHa)} · área feita sem medida`, tx, y + 20, { width: tw, height: 12, ellipsis: true, lineBreak: false });
      doc.font('texto').fontSize(9).fillColor(COR.suave).text(`${duracao(t.horas * 60)} de máquina${t.paradoMin >= 5 ? ` · ${duracao(t.paradoMin)} parada` : ''}`, tx, y + 35, { width: tw, height: 12, ellipsis: true, lineBreak: false });
      doc.font('texto').fontSize(9).fillColor(COR.suave).text(t.maquinas.map(semTipo).join(', '), tx, y + 48, { width: tw, height: 12, ellipsis: true, lineBreak: false });
      if (!naEsquerda || i === r.talhoesTrabalhados.length - 1) y += ALTURA;
    });
    const notaT = 'Em verde, por onde as máquinas passaram trabalhando (caminho x largura do implemento). "Sem medida": teve máquina dentro, mas falta a largura do implemento dela, ou linhas no talhão, para calcular a área.';
    cabe(30);
    doc.font('texto').fontSize(8).fillColor(COR.suave).text(notaT, M, y, { width: largura });
    y += doc.heightOfString(notaT, { width: largura }) + 16;
  }

  // Cobertura dos talhões: chão coberto, sem passada e repassado, pela geometria do caminho.
  if (r.coberturaDosTalhoes.length > 0) {
    y += 4;
    titulo('Cobertura dos talhões', 24 + 18 * 3 + 50);
    const colC = [
      { nome: 'Talhão', x: 0, w: 170, alinha: 'left' as const },
      { nome: 'Área', x: 170, w: 66, alinha: 'right' as const },
      { nome: 'Coberto', x: 236, w: 100, alinha: 'right' as const },
      { nome: 'Sem passada', x: 336, w: 80, alinha: 'right' as const },
      { nome: 'Repassado', x: 416, w: largura - 416, alinha: 'right' as const },
    ];
    const desenharCabecalho = () => {
      doc.roundedRect(M, y, largura, 20, 10).fill(COR.mata);
      colC.forEach((c) => doc.font('rotulo').fontSize(9).fillColor(COR.algodao).text(c.nome, M + c.x + (c.alinha === 'left' ? 12 : 0), y + 6, { width: c.w - (c.alinha === 'left' ? 12 : 10), align: c.alinha, lineBreak: false }));
      y += 24;
    };
    desenharCabecalho();
    r.coberturaDosTalhoes.forEach((t, i) => {
      if (y + 18 > doc.page.height - 60) {
        cabe(doc.page.height);
        desenharCabecalho();
      }
      if (i % 2 === 0) doc.roundedRect(M, y - 2, largura, 18, 9).fill(COR.papel);
      [t.nome, ha(t.areaHa), `${ha(t.cobertaHa)} (${t.cobertaPct}%)`, ha(t.semPassadaHa), `${ha(t.repassadaHa)}${t.repassadaPct !== null ? ` (${t.repassadaPct}%)` : ''}`].forEach((texto, c) =>
        doc.font(c === 0 ? 'semi' : 'texto').fontSize(9.5).fillColor(COR.tinta).text(texto, M + colC[c]!.x + (c === 0 ? 12 : 0), y + 2, { width: colC[c]!.w - (c === 0 ? 12 : 10), align: colC[c]!.alinha, height: 12, ellipsis: true }),
      );
      y += 18;
    });
    y += 6;
    cabe(40);
    const nota2 = 'Conta de geometria: o caminho das máquinas em ritmo de serviço, com a largura do implemento. "Repassado" é o chão que a mesma máquina cobriu de novo no mesmo dia (% do coberto). O Talhio não sabe se o implemento estava baixado: manobra dentro do talhão conta como coberto.';
    cabe(30);
    doc.font('texto').fontSize(8).fillColor(COR.suave).text(nota2, M, y, { width: largura });
    y += doc.heightOfString(nota2, { width: largura }) + 16;
  }

  // Dia a dia, em tabela (semana e mês).
  if (r.porDia.length > 1) {
    secao('Tabela dia a dia', 'Os mesmos números dos gráficos, um dia por linha', 130);
    const colunasDia = [
      { nome: 'Dia', x: 0, w: 96, alinha: 'left' as const },
      { nome: 'Área', x: 96, w: 90, alinha: 'right' as const },
      { nome: 'Horas', x: 186, w: 80, alinha: 'right' as const },
      { nome: 'Combustível', x: 266, w: 96, alinha: 'right' as const },
      { nome: 'Parado', x: 362, w: largura - 362, alinha: 'right' as const },
    ];
    const cabecaDia = () => {
      doc.roundedRect(M, y, largura, 20, 10).fill(COR.mata);
      colunasDia.forEach((c) => doc.font('rotulo').fontSize(9).fillColor(COR.algodao).text(c.nome, M + c.x + (c.alinha === 'left' ? 12 : 0), y + 6, { width: c.w - (c.alinha === 'left' ? 12 : 10), align: c.alinha, lineBreak: false }));
      y += 24;
    };
    cabecaDia();
    r.porDia.forEach((d, i) => {
      if (y + 20 > doc.page.height - 60) {
        doc.addPage();
        y = 40;
        cabecaDia();
      }
      if (i % 2 === 0) doc.roundedRect(M, y - 2, largura, 18, 9).fill(COR.papel);
      [data(d.dia, { weekday: 'short', day: 'numeric', month: 'short' }), ha(d.areaHa), `${numero(d.horas, 1)} h`, d.litros === null ? '—' : `${numero(d.litros)} L`, duracao(d.paradoMin)].forEach((texto, c) =>
        doc.font(c === 0 ? 'semi' : 'texto').fontSize(9.5).fillColor(COR.tinta).text(texto, M + colunasDia[c]!.x + (c === 0 ? 12 : 0), y + 2, { width: colunasDia[c]!.w - (c === 0 ? 12 : 10), align: colunasDia[c]!.alinha, lineBreak: false }),
      );
      y += 18;
    });
    y += 10;
  }

  // Rodapé e número em todas as páginas.
  const quando = agora.toLocaleString('pt-BR', { timeZone: FUSO, dateStyle: 'short', timeStyle: 'short' });
  const { start, count } = doc.bufferedPageRange();
  for (let i = 0; i < count; i++) {
    doc.switchToPage(start + i);
    doc.font('texto').fontSize(8).fillColor(COR.suave).text(`Gerado pelo Talhio em ${quando}. Os números vêm das máquinas John Deere conectadas à fazenda.  ·  Página ${i + 1} de ${count}`, M, doc.page.height - 36, { width: largura, align: 'center', lineBreak: false });
  }

  doc.end();
  return pronto;
}

/** Nome do arquivo: relatorio-talhio-mes-2026-11.pdf */
export const nomeDoArquivoPdf = (r: Pick<Relatorio, 'periodo' | 'inicio' | 'fim'>) =>
  `relatorio-talhio-${r.periodo === 'intervalo' ? `periodo-${r.inicio}-a` : r.periodo}-${r.periodo === 'mes' ? r.inicio.slice(0, 7) : r.fim}.pdf`;

