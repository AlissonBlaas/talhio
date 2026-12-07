import { Body, Controller, Delete, Get, Header, HttpCode, Inject, Param, Post, Query, StreamableFile } from '@nestjs/common';
import { z } from 'zod';
import { FOTOS_MAXIMAS_POR_REGISTRO, NovoRegistroSchema, type FotosDosRegistros, type NovoRegistro, type RegistroDeCampo } from '@talhio/shared';
import { OrgAtual, PapelAtual, UsuarioAtual } from '../auth/auth.decorators.js';
import { IdSchema, ZodPipe } from '../shared/zod.pipe.js';
import { RegistrosService } from './registros.service.js';

/** `?n=` é o índice da foto (0 = a primeira; sem ele, a primeira). */
const NumeroDaFotoSchema = z.coerce.number().int().min(0).max(FOTOS_MAXIMAS_POR_REGISTRO - 1).default(0);

// Controller fino: recebe a requisição e delega. A regra mora no service.
@Controller('registros')
export class RegistrosController {
  constructor(@Inject(RegistrosService) private readonly registros: RegistrosService) {}

  /** Os registros de campo da fazenda, do mais novo para o mais antigo. */
  @Get()
  listar(@OrgAtual() orgId: string, @UsuarioAtual() usuarioId: string): Promise<RegistroDeCampo[]> {
    return this.registros.listar(orgId, usuarioId);
  }

  /** Se dá para mandar foto (declarada ANTES de `:id`). */
  @Get('fotos')
  fotos(): FotosDosRegistros {
    return { disponivel: this.registros.fotosDisponiveis() };
  }

  /** A foto de um registro da fazenda de quem pede. Não muda depois de gravada: o aparelho pode guardar. */
  @Get(':id/foto')
  @Header('Cache-Control', 'private, max-age=31536000, immutable')
  async foto(@OrgAtual() orgId: string, @Param('id', new ZodPipe(IdSchema)) id: string, @Query('n', new ZodPipe(NumeroDaFotoSchema)) n: number): Promise<StreamableFile> {
    return new StreamableFile(await this.registros.foto(orgId, id, n), { type: 'image/jpeg' });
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
