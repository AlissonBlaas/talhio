import { Module } from '@nestjs/common';
import { AjustesController } from './ajustes.controller.js';
import { AjustesRepository } from './ajustes.repository.js';

@Module({ controllers: [AjustesController], providers: [AjustesRepository], exports: [AjustesRepository] })
export class AjustesModule {}
