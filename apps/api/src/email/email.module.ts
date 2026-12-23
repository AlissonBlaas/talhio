import { Module } from '@nestjs/common';
import { CONFIG, type Config } from '../core/config.js';
import { ENVIADOR_DE_EMAIL, SemEmail, type EnviadorDeEmail } from './enviador-de-email.js';
import { ResendEmail } from './resend.js';

@Module({
  providers: [
    {
      provide: ENVIADOR_DE_EMAIL,
      inject: [CONFIG],
      useFactory: ({ email }: Config): EnviadorDeEmail => (email ? new ResendEmail(email.chave, email.remetente, email.responderPara) : new SemEmail()),
    },
  ],
  exports: [ENVIADOR_DE_EMAIL],
})
export class EmailModule {}
