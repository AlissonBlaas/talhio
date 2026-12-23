import { randomUUID } from 'node:crypto';
import { Logger } from '@nestjs/common';
import type { Email, EnviadorDeEmail } from './enviador-de-email.js';

const ENDERECO = 'https://api.resend.com/emails';
/** Quem convidou está olhando a tela: melhor desistir e mostrar o código do que deixar a pessoa esperando. */
const PRAZO_MS = 8_000;

/** Envio pelo Resend (https://resend.com/docs/api-reference/emails/send-email). */
export class ResendEmail implements EnviadorDeEmail {
  private readonly log = new Logger('Email');

  constructor(
    private readonly chave: string,
    private readonly remetente: string,
    private readonly responderPara: string,
  ) {}

  async enviar(email: Email): Promise<boolean> {
    try {
      const resposta = await fetch(ENDERECO, {
        method: 'POST',
        headers: { Authorization: `Bearer ${this.chave}`, 'Content-Type': 'application/json', 'User-Agent': 'talhio-api', 'Idempotency-Key': randomUUID() },
        body: JSON.stringify({ from: this.remetente, to: [email.para], reply_to: this.responderPara, subject: email.assunto, html: email.html, text: email.texto }),
        signal: AbortSignal.timeout(PRAZO_MS),
      });
      if (resposta.ok) return true;
      // Só o código do erro: a mensagem do Resend pode trazer endereços de e-mail.
      const erro = (await resposta.json().catch(() => null)) as { name?: string } | null;
      this.log.warn(`o Resend recusou o envio: HTTP ${resposta.status} ${erro?.name ?? ''}`.trim());
    } catch (erro) {
      this.log.warn(`não consegui falar com o Resend: ${(erro as Error).name}`);
    }
    return false;
  }
}
