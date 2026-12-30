import { Controller, Get, Header, Inject, Query, StreamableFile } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { DiaSchema, type Agua, type DatasDaAgua, type HistoricoDaAgua, type Relevo } from '@talhio/shared';
import { z } from 'zod';
import { OrgAtual } from '../auth/auth.decorators.js';
import { diaLocal } from '../shared/dia.js';
import { ZodPipe } from '../shared/zod.pipe.js';
import { HistoricoDaAguaService } from './historico-da-agua.service.js';
import { RelevoPdfService } from './relevo-pdf.service.js';
import { RelevoService } from './relevo.service.js';

/** Sem `dia`, a última imagem que dá para ver. `antes` compara `dia` com um dia mais velho. */
const PedidoSchema = z.object({ dia: DiaSchema.optional(), antes: DiaSchema.optional() }).refine((p) => !p.antes || (p.dia !== undefined && p.antes < p.dia), { message: 'Escolha um dia e, para comparar, outro mais antigo que ele.' });

@Controller('relevo')
export class RelevoController {
  constructor(
    @Inject(RelevoService) private readonly relevo: RelevoService,
    @Inject(RelevoPdfService) private readonly emPdf: RelevoPdfService,
    @Inject(HistoricoDaAguaService) private readonly historico: HistoricoDaAguaService,
  ) {}

  /** O terreno em volta dos talhões e a altitude de cada um, para o mapa em 3D e a camada de relevo. */
  @Get()
  daFazenda(@OrgAtual() orgId: string): Promise<Relevo> {
    return this.relevo.daFazenda(orgId);
  }

  /** Onde se via água nos talhões na imagem de satélite mais nova de cada um, ou na do dia escolhido, para a camada do mapa. */
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  @Get('agua')
  agua(@OrgAtual() orgId: string, @Query(new ZodPipe(PedidoSchema)) { dia, antes }: z.infer<typeof PedidoSchema>): Promise<Agua> {
    return dia && antes ? this.emPdf.compararAgua(orgId, antes, dia) : this.emPdf.agua(orgId, new Date(), dia);
  }

  /** Os dias dos últimos quatro meses com imagem boa, para escolher no mapa. A primeira vez leva uns segundos. */
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  @Get('agua/datas')
  datasDaAgua(@OrgAtual() orgId: string): Promise<DatasDaAgua> {
    return this.emPdf.datasDaAgua(orgId);
  }

  /** O que as imagens guardadas viram da água em cada talhão. Não abre imagem nenhuma: o servidor as lê por trás. */
  @Get('agua/historico')
  historicoDaAgua(@OrgAtual() orgId: string): Promise<HistoricoDaAgua> {
    return this.historico.daFazenda(orgId);
  }

  /** O mapa do relevo sobre a foto de satélite, os talhões do mais alto ao mais baixo e a água da última imagem que dá para ver. */
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @Get('pdf')
  @Header('Content-Type', 'application/pdf')
  async pdf(@OrgAtual() orgId: string): Promise<StreamableFile> {
    return new StreamableFile(await this.emPdf.gerar(orgId), { type: 'application/pdf', disposition: `attachment; filename="relevo-e-agua-${diaLocal(new Date())}.pdf"` });
  }
}
