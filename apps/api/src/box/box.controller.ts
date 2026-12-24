import { Body, Controller, Delete, Get, Headers, HttpCode, Inject, Param, Post, Query } from '@nestjs/common';
import { EnvioDaBoxSchema, NovaBoxSchema, type Box, type BoxCriada, type DiaDaBox, type EnvioDaBox, type ReciboDaBox } from '@talhio/shared';
import { z } from 'zod';
import { OrgAtual, Publico, SoAdmin } from '../auth/auth.decorators.js';
import { IdSchema, ZodPipe } from '../shared/zod.pipe.js';
import { BoxService } from './box.service.js';

const DiaSchema = z.iso.date('Use a data no formato AAAA-MM-DD').optional();

// Controller fino: recebe a requisição e delega. A regra mora no service.
@Controller('box')
export class BoxController {
  constructor(@Inject(BoxService) private readonly boxes: BoxService) {}

  /** O aparelho não tem login: quem ele é (e de qual fazenda) sai da chave no cabeçalho. */
  @Publico()
  @Post('leituras')
  @HttpCode(200)
  receber(@Headers('x-box-chave') chave: string | undefined, @Body(new ZodPipe(EnvioDaBoxSchema)) envio: EnvioDaBox): Promise<ReciboDaBox> {
    return this.boxes.receber(chave, envio);
  }

  @Get()
  listar(@OrgAtual() orgId: string): Promise<Box[]> {
    return this.boxes.listar(orgId);
  }

  @SoAdmin()
  @Post()
  criar(@OrgAtual() orgId: string, @Body(new ZodPipe(NovaBoxSchema)) dados: z.output<typeof NovaBoxSchema>): Promise<BoxCriada> {
    return this.boxes.criar(orgId, dados);
  }

  @Get(':id/dia')
  dia(@OrgAtual() orgId: string, @Param('id', new ZodPipe(IdSchema)) id: string, @Query('dia', new ZodPipe(DiaSchema)) dia?: string): Promise<DiaDaBox> {
    return this.boxes.dia(orgId, id, dia);
  }

  @SoAdmin()
  @Delete(':id')
  @HttpCode(204)
  apagar(@OrgAtual() orgId: string, @Param('id', new ZodPipe(IdSchema)) id: string): Promise<void> {
    return this.boxes.apagar(orgId, id);
  }
}
