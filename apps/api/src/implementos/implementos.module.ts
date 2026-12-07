import { Module } from '@nestjs/common';
import { ImplementosController } from './implementos.controller.js';
import { ImplementosRepository } from './implementos.repository.js';
import { ImplementosService } from './implementos.service.js';

@Module({ controllers: [ImplementosController], providers: [ImplementosService, ImplementosRepository], exports: [ImplementosService] })
export class ImplementosModule {}
