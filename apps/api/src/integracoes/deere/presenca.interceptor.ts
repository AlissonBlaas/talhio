import { Inject, Injectable, type CallHandler, type ExecutionContext, type NestInterceptor } from '@nestjs/common';
import type { ProvedorMaquinas } from '@talhio/deere';
import type { Observable } from 'rxjs';
import type { RequisicaoAutenticada } from '../../auth/auth.decorators.js';
import { PROVEDOR_MAQUINAS } from './deere.tokens.js';

/**
 * Todo pedido de alguém logado diz ao provedor que há gente com o app (ou a web) aberto naquela fazenda: enquanto
 * isso vale (90 s), as máquinas dela são lidas na John Deere no ritmo ao vivo. Sem pedido nenhum, a fazenda cai para o
 * ritmo de fundo, que só mantém o histórico e os alertas. É o que faz a conta de chamadas acompanhar o USO, e não o
 * número de tratores cadastrados. Rota aberta (sem usuário) não conta.
 */
/**
 * Opcional: o cliente pode dizer quais máquinas estão na tela no cabeçalho `X-Talhio-Tela` (ids separados por
 * vírgula; vazio = nenhuma). Sem o cabeçalho (os clientes de hoje), todas: nulo.
 */
export function maquinasNaTela(cabecalho: string | string[] | undefined): string[] | null {
  if (cabecalho === undefined) return null;
  const texto = Array.isArray(cabecalho) ? cabecalho.join(',') : cabecalho;
  return texto
    .split(',')
    .map((id) => id.trim())
    .filter((id) => /^[A-Za-z0-9_-]{1,64}$/.test(id))
    .slice(0, 500);
}

@Injectable()
export class PresencaInterceptor implements NestInterceptor {
  constructor(@Inject(PROVEDOR_MAQUINAS) private readonly provedor: ProvedorMaquinas) {}

  intercept(contexto: ExecutionContext, seguinte: CallHandler): Observable<unknown> {
    if (contexto.getType() === 'http') {
      const pedido = contexto.switchToHttp().getRequest<RequisicaoAutenticada & { headers?: Record<string, string | string[] | undefined> }>();
      const orgId = pedido.usuario?.orgId;
      if (orgId) this.provedor.alguemOlhando?.(orgId, maquinasNaTela(pedido.headers?.['x-talhio-tela']));
    }
    return seguinte.handle();
  }
}
