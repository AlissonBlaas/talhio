// Preenche a ficha do app nas lojas com os textos de docs/lojas/ficha-pt-BR.md e as imagens de docs/lojas/imagens.
// Não envia nada para revisão: quem faz isso é o "producao" do publicar-app.sh. Rodar de novo troca o que já estava.
// Uso: ./infra/publicar-app.sh fichas [ios|android]
//
// Contato e login de demonstração para os revisores: variáveis REVISOR_* em ~/.talhio-lojas/revisor.env, nunca no
// repositório (que é público). Sem elas, essa parte fica de fora e o resto é preenchido.
import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { basename, dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { apple, appDaApple, EDITAVEIS, numaEdicao, play, producaoNoPlay, versoesDaApple } from './lojas.mjs';

const PASTA = process.env.FICHAS_PASTA ?? join(resolve(dirname(fileURLToPath(import.meta.url)), '..'), 'docs/lojas');
const LINGUA = 'pt-BR';
const SITE = 'https://www.talhio.com.br';
const EMAIL = 'suporte@talhio.com.br';
const espera = (ms) => new Promise((r) => setTimeout(r, ms));

/** O texto recuado logo abaixo da linha que começa com `titulo`, conferindo o limite da loja. */
export function texto(ficha, titulo, limite) {
  const linhas = ficha.split('\n');
  const inicio = linhas.findIndex((l) => l.startsWith(titulo));
  if (inicio < 0) throw new Error(`Não achei "${titulo}" na ficha.`);
  const bloco = [];
  for (const l of linhas.slice(inicio + 1)) {
    if (l !== '' && !l.startsWith('    ')) break;
    bloco.push(l.slice(4));
  }
  const t = bloco.join('\n').trim();
  if (!t) throw new Error(`"${titulo}" está vazio na ficha.`);
  if ([...t].length > limite) throw new Error(`"${titulo}" tem ${[...t].length} caracteres; o limite é ${limite}.`);
  return t;
}

const imagens = (pasta) => {
  const caminho = join(PASTA, 'imagens', pasta);
  if (!existsSync(caminho)) return [];
  return readdirSync(caminho).filter((n) => /^\d.*\.(png|jpe?g)$/i.test(n)).sort((a, b) => parseInt(a, 10) - parseInt(b, 10)).map((n) => join(caminho, n));
};

function lerFicha() {
  const f = readFileSync(join(PASTA, 'ficha-pt-BR.md'), 'utf8');
  return {
    subtitulo: texto(f, '**Subtítulo**', 30),
    promocional: texto(f, '**Texto promocional**', 170),
    chaves: texto(f, '**Palavras-chave**', 100),
    curta: texto(f, '**Descrição curta**', 80),
    descricao: texto(f, '## Descrição completa', 4000),
    notas: texto(f, '## Notas para os revisores', 4000),
  };
}

// ---------- Apple ----------

/** Cria ou atualiza o texto em português de `dono` (a versão ou as informações do app). */
async function traduzir(tipo, dono, relacao, atributos) {
  const { data } = await apple(`${dono.type}/${dono.id}/${tipo}`);
  const atual = data.find((t) => t.attributes.locale === LINGUA);
  if (atual) return (await apple(`${tipo}/${atual.id}`, 'PATCH', { type: tipo, id: atual.id, attributes: atributos })).data;
  return (await apple(tipo, 'POST', { type: tipo, attributes: { locale: LINGUA, ...atributos }, relationships: { [relacao]: { data: dono } } })).data;
}

async function enviarTela(conjunto, arquivo) {
  const bytes = readFileSync(arquivo);
  const { data } = await apple('appScreenshots', 'POST', {
    type: 'appScreenshots',
    attributes: { fileName: basename(arquivo), fileSize: bytes.length },
    relationships: { appScreenshotSet: { data: { type: 'appScreenshotSets', id: conjunto } } },
  });
  for (const o of data.attributes.uploadOperations) {
    const r = await fetch(o.url, {
      method: o.method,
      headers: Object.fromEntries(o.requestHeaders.map((h) => [h.name, h.value])),
      body: bytes.subarray(o.offset, o.offset + o.length),
    });
    if (!r.ok) throw new Error(`A Apple recusou a imagem ${basename(arquivo)} (HTTP ${r.status}).`);
  }
  await apple(`appScreenshots/${data.id}`, 'PATCH', {
    type: 'appScreenshots', id: data.id, attributes: { uploaded: true, sourceFileChecksum: createHash('md5').update(bytes).digest('hex') },
  });
  return data.id;
}

async function telasNaApple(localizacao, tipo, arquivos) {
  if (!arquivos.length) return console.log(`App Store: sem imagens para ${tipo}; mantive o que estava lá.`);
  const { data } = await apple(`appStoreVersionLocalizations/${localizacao}/appScreenshotSets`);
  let conjunto = data.find((c) => c.attributes.screenshotDisplayType === tipo)?.id;
  conjunto ??= (await apple('appScreenshotSets', 'POST', {
    type: 'appScreenshotSets',
    attributes: { screenshotDisplayType: tipo },
    relationships: { appStoreVersionLocalization: { data: { type: 'appStoreVersionLocalizations', id: localizacao } } },
  })).data.id;
  for (const t of (await apple(`appScreenshotSets/${conjunto}/appScreenshots`)).data) await apple(`appScreenshots/${t.id}`, 'DELETE');
  const ids = [];
  for (const arquivo of arquivos.slice(0, 10)) ids.push(await enviarTela(conjunto, arquivo));
  await apple(`appScreenshotSets/${conjunto}/relationships/appScreenshots`, 'PATCH', ids.map((id) => ({ type: 'appScreenshots', id })));
  // A Apple confere cada imagem depois do envio: só aí dá para saber se o tamanho serviu.
  for (let i = 0; i < 40; i++) {
    const estados = (await apple(`appScreenshotSets/${conjunto}/appScreenshots`)).data.map((t) => t.attributes.assetDeliveryState);
    const ruim = estados.find((e) => e?.state === 'FAILED');
    if (ruim) throw new Error(`A Apple recusou uma imagem de ${tipo}: ${(ruim.errors ?? []).map((e) => e.description ?? e.code).join('; ')}`);
    if (estados.every((e) => e?.state === 'COMPLETE')) return console.log(`App Store: ${ids.length} imagens em ${tipo}.`);
    await espera(5_000);
  }
  console.log(`App Store: ${ids.length} imagens em ${tipo}, ainda em conferência pela Apple.`);
}

/** Gratuito, se ainda não há preço. Preço já definido não é mexido. */
async function precoNaApple(app) {
  try {
    if ((await apple(`apps/${app}/appPriceSchedule`))?.data && (await apple(`appPriceSchedules/${app}/manualPrices?limit=1`)).data.length) return console.log('App Store: o preço já estava definido.');
  } catch (e) {
    if (e.status !== 404) throw e;
  }
  const { data } = await apple(`apps/${app}/appPricePoints?filter[territory]=BRA&limit=200`);
  const gratis = data.find((p) => Number(p.attributes.customerPrice) === 0);
  if (!gratis) throw new Error('Não achei o preço gratuito na lista da Apple.');
  await apple('appPriceSchedules', 'POST', {
    type: 'appPriceSchedules',
    relationships: {
      app: { data: { type: 'apps', id: app } },
      baseTerritory: { data: { type: 'territories', id: 'BRA' } },
      manualPrices: { data: [{ type: 'appPrices', id: '${gratis}' }] },
    },
  }, [{ type: 'appPrices', id: '${gratis}', attributes: { startDate: null }, relationships: { appPricePoint: { data: { type: 'appPricePoints', id: gratis.id } } } }]);
  console.log('App Store: gratuito.');
}

async function revisorNaApple(versao, notas) {
  const { REVISOR_NOME, REVISOR_SOBRENOME, REVISOR_TELEFONE, REVISOR_EMAIL, REVISOR_DEMO_LOGIN, REVISOR_DEMO_SENHA } = process.env;
  if (!REVISOR_TELEFONE) return console.log('App Store: FALTA o contato para os revisores (~/.talhio-lojas/revisor.env).');
  const attributes = {
    contactFirstName: REVISOR_NOME, contactLastName: REVISOR_SOBRENOME, contactPhone: REVISOR_TELEFONE, contactEmail: REVISOR_EMAIL ?? EMAIL, notes: notas,
    // Sem a senha aqui, a conta de demonstração é digitada no site da App Store Connect e não é mexida.
    ...(REVISOR_DEMO_SENHA ? { demoAccountName: REVISOR_DEMO_LOGIN, demoAccountPassword: REVISOR_DEMO_SENHA, demoAccountRequired: true } : {}),
  };
  const atual = (await apple(`appStoreVersions/${versao}/appStoreReviewDetail`).catch((e) => { if (e.status === 404) return null; throw e; }))?.data;
  if (atual) await apple(`appStoreReviewDetails/${atual.id}`, 'PATCH', { type: 'appStoreReviewDetails', id: atual.id, attributes });
  else await apple('appStoreReviewDetails', 'POST', { type: 'appStoreReviewDetails', attributes, relationships: { appStoreVersion: { data: { type: 'appStoreVersions', id: versao } } } });
  console.log(`App Store: contato e notas para os revisores${REVISOR_DEMO_SENHA ? ', com o login de demonstração' : '; FALTA a senha de demonstração'}.`);
}

async function fichaDaApple() {
  const ficha = lerFicha();
  const app = await appDaApple();
  const versao = (await versoesDaApple(app)).find((v) => EDITAVEIS.includes(v.estado));
  if (!versao) throw new Error('Não há versão aberta para editar na App Store.');
  const infos = (await apple(`apps/${app}/appInfos`)).data;
  const info = infos.find((i) => EDITAVEIS.includes(i.attributes.state ?? i.attributes.appStoreState));
  if (!info) throw new Error('As informações do app não estão abertas para edição na App Store.');

  await traduzir('appInfoLocalizations', { type: 'appInfos', id: info.id }, 'appInfo', { name: 'Talhio', subtitle: ficha.subtitulo, privacyPolicyUrl: `${SITE}/privacidade` });
  const local = await traduzir('appStoreVersionLocalizations', { type: 'appStoreVersions', id: versao.id }, 'appStoreVersion', {
    description: ficha.descricao, keywords: ficha.chaves, promotionalText: ficha.promocional, supportUrl: SITE, marketingUrl: SITE,
  });
  await apple(`apps/${app}`, 'PATCH', { type: 'apps', id: app, attributes: { primaryLocale: LINGUA } });
  await apple(`appInfos/${info.id}`, 'PATCH', {
    type: 'appInfos', id: info.id,
    relationships: { primaryCategory: { data: { type: 'appCategories', id: 'BUSINESS' } }, secondaryCategory: { data: { type: 'appCategories', id: 'PRODUCTIVITY' } } },
  });
  await apple(`appStoreVersions/${versao.id}`, 'PATCH', { type: 'appStoreVersions', id: versao.id, attributes: { copyright: '2026 Talhio' } });
  console.log(`App Store ${versao.versao}: textos em português, categoria e direitos autorais.`);

  await precoNaApple(app);
  await revisorNaApple(versao.id, ficha.notas);
  await telasNaApple(local.id, 'APP_IPHONE_67', imagens('app-store'));
  await telasNaApple(local.id, 'APP_IPHONE_61', imagens('app-store-media'));

  // Outra língua sem descrição impede o envio para revisão. Só avisa: apagar é decisão de quem cuida da conta.
  const vazias = (await apple(`appStoreVersions/${versao.id}/appStoreVersionLocalizations`)).data.filter((t) => !t.attributes.description).map((t) => t.attributes.locale);
  if (vazias.length) console.log(`App Store: ATENÇÃO, língua sem texto: ${vazias.join(', ')}. Precisa ser removida ou preenchida antes do envio.`);
}

// ---------- Google ----------

async function preencherNoPlay(e) {
  const ficha = lerFicha();
  const telas = imagens('google-play').slice(0, 8);
  await play(`${e}/details`, 'PATCH', { defaultLanguage: LINGUA, contactEmail: EMAIL, contactWebsite: SITE });
  await play(`${e}/listings/${LINGUA}`, 'PUT', { language: LINGUA, title: 'Talhio', shortDescription: ficha.curta, fullDescription: ficha.descricao });
  const trocar = async (tipo, arquivos) => {
    const existentes = arquivos.filter((a) => existsSync(a));
    if (!existentes.length) return console.log(`Google Play: sem imagem para ${tipo}; mantive o que estava lá.`);
    await play(`${e}/listings/${LINGUA}/${tipo}`, 'DELETE');
    for (const a of existentes) await play(`${e}/listings/${LINGUA}/${tipo}?uploadType=media`, 'POST', readFileSync(a), /png$/i.test(a) ? 'image/png' : 'image/jpeg');
    console.log(`Google Play: ${existentes.length} em ${tipo}.`);
  };
  await trocar('icon', [join(PASTA, 'imagens/google-play/icone.png')]);
  await trocar('featureGraphic', [join(PASTA, 'imagens/google-play/banner.png')]);
  await trocar('phoneScreenshots', telas);
}

async function fichaDoPlay() {
  // Sem a opção o Google manda a mudança para revisão ao gravar. Se ele recusar a opção (app que nunca foi publicado),
  // para aqui e nada muda na loja: use "estreia-android", que manda a ficha e a versão juntas para a revisão.
  await numaEdicao(preencherNoPlay, true, '?changesNotSentForReview=true');
  console.log('Google Play: textos e imagens gravados. Os formulários de "Conteúdo do app" são só no Play Console.');
}

const comandos = { ios: fichaDaApple, android: fichaDoPlay, 'estreia-android': (notas) => producaoNoPlay(notas, preencherNoPlay) };
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const fazer = comandos[process.argv[2]];
  if (!fazer) {
    console.error('Uso: fichas-das-lojas.mjs ios|android|estreia-android <notas>');
    process.exit(1);
  }
  fazer(...process.argv.slice(3)).catch((e) => {
    console.error(`ERRO: ${e.message}`);
    process.exit(1);
  });
}
