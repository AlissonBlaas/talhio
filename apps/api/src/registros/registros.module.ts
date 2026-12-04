import { Module } from '@nestjs/common';
import { TalhoesModule } from '../talhoes/talhoes.module.js';
import { ARMAZEM_DE_FOTOS, criarArmazemDeFotos } from './armazem-de-fotos.js';
import { RegistrosController } from './registros.controller.js';
import { RegistrosRepository } from './registros.repository.js';
import { RegistrosService } from './registros.service.js';

@Module({ imports: [TalhoesModule], controllers: [RegistrosController], providers: [RegistrosService, RegistrosRepository, { provide: ARMAZEM_DE_FOTOS, useFactory: () => criarArmazemDeFotos() }], exports: [RegistrosService] })
export class RegistrosModule {}
