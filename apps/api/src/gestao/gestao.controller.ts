import { Body, Controller, Delete, Get, HttpCode, Inject, Param, Post, Query } from '@nestjs/common';
import { z } from 'zod';
import { DiaSchema, NovaEntradaSchema, NovoManejoSchema, type AreaFeitaNoTalhao, type CadernoDoTalhao, type InsumoDoEstoque, type NovaEntrada, type NovoManejo, type ResumoDaSafra } from '@talhio/shared';
import { OrgAtual, SoAdmin, UsuarioAtual } from '../auth/auth.decorators.js';
import { IdSchema, ZodPipe } from '../shared/zod.pipe.js';
import { GestaoService } from './gestao.service.js';

const AreaFeitaSchema = z.object({ talhaoId: IdSchema, dia: DiaSchema });

// Controller fino: recebe a requisição e delega. A regra mora no service.
@Controller('gestao')
export class GestaoController {
  constructor(@Inject(GestaoService) private readonly gestao: GestaoService) {}

  /** A safra: custo por hectare e por grupo, área plantada e colhida, e cada talhão. */
  @Get('resumo')
  resumo(@OrgAtual() orgId: string): Promise<ResumoDaSafra> {
    return this.gestao.resumo(orgId);
  }

  /** O caderno de campo de um talhão: planejado, em andamento e feito. */
  @Get('talhoes/:id')
  caderno(@OrgAtual() orgId: string, @Param('id', new ZodPipe(IdSchema)) id: string): Promise<CadernoDoTalhao> {
    return this.gestao.caderno(orgId, id);
  }

  @Get('estoque')
  estoque(@OrgAtual() orgId: string): Promise<InsumoDoEstoque[]> {
    return this.gestao.estoque(orgId);
  }

  /** Quanto as máquinas cobriram num talhão num dia (para o "Lançar manejo" já vir com a área). */
  @Get('area-feita')
  areaFeita(@OrgAtual() orgId: string, @Query(new ZodPipe(AreaFeitaSchema)) q: z.infer<typeof AreaFeitaSchema>): Promise<AreaFeitaNoTalhao> {
    return this.gestao.areaFeita(orgId, q.talhaoId, q.dia);
  }

  @Post('manejos')
  @SoAdmin()
  @HttpCode(204)
  async lancar(@OrgAtual() orgId: string, @UsuarioAtual() usuarioId: string, @Body(new ZodPipe(NovoManejoSchema)) novo: NovoManejo): Promise<void> {
    await this.gestao.lancar(orgId, usuarioId, novo);
  }

  /** Só o que foi lançado à mão (o que vem do plano sai apagando o plano). */
  @Delete('manejos/:id')
  @SoAdmin()
  @HttpCode(204)
  async apagar(@OrgAtual() orgId: string, @Param('id', new ZodPipe(IdSchema)) id: string): Promise<void> {
    await this.gestao.apagarManejo(orgId, id);
  }

  @Post('compras')
  @SoAdmin()
  @HttpCode(204)
  async comprar(@OrgAtual() orgId: string, @Body(new ZodPipe(NovaEntradaSchema)) entrada: NovaEntrada): Promise<void> {
    await this.gestao.comprar(orgId, entrada);
  }
}
