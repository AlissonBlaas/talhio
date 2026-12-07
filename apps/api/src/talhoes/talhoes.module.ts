import { Module } from '@nestjs/common';
import { ImplementosModule } from '../implementos/implementos.module.js';
import { ImportacoesRepository } from '../importacoes/importacoes.repository.js';
import { TalhoesController } from './talhoes.controller.js';
import { TalhoesRepository } from './talhoes.repository.js';
import { TalhoesService } from './talhoes.service.js';

@Module({
  // O módulo dos implementos (e não uma cópia do repositório): é por ele que a passada de um dia sabe de qual operação é.
  imports: [ImplementosModule],
  controllers: [TalhoesController],
  // O repositório das importações entra aqui (e não o módulo delas) para apagar talhão de arquivo sem criar ciclo.
  providers: [TalhoesService, TalhoesRepository, ImportacoesRepository],
  exports: [TalhoesService],
})
export class TalhoesModule {}
