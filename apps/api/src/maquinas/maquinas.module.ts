import { Module } from '@nestjs/common';
import { EscalaRepository } from '../escala/escala.repository.js';
import { ImplementosModule } from '../implementos/implementos.module.js';
import { ImplementosRepository } from '../implementos/implementos.repository.js';
import { TalhoesModule } from '../talhoes/talhoes.module.js';
import { MaquinasController } from './maquinas.controller.js';
import { MaquinasService } from './maquinas.service.js';
import { ManutencaoRepository } from './manutencao.repository.js';

@Module({
  imports: [TalhoesModule, ImplementosModule],
  controllers: [MaquinasController],
  // O repositório da escala entra aqui (e não o módulo da escala) para a máquina saber quem foi escalado sem dependência circular.
  providers: [MaquinasService, EscalaRepository, ManutencaoRepository, ImplementosRepository],
  exports: [MaquinasService],
})
export class MaquinasModule {}
