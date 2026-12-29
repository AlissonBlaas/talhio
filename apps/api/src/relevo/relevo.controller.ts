import { Controller, Get, Header, Inject, StreamableFile } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import type { Agua, Relevo } from '@talhio/shared';
import { OrgAtual } from '../auth/auth.decorators.js';
import { diaLocal } from '../shared/dia.js';
import { RelevoPdfService } from './relevo-pdf.service.js';
import { RelevoService } from './relevo.service.js';

@Controller('relevo')
export class RelevoController {
  constructor(
    @Inject(RelevoService) private readonly relevo: RelevoService,
    @Inject(RelevoPdfService) private readonly emPdf: RelevoPdfService,
  ) {}

  /** O terreno em volta dos talhões e a altitude de cada um, para o mapa em 3D e a camada de relevo. */
  @Get()
  daFazenda(@OrgAtual() orgId: string): Promise<Relevo> {
    return this.relevo.daFazenda(orgId);
  }

  /** Onde se via água nos talhões na última imagem de satélite que dá para ver, para a camada do mapa. */
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  @Get('agua')
  agua(@OrgAtual() orgId: string): Promise<Agua> {
    return this.emPdf.agua(orgId);
  }

  /** O mapa do relevo sobre a foto de satélite, os talhões do mais alto ao mais baixo e a água da última imagem que dá para ver. */
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @Get('pdf')
  @Header('Content-Type', 'application/pdf')
  async pdf(@OrgAtual() orgId: string): Promise<StreamableFile> {
    return new StreamableFile(await this.emPdf.gerar(orgId), { type: 'application/pdf', disposition: `attachment; filename="relevo-e-agua-${diaLocal(new Date())}.pdf"` });
  }
}
