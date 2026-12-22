import { Module } from '@nestjs/common';
import { CONFIG, type Config } from '../core/config.js';
import { IaAnthropic, IaDesligada, MODELO_IA, type ModeloIa } from './modelo-ia.js';
import { IaOpenAi } from './modelo-openai.js';

/** O fornecedor escolhido em IA_FORNECEDOR. Sem a chave dele, a IA fica desligada. */
export function criarModeloIa(config: Pick<Config, 'iaFornecedor' | 'iaChave' | 'iaModelo' | 'iaRaciocinio'>): ModeloIa {
  if (!config.iaChave) return new IaDesligada();
  return config.iaFornecedor === 'openai' ? new IaOpenAi(config.iaChave, config.iaModelo, config.iaRaciocinio) : new IaAnthropic(config.iaChave, config.iaModelo, config.iaRaciocinio);
}

/** O modelo de IA do servidor, para quem precisa dele (o assistente e a tradução das falhas das máquinas). */
@Module({
  providers: [{ provide: MODELO_IA, inject: [CONFIG], useFactory: criarModeloIa }],
  exports: [MODELO_IA],
})
export class IaModule {}
