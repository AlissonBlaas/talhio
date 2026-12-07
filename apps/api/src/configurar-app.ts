import { Logger } from '@nestjs/common';
import type { NestExpressApplication } from '@nestjs/platform-express';
import compression from 'compression';
import { json, urlencoded } from 'express';
import helmet from 'helmet';
import { CONFIG, type Config } from './core/config.js';

/**
 * Configuração de transporte e segurança, igual na API de verdade e nos testes de ponta a ponta.
 * Chamar antes de `listen()` / `init()`, numa aplicação criada com `bodyParser: false`.
 */
/**
 * O pedido entra no log? Ficam de fora a conferência de saúde (o balanceador chama a cada 30 s) e a pergunta de CORS
 * do navegador (OPTIONS), que vem antes de cada pedido da web e não diz nada.
 */
export const pedidoVaiParaOLog = (metodo: string, caminho: string | undefined): boolean => caminho !== '/v1/saude' && metodo !== 'OPTIONS';

/**
 * Teto do desligamento: depois de `prazoMs` do sinal de parar (SIGTERM do `docker stop`, SIGINT do Ctrl+C) o processo
 * sai de qualquer jeito. O `docker stop` espera 10 s e então mata (SIGKILL): com este teto abaixo disso, o que os
 * ganchos de desligamento conseguiram fazer (fechar o WhatsApp sem sair do aparelho, mandar ao Redis o último estado)
 * fica feito, e um pedido pendurado não segura o contêiner. `once`: depois do primeiro sinal este ouvinte sai, e o
 * Nest consegue reenviar o sinal para o processo terminar do jeito normal.
 */
export function desligarComPrazo(processo: Pick<NodeJS.Process, 'once' | 'exit'>, prazoMs = 8_000, sinais: NodeJS.Signals[] = ['SIGTERM', 'SIGINT'], fechar?: () => Promise<unknown>): void {
  for (const sinal of sinais)
    processo.once(sinal, () => {
      setTimeout(() => processo.exit(0), prazoMs).unref();
      // Com `fechar` (o `app.close()`), o processo sai assim que os ganchos terminam. No contêiner a API é o processo 1,
      // e o processo 1 ignora o sinal que o Nest reenvia a si mesmo: sem isto, todo desligamento esperava o teto.
      if (fechar) void fechar().then(() => processo.exit(0), () => processo.exit(1));
    });
}

/**
 * Promessa rejeitada que ninguém tratou (trabalho de fundo: uma leitura por trás, um relógio): vira uma linha de erro
 * no log, e a API continua. O padrão do Node é derrubar o processo, e aí uma falha num canto qualquer tirava todas as
 * fazendas do ar por alguns segundos e derrubava as conexões do WhatsApp. Erro SÍNCRONO fora de promessa
 * (`uncaughtException`) continua derrubando: depois dele o estado do processo não é confiável.
 */
export function registrarRejeicoesSoltas(processo: Pick<NodeJS.Process, 'on'>, registrar: (linha: string) => void): void {
  processo.on('unhandledRejection', (motivo: unknown) => registrar(`promessa rejeitada sem tratamento: ${motivo instanceof Error ? (motivo.stack ?? motivo.message) : String(motivo)}`));
}

/**
 * Atrás de um balanceador ou proxy, o servidor tem de manter a conexão parada por MAIS tempo que ele (o da AWS espera
 * 60 s): com os 5 s do padrão do Node, o proxy reaproveita uma conexão que a API está fechando e responde 502 ao app.
 */
export function manterConexoesParaOProxy(servidor: { keepAliveTimeout: number; headersTimeout: number }, segundos = 65): void {
  servidor.keepAliveTimeout = segundos * 1000;
  servidor.headersTimeout = (segundos + 1) * 1000;
}

export function configurarApp(app: NestExpressApplication): Config {
  const config = app.get<Config>(CONFIG);

  // Cabeçalhos de segurança (sem "X-Powered-By", sem sniffing, HSTS quando há HTTPS, etc.).
  app.use(helmet());
  // Respostas JSON em gzip: o relatório e a lista de talhões (com contornos) ficam várias vezes menores no 4G.
  app.use(compression());
  // Atrás de um proxy (produção), o IP real vem no cabeçalho; sem isso o limite por IP trata todos como um só.
  if (config.atrasDeProxy) app.set('trust proxy', 1);

  // Um log por pedido do app: método, caminho (sem parâmetros, que podem levar código de login), resposta e tempo.
  if (config.logPedidos) {
    const log = new Logger('Pedido');
    app.use((req: { method: string; originalUrl: string }, res: { statusCode: number; on: (e: string, f: () => void) => void }, next: () => void) => {
      const inicio = Date.now();
      res.on('finish', () => {
        const caminho = req.originalUrl.split('?')[0];
        if (pedidoVaiParaOLog(req.method, caminho)) log.log(`${req.method} ${caminho} -> ${res.statusCode} em ${Date.now() - inicio} ms`);
      });
      next();
    });
  }

  // Tamanho do corpo: pequeno por padrão; grande só na importação de arquivos (base64 dentro do JSON).
  app.use('/v1/importacoes', json({ limit: '30mb' }));
  // Registro de campo com foto (JPEG já reduzido pelo aplicativo, em base64).
  app.use('/v1/registros', json({ limit: '20mb' }));
  app.use(json({ limit: '100kb' }));
  app.use(urlencoded({ extended: false, limit: '10kb' }));

  // Versão no caminho desde o início: o app instalado no celular não atualiza na hora.
  app.setGlobalPrefix('v1');
  // O app nativo não usa CORS. Só libera navegador para as origens listadas em CORS_ORIGENS.
  if (config.corsOrigens.length > 0) app.enableCors({ origin: config.corsOrigens });
  // O desligamento é ligado em main.ts (`desligarComPrazo` com `app.close()`): um ouvinte só, para os ganchos não rodarem em dobro.
  return config;
}
