import { Global, Inject, Injectable, Logger, Module, type OnApplicationShutdown } from '@nestjs/common';
import { APP_FILTER, APP_INTERCEPTOR } from '@nestjs/core';
import { DeereProvedor, FakeProvedor, lerPastaGen4, type ProvedorMaquinas } from '@talhio/deere';
import { CONFIG, type Config } from '../../core/config.js';
import { DeereErroFilter } from './deere-erro.filter.js';
import { AreaOperacoesRepository } from './area-operacoes.repository.js';
import { AreaOperacoesService } from './area-operacoes.service.js';
import { AtividadeDeereRepository } from './atividade-deere.repository.js';
import { CombustivelAcumuladoRepository } from './combustivel-acumulado.repository.js';
import { ConsumoDeereRepository } from './consumo-deere.repository.js';
import { ConsumoDeereService } from './consumo-deere.service.js';
import { UsoDiarioRepository } from './uso-diario.repository.js';
import { ManejosDaDeereRepository } from './manejos-da-deere.repository.js';
import { ManejosDaDeereService } from './manejos-da-deere.service.js';
import { LarguraImplementoRepository } from './largura-implemento.repository.js';
import { SincronizacaoDeereService } from './sincronizacao-deere.service.js';
import { ConexaoDeereController } from './conexao-deere.controller.js';
import { ConexaoDeereRepository } from './conexao-deere.repository.js';
import { ConexaoDeereService } from './conexao-deere.service.js';
import { DEERE_HTTP } from './deere.http.js';
import { PROVEDOR_MAQUINAS } from './deere.tokens.js';
import { MemoriaDeereRedis } from './memoria-deere.js';
import { ProvedorPorFazenda } from './provedor-por-fazenda.js';
import { RESUMO_A_CADA_MS, ResumoDasChamadas, SaudeDoProcesso } from './resumo-das-chamadas.js';
import { PresencaInterceptor } from './presenca.interceptor.js';
import { DemonstracaoService } from '../../demonstracao/demonstracao.service.js';

const logDaDeere = new Logger('Deere');

/** A cópia no Redis do último estado lido da John Deere (ver `MemoriaDeereRedis`). Nula sem REDIS_URL: aí tudo fica só na memória. */
export const MEMORIA_DEERE = Symbol('MEMORIA_DEERE');

/** Ao desligar a API, manda ao Redis o que ainda estava esperando: é o estado que a próxima subida vai mostrar primeiro. */
@Injectable()
class FechaMemoriaDeere implements OnApplicationShutdown {
  constructor(@Inject(MEMORIA_DEERE) private readonly memoria: MemoriaDeereRedis | null) {}

  async onApplicationShutdown(): Promise<void> {
    await this.memoria?.fechar();
  }
}

/**
 * Único lugar que escolhe a fonte dos dados de máquinas.
 * As features injetam PROVEDOR_MAQUINAS e não sabem qual implementação está em uso.
 */
@Global()
@Module({
  controllers: [ConexaoDeereController],
  providers: [
    ConexaoDeereRepository,
    ConexaoDeereService,
    AtividadeDeereRepository,
    UsoDiarioRepository,
    LarguraImplementoRepository,
    CombustivelAcumuladoRepository,
    ConsumoDeereRepository,
    ConsumoDeereService,
    AreaOperacoesRepository,
    AreaOperacoesService,
    ManejosDaDeereRepository,
    ManejosDaDeereService,
    SincronizacaoDeereService,
    { provide: APP_FILTER, useClass: DeereErroFilter },
    { provide: APP_INTERCEPTOR, useClass: PresencaInterceptor },
    { provide: DEERE_HTTP, useValue: fetch },
    {
      provide: MEMORIA_DEERE,
      inject: [CONFIG],
      useFactory: (config: Config): MemoriaDeereRedis | null => (config.redisUrl && config.deereProvedor !== 'fake' && config.deere ? MemoriaDeereRedis.daUrl(config.redisUrl, (linha) => logDaDeere.warn(linha), (linha) => logDaDeere.log(linha)) : null),
    },
    FechaMemoriaDeere,
    {
      provide: PROVEDOR_MAQUINAS,
      inject: [CONFIG, ConexaoDeereService, AtividadeDeereRepository, UsoDiarioRepository, LarguraImplementoRepository, CombustivelAcumuladoRepository, AreaOperacoesRepository, DemonstracaoService, MEMORIA_DEERE],
      useFactory: (config: Config, conexao: ConexaoDeereService, armazem: AtividadeDeereRepository, diario: UsoDiarioRepository, larguras: LarguraImplementoRepository, combustivel: CombustivelAcumuladoRepository, areas: AreaOperacoesRepository, demonstracao: DemonstracaoService, memoria: MemoriaDeereRedis | null): ProvedorMaquinas => {
        if (config.deereProvedor === 'fake' || !config.deere) return new FakeProvedor(undefined, config.pastaGen4 ? lerPastaGen4(config.pastaGen4) : null);
        const resumo = config.logDeere && !config.logDeereDetalhe ? new ResumoDasChamadas((linha) => logDaDeere.log(linha), (linha) => logDaDeere.warn(linha)) : null;
        if (resumo) {
          const saude = new SaudeDoProcesso();
          setInterval(() => {
            resumo.fechar();
            // Junto do resumo das chamadas: como o próprio servidor está (event loop, memória, thread de contas).
            logDaDeere.log(saude.fechar());
          }, RESUMO_A_CADA_MS).unref();
        }
        const deere = new DeereProvedor({
          clientId: config.deere.clientId,
          clientSecret: config.deere.clientSecret,
          baseUrl: config.deere.baseUrl,
          equipamentosUrl: config.deere.equipamentosUrl,
          aempUrl: config.deere.aempUrl,
          obterToken: (orgId) => conexao.obterToken(orgId),
          obterOrganizacao: (orgId) => conexao.organizacaoDaDeere(orgId),
          obterOrganizacoes: (orgId) => conexao.organizacoesDaDeere(orgId),
          armazem,
          diario,
          areas,
          combustivel,
          combustivelPeloTanque: config.combustivelPeloTanque,
          obterLarguras: (orgId) => larguras.todas(orgId),
          // O último estado lido fica também no Redis: a API recém-subida responde com ele enquanto relê a John Deere.
          memoria: memoria ?? undefined,
          // Log enxuto por padrão: as notas do provedor, a chamada que falhou ou demorou e um resumo a cada 10 min.
          // LOG_DEERE_DETALHE=1: uma linha por chamada à John Deere. LOG_DEERE=0: nada.
          registrar: config.logDeere ? (linha) => logDaDeere.log(linha) : undefined,
          logEnxuto: !config.logDeereDetalhe,
          aoChamar: resumo ? (chamada) => resumo.anotar(chamada) : undefined,
          chamadasPorHora: config.deereChamadasPorHora ?? undefined,
        });
        // A fazenda de demonstração (a do revisor da Apple) lê os dados de exemplo: nada dela chega à John Deere.
        return new ProvedorPorFazenda(new FakeProvedor(undefined, null), deere, (orgId) => demonstracao.ehDemo(orgId));
      },
    },
  ],
  exports: [MEMORIA_DEERE, PROVEDOR_MAQUINAS, ConexaoDeereService, SincronizacaoDeereService, LarguraImplementoRepository, AtividadeDeereRepository, ConsumoDeereRepository, ManejosDaDeereRepository],
})
export class DeereModule {}
