import { Body, Controller, HttpCode, Inject, Post } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { ExcluirContaSchema, type ExcluirConta } from '@talhio/shared';
import { OrgAtual, UsuarioAtual } from '../auth/auth.decorators.js';
import { ZodPipe } from '../shared/zod.pipe.js';
import { ContaService } from './conta.service.js';

@Controller('conta')
export class ContaController {
  constructor(@Inject(ContaService) private readonly conta: ContaService) {}

  /** Qualquer papel: é a própria conta. POST (e não DELETE) porque leva a senha no corpo. */
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  @Post('excluir')
  @HttpCode(204)
  excluir(@OrgAtual() orgId: string, @UsuarioAtual() usuarioId: string, @Body(new ZodPipe(ExcluirContaSchema)) dados: ExcluirConta): Promise<void> {
    return this.conta.excluir(orgId, usuarioId, dados);
  }
}
