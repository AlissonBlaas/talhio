import { Body, Controller, Delete, Get, HttpCode, Inject, Param, Post, Put, Query } from '@nestjs/common';
import { AgruparTalhoesSchema, EditarTalhaoSchema, NovoTalhaoSchema, PedidoDeApagarTalhaoSchema, type AndamentoDosTalhoes, type ArquivamentoDoTalhao, type CoberturaDoTalhao, type EnvioDosTalhoes, type Talhao, type TalhaoApagado, type TalhaoArquivado } from '@talhio/shared';
import { z } from 'zod';
import { OrgAtual, SoAdmin } from '../auth/auth.decorators.js';
import { IdSchema, ZodPipe } from '../shared/zod.pipe.js';
import { TalhoesService } from './talhoes.service.js';

/** O corpo de `POST /talhoes/apagar`: até 200 talhões por pedido. */
export const ApagarTalhoesSchema = z.object({ ids: z.array(IdSchema).min(1).max(200), naDeere: z.boolean().optional() });

@Controller('talhoes')
export class TalhoesController {
  constructor(
    @Inject(TalhoesService) private readonly talhoes: TalhoesService,
  ) {}

  @Get()
  listar(@OrgAtual() orgId: string): Promise<Talhao[]> {
    return this.talhoes.listar(orgId);
  }

  @SoAdmin()
  @Post()
  criar(@OrgAtual() orgId: string, @Body(new ZodPipe(NovoTalhaoSchema)) dados: z.output<typeof NovoTalhaoSchema>): Promise<Talhao> {
    return this.talhoes.criar(orgId, dados);
  }

  /** Os talhões arquivados, para a tela de onde eles são restaurados ou apagados de vez. */
  @Get('arquivados')
  arquivados(@OrgAtual() orgId: string): Promise<TalhaoArquivado[]> {
    return this.talhoes.arquivados(orgId);
  }

  /** Quanto de cada talhão já foi coberto, por operação: é o que colore os talhões no mapa da fazenda. */
  @Get('andamento')
  andamento(@OrgAtual() orgId: string): Promise<AndamentoDosTalhoes> {
    return this.talhoes.andamento(orgId);
  }

  /** O chão do talhão por onde as máquinas já passaram (até 184 dias para trás), no total e por operação, para o mapa pintar as passadas feitas. */
  @Get(':id/cobertura')
  cobertura(@OrgAtual() orgId: string, @Param('id', new ZodPipe(IdSchema)) id: string): Promise<CoberturaDoTalhao | null> {
    return this.talhoes.cobertura(orgId, id);
  }

  /** Arquiva o talhão: some do mapa e das listas, e pode voltar. */
  @SoAdmin()
  @Post(':id/arquivar')
  @HttpCode(200)
  arquivar(@OrgAtual() orgId: string, @Param('id', new ZodPipe(IdSchema)) id: string): Promise<ArquivamentoDoTalhao> {
    return this.talhoes.arquivar(orgId, id);
  }

  /** Traz de volta um talhão arquivado. */
  @SoAdmin()
  @Post(':id/restaurar')
  @HttpCode(200)
  restaurar(@OrgAtual() orgId: string, @Param('id', new ZodPipe(IdSchema)) id: string): Promise<ArquivamentoDoTalhao> {
    return this.talhoes.restaurar(orgId, id);
  }

  /** Quantos talhões só existem no Talhio e como anda o envio em lote deles para a John Deere. */
  /** Põe vários talhões num grupo (quarteirão, fazenda...) ou tira do grupo. Só organiza o Talhio. */
  @SoAdmin()
  @Post('grupo')
  @HttpCode(200)
  agrupar(@OrgAtual() orgId: string, @Body(new ZodPipe(AgruparTalhoesSchema)) dados: z.output<typeof AgruparTalhoesSchema>): Promise<{ mudados: number }> {
    return this.talhoes.agrupar(orgId, dados.ids, dados.grupo);
  }

  /**
   * Apaga vários talhões num pedido só (o mesmo que `DELETE /talhoes/:id` para cada um, na ordem). Responde 200 com o
   * resultado de CADA talhão: um que falha não impede os outros. `naDeere: true` = apagar também da conta John Deere.
   */
  @SoAdmin()
  @Post('apagar')
  @HttpCode(200)
  apagarVarios(@OrgAtual() orgId: string, @Body(new ZodPipe(ApagarTalhoesSchema)) dados: z.output<typeof ApagarTalhoesSchema>) {
    return this.talhoes.apagarVarios(orgId, dados.ids, dados.naDeere === true);
  }

  @Get('deere')
  situacaoNaDeere(@OrgAtual() orgId: string): Promise<EnvioDosTalhoes> {
    return this.talhoes.situacaoNaDeere(orgId);
  }

  /** Cria na John Deere, por trás, todos os talhões que só existem no Talhio. Responde na hora com quantos são. */
  @SoAdmin()
  @Post('deere')
  @HttpCode(202)
  criarOsQueFaltamNaDeere(@OrgAtual() orgId: string): Promise<EnvioDosTalhoes> {
    return this.talhoes.criarOsQueFaltamNaDeere(orgId);
  }

  /** Cria na John Deere um talhão que só existe no Talhio (do app ou de arquivo). Só com a confirmação do administrador no aplicativo. */
  @SoAdmin()
  @Post(':id/deere')
  criarNaDeere(@OrgAtual() orgId: string, @Param('id', new ZodPipe(IdSchema)) id: string): Promise<Talhao> {
    return this.talhoes.criarNaDeere(orgId, id);
  }

  @SoAdmin()
  @Put(':id')
  editar(@OrgAtual() orgId: string, @Param('id', new ZodPipe(IdSchema)) id: string, @Body(new ZodPipe(EditarTalhaoSchema)) dados: z.output<typeof EditarTalhaoSchema>): Promise<Talhao> {
    return this.talhoes.editar(orgId, id, dados);
  }

  @SoAdmin()
  @Delete(':id')
  apagar(@OrgAtual() orgId: string, @Param('id', new ZodPipe(IdSchema)) id: string, @Query(new ZodPipe(PedidoDeApagarTalhaoSchema)) pedido: z.output<typeof PedidoDeApagarTalhaoSchema>): Promise<TalhaoApagado> {
    return this.talhoes.apagar(orgId, id, pedido.naDeere === '1');
  }
}
