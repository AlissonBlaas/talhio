import { Module } from '@nestjs/common';
import { TalhoesModule } from '../talhoes/talhoes.module.js';
import { CopernicusRelevo, FONTE_DE_RELEVO } from './fonte-de-relevo.js';
import { AguaService } from './agua.service.js';
import { HistoricoDaAguaRepository } from './historico-da-agua.repository.js';
import { HistoricoDaAguaService } from './historico-da-agua.service.js';
import { FOTO_DE_FUNDO, FotoDaEsri } from './foto-de-fundo.js';
import { IMAGENS_DE_SATELITE, SentinelNaAws } from './imagem-de-satelite.js';
import { RelevoController } from './relevo.controller.js';
import { RelevoPdfService } from './relevo-pdf.service.js';
import { RelevoService } from './relevo.service.js';

@Module({
  imports: [TalhoesModule],
  controllers: [RelevoController],
  providers: [
    RelevoService,
    AguaService,
    HistoricoDaAguaRepository,
    HistoricoDaAguaService,
    RelevoPdfService,
    { provide: FONTE_DE_RELEVO, useFactory: () => new CopernicusRelevo() },
    { provide: IMAGENS_DE_SATELITE, useFactory: () => new SentinelNaAws() },
    { provide: FOTO_DE_FUNDO, useFactory: () => new FotoDaEsri(process.env.SATELITE_TILES) },
  ],
})
export class RelevoModule {}
