import { Body, Controller, Delete, Get, HttpCode, Inject, Param, Post, Put, Query } from '@nestjs/common';
import { z } from 'zod';
import { DiaSchema, EditarCompraSchema, EditarInsumoSchema, NovaEntradaSchema, NovoManejoSchema, type AreaFeitaNoTalhao, type CadernoDoTalhao, type EditarCompra, type EditarInsumo, type InsumoDoEstoque, type NovaEntrada, type NovoManejo, type ResumoDaSafra } from '@talhio/shared';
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

  /** Corrige um lançamento à mão ou a confirmação de um plano (o talhão não muda). */
  @Put('manejos/:id')
  @SoAdmin()
  @HttpCode(204)
  async editarManejo(@OrgAtual() orgId: string, @Param('id', new ZodPipe(IdSchema)) id: string, @Body(new ZodPipe(NovoManejoSchema)) novo: NovoManejo): Promise<void> {
    await this.gestao.editarManejo(orgId, id, novo);
  }

  /** Só o que foi lançado à mão ou confirmado (o que vem do plano sai apagando o plano). */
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

  @Put('compras/:id')
  @SoAdmin()
  @HttpCode(204)
  async editarCompra(@OrgAtual() orgId: string, @Param('id', new ZodPipe(IdSchema)) id: string, @Body(new ZodPipe(EditarCompraSchema)) compra: EditarCompra): Promise<void> {
    await this.gestao.editarCompra(orgId, id, compra);
  }

  @Delete('compras/:id')
  @SoAdmin()
  @HttpCode(204)
  async apagarCompra(@OrgAtual() orgId: string, @Param('id', new ZodPipe(IdSchema)) id: string): Promise<void> {
    await this.gestao.apagarCompra(orgId, id);
  }

  /** Nome, grupo, unidade (com conversão do que já foi lançado), mínimo e conversões da dose. */
  @Put('insumos/:id')
  @SoAdmin()
  @HttpCode(204)
  async editarInsumo(@OrgAtual() orgId: string, @Param('id', new ZodPipe(IdSchema)) id: string, @Body(new ZodPipe(EditarInsumoSchema)) edicao: EditarInsumo): Promise<void> {
    await this.gestao.editarInsumo(orgId, id, edicao);
  }

  /** Apaga o insumo e as compras dele. */
  @Delete('insumos/:id')
  @SoAdmin()
  @HttpCode(204)
  async apagarInsumo(@OrgAtual() orgId: string, @Param('id', new ZodPipe(IdSchema)) id: string): Promise<void> {
    await this.gestao.apagarInsumo(orgId, id);
  }
}
