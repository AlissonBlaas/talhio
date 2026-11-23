import { Module } from '@nestjs/common';
import { ImportacoesRepository } from '../importacoes/importacoes.repository.js';
import { TalhoesController } from './talhoes.controller.js';
import { TalhoesRepository } from './talhoes.repository.js';
import { TalhoesService } from './talhoes.service.js';

@Module({
  controllers: [TalhoesController],
  // O repositório das importações entra aqui (e não o módulo delas) para apagar talhão de arquivo sem criar ciclo.
  providers: [TalhoesService, TalhoesRepository, ImportacoesRepository],
  exports: [TalhoesService],
})
export class TalhoesModule {}
