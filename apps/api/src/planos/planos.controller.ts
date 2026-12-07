import { Body, Controller, Delete, Get, Inject, Param, Post, Put, Query } from '@nestjs/common';
import { NovoPlanoSchema, PedidoDeApagarPlanoSchema, type Culturas, type OpcoesDoPlano, type Plano, type PlanoApagado } from '@talhio/shared';
import type { z } from 'zod';
import { OrgAtual, SoAdmin } from '../auth/auth.decorators.js';
import { IdSchema, ZodPipe } from '../shared/zod.pipe.js';
import { PlanosService } from './planos.service.js';

@Controller('planos')
export class PlanosController {
  constructor(@Inject(PlanosService) private readonly planos: PlanosService) {}

  /** Os planos mais recentes da fazenda. */
  /** `?comPreparo=1`: quem conhece o preparo do solo pede; sem isso (app antigo) esses planos ficam de fora. */
  @Get()
  listar(@OrgAtual() orgId: string, @Query('comPreparo') comPreparo?: string): Promise<Plano[]> {
    return this.planos.listar(orgId, comPreparo === '1');
  }

  /** Antes de `:id`, para o nome não ser lido como id de plano. */
  @Get('culturas')
  culturas(@OrgAtual() orgId: string): Promise<Culturas> {
    return this.planos.culturas(orgId);
  }

  /** O que o formulário do plano oferece para escolher em vez de digitar (cadastro da John Deere + o que a fazenda já usou). */
  @Get('opcoes')
  opcoes(@OrgAtual() orgId: string): Promise<OpcoesDoPlano> {
    return this.planos.opcoes(orgId);
  }

  @Get(':id')
  buscar(@OrgAtual() orgId: string, @Param('id', new ZodPipe(IdSchema)) id: string): Promise<Plano> {
    return this.planos.buscar(orgId, id);
  }

  /**
   * Manda o plano para a John Deere (Work Planner). É escrita na conta do cliente: o aplicativo só chama depois de o
   * administrador confirmar. Repetir não cria plano em dobro; tenta de novo só o que foi recusado.
   */
  @SoAdmin()
  @Post(':id/envio')
  enviar(@OrgAtual() orgId: string, @Param('id', new ZodPipe(IdSchema)) id: string): Promise<Plano> {
    return this.planos.enviar(orgId, id);
  }

  /** Apaga o plano no Talhio e, com `?naDeere=1`, também os planos ainda não executados que o Talhio criou no Work Planner. */
  @SoAdmin()
  @Delete(':id')
  apagar(@OrgAtual() orgId: string, @Param('id', new ZodPipe(IdSchema)) id: string, @Query(new ZodPipe(PedidoDeApagarPlanoSchema)) pedido: z.output<typeof PedidoDeApagarPlanoSchema>): Promise<PlanoApagado> {
    return this.planos.apagar(orgId, id, pedido.naDeere === '1');
  }

  /** Muda um plano salvo que ainda não foi enviado à John Deere (409 `PLANO_JA_ENVIADO` depois disso). */
  @SoAdmin()
  @Put(':id')
  editar(@OrgAtual() orgId: string, @Param('id', new ZodPipe(IdSchema)) id: string, @Body(new ZodPipe(NovoPlanoSchema)) dados: z.output<typeof NovoPlanoSchema>): Promise<Plano> {
    return this.planos.editar(orgId, id, dados);
  }

  @SoAdmin()
  @Post()
  criar(@OrgAtual() orgId: string, @Body(new ZodPipe(NovoPlanoSchema)) dados: z.output<typeof NovoPlanoSchema>): Promise<Plano> {
    return this.planos.criar(orgId, dados);
  }
}
