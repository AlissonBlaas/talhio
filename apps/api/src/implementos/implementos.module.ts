import { Module } from '@nestjs/common';
import { ImplementosController } from './implementos.controller.js';
import { ImplementosRepository } from './implementos.repository.js';
import { ImplementosService } from './implementos.service.js';

// O repositório é exportado (e não criado de novo em cada módulo): ele guarda as trocas 30 s na memória, e uma cópia
// separada continuaria devolvendo o implemento antigo depois de uma troca.
@Module({ controllers: [ImplementosController], providers: [ImplementosService, ImplementosRepository], exports: [ImplementosService, ImplementosRepository] })
export class ImplementosModule {}
