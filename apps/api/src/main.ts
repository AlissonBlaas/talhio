import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';

// Lê apps/api/.env se existir (segredos ficam lá, fora do Git). Em produção as variáveis vêm do ambiente.
try {
  process.loadEnvFile();
} catch {
  // Sem .env: segue com as variáveis do ambiente e os padrões de desenvolvimento.
}

const { AppModule } = await import('./app.module.js');
const { configurarApp, desligarComPrazo, manterConexoesParaOProxy, registrarRejeicoesSoltas } = await import('./configurar-app.js');

// forceCloseConnections: ao desligar, fecha também as conexões paradas em keep-alive (a do verificador de saúde, a do
// proxy), em vez de esperar por elas.
const app = await NestFactory.create<NestExpressApplication>(AppModule, { bodyParser: false, forceCloseConnections: true });
const config = configurarApp(app);
// Desligamento limpo: no SIGTERM (`docker stop`) os ganchos de cada módulo rodam antes de o processo sair: o WhatsApp
// fecha as conexões SEM sair do aparelho (nada é apagado), o canal ao vivo avisa os apps, o último estado lido da John
// Deere vai para o Redis e o banco fecha as conexões. Com teto de 8 s (o `docker stop` mata aos 10).
// Atenção: `docker rm -f` e `docker kill` mandam SIGKILL direto, e aí nada disto roda.
desligarComPrazo(process, undefined, undefined, () => app.close());
registrarRejeicoesSoltas(process, (linha) => console.error(`[Processo] ${linha}`));
// Atrás do balanceador (produção): a conexão parada dura mais que a dele, senão ele responde 502 de vez em quando.
if (config.atrasDeProxy) manterConexoesParaOProxy(app.getHttpServer() as { keepAliveTimeout: number; headersTimeout: number });
// Com o login padrão de desenvolvimento, a API só atende este computador (simulador e emulador
// funcionam). Para abrir na rede (celular de verdade), defina as credenciais no .env.
const endereco = config.credenciaisDeDesenvolvimento ? '127.0.0.1' : '0.0.0.0';
await app.listen(config.porta, endereco);

console.log(`API em http://localhost:${config.porta}/v1 (provedor: ${config.deereProvedor}${config.pastaGen4 ? `, fazenda de ${config.pastaGen4}` : ', fazenda de demonstração'})`);
if (!config.iaChave) console.warn(`AVISO: assistente de IA desligado (defina ${config.iaFornecedor === 'openai' ? 'OPENAI_API_KEY' : 'ANTHROPIC_API_KEY'} em apps/api/.env para ligar).`);
else console.log(`Assistente de IA: ${config.iaFornecedor}, modelo ${config.iaModelo}`);
if (config.credenciaisDeDesenvolvimento) {
  console.warn(`AVISO: usando login e segredo de desenvolvimento (${config.adminEmail} / ${config.adminSenha}). Por isso a API só atende este computador. Para usar de outro aparelho, defina ADMIN_EMAIL, ADMIN_SENHA e JWT_SECRET em apps/api/.env.`);
}
