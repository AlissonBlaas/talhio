/**
 * Compara, lado a lado, os modelos de IA no assistente DE VERDADE (retrato, ferramentas e conferência dos números),
 * sempre com a fazenda de demonstração e um banco em memória: nenhum dado de cliente sai daqui e nada é enviado.
 *
 *   pnpm --filter @talhio/api comparar-ia              (todas as perguntas, 2 voltas)
 *   pnpm --filter @talhio/api comparar-ia -- --voltas 1 --so gpt-6-luna
 *
 * Usa ANTHROPIC_API_KEY e OPENAI_API_KEY de apps/api/.env. Escreve o resultado em apps/api/comparacao-ia.log.
 */
import 'reflect-metadata';
import { spawn } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';

const { values: opcoes } = parseArgs({ args: process.argv.slice(2).filter((a) => a !== '--'), options: { voltas: { type: 'string', default: '2' }, so: { type: 'string' } } });

const { ANTHROPIC_API_KEY, OPENAI_API_KEY } = process.env;
// Ambiente isolado: demonstração, banco em memória, sem WhatsApp, sem push, sem nada da produção.
for (const nome of ['DATABASE_URL', 'REDIS_URL', 'DEERE_PASTA_GEN4', 'DEMO_EMAIL', 'FOTOS_BUCKET']) delete process.env[nome];
Object.assign(process.env, { NODE_ENV: 'test', DEERE_PROVEDOR: 'fake', WHATSAPP_PROVEDOR: 'fake', PUSH_ALERTAS: '0', LOG_PEDIDOS: '0', LOG_DEERE: '0' });

// Dólares por milhão de tokens: entrada, cache lido, cache gravado, saída (tabelas dos fornecedores em 22/12/2026).
// Haiku 5.5 custa 5x mais no pedido que passa de 100 mil tokens; a demonstração não chega lá, uma fazenda grande pode chegar.
const CANDIDATOS = [
  { nome: 'claude-haiku-5-5, raciocínio medium', fornecedor: 'anthropic', modelo: 'claude-haiku-5-5', raciocinio: 'medium', preco: [0.1, 0.01, 0.125, 0.5] },
  { nome: 'claude-haiku-5-5, raciocínio low (atual)', fornecedor: 'anthropic', modelo: 'claude-haiku-5-5', raciocinio: 'low', preco: [0.1, 0.01, 0.125, 0.5] },
  { nome: 'claude-haiku-5-5, raciocínio none', fornecedor: 'anthropic', modelo: 'claude-haiku-5-5', raciocinio: 'none', preco: [0.1, 0.01, 0.125, 0.5] },
  { nome: 'claude-sonnet-5-6, raciocínio low', fornecedor: 'anthropic', modelo: 'claude-sonnet-5-6', raciocinio: 'low', preco: [2, 0.1, 2.5, 10] },
  { nome: 'gpt-6-luna, raciocínio medium', fornecedor: 'openai', modelo: 'gpt-6-luna', raciocinio: 'medium', preco: [0.1, 0.01, 0.125, 0.5] },
  { nome: 'gpt-6.1-terra, raciocínio none', fornecedor: 'openai', modelo: 'gpt-6.1-terra', raciocinio: 'none', preco: [1, 0.05, 1.25, 5] },
  { nome: 'gpt-6.2-sol, raciocínio low', fornecedor: 'openai', modelo: 'gpt-6.2-sol', raciocinio: 'low', preco: [2, 0.1, 2.5, 10] },
].filter((c) => (!opcoes.so || c.nome.includes(opcoes.so)) && (c.fornecedor === 'openai' ? OPENAI_API_KEY : ANTHROPIC_API_KEY));

const PERGUNTAS = [
  'Como foi o dia hoje?',
  'Qual máquina mais gastou diesel nos últimos 7 dias e quanto?',
  'Como foi novembro?',
  'Compare as máquinas este mês em uma tabela: área, horas e consumo por hora.',
  'O que podemos ajustar além do combustível para o próximo ano?',
];

if (!OPENAI_API_KEY) console.warn('AVISO: falta OPENAI_API_KEY em apps/api/.env; os modelos da OpenAI ficam de fora.');
if (!ANTHROPIC_API_KEY) console.warn('AVISO: falta ANTHROPIC_API_KEY em apps/api/.env; o Claude fica de fora.');
if (CANDIDATOS.length === 0) process.exit(1);

// Um processo por modelo, todos ao mesmo tempo: cada um tem a sua API e o seu banco em memória, e o tempo que se mede é
// quase todo de espera pela rede.
if (CANDIDATOS.length > 1) {
  console.log(`Perguntando a ${CANDIDATOS.length} modelos ao mesmo tempo (${PERGUNTAS.length} perguntas, ${opcoes.voltas} voltas)...`);
  const saidas = await Promise.all(
    CANDIDATOS.map(
      (c) =>
        new Promise((pronto) => {
          const filho = spawn(process.execPath, [fileURLToPath(import.meta.url), '--voltas', opcoes.voltas, '--so', c.nome], { env: { ...process.env, ANTHROPIC_API_KEY, OPENAI_API_KEY } });
          let saida = '';
          filho.stdout.on('data', (d) => (saida += d));
          filho.stderr.on('data', (d) => (saida += d));
          filho.on('close', (codigo) => pronto(codigo === 0 ? saida : `${saida}\n${c.nome}: o processo parou com erro ${codigo}`));
        }),
    ),
  );
  writeFileSync(new URL('../comparacao-ia.log', import.meta.url), saidas.join('\n\n'));
  console.log('\nRESUMO (médias por pergunta)');
  for (const saida of saidas) console.log(saida.trim().split('\n').at(-1));
  console.log('\nRespostas completas em apps/api/comparacao-ia.log');
  process.exit(0);
}

const { NestFactory } = await import('@nestjs/core');
const { AppModule } = await import('../dist/app.module.js');
const { AssistenteService } = await import('../dist/assistente/assistente.service.js');
const { criarModeloIa } = await import('../dist/assistente/ia.module.js');
const { CONFIG } = await import('../dist/core/config.js');

/** O que a IA e o assistente escrevem no log durante a pergunta: é de lá que saem tokens e números recusados. */
let linhas = [];
const anotar = (mensagem, ...resto) => /^(IA|Assistente)/.test(String(resto.at(-1))) && linhas.push(String(mensagem));
const mudo = () => undefined;
const app = await NestFactory.createApplicationContext(AppModule, { logger: { log: anotar, warn: anotar, error: anotar, debug: mudo, verbose: mudo } });
const assistente = app.get(AssistenteService, { strict: false });
const dono = { orgId: app.get(CONFIG, { strict: false }).orgId, usuarioId: 'u-admin', papel: 'leitura' };

const soma = (texto, padrao) => [...texto.matchAll(padrao)].reduce((s, m) => s + Number(m[1]), 0);
const media = (l) => l.reduce((s, n) => s + n, 0) / (l.length || 1);
const seg = (ms) => (ms === null || Number.isNaN(ms) ? '—' : (ms / 1000).toFixed(1));
const dizer = (texto) => console.log(texto);

const medidas = [];
for (let volta = 1; volta <= Number(opcoes.voltas); volta++) {
  for (const pergunta of PERGUNTAS) {
    dizer(`\n===== volta ${volta}: ${pergunta}`);
    for (const c of CANDIDATOS) {
      assistente.ia = criarModeloIa({ iaFornecedor: c.fornecedor, iaChave: c.fornecedor === 'openai' ? OPENAI_API_KEY : ANTHROPIC_API_KEY, iaModelo: c.modelo, iaRaciocinio: c.raciocinio ?? 'low' });
      linhas = [];
      let naTela = null;
      const inicio = Date.now();
      let texto = '';
      let falhou = false;
      try {
        texto = (await assistente.responderEmFluxo(dono, null, pergunta, () => (naTela ??= Date.now() - inicio))).texto;
      } catch (e) {
        falhou = true;
        texto = `FALHOU: ${e.message}`;
      }
      const total = Date.now() - inicio;
      const log = linhas.join('\n');
      const tokens = [/entrada (\d+)/g, /cache lido (\d+)/g, /cache gravado (\d+)/g, /saída (\d+)/g].map((p) => soma(log, p));
      const custo = tokens.reduce((s, n, i) => s + (n * c.preco[i]) / 1e6, 0);
      const recusados = soma(log, /conferência recusou (\d+)/g);
      medidas.push({ c, total, naTela: naTela ?? total, custo, recusados, falhou });
      dizer(`\n--- ${c.nome}: ${seg(total)} s no total, primeira linha em ${seg(naTela ?? total)} s, ${recusados} número(s) recusado(s), US$ ${custo.toFixed(5)}\n${texto}`);
      dizer(`[log] ${log}`);
    }
  }
}

dizer('\n===== RESUMO (médias por pergunta)');
for (const c of CANDIDATOS) {
  const m = medidas.filter((x) => x.c === c && !x.falhou);
  const falhas = medidas.filter((x) => x.c === c && x.falhou).length;
  if (m.length === 0) {
    dizer(`${c.nome}: todas as ${falhas} falharam`);
    continue;
  }
  dizer(
    `${c.nome}: total ${seg(media(m.map((x) => x.total)))} s (pior ${seg(Math.max(...m.map((x) => x.total)))} s) | primeira linha ${seg(media(m.map((x) => x.naTela)))} s | respostas com número recusado ${m.filter((x) => x.recusados > 0).length} de ${m.length} | falhas ${falhas} | US$ ${(media(m.map((x) => x.custo)) * 1000).toFixed(2)} por mil perguntas`,
  );
}
await app.close();
process.exit(0);
