import { Body, Controller, Delete, Get, HttpCode, Inject, Param, Post, Put } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { AceitarConviteSchema, ConsultarConviteSchema, ConvidarSchema, MudarPapelSchema, PassarFazendaSchema, type ConviteAberto, type ConviteCriado, type Equipe, type MudarPapel, type PassarFazenda, type Sessao } from '@talhio/shared';
import type { z } from 'zod';
import { ZodPipe } from '../shared/zod.pipe.js';
import { OrgAtual, Publico, SoAdmin, UsuarioAtual } from './auth.decorators.js';
import { EquipeService } from './equipe.service.js';

/**
 * Pessoas da fazenda. Ver a lista é de qualquer administrador; convidar, remover, mudar acesso e passar a fazenda
 * são só do DONO (conferido no serviço, pelo banco: a marca de dono não vai no token).
 */
@Controller('equipe')
export class EquipeController {
  constructor(@Inject(EquipeService) private readonly equipe: EquipeService) {}

  @SoAdmin()
  @Get()
  listar(@OrgAtual() orgId: string, @UsuarioAtual() usuarioId: string): Promise<Equipe> {
    return this.equipe.listar(orgId, usuarioId);
  }

  @SoAdmin()
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  @Post('convites')
  convidar(@OrgAtual() orgId: string, @UsuarioAtual() usuarioId: string, @Body(new ZodPipe(ConvidarSchema)) dados: z.output<typeof ConvidarSchema>): Promise<ConviteCriado> {
    return this.equipe.convidar(orgId, usuarioId, dados);
  }

  @SoAdmin()
  @Delete('convites/:id')
  @HttpCode(204)
  cancelarConvite(@OrgAtual() orgId: string, @UsuarioAtual() usuarioId: string, @Param('id') id: string): Promise<void> {
    return this.equipe.cancelarConvite(orgId, usuarioId, id);
  }

  @SoAdmin()
  @Put('pessoas/:id')
  @HttpCode(204)
  mudarPapel(@OrgAtual() orgId: string, @UsuarioAtual() usuarioId: string, @Param('id') id: string, @Body(new ZodPipe(MudarPapelSchema)) dados: MudarPapel): Promise<void> {
    return this.equipe.mudarPapel(orgId, usuarioId, id, dados.papel);
  }

  @SoAdmin()
  @Delete('pessoas/:id')
  @HttpCode(204)
  remover(@OrgAtual() orgId: string, @UsuarioAtual() usuarioId: string, @Param('id') id: string): Promise<void> {
    return this.equipe.remover(orgId, usuarioId, id);
  }

  @SoAdmin()
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  @Post('passar')
  @HttpCode(204)
  passar(@OrgAtual() orgId: string, @UsuarioAtual() usuarioId: string, @Body(new ZodPipe(PassarFazendaSchema)) dados: PassarFazenda): Promise<void> {
    return this.equipe.passarFazenda(orgId, usuarioId, dados);
  }

  /** O convidado confere a fazenda e o e-mail antes de criar a senha. Limite apertado: o código é curto. */
  @Publico()
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @Post('convite/consultar')
  @HttpCode(200)
  consultar(@Body(new ZodPipe(ConsultarConviteSchema)) dados: z.output<typeof ConsultarConviteSchema>): Promise<ConviteAberto> {
    return this.equipe.conviteAberto(dados.codigo);
  }

  @Publico()
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  @Post('convite/aceitar')
  aceitar(@Body(new ZodPipe(AceitarConviteSchema)) dados: z.output<typeof AceitarConviteSchema>): Promise<Sessao> {
    return this.equipe.aceitar(dados);
  }
}
