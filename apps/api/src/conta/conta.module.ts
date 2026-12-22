import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module.js';
import { DeereModule } from '../integracoes/deere/deere.module.js';
import { RegistrosModule } from '../registros/registros.module.js';
import { WhatsappModule } from '../whatsapp/whatsapp.module.js';
import { ContaController } from './conta.controller.js';
import { ContaRepository } from './conta.repository.js';
import { ContaService } from './conta.service.js';

@Module({ imports: [AuthModule, DeereModule, RegistrosModule, WhatsappModule], controllers: [ContaController], providers: [ContaService, ContaRepository] })
export class ContaModule {}
