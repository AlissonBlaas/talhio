import { Module } from '@nestjs/common';
import { BoxController } from './box.controller.js';
import { BoxRepository } from './box.repository.js';
import { BoxService } from './box.service.js';

@Module({ controllers: [BoxController], providers: [BoxService, BoxRepository] })
export class BoxModule {}
