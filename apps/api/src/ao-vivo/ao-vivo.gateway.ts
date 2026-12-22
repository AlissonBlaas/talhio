import type { Server as ServidorHttp } from 'node:http';
import { Inject, Injectable, Logger, Optional, type BeforeApplicationShutdown, type OnApplicationBootstrap, type OnApplicationShutdown } from '@nestjs/common';
import { HttpAdapterHost } from '@nestjs/core';
import { FECHAMENTO_NAO_AUTENTICADO, QuadroDoAppSchema, type QuadroDoServidor } from '@talhio/shared';
import { WebSocketServer, type WebSocket } from 'ws';
import { AssistenteService } from '../assistente/assistente.service.js';
import { CONFIG, type Config } from '../core/config.js';
import { TokenService, type DadosDoToken } from '../auth/token.service.js';
import type { ProvedorMaquinas } from '@talhio/deere';
import { PROVEDOR_MAQUINAS } from '../integracoes/deere/deere.tokens.js';
import { MaquinasService } from '../maquinas/maquinas.service.js';

export const CAMINHO_AO_VIVO = '/v1/ao-vivo';

const PRAZO_PARA_AUTENTICAR_MS = 5_000;
/** De quanto em quanto tempo o servidor confere as máquinas de quem está com o app aberto. */
const INTERVALO_MS = 2_000;
const BATIDA_MS = 25_000;
/** De quanto em quanto tempo sai o resumo do canal no log, e a partir de quanto uma rodada é registrada na hora. */
export const RESUMO_DO_CANAL_MS = 10 * 60_000;
export const RODADA_LENTA_MS = 3_000;

/**
 * O que o canal fez num período, para o log enxuto: em vez de uma linha por máquina a cada envio (com 15 máquinas
 * andando eram centenas de linhas por minuto), uma linha a cada 10 min. `LOG_AO_VIVO_DETALHE=1` religa o detalhe.
 */
export class ResumoDoCanal {
  private envios = 0;
  private rodadas = 0;
  private somaMs = 0;
  private piorMs = 0;
  private readonly fazendas = new Set<string>();

  /** Uma leitura das máquinas de uma fazenda terminou (`enviou`: algo mudou e foi ao app). */
  anotar(orgId: string, ms: number, enviou: boolean): void {
    this.rodadas++;
    this.somaMs += ms;
    this.piorMs = Math.max(this.piorMs, ms);
    if (enviou) {
      this.envios++;
      this.fazendas.add(orgId);
    }
  }

  /** A linha do período (nula se o canal não leu nada) e recomeça a contagem. */
  fechar(conectados: number): string | null {
    const linha =
      this.rodadas > 0
        ? `canal ao vivo: ${this.envios} envio(s) da lista de máquinas a ${this.fazendas.size} fazenda(s), ${conectados} conectado(s) agora; ${this.rodadas} leitura(s), média ${Math.round(this.somaMs / this.rodadas)} ms, a pior ${this.piorMs} ms`
        : null;
    this.envios = this.rodadas = this.somaMs = this.piorMs = 0;
    this.fazendas.clear();
    return linha;
  }
}
/** Perguntas à IA por minuto, por pessoa (cada uma é uma chamada paga). Igual ao limite do POST. */
const PERGUNTAS_POR_MINUTO = 15;
/** Silêncio máximo numa resposta antes do sinal de vida (o app desiste com 45 s): já com texto na tela, e antes dele. */
const SILENCIO_COM_TEXTO_MS = 20_000;
const SILENCIO_SEM_TEXTO_MS = 30_000;
/** Por quanto tempo o fim de uma resposta fica guardado para quem reconecta, e quantos por pessoa. */
const GUARDAR_FIM_MS = 10 * 60_000;
const FINS_POR_PESSOA = 3;

interface Cliente {
  socket: WebSocket;
  dados: DadosDoToken | null;
  vivo: boolean;
  pergunta: boolean;
  perguntas: number[];
  /** As máquinas na tela deste app (quadro `tela`); nulo = todas (é o caso do app que não manda o quadro). */
  naTela: string[] | null;
  /** Os quadros de um cliente são tratados um de cada vez, na ordem em que chegaram (o login vale para o quadro seguinte). */
  fila: Promise<void>;
}

/**
 * Canal ao vivo do app. Faz duas coisas:
 * - empurra a lista de máquinas quando posição, status ou medições mudam (só enquanto alguém da fazenda está conectado,
 *   então a John Deere não é consultada à toa);
 * - transmite a resposta do assistente aos poucos.
 * Segurança: o token vai no primeiro quadro (não na URL, que fica em log); sem ele em 5 s o canal é fechado, e
 * tudo é da organização do token. Quadros grandes (>16 kB) derrubam a conexão.
 */
@Injectable()
export class AoVivoGateway implements OnApplicationBootstrap, BeforeApplicationShutdown, OnApplicationShutdown {
  private readonly log = new Logger('AoVivo');
  private readonly wss = new WebSocketServer({ noServer: true, maxPayload: 16 * 1024 });
  private readonly clientes = new Set<Cliente>();
  /** O último que cada fazenda recebeu: só reenvia se mudou. */
  private readonly ultimo = new Map<string, string>();
  /** O fim das últimas respostas de cada pessoa (fazenda + usuário), para quem saiu do app no meio e voltou. */
  private readonly fins = new Map<string, { em: number; quadro: QuadroDoServidor }[]>();
  private relogio: NodeJS.Timeout | null = null;
  private batida: NodeJS.Timeout | null = null;
  private relogioDoResumo: NodeJS.Timeout | null = null;
  private rodando = false;
  private readonly resumo = new ResumoDoCanal();

  constructor(
    @Inject(HttpAdapterHost) private readonly host: HttpAdapterHost,
    @Inject(TokenService) private readonly tokens: TokenService,
    @Inject(MaquinasService) private readonly maquinas: MaquinasService,
    @Inject(AssistenteService) private readonly assistente: AssistenteService,
    @Inject(CONFIG) private readonly config: Config,
    @Optional() @Inject(PROVEDOR_MAQUINAS) private readonly provedor?: ProvedorMaquinas,
  ) {}

  onApplicationBootstrap(): void {
    const servidor = this.host.httpAdapter?.getHttpServer() as ServidorHttp | undefined;
    if (!servidor) return;
    servidor.on('upgrade', (requisicao, socket, cabeca) => {
      const caminho = (requisicao.url ?? '').split('?')[0];
      if (caminho !== CAMINHO_AO_VIVO) return; // outros usos do servidor seguem o caminho deles
      this.wss.handleUpgrade(requisicao, socket, cabeca, (ws) => this.aceitar(ws));
    });
    this.relogio = setInterval(() => void this.rodada(), INTERVALO_MS);
    this.batida = setInterval(() => this.conferirVivos(), BATIDA_MS);
    this.relogio.unref();
    this.batida.unref();
    if (!this.config.logAoVivoDetalhe) {
      this.relogioDoResumo = setInterval(() => {
        const linha = this.resumo.fechar(this.clientes.size);
        if (linha) this.log.log(linha);
      }, RESUMO_DO_CANAL_MS);
      this.relogioDoResumo.unref();
    }
  }

  /**
   * ANTES de o servidor HTTP fechar: ele só termina de fechar quando não há mais conexão aberta, e o canal de cada app
   * é uma conexão que nunca acaba sozinha. Fechando aqui, o desligamento não fica esperando os apps saírem.
   */
  beforeApplicationShutdown(): void {
    this.encerrar();
  }

  onApplicationShutdown(): void {
    this.encerrar();
  }

  private encerrar(): void {
    if (this.relogio) clearInterval(this.relogio);
    if (this.batida) clearInterval(this.batida);
    if (this.relogioDoResumo) clearInterval(this.relogioDoResumo);
    this.relogio = this.batida = this.relogioDoResumo = null;
    // 1001 = "indo embora": o app reconecta sozinho na API que subir. Quem não fechar na hora é derrubado.
    for (const c of this.clientes) {
      c.socket.close(1001);
      setTimeout(() => c.socket.terminate(), 500).unref();
    }
    this.wss.close();
  }

  /** Quantas pessoas estão conectadas (testes e diagnóstico). */
  get conectados(): number {
    return this.clientes.size;
  }

  private aceitar(socket: WebSocket): void {
    const cliente: Cliente = { socket, dados: null, vivo: true, pergunta: false, perguntas: [], naTela: null, fila: Promise.resolve() };
    this.clientes.add(cliente);
    this.log.log(`App conectou ao canal (${this.clientes.size} conectado(s))`);
    const prazo = setTimeout(() => {
      if (!cliente.dados) socket.close(FECHAMENTO_NAO_AUTENTICADO, 'Sem login');
    }, PRAZO_PARA_AUTENTICAR_MS);
    prazo.unref();

    socket.on('pong', () => (cliente.vivo = true));
    socket.on('message', (bruto) => {
      const texto = bruto.toString();
      cliente.fila = cliente.fila.then(() => this.receber(cliente, texto)).catch(() => socket.close(1011, 'Erro'));
    });
    socket.on('error', () => socket.terminate());
    socket.on('close', () => {
      clearTimeout(prazo);
      this.clientes.delete(cliente);
      this.log.log(`App saiu do canal${cliente.dados ? ` (fazenda ${cliente.dados.orgId})` : ' sem ter feito login'} (${this.clientes.size} conectado(s))`);
    });
  }

  private async receber(cliente: Cliente, bruto: string): Promise<void> {
    let quadro;
    try {
      quadro = QuadroDoAppSchema.safeParse(JSON.parse(bruto));
    } catch {
      return cliente.socket.close(1003, 'Quadro inválido');
    }
    if (!quadro.success) return cliente.socket.close(1003, 'Quadro inválido');
    const q = quadro.data;

    if (q.tipo === 'auth') {
      const dados = await this.tokens.ler(q.token);
      if (!dados) {
        this.log.warn('Canal: token recusado');
        return cliente.socket.close(FECHAMENTO_NAO_AUTENTICADO, 'Token inválido');
      }
      cliente.dados = dados;
      this.log.log(`Canal: login aceito (fazenda ${dados.orgId})`);
      this.enviar(cliente, { tipo: 'pronto' });
      // A resposta que ficou pronta enquanto a pessoa estava fora do app. O app só usa se ainda espera por ela (pelo `id`).
      for (const f of this.finsDe(dados)) this.enviar(cliente, f.quadro);
      // Entrega o estado atual na hora, sem esperar a próxima rodada.
      this.ultimo.delete(dados.orgId);
      void this.rodada();
      return;
    }

    if (!cliente.dados) return cliente.socket.close(FECHAMENTO_NAO_AUTENTICADO, 'Faça login primeiro');
    if (q.tipo === 'tela') {
      // O que está na tela deste app: só essas máquinas ficam no ritmo ao vivo (vale a partir da próxima rodada).
      cliente.naTela = q.maquinaIds;
      return;
    }
    await this.perguntar(cliente, cliente.dados, q.id, q.pergunta);
  }

  private async perguntar(cliente: Cliente, dados: DadosDoToken, id: string, pergunta: { conversaId: string | null; texto: string }): Promise<void> {
    const agora = Date.now();
    cliente.perguntas = cliente.perguntas.filter((t) => agora - t < 60_000);
    if (cliente.pergunta) return this.enviar(cliente, { tipo: 'chat.erro', id, codigo: 'RESPOSTA_EM_ANDAMENTO', mensagem: 'Espere a resposta atual terminar.' });
    if (cliente.perguntas.length >= PERGUNTAS_POR_MINUTO) return this.enviar(cliente, { tipo: 'chat.erro', id, codigo: 'MUITAS_PERGUNTAS', mensagem: 'Muitas perguntas seguidas. Tente de novo em um minuto.' });
    cliente.perguntas.push(agora);
    cliente.pergunta = true;
    const inicioDaPergunta = Date.now();
    this.log.log(`Chat: pergunta recebida (${pergunta.texto.length} caracteres)`);
    // Sinal de vida: o app desiste depois de 45 s sem nenhum quadro desta pergunta, e o modelo pode ficar calado mais que
    // isso (consultas, contas, conferência). Vai um trecho VAZIO, que o app só usa para zerar o relógio. O app instalado
    // até 09/12 desenha um balão vazio se ele chega antes de qualquer texto: por isso, antes do primeiro texto, só depois
    // de 30 s de silêncio (melhor um balão vazio por instantes do que "demorou demais").
    let ultimoQuadro = Date.now();
    let mandouTexto = false;
    const sinalDeVida = setInterval(() => {
      const calado = Date.now() - ultimoQuadro;
      if (calado < (mandouTexto ? SILENCIO_COM_TEXTO_MS : SILENCIO_SEM_TEXTO_MS)) return;
      ultimoQuadro = Date.now();
      this.enviarAQuemPerguntou(cliente, dados, { tipo: 'chat.trecho', id, texto: '' });
    }, 5_000);
    try {
      const resposta = await this.assistente.responderEmFluxo({ orgId: dados.orgId, usuarioId: dados.usuarioId, papel: dados.papel }, pergunta.conversaId, pergunta.texto, (texto) => {
        ultimoQuadro = Date.now();
        if (texto) mandouTexto = true;
        this.enviarAQuemPerguntou(cliente, dados, { tipo: 'chat.trecho', id, texto });
      });
      const entregue = this.terminar(cliente, dados, { tipo: 'chat.fim', id, resposta });
      this.log.log(`Chat: respondido em ${Date.now() - inicioDaPergunta} ms${entregue === 'mesma' ? '' : entregue === 'outra' ? ' (entregue na conexão nova: a da pergunta caiu)' : ' (quem perguntou não está conectado: a resposta vai quando a pessoa voltar, e está gravada na conversa)'}`);
    } catch (erro) {
      this.log.warn(`Chat: falhou em ${Date.now() - inicioDaPergunta} ms: ${erro instanceof Error ? erro.message : String(erro)}`);
      const corpo = (erro as { getResponse?: () => unknown }).getResponse?.() as { codigo?: string; mensagem?: string } | undefined;
      this.terminar(cliente, dados, { tipo: 'chat.erro', id, codigo: corpo?.codigo ?? 'ERRO', mensagem: corpo?.mensagem ?? 'O assistente não respondeu agora. Tente de novo em instantes.' });
    } finally {
      clearInterval(sinalDeVida);
      cliente.pergunta = false;
    }
  }

  /** Uma passada: para cada fazenda com gente conectada, lê as máquinas e envia se algo mudou. */
  async rodada(): Promise<void> {
    if (this.rodando) return;
    this.rodando = true;
    try {
      const fazendas = new Set<string>();
      for (const c of this.clientes) if (c.dados) fazendas.add(c.dados.orgId);
      for (const orgId of [...this.ultimo.keys()]) if (!fazendas.has(orgId)) this.ultimo.delete(orgId); // ninguém mais: esquece
      await Promise.all(
        [...fazendas].map(async (orgId) => {
          try {
            const inicio = Date.now();
            // Há gente olhando esta fazenda: as máquinas dela (ou só as que estão na tela de alguém) vão no ritmo ao vivo.
            this.provedor?.alguemOlhando?.(orgId, this.naTelaDa(orgId));
            const maquinas = await this.maquinas.listar(orgId);
            const assinatura = JSON.stringify(maquinas);
            const mudou = this.ultimo.get(orgId) !== assinatura;
            const ms = Date.now() - inicio;
            this.resumo.anotar(orgId, ms, mudou);
            if (ms > RODADA_LENTA_MS) this.log.warn(`Fazenda ${orgId}: a leitura das máquinas levou ${ms} ms`);
            if (!mudou) return;
            this.ultimo.set(orgId, assinatura);
            for (const c of this.clientes) if (c.dados?.orgId === orgId) this.enviar(c, { tipo: 'maquinas', maquinas });
            // Log enxuto: o envio entra no resumo de 10 min. O detalhe abaixo (uma linha por máquina) só com LOG_AO_VIVO_DETALHE=1.
            if (!this.config.logAoVivoDetalhe) return;
            // O que o app vai receber, uma linha por máquina (sem coordenada nem número de série).
            const idade = (iso: string) => `${Math.round((Date.now() - Date.parse(iso)) / 60_000)} min`;
            this.log.log(
              `Fazenda ${orgId}: ${maquinas.length} máquina(s) lidas em ${Date.now() - inicio} ms, enviando ao app:\n` +
                maquinas
                  .map((m) => `  ${m.nome}: ${m.status}, sinal há ${idade(m.ultimoSinal)}, posição ${m.posicao ? 'sim' : 'NÃO'}, talhão ${m.talhaoNome ?? '-'}, velocidade ${m.velocidadeKmH ?? '-'}, motor ${m.motorLigado ? 'ligado' : 'desligado'}, tanque ${m.combustivelPct ?? '-'}, horímetro ${m.horimetro ?? '-'}, horas hoje ${m.horasHoje}, área hoje ${m.areaHojeHa}`)
                  .join('\n'),
            );
          } catch (erro) {
            this.log.warn(`Fazenda ${orgId}: ${erro instanceof Error ? erro.message : String(erro)}`);
          }
        }),
      );
    } finally {
      this.rodando = false;
    }
  }

  /** As máquinas na tela de quem está conectado na fazenda: a união das telas, ou nulo (todas) se algum app não disse a dele. */
  private naTelaDa(orgId: string): string[] | null {
    const juntas = new Set<string>();
    for (const c of this.clientes) {
      if (c.dados?.orgId !== orgId) continue;
      if (c.naTela === null) return null;
      for (const id of c.naTela) juntas.add(id);
    }
    return [...juntas];
  }

  /** Quem não responde à batida é derrubado (celular que saiu da rede sem avisar). */
  private conferirVivos(): void {
    for (const [quem, fins] of this.fins) if (fins.every((f) => Date.now() - f.em >= GUARDAR_FIM_MS)) this.fins.delete(quem);
    for (const c of this.clientes) {
      if (!c.vivo) {
        c.socket.terminate();
        continue;
      }
      c.vivo = false;
      c.socket.ping();
    }
  }

  private finsDe(dados: DadosDoToken) {
    return (this.fins.get(`${dados.orgId}|${dados.usuarioId}`) ?? []).filter((f) => Date.now() - f.em < GUARDAR_FIM_MS);
  }

  /**
   * O último quadro de uma resposta. Fica guardado SEMPRE, mesmo quando a conexão parece aberta: celular que perdeu a
   * rede continua "aberto" aqui por até 50 s, e o que é mandado para ele se perde sem aviso.
   */
  private terminar(cliente: Cliente, dados: DadosDoToken, quadro: QuadroDoServidor): 'mesma' | 'outra' | 'ninguem' {
    this.fins.set(`${dados.orgId}|${dados.usuarioId}`, [...this.finsDe(dados), { em: Date.now(), quadro }].slice(-FINS_POR_PESSOA));
    const entregue = this.enviarAQuemPerguntou(cliente, dados, quadro);
    // A pessoa pode já ter reconectado enquanto a conexão antiga ainda parece aberta: as outras dela recebem também.
    if (entregue === 'mesma') for (const c of this.clientes) if (c !== cliente && c.dados?.usuarioId === dados.usuarioId && c.dados.orgId === dados.orgId) this.enviar(c, quadro);
    return entregue;
  }

  /**
   * Quadro do chat: vai para a conexão que perguntou e, se ela caiu no meio da resposta (o app reconecta sozinho em
   * segundos), para a conexão mais nova da MESMA pessoa. O app espera a resposta pelo `id` da pergunta, não pela
   * conexão, então a resposta chega do mesmo jeito; antes ela se perdia e a pessoa via "demorou demais".
   */
  private enviarAQuemPerguntou(cliente: Cliente, dados: DadosDoToken, quadro: QuadroDoServidor): 'mesma' | 'outra' | 'ninguem' {
    if (cliente.socket.readyState === cliente.socket.OPEN) {
      this.enviar(cliente, quadro);
      return 'mesma';
    }
    const outra = [...this.clientes].reverse().find((c) => c !== cliente && c.dados?.usuarioId === dados.usuarioId && c.dados.orgId === dados.orgId && c.socket.readyState === c.socket.OPEN);
    if (!outra) return 'ninguem';
    this.enviar(outra, quadro);
    return 'outra';
  }

  private enviar(cliente: Cliente, quadro: QuadroDoServidor): void {
    if (cliente.socket.readyState === cliente.socket.OPEN) cliente.socket.send(JSON.stringify(quadro));
  }
}
