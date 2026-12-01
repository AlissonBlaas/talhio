import { Controller, Get, Inject, Optional, ServiceUnavailableException } from '@nestjs/common';
import { Publico } from '../auth/auth.decorators.js';
import type { BancoAberto } from '../banco/banco.js';
import { BANCO_ABERTO } from '../banco/banco.module.js';
import { MEMORIA_DEERE } from '../integracoes/deere/deere.module.js';
import type { MemoriaDeereRedis } from '../integracoes/deere/memoria-deere.js';

/** Quanto a conferência de prontidão espera pelo banco antes de dizer que não está pronta. */
const PRAZO_DO_BANCO_MS = 2_000;

@Controller('saude')
export class SaudeController {
  constructor(
    @Optional() @Inject(BANCO_ABERTO) private readonly banco?: BancoAberto,
    @Optional() @Inject(MEMORIA_DEERE) private readonly memoria?: MemoriaDeereRedis | null,
  ) {}

  /**
   * "Está viva?" Aberta, para monitoramento. Não revela nada sobre a configuração e NÃO olha o banco de propósito: é o
   * que o verificador do contêiner usa para decidir se reinicia a API, e reiniciar não conserta banco fora do ar.
   */
  @Publico()
  @Get()
  verificar() {
    return { ok: true, hora: new Date().toISOString() };
  }

  /**
   * "Está pronta para atender?" O banco tem de responder (sem ele nenhuma tela funciona): 503 se não responder em 2 s.
   * O Redis é só informado: sem ele a API atende (o que para é o WhatsApp e o atalho da partida). Aberta e sem
   * detalhe nenhum além de ok / fora: serve para o balanceador e para quem olha o painel de monitoramento.
   */
  @Publico()
  @Get('pronta')
  async pronta() {
    const prazo = new Promise<never>((_, falha) => setTimeout(() => falha(new Error('prazo')), PRAZO_DO_BANCO_MS).unref());
    const [banco, redis] = await Promise.all([
      this.banco ? Promise.race([this.banco.responde(), prazo]).then(() => 'ok' as const, () => 'fora' as const) : ('fora' as const),
      this.memoria ? this.memoria.ping().then((ok) => (ok ? ('ok' as const) : ('fora' as const))) : ('sem' as const),
    ]);
    const corpo = { ok: banco === 'ok', banco, redis, hora: new Date().toISOString() };
    if (!corpo.ok) throw new ServiceUnavailableException(corpo);
    return corpo;
  }
}
