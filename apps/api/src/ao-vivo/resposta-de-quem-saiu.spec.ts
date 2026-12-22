import type { AddressInfo } from 'node:net';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import { SessaoSchema } from '@talhio/shared';
import request from 'supertest';
import WebSocket from 'ws';
import { AppModule } from '../app.module.js';
import { AssistenteService } from '../assistente/assistente.service.js';
import { configurarApp } from '../configurar-app.js';

type Quadro = { tipo: string; id?: string; resposta?: { texto: string } };

describe('resposta da IA para quem saiu do app no meio', () => {
  let app: NestExpressApplication;
  let porta: number;
  let responder: (texto: string) => void = () => undefined;
  let perguntou: Promise<void>;

  beforeAll(async () => {
    let chegou: () => void = () => undefined;
    perguntou = new Promise((ok) => (chegou = ok));
    const modulo = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = modulo.createNestApplication<NestExpressApplication>({ bodyParser: false });
    configurarApp(app);
    vi.spyOn(app.get(AssistenteService), 'responderEmFluxo').mockImplementation(
      () =>
        new Promise((ok) => {
          responder = (texto) => ok({ conversaId: 'c1', texto, sugestoes: [], atalhos: [] } as never);
          chegou();
        }),
    );
    await app.listen(0, '127.0.0.1');
    porta = (app.getHttpServer().address() as AddressInfo).port;
  });
  afterAll(() => app.close());

  async function conectar(token: string) {
    const ws = new WebSocket(`ws://127.0.0.1:${porta}/v1/ao-vivo`);
    const quadros: Quadro[] = [];
    await new Promise<void>((ok, falhou) => {
      ws.on('open', () => ws.send(JSON.stringify({ tipo: 'auth', token })));
      ws.on('message', (bruto) => {
        const q = JSON.parse(bruto.toString()) as Quadro;
        quadros.push(q);
        if (q.tipo === 'pronto') ok();
      });
      ws.on('error', falhou);
    });
    return { ws, quadros };
  }
  const esperar = (ms: number) => new Promise((r) => setTimeout(r, ms));

  it('a resposta pronta com a pessoa fora chega quando ela volta, e só para ela', async () => {
    const http = app.getHttpServer();
    const entrada = await request(http).post('/v1/auth/entrar').send({ email: 'admin@talhio.local', senha: 'talhio-dev-123' }).expect(200);
    const token = SessaoSchema.parse(entrada.body).tokenAcesso;

    const antes = await conectar(token);
    antes.ws.send(JSON.stringify({ tipo: 'chat', id: 'p1', pergunta: { conversaId: null, texto: 'Como foi o ano?' } }));
    await perguntou;
    antes.ws.close(1000);
    await esperar(150);
    responder('Foi bom.');
    await esperar(100);
    expect(antes.quadros.some((q) => q.tipo === 'chat.fim')).toBe(false);

    const depois = await conectar(token);
    await esperar(100);
    expect(depois.quadros.find((q) => q.tipo === 'chat.fim')).toMatchObject({ id: 'p1', resposta: { texto: 'Foi bom.' } });

    const outra = await request(http).post('/v1/auth/cadastrar').send({ fazenda: 'Outra', nome: 'Outra Pessoa', email: 'outra@fazenda.com', senha: 'senha-bem-grande-1' });
    expect(outra.status, JSON.stringify(outra.body)).toBeLessThan(300);
    const estranho = await conectar(SessaoSchema.parse(outra.body).tokenAcesso);
    await esperar(100);
    expect(estranho.quadros.some((q) => q.tipo === 'chat.fim')).toBe(false);
    depois.ws.close();
    estranho.ws.close();
  });
});
