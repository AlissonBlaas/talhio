import { Module } from '@nestjs/common';
import { TalhoesModule } from '../talhoes/talhoes.module.js';
import { CopernicusRelevo, FONTE_DE_RELEVO } from './fonte-de-relevo.js';
import { RelevoController } from './relevo.controller.js';
import { RelevoService } from './relevo.service.js';

@Module({ imports: [TalhoesModule], controllers: [RelevoController], providers: [RelevoService, { provide: FONTE_DE_RELEVO, useFactory: () => new CopernicusRelevo() }] })
export class RelevoModule {}
