import { Controller, Get, Inject } from '@nestjs/common';
import type { Relevo } from '@talhio/shared';
import { OrgAtual } from '../auth/auth.decorators.js';
import { RelevoService } from './relevo.service.js';

@Controller('relevo')
export class RelevoController {
  constructor(@Inject(RelevoService) private readonly relevo: RelevoService) {}

  /** O terreno em volta dos talhões e a altitude de cada um, para o mapa em 3D e a camada de relevo. */
  @Get()
  daFazenda(@OrgAtual() orgId: string): Promise<Relevo> {
    return this.relevo.daFazenda(orgId);
  }
}
