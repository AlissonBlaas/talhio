import { Inject, Injectable } from '@nestjs/common';
import { jwtVerify, SignJWT } from 'jose';
import { CONFIG, type Config } from '../core/config.js';

export const DURACAO_ACESSO_S = 15 * 60;
const EMISSOR = 'talhio-api';
const PUBLICO = 'talhio-app';

export interface DadosDoToken {
  usuarioId: string;
  orgId: string;
  papel: 'admin' | 'leitura';
}

/** Token de acesso: JWT assinado (HS256), curto, com emissor e público conferidos na leitura. */
@Injectable()
export class TokenService {
  private readonly chave: Uint8Array;
  /** Usuário -> instante (ms) do corte: token de acesso emitido antes disso não vale mais. */
  private readonly cortes = new Map<string, number>();

  constructor(@Inject(CONFIG) config: Config) {
    this.chave = new TextEncoder().encode(config.jwtSegredo);
  }

  assinar(dados: DadosDoToken): Promise<string> {
    // `em`: instante da emissão em milissegundos (o `iat` do JWT só tem segundos), para o corte valer na hora.
    return new SignJWT({ org: dados.orgId, papel: dados.papel, em: Date.now() })
      .setProtectedHeader({ alg: 'HS256' })
      .setSubject(dados.usuarioId)
      .setIssuer(EMISSOR)
      .setAudience(PUBLICO)
      .setIssuedAt()
      .setExpirationTime(`${DURACAO_ACESSO_S}s`)
      .sign(this.chave);
  }

  /**
   * Pessoa removida da fazenda ou com o acesso mudado: os tokens de acesso que ela já tem deixam de valer agora, em
   * vez de durarem até 15 min. Fica na memória (some se a API reinicia; aí vale o prazo normal do token).
   */
  cortar(usuarioId: string, agora = Date.now()): void {
    for (const [id, quando] of this.cortes) if (agora - quando > DURACAO_ACESSO_S * 1000) this.cortes.delete(id);
    // +1: token emitido neste mesmo milissegundo é de antes do corte.
    this.cortes.set(usuarioId, agora + 1);
  }

  /** Devolve os dados se o token é nosso, íntegro e está no prazo; senão, null. */
  async ler(token: string): Promise<DadosDoToken | null> {
    try {
      const { payload } = await jwtVerify(token, this.chave, { issuer: EMISSOR, audience: PUBLICO, algorithms: ['HS256'] });
      const papel = payload.papel === 'admin' || payload.papel === 'leitura' ? payload.papel : null;
      const corte = typeof payload.sub === 'string' ? this.cortes.get(payload.sub) : undefined;
      // Token de antes desta versão não tem `em`: vale o `iat`, em segundos.
      const emitido = typeof payload.em === 'number' ? payload.em : (payload.iat ?? 0) * 1000;
      if (corte !== undefined && emitido < corte) return null;
      return typeof payload.sub === 'string' && typeof payload.org === 'string' && papel ? { usuarioId: payload.sub, orgId: payload.org, papel } : null;
    } catch {
      return null;
    }
  }
}
