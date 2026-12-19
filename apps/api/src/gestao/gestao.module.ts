import { Module } from '@nestjs/common';
import { AjustesModule } from '../ajustes/ajustes.module.js';
import { PlanosRepository } from '../planos/planos.repository.js';
import { TalhoesModule } from '../talhoes/talhoes.module.js';
import { GestaoController } from './gestao.controller.js';
import { GestaoRepository } from './gestao.repository.js';
import { GestaoService } from './gestao.service.js';

@Module({ imports: [TalhoesModule, AjustesModule], controllers: [GestaoController], providers: [GestaoService, GestaoRepository, PlanosRepository], exports: [GestaoService] })
export class GestaoModule {}
