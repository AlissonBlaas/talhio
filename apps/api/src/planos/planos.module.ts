import { Module } from '@nestjs/common';
import { EscalaRepository } from '../escala/escala.repository.js';
import { ImplementosModule } from '../implementos/implementos.module.js';
import { LinhasRepository } from '../linhas/linhas.repository.js';
import { MaquinasModule } from '../maquinas/maquinas.module.js';
import { TalhoesModule } from '../talhoes/talhoes.module.js';
import { PlanosController } from './planos.controller.js';
import { PlanosRepository } from './planos.repository.js';
import { PlanosService } from './planos.service.js';

@Module({
  imports: [MaquinasModule, TalhoesModule, ImplementosModule],
  controllers: [PlanosController],
  providers: [PlanosService, PlanosRepository, EscalaRepository, LinhasRepository],
})
export class PlanosModule {}
