#!/usr/bin/env node
/*
 * Monta as imagens das lojas a partir das capturas de tela do app:
 *
 *   node infra/imagens-das-lojas.mjs [pasta de saída]
 *
 * Lê docs/lojas/capturas/{ios,android}/NN-nome.png (capturas DE VERDADE, só da fazenda de demonstração) e escreve:
 *   app-store/        1320x2868, a tela grande do iPhone
 *   app-store-media/  1206x2622, a tela média (a Apple também pede)
 *   google-play/      1080x1920, mais o ícone (512) e o banner (1024x500)
 * Precisa do Playwright. Sem captura do Android, o Google Play fica sem as telas (nada de tela de iPhone lá).
 */
import { existsSync, mkdirSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const raiz = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const saida = resolve(process.argv[2] ?? join(raiz, 'docs/lojas/imagens'));
const capturas = process.env.CAPTURAS ?? join(raiz, 'docs/lojas/capturas');
const { chromium } = createRequire(import.meta.url)('playwright');

/** Na ordem da loja: as três primeiras são as que aparecem na busca. */
const TELAS = [
  { captura: '01-inicio', titulo: 'A fazenda inteira numa tela' },
  { captura: '02-mapa', titulo: 'Veja onde cada máquina está' },
  { captura: '04-relatorio', titulo: 'O relatório do dia já vem pronto' },
  { captura: '05-relatorio-diesel', titulo: 'Saiba quanto o diesel custou' },
  { captura: '03-talhao', titulo: 'Acompanhe talhão por talhão' },
  { captura: '07-escala', titulo: 'Defina quem opera cada máquina' },
  { captura: '08-ia', titulo: 'Pergunte e a fazenda responde' },
  { captura: '06-maquina', titulo: 'O dia de cada máquina em detalhe' },
];

const base64 = (arquivo, tipo) => `data:${tipo};base64,${readFileSync(arquivo).toString('base64')}`;
const fonte = (nome, arquivo, peso) =>
  `@font-face{font-family:${nome};font-weight:${peso};src:url(${base64(join(raiz, 'node_modules/@fontsource', arquivo), 'font/woff2')})}`;
const CSS = `${fonte('Outfit', 'outfit/files/outfit-latin-700-normal.woff2', 700)}
${fonte('Nunito', 'nunito-sans/files/nunito-sans-latin-600-normal.woff2', 600)}
*{margin:0;box-sizing:border-box}body{overflow:hidden;font-family:Outfit;color:#fff}`;

/** As passadas da marca atravessam a fila inteira: cada imagem mostra o seu pedaço e emenda na seguinte. */
function passadas(largura, altura, indice, total) {
  const w = largura * total;
  const linha = (y, cor, traco = '') => {
    const h = altura;
    return `<path d="M${-0.02 * w} ${(y + 0.16) * h} C${0.25 * w} ${(y - 0.2) * h} ${0.42 * w} ${(y + 0.3) * h} ${0.62 * w} ${(y + 0.02) * h} S${0.9 * w} ${(y - 0.06) * h} ${1.02 * w} ${(y + 0.1) * h}" stroke="${cor}" stroke-width="${largura * 0.062}" ${traco}/>`;
  };
  return `<svg style="position:absolute;inset:0" width="${largura}" height="${altura}" viewBox="${indice * largura} 0 ${largura} ${altura}" fill="none" stroke-linecap="round">
    ${linha(0.42, '#E7B31F')}${linha(0.485, '#15321F')}${linha(0.55, '#F1F2EC')}${linha(0.615, '#F1F2EC', `stroke-dasharray="${largura * 0.07} ${largura * 0.12}"`)}</svg>`;
}

function pagina({ largura, altura, tela, indice, total, imagem }) {
  const moldura = largura * 0.017;
  const telaLargura = largura * (altura / largura > 2 ? 0.8 : 0.7);
  return `<style>${CSS}</style><body style="width:${largura}px;height:${altura}px;background:#2E6A39;position:relative">
  ${passadas(largura, altura, indice, total)}
  <h1 style="position:absolute;left:8%;right:8%;top:${altura * 0.05}px;height:${altura * 0.125}px;display:grid;place-content:center;text-align:center;text-wrap:balance;font-size:${largura * 0.09}px;line-height:1.06;letter-spacing:-.02em">${tela.titulo}</h1>
  <div style="position:absolute;left:50%;transform:translateX(-50%);top:${altura * 0.205}px;width:${telaLargura}px;border-radius:${telaLargura * 0.125}px;padding:${moldura}px;background:#0E2115;box-shadow:0 ${largura * 0.02}px ${largura * 0.07}px rgba(8,24,14,.45)">
    <img src="${imagem}" style="display:block;width:100%;border-radius:${telaLargura * 0.125 - moldura}px"></div></body>`;
}

const SIMBOLO = `<path d="M18 58 Q66 21 142 23" stroke="#E7B31F" stroke-width="13"/><path d="M18 84 Q68 48 142 49" stroke="#3F7A2C" stroke-width="13"/><path d="M18 110 Q69 75 142 75" stroke="#fff" stroke-width="13"/><path d="M41 121 Q86 96 142 100" stroke="#fff" stroke-width="11" stroke-dasharray="12 14"/>`;

/** O banner do Google Play: só a marca e a frase. Nada importante perto das bordas, que a loja corta. */
const BANNER = `<style>${CSS}</style><body style="width:1024px;height:500px;background:#15321F;position:relative">
  <svg style="position:absolute;inset:0" width="1024" height="500" fill="none" stroke-linecap="round">
    <path d="M560 470 Q760 130 1080 90" stroke="#E7B31F" stroke-width="44"/><path d="M640 560 Q800 230 1080 190" stroke="#3F7A2C" stroke-width="44"/>
    <path d="M730 620 Q850 330 1080 290" stroke="#F1F2EC" stroke-width="44"/><path d="M850 610 Q920 430 1080 392" stroke="#F1F2EC" stroke-width="36" stroke-dasharray="44 62"/></svg>
  <div style="position:absolute;left:84px;top:0;bottom:0;display:grid;align-content:center;gap:26px">
    <div style="display:flex;align-items:center;gap:22px;font-size:92px;font-weight:700;letter-spacing:-.03em;line-height:1"><svg width="112" height="92" viewBox="12 16 136 111" fill="none" stroke-linecap="round">${SIMBOLO}</svg>Talhio</div>
    <p style="font:600 34px/1.25 Nunito;width:470px">O que as máquinas fizeram no dia, num relatório pronto.</p></div></body>`;

const navegador = await chromium.launch();
async function gravar(html, largura, altura, arquivo, opcoes = {}) {
  const aba = await navegador.newPage({ viewport: { width: largura, height: altura } });
  await aba.setContent(html);
  await aba.evaluate(() => document.fonts.ready);
  mkdirSync(dirname(arquivo), { recursive: true });
  // Sem fundo transparente o PNG sai sem canal alfa, como as duas lojas exigem.
  await aba.screenshot({ path: arquivo, ...opcoes });
  await aba.close();
}

const JOGOS = [
  { pasta: 'app-store', de: 'ios', largura: 1320, altura: 2868 },
  { pasta: 'app-store-media', de: 'ios', largura: 1206, altura: 2622 },
  { pasta: 'google-play', de: 'android', largura: 1080, altura: 1920 },
];
for (const { pasta, de, largura, altura } of JOGOS) {
  const telas = TELAS.filter((t) => existsSync(join(capturas, de, `${t.captura}.png`)));
  for (const [indice, tela] of telas.entries()) {
    const imagem = base64(join(capturas, de, `${tela.captura}.png`), 'image/png');
    await gravar(pagina({ largura, altura, tela, indice, total: telas.length, imagem }), largura, altura, join(saida, pasta, `${indice + 1}-${tela.captura.slice(3)}.png`));
  }
  console.log(`${pasta}: ${telas.length} de ${TELAS.length} telas`);
}
await gravar(BANNER, 1024, 500, join(saida, 'google-play/banner.png'));
await gravar(`<body style="margin:0"><img width="512" height="512" style="display:block" src="${base64(join(raiz, 'apps/mobile/assets/images/icon.png'), 'image/png')}">`, 512, 512, join(saida, 'google-play/icone.png'));
await navegador.close();
console.log(`Pronto em ${saida}`);
