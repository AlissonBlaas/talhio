import { Module } from '@nestjs/common';
import { AjustesModule } from '../ajustes/ajustes.module.js';
import { GestaoModule } from '../gestao/gestao.module.js';
import { MaquinasModule } from '../maquinas/maquinas.module.js';
import { EscalaRepository } from '../escala/escala.repository.js';
import { PlanosRepository } from '../planos/planos.repository.js';
import { WhatsappModule } from '../whatsapp/whatsapp.module.js';
import { FechamentoDeDieselController } from './fechamento-diesel.controller.js';
import { FechamentoDeDieselService } from './fechamento-diesel.service.js';
import { RelatoriosEnvioService } from './relatorios-envio.service.js';
import { RelatoriosController } from './relatorios.controller.js';
import { RelatoriosService } from './relatorios.service.js';
import { ResumoSemanalService } from './resumo-semanal.service.js';

@Module({ imports: [MaquinasModule, WhatsappModule, AjustesModule, GestaoModule], controllers: [RelatoriosController, FechamentoDeDieselController], providers: [RelatoriosService, RelatoriosEnvioService, ResumoSemanalService, FechamentoDeDieselService, PlanosRepository, EscalaRepository], exports: [RelatoriosService, RelatoriosEnvioService] })
export class RelatoriosModule {}
