// Conversa com a App Store Connect e o Google Play para o infra/publicar-app.sh. Sem dependências e sem Expo/EAS.
// As chaves vêm do ambiente (o publicar-app.sh lê de ~/.talhio-lojas) e nunca são impressas.
import { createSign, createPrivateKey, sign } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

export const PACOTE = 'com.talhio.app';
const FAIXA_DE_TESTE = process.env.PLAY_FAIXA_DE_TESTE || 'internal'; // teste interno; "alpha" é o teste fechado
const espera = (ms) => new Promise((r) => setTimeout(r, ms));
const b64 = (v) => Buffer.from(typeof v === 'string' ? v : JSON.stringify(v)).toString('base64url');

/** Compara "1.2.10" com "1.2.9" número a número. */
export function compararVersoes(a, b) {
  const [x, y] = [a, b].map((v) => v.split('.').map(Number));
  for (let i = 0; i < Math.max(x.length, y.length); i++) {
    const d = (x[i] ?? 0) - (y[i] ?? 0);
    if (d) return d;
  }
  return 0;
}

/** A loja não aceita build novo numa versão que já saiu: se a do app.json já saiu, usa a seguinte à maior publicada. */
export function versaoLivre(doApp, publicadas) {
  const maior = [...publicadas].sort(compararVersoes).at(-1);
  if (!maior || compararVersoes(doApp, maior) > 0) return doApp;
  const [a = 0, b = 0, c = 0] = maior.split('.').map(Number);
  return `${a}.${b}.${c + 1}`;
}

async function pedir(url, opcoes, quem) {
  const r = await fetch(url, opcoes);
  const texto = await r.text();
  if (r.ok) return texto ? JSON.parse(texto) : null;
  let motivo = texto.slice(0, 600);
  try {
    const j = JSON.parse(texto);
    const detalhes = (j.errors ?? []).flatMap((e) => [
      e.detail ?? e.title,
      ...Object.values(e.meta?.associatedErrors ?? {}).flat().map((x) => `  - ${x.detail ?? x.title}`),
    ]);
    motivo = detalhes.length ? detalhes.join('\n') : (j.error?.message ?? motivo);
  } catch {}
  throw Object.assign(new Error(`${quem} recusou (HTTP ${r.status}): ${motivo}`), { status: r.status });
}

// ---------- Apple ----------

function tokenDaApple() {
  const agora = Math.floor(Date.now() / 1000);
  const corpo = `${b64({ alg: 'ES256', kid: process.env.APPLE_KEY_ID, typ: 'JWT' })}.${b64({
    iss: process.env.APPLE_ISSUER_ID, iat: agora, exp: agora + 600, aud: 'appstoreconnect-v1',
  })}`;
  const key = createPrivateKey(readFileSync(process.env.APPLE_P8));
  return `${corpo}.${sign('sha256', Buffer.from(corpo), { key, dsaEncoding: 'ieee-p1363' }).toString('base64url')}`;
}

export const apple = (caminho, method = 'GET', data, included) =>
  pedir(`https://api.appstoreconnect.apple.com/v1/${caminho}`, {
    method,
    headers: { Authorization: `Bearer ${tokenDaApple()}`, 'Content-Type': 'application/json' },
    body: data ? JSON.stringify({ data, included }) : undefined,
  }, 'A Apple');

export async function appDaApple() {
  const { data } = await apple(`apps?filter[bundleId]=${PACOTE}`);
  const app = data.find((a) => a.attributes.bundleId === PACOTE);
  if (!app) throw new Error(`A chave da Apple não enxerga o app ${PACOTE} no App Store Connect.`);
  return app.id;
}

export const EDITAVEIS = ['PREPARE_FOR_SUBMISSION', 'DEVELOPER_REJECTED', 'REJECTED', 'METADATA_REJECTED', 'INVALID_BINARY', 'READY_FOR_REVIEW'];
const NA_FILA = ['WAITING_FOR_REVIEW', 'IN_REVIEW', 'ACCEPTED', 'PENDING_DEVELOPER_RELEASE', 'PENDING_APPLE_RELEASE', 'WAITING_FOR_EXPORT_COMPLIANCE'];

export async function versoesDaApple(app) {
  const { data } = await apple(`apps/${app}/appStoreVersions?filter[platform]=IOS&limit=50`);
  return data.map((v) => ({
    id: v.id,
    versao: v.attributes.versionString,
    estado: v.attributes.appVersionState ?? v.attributes.appStoreState,
  }));
}
const jaSairam = (versoes) =>
  versoes.filter((v) => ![...EDITAVEIS, ...NA_FILA].includes(v.estado) || v.estado.startsWith('PENDING_')).map((v) => v.versao);

async function buildsDaApple(app) {
  const r = await apple(`builds?filter[app]=${app}&sort=-uploadedDate&limit=200&include=preReleaseVersion`);
  const versao = new Map((r.included ?? []).map((i) => [i.id, i.attributes.version]));
  return r.data.map((b) => ({
    id: b.id,
    numero: parseInt(b.attributes.version, 10) || 0,
    versao: versao.get(b.relationships.preReleaseVersion?.data?.id),
    estado: b.attributes.processingState,
    vencido: b.attributes.expired,
    em: b.attributes.uploadedDate,
  }));
}

/** Espera a Apple processar o build e o entrega aos grupos de teste. */
async function liberarNoTestflight(numero, notas) {
  const app = await appDaApple();
  let build;
  for (let i = 0; i < 90; i++) {
    build = (await buildsDaApple(app)).find((b) => b.numero === numero);
    if (build?.estado === 'VALID') break;
    if (['INVALID', 'FAILED'].includes(build?.estado)) throw new Error(`A Apple recusou o build ${numero}; o motivo vai por e-mail.`);
    if (i % 5 === 0) console.log(`Apple processando o build ${numero}...`);
    await espera(20_000);
  }
  if (build?.estado !== 'VALID') throw new Error(`O build ${numero} subiu, mas a Apple ainda não terminou de processar. Veja no App Store Connect.`);

  const textos = (await apple(`builds/${build.id}/betaBuildLocalizations`)).data;
  if (textos.length) {
    for (const t of textos) await apple(`betaBuildLocalizations/${t.id}`, 'PATCH', { type: 'betaBuildLocalizations', id: t.id, attributes: { whatsNew: notas } });
  } else {
    await apple('betaBuildLocalizations', 'POST', {
      type: 'betaBuildLocalizations',
      attributes: { locale: 'pt-BR', whatsNew: notas },
      relationships: { build: { data: { type: 'builds', id: build.id } } },
    });
  }

  const grupos = (await apple(`apps/${app}/betaGroups?limit=50`)).data;
  if (!grupos.length) console.log('Nenhum grupo no TestFlight: crie um no App Store Connect para os testadores receberem.');
  const externo = grupos.some((g) => !g.attributes.isInternalGroup);
  for (const g of grupos) {
    if (!g.attributes.hasAccessToAllBuilds) {
      await apple(`betaGroups/${g.id}/relationships/builds`, 'POST', [{ type: 'builds', id: build.id }]);
    }
    console.log(`TestFlight: ${build.versao} (${numero}) no grupo "${g.attributes.name}"`);
  }
  if (externo) {
    try {
      await apple('betaAppReviewSubmissions', 'POST', {
        type: 'betaAppReviewSubmissions',
        relationships: { build: { data: { type: 'builds', id: build.id } } },
      });
      console.log('Grupo externo: enviado para a revisão de teste da Apple.');
    } catch (e) {
      console.log(`Revisão do grupo externo não foi pedida: ${e.message}`);
    }
  }
}

/** Manda para a revisão da App Store o último build que está no TestFlight. Aprovado, entra no ar sozinho. */
async function producaoNaApple(notas) {
  const app = await appDaApple();
  const build = (await buildsDaApple(app)).find((b) => b.estado === 'VALID' && !b.vencido);
  if (!build) throw new Error('Não há build pronto no TestFlight. Rode primeiro o "teste".');
  const versoes = await versoesDaApple(app);
  const naFila = versoes.find((v) => NA_FILA.includes(v.estado));
  if (naFila) throw new Error(`A versão ${naFila.versao} já está em ${naFila.estado} na App Store.`);
  if (jaSairam(versoes).includes(build.versao)) throw new Error(`A versão ${build.versao} já saiu. Rode o "teste" para gerar a próxima.`);

  let id = versoes.find((v) => EDITAVEIS.includes(v.estado))?.id;
  if (id) {
    await apple(`appStoreVersions/${id}`, 'PATCH', { type: 'appStoreVersions', id, attributes: { versionString: build.versao, releaseType: 'AFTER_APPROVAL' } });
  } else {
    id = (await apple('appStoreVersions', 'POST', {
      type: 'appStoreVersions',
      attributes: { platform: 'IOS', versionString: build.versao, releaseType: 'AFTER_APPROVAL' },
      relationships: { app: { data: { type: 'apps', id: app } } },
    })).data.id;
  }
  await apple(`appStoreVersions/${id}/relationships/build`, 'PATCH', { type: 'builds', id: build.id });
  // A primeira versão da loja não aceita "novidades"; as seguintes exigem.
  if (jaSairam(versoes).length) {
    for (const t of (await apple(`appStoreVersions/${id}/appStoreVersionLocalizations`)).data) {
      await apple(`appStoreVersionLocalizations/${t.id}`, 'PATCH', { type: 'appStoreVersionLocalizations', id: t.id, attributes: { whatsNew: notas } });
    }
  }

  const abertos = (await apple(`reviewSubmissions?filter[app]=${app}&filter[platform]=IOS&filter[state]=READY_FOR_REVIEW&include=items`)).data;
  const envio = abertos[0] ?? (await apple('reviewSubmissions', 'POST', {
    type: 'reviewSubmissions',
    attributes: { platform: 'IOS' },
    relationships: { app: { data: { type: 'apps', id: app } } },
  })).data;
  if (!envio.relationships?.items?.data?.length) {
    await apple('reviewSubmissionItems', 'POST', {
      type: 'reviewSubmissionItems',
      relationships: {
        reviewSubmission: { data: { type: 'reviewSubmissions', id: envio.id } },
        appStoreVersion: { data: { type: 'appStoreVersions', id } },
      },
    });
  }
  await apple(`reviewSubmissions/${envio.id}`, 'PATCH', { type: 'reviewSubmissions', id: envio.id, attributes: { submitted: true } });
  console.log(`App Store: ${build.versao} (${build.numero}) enviado para revisão; aprovado, entra no ar sozinho.`);
}

// ---------- Google ----------

let tokenGuardado;
async function tokenDoGoogle() {
  if (tokenGuardado) return tokenGuardado;
  const conta = JSON.parse(readFileSync(process.env.GOOGLE_PLAY_JSON, 'utf8'));
  const agora = Math.floor(Date.now() / 1000);
  const aud = 'https://oauth2.googleapis.com/token';
  const corpo = `${b64({ alg: 'RS256', typ: 'JWT' })}.${b64({
    iss: conta.client_email, scope: 'https://www.googleapis.com/auth/androidpublisher', aud, iat: agora, exp: agora + 3600,
  })}`;
  const assertion = `${corpo}.${createSign('RSA-SHA256').update(corpo).sign(conta.private_key, 'base64url')}`;
  const r = await pedir(aud, { method: 'POST', body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion }) }, 'O Google');
  return (tokenGuardado = r.access_token);
}

const PLAY = `androidpublisher/v3/applications/${PACOTE}/edits`;
export async function play(caminho, method = 'GET', corpo, tipo = 'application/json') {
  const base = tipo === 'application/json' ? '' : 'upload/';
  return pedir(`https://androidpublisher.googleapis.com/${base}${PLAY}${caminho}`, {
    method,
    headers: { Authorization: `Bearer ${await tokenDoGoogle()}`, ...(corpo ? { 'Content-Type': tipo } : {}) },
    body: corpo ? (tipo === 'application/json' ? JSON.stringify(corpo) : corpo) : undefined,
  }, 'O Google Play');
}

/** Abre uma edição, faz o trabalho e grava. Se algo falha, a edição é jogada fora e nada muda na loja. */
export async function numaEdicao(trabalho, gravar = true, opcoes = '') {
  const { id } = await play('', 'POST', {});
  try {
    const r = await trabalho(`/${id}`);
    if (gravar) await play(`/${id}:commit${opcoes}`, 'POST');
    else await play(`/${id}`, 'DELETE');
    return r;
  } catch (e) {
    await play(`/${id}`, 'DELETE').catch(() => {});
    throw e;
  }
}

const faixas = async (e) => (await play(`${e}/tracks`)).tracks ?? [];
const codigos = (lista) => lista.flatMap((r) => r.versionCodes ?? []).map(Number);
const versaoNaFaixa = (track, versionCodes, notas, status, name) => ({
  track,
  releases: [{ ...(name ? { name } : {}), versionCodes: versionCodes.map(String), status, releaseNotes: [{ language: 'pt-BR', text: notas.slice(0, 500) }] }],
});

async function ultimoCodigoNoPlay() {
  return numaEdicao(async (e) => {
    const bundles = (await play(`${e}/bundles`)).bundles ?? [];
    return Math.max(0, ...bundles.map((b) => Number(b.versionCode)), ...codigos((await faixas(e)).flatMap((f) => f.releases ?? [])));
  }, false);
}

async function testeNoPlay(arquivo, notas) {
  const aab = readFileSync(arquivo);
  const enviar = (status) => numaEdicao(async (e) => {
    const { versionCode } = await play(`${e}/bundles?uploadType=media`, 'POST', aab, 'application/octet-stream');
    await play(`${e}/tracks/${FAIXA_DE_TESTE}`, 'PUT', versaoNaFaixa(FAIXA_DE_TESTE, [versionCode], notas, status));
    return versionCode;
  });
  try {
    console.log(`Google Play: ${await enviar('completed')} na faixa de teste ${FAIXA_DE_TESTE}.`);
  } catch (e) {
    if (!/draft app/i.test(e.message)) throw e;
    // App que ainda não terminou a ficha da loja só aceita rascunho.
    console.log(`Google Play: ${await enviar('draft')} ficou como RASCUNHO na faixa de teste: falta completar a ficha do app no Play Console.`);
  }
}

/** `ficha(e)`, se vier, grava a ficha da loja na MESMA edição: no Google Play as duas vão juntas para a revisão. */
export async function producaoNoPlay(notas, ficha) {
  const enviar = (status) => numaEdicao(async (e) => {
    const todas = await faixas(e);
    const daFaixa = (nome) => todas.find((f) => f.track === nome)?.releases ?? [];
    const prontas = daFaixa(FAIXA_DE_TESTE).filter((r) => r.status === 'completed');
    const maior = Math.max(0, ...codigos(prontas));
    if (!maior) throw new Error('Não há versão liberada na faixa de teste. Rode primeiro o "teste".');
    const naProducao = daFaixa('production').filter((r) => r.status !== 'draft');
    if (Math.max(0, ...codigos(naProducao)) >= maior) throw new Error(`A versão ${maior} da faixa de teste já está em produção.`);
    const { versionCodes, name } = prontas.find((r) => codigos([r]).includes(maior));
    await play(`${e}/tracks/production`, 'PUT', versaoNaFaixa('production', versionCodes, notas, status, name));
    if (ficha) await ficha(e);
    return `${name ?? ''} (${maior})`;
  });
  try {
    console.log(`Google Play: ${await enviar('completed')} enviado para produção; entra no ar depois da revisão do Google.`);
  } catch (e) {
    if (!/draft app/i.test(e.message)) throw e;
    // App que nunca foi publicado: a API só grava rascunho, e o primeiro envio para revisão é pelo Play Console.
    console.log(`Google Play: ${await enviar('draft')} ficou como RASCUNHO em produção. Falta enviar para revisão no Play Console.`);
  }
}

// ---------- Comandos ----------

const comandos = {
  /** Escreve versão e número do build no app.json da cópia de trabalho e imprime "versão número". */
  async numerar(plataforma, appJson) {
    const json = JSON.parse(readFileSync(appJson, 'utf8'));
    const { expo } = json;
    // A versão é a mesma nas duas lojas; quem manda é a App Store, que recusa build em versão já publicada.
    if (process.env.APPLE_P8) expo.version = versaoLivre(expo.version, jaSairam(await versoesDaApple(await appDaApple())));
    let numero;
    if (plataforma === 'ios') {
      const maior = Math.max(0, ...(await buildsDaApple(await appDaApple())).map((b) => b.numero));
      numero = Math.max(maior, Number(expo.ios.buildNumber) || 0) + 1;
      expo.ios.buildNumber = String(numero);
    } else {
      numero = Math.max(await ultimoCodigoNoPlay(), expo.android.versionCode ?? 0) + 1;
      expo.android.versionCode = numero;
    }
    writeFileSync(appJson, `${JSON.stringify(json, null, 2)}\n`);
    console.log(`${expo.version} ${numero}`);
  },
  'teste-ios': (numero, notas) => liberarNoTestflight(Number(numero), notas),
  'teste-android': testeNoPlay,
  'producao-ios': producaoNaApple,
  'producao-android': producaoNoPlay,
  async 'estado-ios'() {
    const app = await appDaApple();
    for (const v of (await versoesDaApple(app)).slice(0, 3)) console.log(`App Store: ${v.versao}  ${v.estado}`);
    for (const b of (await buildsDaApple(app)).slice(0, 3)) console.log(`TestFlight: ${b.versao} (${b.numero})  ${b.vencido ? 'VENCIDO' : b.estado}  ${b.em}`);
  },
  'estado-android': () => numaEdicao(async (e) => {
    for (const f of await faixas(e)) for (const r of f.releases ?? []) console.log(`Google Play, ${f.track}: ${r.name ?? ''} (${(r.versionCodes ?? []).join(', ')})  ${r.status}`);
  }, false),
};

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [nome, ...args] = process.argv.slice(2);
  if (!comandos[nome]) {
    console.error(`Comandos: ${Object.keys(comandos).join(', ')}`);
    process.exit(1);
  }
  comandos[nome](...args).catch((e) => {
    console.error(`ERRO: ${e.message}`);
    process.exit(1);
  });
}
