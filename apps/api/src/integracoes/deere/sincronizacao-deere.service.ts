import { Inject, Injectable, Logger, type OnApplicationBootstrap, type OnApplicationShutdown } from '@nestjs/common';
import type { ProvedorMaquinas } from '@talhio/deere';
import { CONFIG, type Config } from '../../core/config.js';
import { AtividadeDeereRepository } from './atividade-deere.repository.js';
import { ConexaoDeereService } from './conexao-deere.service.js';
import { PROVEDOR_MAQUINAS } from './deere.tokens.js';

const INTERVALO_MS = 2 * 60_000;
/** Quantas fazendas a rodada de sincronização trata ao mesmo tempo. */
export const FAZENDAS_POR_VEZ = 3;

/**
 * Mantém no banco o que a Deere demora para entregar (export ponto a ponto), para o app já abrir com tudo pronto.
 * Roda ao subir o servidor e a cada 2 minutos (e na hora, quando a Deere avisa pelo webhook), só quando o provedor real está ligado. Nunca derruba a API:
 * erro de uma fazenda é registrado e a rodada segue para a próxima.
 */
/** Teto do que um aviso (rota aberta) consegue provocar: uma rodada a cada 30 s, uma limpeza do mapa a cada 5 min. */
const RODADA_POR_AVISO_MS = 30_000;
const LIMPEZA_POR_AVISO_MS = 5 * 60_000;
/** E uma releitura das operações de campo de todos os talhões (uma consulta por talhão) a cada 5 min. */
const OPERACOES_POR_AVISO_MS = 5 * 60_000;
/** Quantos talhões os avisos conseguem mandar reler (um a um) a cada 5 min. */
export const TALHOES_POR_AVISO = 60;

@Injectable()
export class SincronizacaoDeereService implements OnApplicationBootstrap, OnApplicationShutdown {
  private readonly log = new Logger('SincronizacaoDeere');
  private relogio: NodeJS.Timeout | null = null;
  private rodando = false;

  constructor(
    @Inject(CONFIG) private readonly config: Config,
    @Inject(PROVEDOR_MAQUINAS) private readonly provedor: ProvedorMaquinas,
    private readonly repo: AtividadeDeereRepository,
    @Inject(ConexaoDeereService) private readonly conexao: ConexaoDeereService,
  ) {}

  async onApplicationBootstrap(): Promise<void> {
    if (this.config.deereProvedor !== 'deere' || !this.provedor.sincronizar) return;
    // Antes de atender o primeiro pedido: o último estado conhecido de cada fazenda volta à memória (se houver onde
    // ele ficou guardado). Leva milissegundos e tem prazo; a leitura da John Deere continua vindo por trás.
    await this.restaurar();
    void this.rodar();
    this.relogio = setInterval(() => void this.rodar(), INTERVALO_MS);
    this.relogio.unref();
  }

  /** Devolve à memória do provedor o último estado conhecido de cada fazenda conectada. Nunca impede a API de subir. */
  async restaurar(): Promise<void> {
    if (!this.provedor.restaurar) return;
    try {
      const inicio = Date.now();
      let itens = 0;
      const fazendas = await this.repo.fazendasProntas();
      const hoje = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(new Date());
      for (const orgId of fazendas) {
        const restaurados = await this.provedor.restaurar(orgId).catch(() => 0);
        itens += restaurados;
        // A cobertura de hoje das máquinas com caminho restaurado é refeita já, por trás (a thread de contas não guarda
        // nada de uma subida para a outra): quando alguém abrir o mapa ela está pronta, e daí em diante só recebe os pontos novos.
        if (restaurados) void this.provedor.coberturaNoPeriodo?.(orgId, hoje, hoje).catch(() => undefined);
      }
      if (itens) this.log.log(`Último estado conhecido de ${fazendas.length} fazenda(s) de volta à memória em ${Date.now() - inicio} ms (${itens} itens)`);
    } catch (e) {
      this.log.warn(`Último estado conhecido não restaurado: ${e instanceof Error ? e.message : String(e)}`);
    }
  }

  onApplicationShutdown(): void {
    if (this.relogio) clearInterval(this.relogio);
  }

  /** Organização trocada: apaga o que veio da anterior e já começa a ler a nova. */
  async recomecar(orgId: string): Promise<void> {
    await this.repo.limpar(orgId);
    this.provedor.esquecer?.(orgId);
    // Organizações novas: os avisos da John Deere são conferidos de novo para elas.
    this.avisosConferidos.delete(orgId);
    this.agora(orgId);
  }

  /** Uma fazenda agora (ex.: logo depois de conectar). Não espera terminar. */
  agora(orgId: string): void {
    void this.sincronizar(orgId);
  }

  /**
   * A John Deere avisou que há dado novo. `mapaMudou`: talhão, contorno ou linha mudaram, então o mapa guardado é
   * jogado fora antes de ler.
   *
   * A rota do aviso é ABERTA (qualquer um na internet consegue chamá-la), então o aviso não pode custar caro: no
   * máximo uma rodada a cada 30 s, uma limpeza do mapa a cada 5 min e uma releitura das operações de campo a cada
   * 5 min (`operacoesMudaram`: operação nova ou alterada), por mais avisos que cheguem. Sem esse teto,
   * um estranho chamando a rota em sequência esvaziaria o que está guardado de TODAS as fazendas e faria o servidor
   * gastar o limite de consultas da John Deere, deixando o app lento para todo mundo.
   */
  async avisado(mapaMudou: boolean, agora = Date.now(), operacoesMudaram = false, talhaoIds: string[] = []): Promise<void> {
    if (operacoesMudaram && talhaoIds.length > 0) {
      // O aviso disse o talhão: só a lista de operações dele é relida (uma consulta). Com teto, porque a rota é aberta:
      // no máximo `TALHOES_POR_AVISO` talhões a cada 5 min; o que passar disso espera a releitura normal.
      if (agora - this.janelaDosTalhoes >= OPERACOES_POR_AVISO_MS) {
        this.janelaDosTalhoes = agora;
        this.talhoesNaJanela = 0;
      }
      const aceitos = talhaoIds.slice(0, Math.max(0, TALHOES_POR_AVISO - this.talhoesNaJanela));
      this.talhoesNaJanela += aceitos.length;
      if (aceitos.length) for (const orgId of await this.repo.fazendasProntas().catch(() => [] as string[])) this.provedor.operacoesMudaram?.(orgId, aceitos);
    } else if (operacoesMudaram && agora - this.ultimasOperacoesPorAviso >= OPERACOES_POR_AVISO_MS) {
      // O aviso não disse o talhão: o provedor relê os talhões em uso (operação recente ou máquina em cima).
      this.ultimasOperacoesPorAviso = agora;
      for (const orgId of await this.repo.fazendasProntas().catch(() => [] as string[])) this.provedor.operacoesMudaram?.(orgId);
    }
    if (mapaMudou && agora - this.ultimaLimpezaPorAviso >= LIMPEZA_POR_AVISO_MS) {
      this.ultimaLimpezaPorAviso = agora;
      // Só o mapa: `esquecer` apagaria também o caminho do dia das máquinas (o rastro sumia a cada talhão criado).
      // `semEsperar`: o mapa de antes continua servindo às telas enquanto o novo é lido (o aviso chega a qualquer hora).
      for (const orgId of await this.repo.fazendasProntas().catch(() => [] as string[])) {
        if (this.provedor.mapaMudou) this.provedor.mapaMudou(orgId, { semEsperar: true });
        else this.provedor.esquecer?.(orgId);
      }
    }
    if (agora - this.ultimaRodadaPorAviso < RODADA_POR_AVISO_MS) return;
    this.ultimaRodadaPorAviso = agora;
    await this.rodar();
  }
  private ultimaRodadaPorAviso = 0;
  private ultimaLimpezaPorAviso = 0;
  private ultimasOperacoesPorAviso = 0;
  private janelaDosTalhoes = 0;
  private talhoesNaJanela = 0;

  async rodar(): Promise<void> {
    if (this.rodando) return;
    this.rodando = true;
    try {
      // Três fazendas por vez: uma depois da outra, com 20 fazendas a rodada passava dos 2 min e as últimas ficavam
      // sempre para trás; todas juntas, somariam as consultas e as contas no mesmo instante.
      const fazendas = await this.repo.fazendasProntas();
      for (let i = 0; i < fazendas.length; i += FAZENDAS_POR_VEZ) await Promise.all(fazendas.slice(i, i + FAZENDAS_POR_VEZ).map((orgId) => this.sincronizar(orgId)));
    } catch (e) {
      this.log.warn(`Rodada falhou: ${e instanceof Error ? e.message : String(e)}`);
    } finally {
      this.rodando = false;
    }
  }

  /** Quando conferir de novo os avisos de cada fazenda. Ligado com sucesso: não confere mais até o servidor reiniciar. */
  private readonly avisosConferidos = new Map<string, number>();

  /**
   * Liga na John Deere os avisos de dado novo (operação de campo, talhão, contorno, linha de guia, export pronto)
   * assim que a fazenda está conectada, sem ninguém apertar botão. `ativarAviso` confere a lista antes e nunca
   * cria duplicado. Se a Deere recusar (ex.: API de Webhook não aprovada), tenta de novo em 1 h; o app funciona
   * do mesmo jeito, só lê a cada 2 min em vez de na hora.
   */
  private async garantirAvisos(orgId: string, agora = Date.now()): Promise<void> {
    if ((this.avisosConferidos.get(orgId) ?? 0) > agora) return;
    try {
      const r = await this.conexao.ativarAviso(orgId);
      this.avisosConferidos.set(orgId, Number.POSITIVE_INFINITY);
      const mudou = r.avisos.filter((a) => a.situacao !== 'ja-ligado');
      this.log.log(`Fazenda ${orgId}: avisos da John Deere conferidos (${r.avisos.map((a) => `${a.evento}: ${a.situacao}`).join(', ')})${mudou.length ? '' : ', nada a mudar'}`);
    } catch (e) {
      this.avisosConferidos.set(orgId, agora + 3_600_000);
      this.log.warn(`Fazenda ${orgId}: não deu para ligar os avisos da John Deere agora (${e instanceof Error ? e.message : String(e)}). Nova tentativa em 1 h.`);
    }
  }

  /**
   * Fazendas que já tiveram os dias passados conferidos com os talhões de agora, desde que esta API subiu. Conferir é
   * barato: o provedor só refaz as contas se os talhões ou as larguras mudaram desde a última vez (marca guardada no
   * banco), e aí faz numa thread à parte, uma fazenda por vez.
   */
  private readonly passadoConferido = new Set<string>();

  async sincronizar(orgId: string): Promise<void> {
    try {
      await this.garantirAvisos(orgId);
      // Primeiro o que as telas pedem ao abrir (rápido); depois os exports (lentos).
      await this.provedor.aquecer?.(orgId).catch((e: unknown) => this.log.warn(`Fazenda ${orgId} (aquecer): ${e instanceof Error ? e.message : String(e)}`));
      // Uma vez por subida: se os talhões ou as larguras mudaram enquanto a API estava fora (ou nunca foram
      // conferidos), os dias com caminho guardado são refeitos com os de AGORA. Nada mudou: não refaz nada.
      if (!this.passadoConferido.has(orgId)) {
        try {
          const refeitos = await this.provedor.refazerPeloCaminho?.(orgId);
          this.passadoConferido.add(orgId);
          if (refeitos) this.log.log(`Fazenda ${orgId}: ${refeitos} dia(s) de máquina conferidos com os talhões de agora, pelo caminho guardado`);
        } catch (e) {
          // Fica para a próxima rodada (ex.: a John Deere não devolveu os talhões agora).
          this.log.warn(`Fazenda ${orgId} (dias passados): ${e instanceof Error ? e.message : String(e)}`);
        }
      }
      const r = await this.provedor.sincronizar?.(orgId);
      if (r) this.log.log(`Fazenda ${orgId}: ${r.lidas} lidas, ${r.esperando} esperando, ${r.falhas} falhas`);
      // Por último, um pedaço da busca do passado (caminho dos dias anteriores): poucos por rodada, até fechar tudo.
      const passado = await this.provedor.recuperarPassado?.(orgId);
      if (passado && (passado.fechados || passado.faltam)) this.log.log(`Fazenda ${orgId}: busca do passado fechou ${passado.fechados} dia(s) de máquina, faltam ${passado.faltam}`);
    } catch (e) {
      this.log.warn(`Fazenda ${orgId}: ${e instanceof Error ? e.message : String(e)}`);
    }
  }
}
