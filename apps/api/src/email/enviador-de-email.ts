export const ENVIADOR_DE_EMAIL = Symbol('ENVIADOR_DE_EMAIL');

export interface Email {
  para: string;
  assunto: string;
  html: string;
  /** O mesmo conteúdo sem formatação (leitores simples e filtros de spam). */
  texto: string;
}

/** Só `resend.ts` conhece o fornecedor. O resto da API manda e-mail por aqui. */
export interface EnviadorDeEmail {
  /** Falso = o fornecedor não aceitou ou não está ligado. Nunca lança: e-mail não pode derrubar quem o pediu. */
  enviar(email: Email): Promise<boolean>;
}

/** Sem `RESEND_API_KEY`: nada sai. */
export class SemEmail implements EnviadorDeEmail {
  async enviar(): Promise<boolean> {
    return false;
  }
}
