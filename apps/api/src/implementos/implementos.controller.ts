import { Body, Controller, Delete, Get, HttpCode, Inject, Param, Post, Put } from '@nestjs/common';
import { ImplementoDaMaquinaSchema, NovoImplementoSchema, type Implemento, type ImplementoDaMaquina, type ImplementosTrazidos } from '@talhio/shared';
import type { z } from 'zod';
import { OrgAtual, SoAdmin } from '../auth/auth.decorators.js';
import { IdSchema, ZodPipe } from '../shared/zod.pipe.js';
import { ImplementosService } from './implementos.service.js';

// Controller fino: recebe a requisição e delega. A regra mora no service.
@Controller('implementos')
export class ImplementosController {
  constructor(@Inject(ImplementosService) private readonly implementos: ImplementosService) {}

  /** Os implementos da fazenda e em qual máquina cada um está (já com os que a fazenda tem na John Deere). */
  @Get()
  listar(@OrgAtual() orgId: string): Promise<Implemento[]> {
    return this.implementos.listarTrazendo(orgId);
  }

  @SoAdmin()
  @Post()
  criar(@OrgAtual() orgId: string, @Body(new ZodPipe(NovoImplementoSchema)) dados: z.output<typeof NovoImplementoSchema>): Promise<Implemento> {
    return this.implementos.criar(orgId, dados);
  }

  /** Traz os implementos que a fazenda tem na John Deere. Declarada ANTES de `:id`. */
  @SoAdmin()
  @Post('deere')
  @HttpCode(200)
  trazerDaDeere(@OrgAtual() orgId: string): Promise<ImplementosTrazidos> {
    return this.implementos.trazerDoFornecedor(orgId);
  }

  /** Qual implemento está na máquina (nulo tira). Devolve a lista, já com a troca. Declarada ANTES de `:id`. */
  @SoAdmin()
  @Post('maquinas/:maquinaId')
  @HttpCode(200)
  colocarNaMaquina(@OrgAtual() orgId: string, @Param('maquinaId', new ZodPipe(IdSchema)) maquinaId: string, @Body(new ZodPipe(ImplementoDaMaquinaSchema)) dados: ImplementoDaMaquina): Promise<Implemento[]> {
    return this.implementos.colocarNaMaquina(orgId, maquinaId, dados.implementoId);
  }

  @SoAdmin()
  @Put(':id')
  editar(@OrgAtual() orgId: string, @Param('id', new ZodPipe(IdSchema)) id: string, @Body(new ZodPipe(NovoImplementoSchema)) dados: z.output<typeof NovoImplementoSchema>): Promise<Implemento> {
    return this.implementos.editar(orgId, id, dados);
  }

  @SoAdmin()
  @Delete(':id')
  @HttpCode(204)
  apagar(@OrgAtual() orgId: string, @Param('id', new ZodPipe(IdSchema)) id: string): Promise<void> {
    return this.implementos.apagar(orgId, id);
  }
}
