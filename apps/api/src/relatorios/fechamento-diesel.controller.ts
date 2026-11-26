import { Controller, Get, Header, Inject, Query, StreamableFile } from '@nestjs/common';
import { DiaSchema, FiltroDeMaquinasSchema, type FechamentoDeDiesel } from '@talhio/shared';
import { OrgAtual } from '../auth/auth.decorators.js';
import { ZodPipe } from '../shared/zod.pipe.js';
import { FechamentoDeDieselService, nomeDaPlanilhaDeDiesel, planilhaDeDiesel } from './fechamento-diesel.service.js';

/** Diesel de cada máquina, dia a dia. `?de=&ate=` (AAAA-MM-DD, até 62 dias; sem datas, o mês até hoje) e `?maquinas=id1,id2`. */
@Controller('fechamento-diesel')
export class FechamentoDeDieselController {
  constructor(@Inject(FechamentoDeDieselService) private readonly fechamento: FechamentoDeDieselService) {}

  @Get()
  montar(
    @OrgAtual() orgId: string,
    @Query('de', new ZodPipe(DiaSchema.optional())) de?: string,
    @Query('ate', new ZodPipe(DiaSchema.optional())) ate?: string,
    @Query('maquinas', new ZodPipe(FiltroDeMaquinasSchema.optional())) maquinas?: string[],
  ): Promise<FechamentoDeDiesel> {
    return this.fechamento.montar(orgId, de, ate, maquinas);
  }

  /** O mesmo fechamento em planilha (CSV que o Excel abre). */
  @Get('planilha')
  @Header('Content-Type', 'text/csv; charset=utf-8')
  async planilha(
    @OrgAtual() orgId: string,
    @Query('de', new ZodPipe(DiaSchema.optional())) de?: string,
    @Query('ate', new ZodPipe(DiaSchema.optional())) ate?: string,
    @Query('maquinas', new ZodPipe(FiltroDeMaquinasSchema.optional())) maquinas?: string[],
  ): Promise<StreamableFile> {
    const fechamento = await this.fechamento.montar(orgId, de, ate, maquinas);
    return new StreamableFile(Buffer.from(planilhaDeDiesel(fechamento), 'utf8'), { type: 'text/csv; charset=utf-8', disposition: `attachment; filename="${nomeDaPlanilhaDeDiesel(fechamento)}"` });
  }
}
