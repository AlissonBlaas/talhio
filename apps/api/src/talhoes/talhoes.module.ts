import { Module } from '@nestjs/common';
import { ImplementosRepository } from '../implementos/implementos.repository.js';
import { ImportacoesRepository } from '../importacoes/importacoes.repository.js';
import { TalhoesController } from './talhoes.controller.js';
import { TalhoesRepository } from './talhoes.repository.js';
import { TalhoesService } from './talhoes.service.js';

@Module({
  controllers: [TalhoesController],
  // O repositório das importações entra aqui (e não o módulo delas) para apagar talhão de arquivo sem criar ciclo.
  // O dos implementos também: é por ele que a passada de um dia sabe de qual operação é.
  providers: [TalhoesService, TalhoesRepository, ImportacoesRepository, ImplementosRepository],
  exports: [TalhoesService],
})
export class TalhoesModule {}
