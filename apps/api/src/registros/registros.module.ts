import { Module } from '@nestjs/common';
import { TalhoesModule } from '../talhoes/talhoes.module.js';
import { RegistrosController } from './registros.controller.js';
import { RegistrosRepository } from './registros.repository.js';
import { RegistrosService } from './registros.service.js';

@Module({ imports: [TalhoesModule], controllers: [RegistrosController], providers: [RegistrosService, RegistrosRepository], exports: [RegistrosService] })
export class RegistrosModule {}
