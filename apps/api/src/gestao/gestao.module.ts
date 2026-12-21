import { Module } from '@nestjs/common';
import { AjustesModule } from '../ajustes/ajustes.module.js';
import { NotificacoesModule } from '../notificacoes/notificacoes.module.js';
import { PlanosRepository } from '../planos/planos.repository.js';
import { TalhoesModule } from '../talhoes/talhoes.module.js';
import { WhatsappModule } from '../whatsapp/whatsapp.module.js';
import { AvisoDeInsumoService } from './aviso-de-insumo.service.js';
import { GestaoController } from './gestao.controller.js';
import { GestaoRepository } from './gestao.repository.js';
import { GestaoService } from './gestao.service.js';

@Module({
  imports: [TalhoesModule, AjustesModule, NotificacoesModule, WhatsappModule],
  controllers: [GestaoController],
  providers: [GestaoService, GestaoRepository, PlanosRepository, AvisoDeInsumoService],
  exports: [GestaoService],
})
export class GestaoModule {}
