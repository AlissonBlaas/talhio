import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';

/** Cores da marca, as mesmas do aplicativo e do site. */
export const COR = { mata: '#15321F', milho: '#E7B31F', folha: '#3F7A2C', algodao: '#F1F2EC', papel: '#FBFAF4', giz: '#D6D9CC', tinta: '#26201A', suave: '#5F564C', alerta: '#B42318' } as const;

const require = createRequire(import.meta.url);
const arquivoDeFonte = (pacote: string, nome: string) => join(dirname(require.resolve(`${pacote}/package.json`)), 'files', nome);

/** Outfit nos títulos e Nunito Sans no texto. Se os arquivos faltarem, cai para a Helvetica embutida. */
export function registrarFontes(doc: PDFKit.PDFDocument) {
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

/** Símbolo do Talhio: quatro passadas num quadrado de milho (três feitas, uma por fazer). */
export function desenharMarca(doc: PDFKit.PDFDocument, x: number, y: number, tamanho: number) {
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
