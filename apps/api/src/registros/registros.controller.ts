import { Body, Controller, Delete, Get, HttpCode, Inject, Param, Post } from '@nestjs/common';
import { NovoRegistroSchema, type NovoRegistro, type RegistroDeCampo } from '@talhio/shared';
import { OrgAtual, PapelAtual, UsuarioAtual } from '../auth/auth.decorators.js';
import { IdSchema, ZodPipe } from '../shared/zod.pipe.js';
import { RegistrosService } from './registros.service.js';

// Controller fino: recebe a requisição e delega. A regra mora no service.
@Controller('registros')
export class RegistrosController {
  constructor(@Inject(RegistrosService) private readonly registros: RegistrosService) {}

  /** Os registros de campo da fazenda, do mais novo para o mais antigo. */
  @Get()
  listar(@OrgAtual() orgId: string, @UsuarioAtual() usuarioId: string): Promise<RegistroDeCampo[]> {
    return this.registros.listar(orgId, usuarioId);
  }

  /** Qualquer pessoa da fazenda registra o que viu (não é `@SoAdmin` de propósito). */
  @Post()
  criar(@OrgAtual() orgId: string, @UsuarioAtual() usuarioId: string, @Body(new ZodPipe(NovoRegistroSchema)) dados: NovoRegistro): Promise<RegistroDeCampo> {
    return this.registros.criar(orgId, usuarioId, dados);
  }

  /** Quem registrou apaga o seu; o administrador, qualquer um (conferido no service). */
  @Delete(':id')
  @HttpCode(204)
  async apagar(@OrgAtual() orgId: string, @UsuarioAtual() usuarioId: string, @PapelAtual() papel: 'admin' | 'leitura', @Param('id', new ZodPipe(IdSchema)) id: string): Promise<void> {
    await this.registros.apagar(orgId, usuarioId, papel, id);
  }
}
