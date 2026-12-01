import { EventEmitter } from 'node:events';
import type { AddressInfo } from 'node:net';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import { SessaoSchema } from '@talhio/shared';
import request from 'supertest';
import WebSocket from 'ws';
import { AppModule } from '../app.module.js';
import { configurarApp, desligarComPrazo } from '../configurar-app.js';
import { carregarConfig } from '../core/config.js';
import { ResumoDoCanal } from './ao-vivo.gateway.js';

describe('desligamento limpo', () => {
  it('com um app conectado ao canal, a API fecha em menos de 2 s e o app recebe o aviso de saída (1001)', async () => {
    const modulo = await Test.createTestingModule({ imports: [AppModule] }).compile();
    const app = modulo.createNestApplication<NestExpressApplication>({ bodyParser: false });
    configurarApp(app);
    await app.listen(0, '127.0.0.1');
    const porta = (app.getHttpServer().address() as AddressInfo).port;
    const entrada = await request(app.getHttpServer()).post('/v1/auth/entrar').send({ email: 'admin@talhio.local', senha: 'talhio-dev-123' }).expect(200);
    const ws = new WebSocket(`ws://127.0.0.1:${porta}/v1/ao-vivo`);
    const fechou = new Promise<number>((ok) => ws.on('close', (codigo) => ok(codigo)));
    await new Promise<void>((ok, falhou) => {
      ws.on('open', () => ws.send(JSON.stringify({ tipo: 'auth', token: SessaoSchema.parse(entrada.body).tokenAcesso })));
      ws.on('message', (bruto) => (JSON.parse(bruto.toString()) as { tipo: string }).tipo === 'pronto' && ok());
      ws.on('error', falhou);
    });

    // O quadro opcional `tela` (as máquinas que o app está mostrando) é aceito, e o canal continua aberto.
    ws.send(JSON.stringify({ tipo: 'tela', maquinaIds: ['754125'] }));
    ws.send(JSON.stringify({ tipo: 'tela', maquinaIds: null }));
    await new Promise((r) => setTimeout(r, 150));
    expect(ws.readyState).toBe(WebSocket.OPEN);

    // O mesmo que o SIGTERM dispara com `enableShutdownHooks`: todos os ganchos, o servidor HTTP e o banco.
    const inicio = Date.now();
    await app.close();
    expect(Date.now() - inicio).toBeLessThan(2_000);
    expect(await fechou).toBe(1001);
  });

  it('teto do desligamento: depois do sinal de parar, o processo sai em 8 s mesmo com algo pendurado', () => {
    vi.useFakeTimers();
    try {
      const saidas: number[] = [];
      const processo = Object.assign(new EventEmitter(), { exit: (codigo?: number) => void saidas.push(codigo ?? 0) });
      desligarComPrazo(processo as never);
      vi.advanceTimersByTime(60_000);
      expect(saidas).toEqual([]); // sem sinal, nada acontece
      processo.emit('SIGTERM');
      vi.advanceTimersByTime(7_900);
      expect(saidas).toEqual([]);
      vi.advanceTimersByTime(200);
      expect(saidas).toEqual([0]);
      // O ouvinte sai depois do primeiro sinal: o Nest reenvia o SIGTERM e o processo termina do jeito normal.
      expect(processo.listenerCount('SIGTERM')).toBe(0);
      expect(processo.listenerCount('SIGINT')).toBe(1);
    } finally {
      vi.useRealTimers();
    }
  });
});

describe('log enxuto do canal ao vivo', () => {
  it('uma linha por período, com envios, fazendas e tempo de leitura; período sem leitura não registra', () => {
    const resumo = new ResumoDoCanal();
    expect(resumo.fechar(0)).toBeNull();
    resumo.anotar('org-a', 120, true);
    resumo.anotar('org-a', 80, false);
    resumo.anotar('org-b', 400, true);
    expect(resumo.fechar(3)).toBe('canal ao vivo: 2 envio(s) da lista de máquinas a 2 fazenda(s), 3 conectado(s) agora; 3 leitura(s), média 200 ms, a pior 400 ms');
    expect(resumo.fechar(3)).toBeNull();
  });

  it('o padrão é enxuto; LOG_AO_VIVO_DETALHE=1 religa o detalhe', () => {
    expect(carregarConfig({ NODE_ENV: 'test' }).logAoVivoDetalhe).toBe(false);
    expect(carregarConfig({ NODE_ENV: 'test', LOG_AO_VIVO_DETALHE: '1' }).logAoVivoDetalhe).toBe(true);
  });
});
