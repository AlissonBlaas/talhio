import { Body, Controller, Get, Inject, Put } from '@nestjs/common';
import { MudarAjustesSchema, type Ajustes, type MudarAjustes } from '@talhio/shared';
import { OrgAtual, SoAdmin } from '../auth/auth.decorators.js';
import { ZodPipe } from '../shared/zod.pipe.js';
import { AjustesRepository } from './ajustes.repository.js';

/** Ajustes da fazenda (preço do diesel e resumo semanal no WhatsApp). Qualquer usuário lê; só o administrador muda. */
@Controller('ajustes')
export class AjustesController {
  constructor(@Inject(AjustesRepository) private readonly ajustes: AjustesRepository) {}

  @Get()
  ler(@OrgAtual() orgId: string): Promise<Ajustes> {
    return this.ajustes.ler(orgId);
  }

  @SoAdmin()
  @Put()
  async mudar(@OrgAtual() orgId: string, @Body(new ZodPipe(MudarAjustesSchema)) dados: MudarAjustes): Promise<Ajustes> {
    await this.ajustes.gravar(orgId, dados);
    return this.ajustes.ler(orgId);
  }
}
