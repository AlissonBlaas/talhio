import { aparar } from '../core/aparar.js';
import { randomUUID } from 'node:crypto';
import { BadGatewayException, BadRequestException, ConflictException, Inject, Injectable, Logger, NotFoundException, Optional, ServiceUnavailableException } from '@nestjs/common';
import { metrosPorGrauDeLngDaGrade, miniaturaDaCobertura, temArea, unirCoberturas, type CoberturaDoTalhao as MapaDeCobertura, type ProvedorMaquinas, type ResumoFazendaExterno } from '@talhio/deere';
import { areaHaDoPoligono, contornoSeCruza, operacaoNoMapaDoImplemento, EditarTalhaoSchema, NovoTalhaoSchema, type AndamentoDosTalhoes, type ArquivamentoDoTalhao, type CoberturaDoTalhao, type EnvioDosTalhoes, type Poligono, type Talhao, type TalhaoApagado, type TalhaoArquivado } from '@talhio/shared';
import type { z } from 'zod';
import { ImplementosRepository, operacaoNoDia, type TrocaDeImplemento } from '../implementos/implementos.repository.js';
import { ImportacoesRepository } from '../importacoes/importacoes.repository.js';
import { PROVEDOR_MAQUINAS } from '../integracoes/deere/deere.tokens.js';
import { paraTalhao } from '../integracoes/deere/mapeadores.js';
import { TalhoesRepository } from './talhoes.repository.js';

/** Menor área aceita para um talhão: evita salvar toque acidental. */
const AREA_MINIMA_HA = 0.1;
/**
 * Quantos dias para trás o mapa olha para pintar o que já foi feito no talhão: cerca de 6 meses, uma safra do plantio
 * à colheita. A John Deere só devolve o caminho de uns 45 dias; o que é mais antigo só existe se o Talhio já
 * acompanhava a fazenda e guardou o fechamento do dia.
 */
const DIAS_DA_COBERTURA = 184;
/** Sem implemento escolhido para a máquina no dia, a operação da passada sai do tipo da máquina. */
const OPERACAO_DA_CATEGORIA = { tractor: 'plantio', sprayer: 'pulverizacao', combine: 'colheita' } as const;
type OperacaoDoMapa = (typeof OPERACAO_DA_CATEGORIA)[keyof typeof OPERACAO_DA_CATEGORIA];
/**
 * De qual operação é a passada de uma máquina num dia. Vale o IMPLEMENTO que estava nela naquele dia (cadastro de
 * implementos): plantadeira = plantio, barra = pulverização, plataforma = colheita; grade (preparo do solo) e
 * adubadora não são nenhuma das três do mapa (nulo: a passada conta no total do talhão, mas não como plantio). Só
 * quando o Talhio não sabe o implemento do dia vale o tipo da máquina (trator = plantio), que é um chute: o trator
 * que gradeou o talhão aparecia como "plantado".
 */
export function operacaoDaPassada(trocas: TrocaDeImplemento[], categoria: keyof typeof OPERACAO_DA_CATEGORIA | undefined, maquinaId: string, dia: string): OperacaoDoMapa | null {
  const doImplemento = operacaoNoDia(trocas, maquinaId, dia);
  if (doImplemento) return operacaoNoMapaDoImplemento(doImplemento);
  // Sem troca gravada até o dia, ou máquina sem implemento naquele dia: pelo tipo da máquina.
  return OPERACAO_DA_CATEGORIA[categoria ?? 'tractor'];
}
const ORDEM_DAS_OPERACOES = ['plantio', 'pulverizacao', 'colheita'] as const;
/** O desenho da área feita vai ao app reduzido a no máximo este tanto de células no lado maior (leve para o mapa). */
const LADO_DO_DESENHO = 160;
/** Um mapa de cobertura com a máquina e o dia dele, como o provedor entrega. */
type DiaDeCobertura = MapaDeCobertura & { maquinaId: string; dia: string };
const METROS_POR_GRAU = 111_320;
/** O dia de hoje na fazenda (America/Sao_Paulo, sem horário de verão). */
const diaNaFazenda = (ms: number) => new Date(ms - 3 * 3_600_000).toISOString().slice(0, 10);

/** Quantos talhões ficam com a cobertura guardada na memória (ver `aparar`): os 184 dias de um talhão passam de 1 MB. */
const TALHOES_GUARDADOS = 300;

@Injectable()
export class TalhoesService {
  private readonly log = new Logger('Talhoes');
  /** O envio em lote de cada fazenda (o que está rodando ou o último que rodou). Fica na memória desta cópia da API. */
  private readonly envios = new Map<string, { emAndamento: boolean; criados: number; recusados: number }>();

  constructor(
    @Inject(PROVEDOR_MAQUINAS) private readonly provedor: ProvedorMaquinas,
    @Inject(TalhoesRepository) private readonly repositorio: TalhoesRepository,
    // A fazenda importada de arquivo, para tirar dela um talhão apagado. Opcional: módulos de teste que não importam nada.
    @Optional() @Inject(ImportacoesRepository) private readonly importadas?: ImportacoesRepository,
    // Qual implemento estava em cada máquina em cada dia. Opcional: sem ele a operação sai do tipo da máquina.
    @Optional() @Inject(ImplementosRepository) private readonly implementos?: ImplementosRepository,
  ) {}

  private trocasDeImplemento(orgId: string): Promise<TrocaDeImplemento[]> {
    return this.implementos ? this.implementos.trocas(orgId).catch(() => []) : Promise.resolve([]);
  }

  /** Os talhões que valem: os do provedor mais os criados no app, SEM os arquivados. */
  async listar(orgId: string): Promise<Talhao[]> {
    const [todos, arquivados, grupos] = await Promise.all([this.todos(orgId), this.repositorio.arquivados(orgId), this.repositorio.grupos(orgId)]);
    const fora = new Set(arquivados.map((a) => a.id));
    return todos.filter((t) => !fora.has(t.id)).map((t) => ({ ...t, grupo: grupos.get(t.id) ?? null }));
  }

  /**
   * Põe talhões num grupo (quarteirão, fazenda...) ou tira (`grupo: null`). Só organiza o Talhio: a lista e os
   * filtros do mapa. Ids que não são talhões da fazenda são ignorados.
   */
  async agrupar(orgId: string, ids: string[], grupo: string | null): Promise<{ mudados: number }> {
    const existentes = new Set((await this.listar(orgId)).map((t) => t.id));
    const validos = [...new Set(ids)].filter((id) => existentes.has(id));
    await this.repositorio.agrupar(orgId, validos, grupo);
    return { mudados: validos.length };
  }

  /**
   * O chão do talhão por onde as máquinas já passaram nos últimos 184 dias (união dos dias guardados com o caminho de
   * hoje), para o mapa pintar as passadas feitas. Nulo quando não há passada guardada: talhão sem largura de
   * implemento (da máquina ou das linhas dele) não entra na conta, e nada é estimado no lugar.
   */
  async cobertura(orgId: string, id: string): Promise<CoberturaDoTalhao | null> {
    const talhao = (await this.listar(orgId)).find((t) => t.id === id);
    if (!talhao) throw new NotFoundException({ codigo: 'TALHAO_NAO_ENCONTRADO', mensagem: 'Talhão não encontrado.' });
    if (!this.provedor.coberturaNoPeriodo) return null;
    const guardada = this.coberturas.get(`${orgId}/${id}`);
    if (guardada && guardada.ate > Date.now()) return guardada.dado;
    const dado = this.montarCobertura(orgId, talhao).catch((erro) => {
      this.coberturas.delete(`${orgId}/${id}`);
      throw erro;
    });
    aparar(this.coberturas, TALHOES_GUARDADOS);
    this.coberturas.set(`${orgId}/${id}`, { ate: Date.now() + 8_000, dado });
    return dado;
  }
  /**
   * Chão coberto por máquina, talhão e dia entre dois dias, só o que tem largura (rastro não vira hectare), com o id do
   * talhão NO TALHIO (a cobertura é guardada com o id do provedor, que no talhão com cópia na John Deere é o de lá).
   * Usado pela gestão da safra para medir a área feita de cada plano em cada talhão.
   */
  async coberturaPorDia(orgId: string, de: string, ate: string): Promise<Awaited<ReturnType<NonNullable<ProvedorMaquinas['coberturaNoPeriodo']>>>> {
    if (!this.provedor.coberturaNoPeriodo) return [];
    const [copias, dias] = await Promise.all([this.repositorio.naDeere(orgId), this.provedor.coberturaNoPeriodo(orgId, de, ate)]);
    const doTalhio = new Map([...copias].map(([talhio, deere]) => [deere, talhio]));
    return dias.filter(temArea).map((d) => ({ ...d, talhaoId: doTalhio.get(d.talhaoId) ?? d.talhaoId }));
  }

  /**
   * O app pede isto a cada 15 s com o talhão aberto, para a passada acompanhar o trator. Por isso a conta é em duas
   * partes: os dias PASSADOS (lidos do banco, só mudam quando um dia fecha) ficam 10 min guardados por talhão; HOJE
   * sai do caminho em memória a cada pedido, que é barato. Pedidos iguais em 8 s dividem a mesma resposta.
   */
  private readonly passados = new Map<string, { ate: number; dia: string; dado: Promise<Awaited<ReturnType<NonNullable<ProvedorMaquinas['coberturaNoPeriodo']>>>> }>();
  private diasPassados(orgId: string, talhaoId: string, ids: string[], hoje: string, agora: number) {
    const chave = `${orgId}/${talhaoId}`;
    const guardado = this.passados.get(chave);
    if (guardado && guardado.dia === hoje && guardado.ate > agora) return guardado.dado;
    const dado = this.provedor.coberturaNoPeriodo!(orgId, diaNaFazenda(agora - (DIAS_DA_COBERTURA - 1) * 86_400_000), diaNaFazenda(agora - 86_400_000), ids, true).catch((erro) => {
      this.passados.delete(chave);
      throw erro;
    });
    aparar(this.passados, TALHOES_GUARDADOS, agora);
    this.passados.set(chave, { ate: agora + 10 * 60_000, dia: hoje, dado });
    return dado;
  }

  private readonly coberturas = new Map<string, { ate: number; dado: Promise<CoberturaDoTalhao | null> }>();

  private async montarCobertura(orgId: string, talhao: Talhao): Promise<CoberturaDoTalhao | null> {
    const agora = Date.now();
    // A cobertura é guardada com o id do talhão NO PROVEDOR: o do Talhio (arquivo) ou o da cópia na John Deere.
    const copia = (await this.repositorio.naDeere(orgId)).get(talhao.id) ?? null;
    const ids = new Set([talhao.id, ...(copia ? [copia] : [])]);
    const hoje = diaNaFazenda(agora);
    const [passados, deHoje, maquinas, trocas] = await Promise.all([
      this.diasPassados(orgId, talhao.id, [...ids], hoje, agora),
      // Com o rastro: talhão sem largura de implemento não tem área, mas tem por onde a máquina passou, para desenhar.
      this.provedor.coberturaNoPeriodo!(orgId, hoje, hoje, [...ids], true),
      this.provedor.listarMaquinas(orgId).catch(() => []),
      this.trocasDeImplemento(orgId),
    ]);
    const dias = [...passados, ...deHoje].filter((c) => ids.has(c.talhaoId)).sort((a, b) => a.dia.localeCompare(b.dia));
    const tudo = unirCoberturas(dias);
    if (!tudo) return null;
    // Só os dias da MESMA grade (contorno atual do talhão). `medidos` têm largura conhecida: é deles que saem a
    // porcentagem e o corte das passadas; o desenho usa todos, rastro incluído.
    const naGrade = dias.filter((d) => d.celM === tudo.celM && d.colunas === tudo.colunas && d.linhas === tudo.linhas && d.lng0 === tudo.lng0 && d.lat0 === tudo.lat0);
    const vazio = Buffer.alloc(Math.ceil((tudo.colunas * tudo.linhas) / 8)).toString('base64');
    const medida = (lista: typeof naGrade) => unirCoberturas(lista.filter(temArea));
    const geral = medida(naGrade);
    const mini = miniaturaDaCobertura(tudo, LADO_DO_DESENHO);
    // Por operação, pelo implemento que a máquina tinha no dia (sem isso, pelo tipo dela).
    const categoria = new Map(maquinas.map((m) => [m.id, m.categoria]));
    const porOperacao = ORDEM_DAS_OPERACOES.flatMap((operacao) => {
      const daOperacao = naGrade.filter((d) => operacaoDaPassada(trocas, categoria.get(d.maquinaId), d.maquinaId, d.dia) === operacao);
      const todas = unirCoberturas(daOperacao);
      if (!todas) return [];
      const comArea = medida(daOperacao);
      return [{ operacao, medido: comArea !== null, cobertaPct: comArea ? Math.round(comArea.parteCoberta * 1000) / 10 : 0, desde: todas.desde, ate: todas.ate, mapa: comArea?.mapa ?? vazio, desenho: miniaturaDaCobertura(todas, LADO_DO_DESENHO).mapa }];
    });
    const anel = (talhao.contorno.coordinates[0] ?? []) as [number, number][];
    return {
      talhaoId: talhao.id,
      desde: tudo.desde,
      ate: tudo.ate,
      diasOlhados: DIAS_DA_COBERTURA,
      celM: tudo.celM,
      colunas: tudo.colunas,
      linhas: tudo.linhas,
      lng0: tudo.lng0,
      lat0: tudo.lat0,
      mPorLng: metrosPorGrauDeLngDaGrade(anel),
      mPorLat: METROS_POR_GRAU,
      medido: geral !== null,
      cobertaPct: geral ? Math.round(geral.parteCoberta * 1000) / 10 : 0,
      mapa: geral?.mapa ?? vazio,
      miniatura: { celM: mini.celM, colunas: mini.colunas, linhas: mini.linhas },
      porOperacao,
    };
  }

  /**
   * Quanto de cada talhão já foi coberto, por operação, sem os mapas: o mapa da fazenda usa para colorir os talhões.
   * A mesma conta de `cobertura`, para todos de uma vez, feita de modo a não pesar: os dias PASSADOS são lidos do banco
   * um talhão por vez e de cada um fica só a união (um mapa por operação), guardada 10 min; a cada pedido entra só o
   * caminho de hoje, que está em memória. A resposta pronta vale 30 s.
   */
  async andamento(orgId: string): Promise<AndamentoDosTalhoes> {
    if (!this.provedor.coberturaNoPeriodo) return [];
    const guardado = this.andamentos.get(orgId);
    if (guardado && guardado.ate > Date.now()) return guardado.dado;
    const dado = this.montarAndamento(orgId).catch((erro) => {
      this.andamentos.delete(orgId);
      throw erro;
    });
    this.andamentos.set(orgId, { ate: Date.now() + 30_000, dado });
    return dado;
  }
  private readonly andamentos = new Map<string, { ate: number; dado: Promise<AndamentoDosTalhoes> }>();
  /** Por fazenda: de cada talhão (id no Talhio), a união dos dias passados de cada operação, como UM dia de cobertura. */
  private readonly bases = new Map<string, { ate: number; dia: string; dado: Promise<Map<string, Map<string, DiaDeCobertura>>> }>();

  private async montarAndamento(orgId: string): Promise<AndamentoDosTalhoes> {
    const agora = Date.now();
    const hoje = diaNaFazenda(agora);
    const [talhoes, copias, maquinas, trocas] = await Promise.all([this.listar(orgId), this.repositorio.naDeere(orgId), this.provedor.listarMaquinas(orgId).catch(() => []), this.trocasDeImplemento(orgId)]);
    const categoria = new Map(maquinas.map((m) => [m.id, m.categoria]));
    const operacaoDe = (d: { maquinaId: string; dia: string }) => operacaoDaPassada(trocas, categoria.get(d.maquinaId), d.maquinaId, d.dia);
    // A cobertura é guardada com o id do talhão no provedor: o do Talhio ou o da cópia na John Deere.
    const idsDe = (talhaoId: string) => [talhaoId, ...(copias.get(talhaoId) ? [copias.get(talhaoId)!] : [])];

    let base = this.bases.get(orgId);
    if (!base || base.dia !== hoje || base.ate <= agora) {
      const dado = (async () => {
        const porTalhao = new Map<string, Map<string, DiaDeCobertura>>();
        const de = diaNaFazenda(agora - (DIAS_DA_COBERTURA - 1) * 86_400_000);
        const ontem = diaNaFazenda(agora - 86_400_000);
        // Um talhão por vez: os mapas de um talhão saem da memória antes de os do próximo entrarem.
        for (const talhao of talhoes) {
          const dias = (await this.provedor.coberturaNoPeriodo!(orgId, de, ontem, idsDe(talhao.id))).sort((a, b) => a.dia.localeCompare(b.dia));
          if (dias.length === 0) continue;
          const operacoes = new Map<string, DiaDeCobertura>();
          for (const operacao of ORDEM_DAS_OPERACOES) {
            const daOperacao = dias.filter((d) => operacaoDe(d) === operacao);
            const uniao = unirCoberturas(daOperacao);
            const modelo = daOperacao.at(-1);
            // A união vira "um dia" na grade dela, para ser somada ao caminho de hoje com a mesma função.
            if (uniao && modelo) operacoes.set(operacao, { ...modelo, celM: uniao.celM, colunas: uniao.colunas, linhas: uniao.linhas, lng0: uniao.lng0, lat0: uniao.lat0, celulas: uniao.celulas, mapa: uniao.mapa, dia: uniao.ate });
          }
          if (operacoes.size > 0) porTalhao.set(talhao.id, operacoes);
        }
        return porTalhao;
      })().catch((erro) => {
        this.bases.delete(orgId);
        throw erro;
      });
      base = { ate: agora + 10 * 60_000, dia: hoje, dado };
      this.bases.set(orgId, base);
    }

    const [passado, deHoje] = await Promise.all([base.dado, this.provedor.coberturaNoPeriodo!(orgId, hoje, hoje)]);
    return talhoes.flatMap((talhao) => {
      const ids = new Set(idsDe(talhao.id));
      const hojeDoTalhao = deHoje.filter((d) => ids.has(d.talhaoId));
      const porOperacao = ORDEM_DAS_OPERACOES.flatMap((operacao) => {
        const antes = passado.get(talhao.id)?.get(operacao);
        const uniao = unirCoberturas([...(antes ? [antes] : []), ...hojeDoTalhao.filter((d) => operacaoDe(d) === operacao)]);
        return uniao ? [{ operacao, cobertaPct: Math.round(uniao.parteCoberta * 1000) / 10, ate: uniao.ate }] : [];
      });
      return porOperacao.length > 0 ? [{ talhaoId: talhao.id, porOperacao }] : [];
    });
  }

  /** Talhões importados do provedor mais os criados no app, inclusive os arquivados no Talhio. */
  private async todos(orgId: string): Promise<Talhao[]> {
    const [externos, resumo, naDeere] = await Promise.all([
      this.provedor.listarTalhoes(orgId),
      // O andamento é um extra: se a Deere falhar nele, os talhões ainda aparecem.
      this.provedor.resumoDaFazenda(orgId).catch((): ResumoFazendaExterno => ({ nome: '', operacoesPorTalhao: {}, percentualPorTalhao: {}, operacaoAtual: null })),
      this.repositorio.naDeere(orgId),
    ]);
    // Talhão desenhado no app e criado também na John Deere volta de lá como outro talhão: fica só o do app, que é
    // o id que as linhas e os planos conhecem.
    const copias = new Set(naDeere.values());
    const talhioDaCopia = new Map([...naDeere].map(([talhaoId, deereId]) => [deereId, talhaoId]));
    const idsDeFora = new Set(externos.map((e) => e.id));
    const importados = externos
      // Talhão de ARQUIVO criado também na John Deere: quando o de lá passa a ter contorno, o provedor entrega só o
      // de lá (mesmo nome). Ele segue aparecendo com o id do Talhio, que as linhas, os planos e a escala conhecem.
      .map((externo) => {
        const idNoTalhio = talhioDaCopia.get(externo.id);
        return idNoTalhio && !idsDeFora.has(idNoTalhio) && !idNoTalhio.startsWith('t-') ? { ...externo, id: idNoTalhio, deArquivo: true } : externo;
      })
      // Só sai o que o contrato aceita: um talhão sem área ou com contorno incompleto não pode derrubar a lista no app.
      .filter((externo) => !copias.has(externo.id) && externo.areaHa > 0 && externo.contorno.length >= 4 && externo.nome.trim().length > 0)
      .map((externo) => ({ ...paraTalhao(externo, resumo.operacoesPorTalhao[externo.id] ?? null, resumo.percentualPorTalhao[externo.id] ?? 0), ...(externo.deArquivo ? { naDeere: naDeere.has(externo.id) } : {}) }));
    return [...importados, ...(await this.repositorio.listar(orgId))];
  }

  /**
   * Cria na John Deere um talhão que só existe no Talhio (desenhado no app sem cópia, ou vindo de arquivo), para a
   * linha AB e o plano terem para onde ir. É escrita na conta do cliente: o aplicativo só chama com o "sim" do
   * administrador. Se lá já existe um talhão com o mesmo nome, ele é reaproveitado (e recebe o contorno, se não tiver).
   */
  async criarNaDeere(orgId: string, id: string): Promise<Talhao> {
    const talhao = (await this.listar(orgId)).find((t) => t.id === id);
    if (!talhao) throw new NotFoundException({ codigo: 'TALHAO_NAO_ENCONTRADO', mensagem: 'Talhão não encontrado.' });
    if (talhao.naDeere) return talhao;
    if (!talhao.doApp && !talhao.deArquivo) throw new ConflictException({ codigo: 'TALHAO_JA_NA_DEERE', mensagem: 'Este talhão já veio da John Deere.' });
    if (!this.provedor.enviarTalhao) throw new ServiceUnavailableException({ codigo: 'DEERE_NAO_LIGADA', mensagem: 'Este servidor não está ligado à John Deere.' });
    const deereId = await this.provedor.enviarTalhao(orgId, { nome: talhao.nome, contorno: (talhao.contorno.coordinates[0] ?? []) as [number, number][] });
    if (talhao.doApp) await this.repositorio.ligarADeere(orgId, id, deereId);
    else await this.repositorio.ligarArquivoADeere(orgId, id, deereId);
    return { ...talhao, naDeere: true };
  }

  /** Os talhões que só existem no Talhio e podem ser criados na John Deere. */
  private async soNoTalhio(orgId: string): Promise<Talhao[]> {
    return (await this.listar(orgId)).filter((t) => (t.doApp || t.deArquivo) && !t.naDeere);
  }

  /** Quantos talhões ainda não estão na John Deere e como anda (ou como terminou) o envio em lote. */
  async situacaoNaDeere(orgId: string): Promise<EnvioDosTalhoes> {
    const envio = this.envios.get(orgId) ?? { emAndamento: false, criados: 0, recusados: 0 };
    return { faltam: (await this.soNoTalhio(orgId)).length, ...envio };
  }

  /**
   * Cria na John Deere, UM POR VEZ, todos os talhões que só existem no Talhio (os de arquivo, principalmente: a
   * fazenda importa dezenas de uma vez). Responde na hora e segue por trás; o aplicativo acompanha por
   * `situacaoNaDeere`. Um talhão recusado não para os outros. Pedir de novo com um envio rodando não começa outro.
   * É escrita em lote na conta do cliente: só o administrador chama, pelo botão ou logo depois de importar.
   */
  async criarOsQueFaltamNaDeere(orgId: string): Promise<EnvioDosTalhoes> {
    if (this.envios.get(orgId)?.emAndamento) return this.situacaoNaDeere(orgId);
    if (!this.provedor.enviarTalhao) throw new ServiceUnavailableException({ codigo: 'DEERE_NAO_LIGADA', mensagem: 'Este servidor não está ligado à John Deere.' });
    const pendentes = await this.soNoTalhio(orgId);
    const envio = { emAndamento: pendentes.length > 0, criados: 0, recusados: 0 };
    this.envios.set(orgId, envio);
    void (async () => {
      for (const talhao of pendentes) {
        try {
          await this.criarNaDeere(orgId, talhao.id);
          envio.criados++;
        } catch (erro) {
          envio.recusados++;
          this.log.warn(`envio em lote: talhão ${talhao.id} (${talhao.nome}) não foi criado na John Deere: ${erro instanceof Error ? erro.message : String(erro)}`);
        }
      }
      envio.emAndamento = false;
      if (pendentes.length > 0) this.log.log(`envio em lote da fazenda ${orgId}: ${envio.criados} talhão(ões) criado(s) na John Deere, ${envio.recusados} recusado(s)`);
    })();
    return { faltam: pendentes.length, ...envio };
  }

  async criar(orgId: string, dados: z.output<typeof NovoTalhaoSchema>): Promise<Talhao> {
    const { contorno, areaHa } = this.conferirContorno(dados.contorno);
    const fechado = contorno.coordinates[0] ?? [];
    await this.conferirNome(orgId, dados.nome, null);

    const talhao: Talhao = {
      id: `t-${randomUUID()}`,
      nome: dados.nome,
      areaHa: Math.round(areaHa * 10) / 10,
      cultura: dados.cultura,
      contorno,
      operacao: null,
      percentualFeito: null,
    };
    await this.repositorio.salvar(orgId, talhao);
    if (!dados.enviarParaDeere) return { ...talhao, envioDeere: 'nao-pedido' };
    // O talhão JÁ está salvo no Talhio. Criar na John Deere é um extra pedido por quem salvou: se ela recusa
    // (sem permissão de escrita, fora do ar, servidor de demonstração), o talhão continua valendo aqui.
    try {
      if (!this.provedor.enviarTalhao) throw new Error('este servidor não está ligado à John Deere');
      const deereId = await this.provedor.enviarTalhao(orgId, { nome: talhao.nome, contorno: fechado as [number, number][] });
      await this.repositorio.ligarADeere(orgId, talhao.id, deereId);
      return { ...talhao, envioDeere: 'enviado' };
    } catch (erro) {
      this.log.warn(`talhão ${talhao.id} salvo, mas não criado na John Deere: ${erro instanceof Error ? erro.message : String(erro)}`);
      return { ...talhao, envioDeere: 'recusado' };
    }
  }

  /** O contorno como é salvo (sempre fechado) e a área dele. Recusa o que é pequeno demais para ser talhão. */
  private conferirContorno(desenhado: Poligono): { contorno: Poligono; areaHa: number } {
    const anel = desenhado.coordinates[0] ?? [];
    const primeiro = anel[0];
    const ultimo = anel[anel.length - 1];
    // O contorno é sempre salvo fechado: o último ponto repete o primeiro.
    const fechado = primeiro && ultimo && (primeiro[0] !== ultimo[0] || primeiro[1] !== ultimo[1]) ? [...anel, primeiro] : anel;
    if (contornoSeCruza(fechado as [number, number][])) {
      throw new BadRequestException({ codigo: 'CONTORNO_CRUZADO', mensagem: 'O contorno está cruzando a si mesmo. Ajuste os cantos até a borda dar a volta sem se atravessar.' });
    }
    const contorno = { type: 'Polygon' as const, coordinates: [fechado] };
    const areaHa = areaHaDoPoligono(contorno);
    if (areaHa < AREA_MINIMA_HA) {
      throw new BadRequestException({ codigo: 'TALHAO_MUITO_PEQUENO', mensagem: 'O contorno desenhado é pequeno demais para um talhão.' });
    }
    return { contorno, areaHa };
  }

  /** Dois talhões com o mesmo nome confundem a escala, o plano e a John Deere. `menosEste` = o próprio talhão, na edição. */
  private async conferirNome(orgId: string, nome: string, menosEste: string | null): Promise<void> {
    const existentes = await this.listar(orgId);
    if (existentes.some((t) => t.id !== menosEste && t.nome.toLowerCase() === nome.toLowerCase())) {
      throw new ConflictException({ codigo: 'TALHAO_NOME_REPETIDO', mensagem: `Já existe um talhão chamado "${nome}".` });
    }
  }

  /** Só o talhão desenhado no app muda pelo app. O que veio da John Deere ou de arquivo é mudado na origem. */
  private async doApp(orgId: string, id: string) {
    const gravado = await this.repositorio.buscar(orgId, id);
    if (gravado) return gravado;
    const externo = (await this.provedor.listarTalhoes(orgId).catch(() => [])).some((t) => t.id === id);
    if (externo) {
      throw new ConflictException({ codigo: 'TALHAO_DE_FORA', mensagem: 'Este talhão veio da John Deere ou de um arquivo importado. Ele é alterado lá, não pelo aplicativo.' });
    }
    throw new NotFoundException({ codigo: 'TALHAO_NAO_ENCONTRADO', mensagem: 'Talhão não encontrado.' });
  }

  /**
   * Muda nome, cultura ou contorno de um talhão desenhado no app (o id não muda: linhas, planos e escala continuam
   * apontando para ele). Com `enviarParaDeere`, o talhão como ficou vai para o Operations Center: se já tem cópia lá,
   * ela recebe o nome e o contorno novos; se não tem, é criada. A John Deere recusar NÃO desfaz a edição.
   * Talhão IMPORTADO de arquivo também muda por aqui (`editarDeArquivo`); o que veio da própria John Deere, não.
   */
  async editar(orgId: string, id: string, dados: z.output<typeof EditarTalhaoSchema>): Promise<Talhao> {
    if (!(await this.repositorio.buscar(orgId, id))) {
      const importado = (await this.todos(orgId)).find((t) => t.id === id && t.deArquivo);
      if (importado) return this.editarDeArquivo(orgId, importado, dados);
    }
    const { talhao: atual, deereId } = await this.doApp(orgId, id);
    const novo: Talhao = { ...atual };
    if (dados.nome !== undefined && dados.nome.toLowerCase() !== atual.nome.toLowerCase()) await this.conferirNome(orgId, dados.nome, id);
    if (dados.nome !== undefined) novo.nome = dados.nome;
    if (dados.cultura !== undefined) novo.cultura = dados.cultura;
    if (dados.contorno) {
      const { contorno, areaHa } = this.conferirContorno(dados.contorno);
      novo.contorno = contorno;
      novo.areaHa = Math.round(areaHa * 10) / 10;
    }
    await this.repositorio.atualizar(orgId, novo);
    if (!dados.enviarParaDeere) return { ...novo, envioDeere: 'nao-pedido' };
    const anel = (novo.contorno.coordinates[0] ?? []) as [number, number][];
    try {
      if (deereId) {
        if (!this.provedor.atualizarTalhao) throw new Error('este servidor não está ligado à John Deere');
        await this.provedor.atualizarTalhao(orgId, deereId, { nome: novo.nome, contorno: anel });
      } else {
        if (!this.provedor.enviarTalhao) throw new Error('este servidor não está ligado à John Deere');
        await this.repositorio.ligarADeere(orgId, id, await this.provedor.enviarTalhao(orgId, { nome: novo.nome, contorno: anel }));
      }
      return { ...novo, naDeere: true, envioDeere: 'enviado' };
    } catch (erro) {
      this.log.warn(`talhão ${id} alterado, mas a John Deere não aceitou a mudança: ${erro instanceof Error ? erro.message : String(erro)}`);
      return { ...novo, envioDeere: 'recusado' };
    }
  }

  /**
   * Editar um talhão que veio de ARQUIVO (KML, DXF, Shapefile, pasta do monitor; pedido do Alisson em 03/12: a granja
   * desenha fora, importa e precisa acertar um canto aqui). A mudança é gravada na fazenda importada, no lugar do
   * talhão antigo e com o MESMO id (linhas, planos, escala e grupo continuam valendo); a área passa a ser a do contorno
   * novo, pela conta do aplicativo. Importar o mesmo arquivo de novo traz o contorno do arquivo de volta (mesmo nome).
   * Na John Deere: só é mexida a cópia que o Talhio criou lá, e só com `enviarParaDeere`; talhão importado sem cópia
   * continua só no Talhio (não é criado lá por ter sido editado). A John Deere recusar NÃO desfaz a edição.
   */
  private async editarDeArquivo(orgId: string, atual: Talhao, dados: z.output<typeof EditarTalhaoSchema>): Promise<Talhao> {
    const fazenda = await this.importadas?.buscar(orgId);
    const guardado = fazenda?.talhoes.find((t) => t.id === atual.id);
    if (!fazenda || !guardado || !this.importadas) {
      // Só existe a cópia de lá (o arquivo foi substituído por outra importação): não há o que regravar aqui.
      throw new ConflictException({ codigo: 'TALHAO_DE_FORA', mensagem: 'Este talhão não está mais na fazenda importada. Importe o arquivo de novo para poder mudar o contorno.' });
    }
    const novo: Talhao = { ...atual };
    if (dados.nome !== undefined && dados.nome.toLowerCase() !== atual.nome.toLowerCase()) await this.conferirNome(orgId, dados.nome, atual.id);
    if (dados.nome !== undefined) novo.nome = dados.nome;
    if (dados.cultura !== undefined) novo.cultura = dados.cultura;
    if (dados.contorno) {
      const { contorno, areaHa } = this.conferirContorno(dados.contorno);
      novo.contorno = contorno;
      novo.areaHa = Math.round(areaHa * 10) / 10;
    }
    const anel = (novo.contorno.coordinates[0] ?? []) as [number, number][];
    const mudada = { ...fazenda, talhoes: fazenda.talhoes.map((t) => (t.id === atual.id ? { ...t, nome: novo.nome, cultura: novo.cultura, areaHa: novo.areaHa, contorno: anel } : t)) };
    // O provedor recebe a fazenda como ficou (o mapa e as contas dos dias guardados são refeitos por ele).
    await this.provedor.importarFazenda(orgId, mudada);
    await this.importadas.salvar(orgId, mudada);
    const copia = (await this.repositorio.naDeere(orgId)).get(atual.id) ?? null;
    if (!dados.enviarParaDeere || !copia) return { ...novo, envioDeere: 'nao-pedido' };
    try {
      if (!this.provedor.atualizarTalhao) throw new Error('este servidor não está ligado à John Deere');
      await this.provedor.atualizarTalhao(orgId, copia, { nome: novo.nome, contorno: anel });
      return { ...novo, naDeere: true, envioDeere: 'enviado' };
    } catch (erro) {
      this.log.warn(`talhão de arquivo ${atual.id} alterado, mas a John Deere não aceitou a mudança na cópia ${copia}: ${erro instanceof Error ? erro.message : String(erro)}`);
      return { ...novo, envioDeere: 'recusado' };
    }
  }

  /**
   * Apaga um talhão desenhado no app, com as linhas AB dele. Planos e escalas antigos que o citam continuam
   * gravados e passam a mostrar o talhão como ausente. A cópia na John Deere só é mexida se `naDeere` for pedido, e
   * só a que o Talhio mesmo criou lá: é APAGADA (`provedor.apagarTalhao`, que hoje apaga; não arquiva mais). Se a
   * John Deere recusa, a resposta é `recusado` e a cópia continua lá. `arquivado` na resposta quer dizer "saiu de
   * lá": o valor ficou porque as versões antigas do app só conhecem esse.
   */
  async apagar(orgId: string, id: string, naDeere: boolean): Promise<TalhaoApagado> {
    const resultado = await this.apagarDeVez(orgId, id, naDeere);
    // Saiu de vez: não fica mais na tela de arquivados.
    await this.repositorio.desarquivar(orgId, id);
    return resultado;
  }

  /**
   * Apaga vários talhões, um depois do outro (a John Deere recebe uma exclusão por vez), e devolve o que aconteceu com
   * cada um. O que falha não interrompe os demais: a tela mostra quais ficaram.
   */
  async apagarVarios(orgId: string, ids: string[], naDeere: boolean): Promise<{ resultados: ({ id: string; apagado: true; naDeere: TalhaoApagado['naDeere'] } | { id: string; apagado: false; codigo: string; mensagem: string })[] }> {
    const resultados: Awaited<ReturnType<TalhoesService['apagarVarios']>>['resultados'] = [];
    for (const id of [...new Set(ids)]) {
      try {
        resultados.push({ id, apagado: true, naDeere: (await this.apagar(orgId, id, naDeere)).naDeere });
      } catch (erro) {
        const corpo = (erro as { getResponse?: () => unknown }).getResponse?.() as { codigo?: string; mensagem?: string } | undefined;
        resultados.push({ id, apagado: false, codigo: corpo?.codigo ?? 'ERRO', mensagem: corpo?.mensagem ?? 'Não foi possível apagar este talhão.' });
      }
    }
    return { resultados };
  }

  private async apagarDeVez(orgId: string, id: string, naDeere: boolean): Promise<TalhaoApagado> {
    if (!(await this.repositorio.buscar(orgId, id))) return this.apagarDeFora(orgId, id, naDeere);
    const { deereId } = await this.doApp(orgId, id);
    await this.repositorio.apagar(orgId, id);
    if (!deereId) return { naDeere: 'nao-tinha' };
    if (!naDeere) return { naDeere: 'mantido' };
    try {
      if (!this.provedor.apagarTalhao) throw new Error('este servidor não está ligado à John Deere');
      await this.provedor.apagarTalhao(orgId, deereId);
      return { naDeere: 'arquivado' };
    } catch (erro) {
      this.log.warn(`talhão ${id} apagado, mas a cópia ${deereId} não foi apagada na John Deere: ${erro instanceof Error ? erro.message : String(erro)}`);
      return { naDeere: 'recusado' };
    }
  }

  /**
   * Apagar um talhão que NÃO foi desenhado no app (decisão do Alisson em 23/11: "o que já existe também pode ser
   * deletado"). Dois casos:
   * - veio de ARQUIVO: sai da fazenda importada (com as linhas dele) e, se o Talhio o criou na John Deere, a cópia de
   *   lá é apagada junto;
   * - veio da própria JOHN DEERE: é apagado da conta da fazenda. Só com `naDeere` (sem isso ele voltaria na próxima
   *   leitura), e a lista é conferida depois: se o talhão continua lá, o pedido falha em vez de dizer que apagou.
   * É a escrita mais séria do aplicativo: apaga, sem volta, um talhão que a fazenda já tinha. Só o administrador
   * chama, depois de confirmar na tela.
   */
  private async apagarDeFora(orgId: string, id: string, naDeere: boolean): Promise<TalhaoApagado> {
    const naoApagou = () => new BadGatewayException({ codigo: 'TALHAO_NAO_APAGADO', mensagem: 'A John Deere não apagou este talhão. Ele continua na conta da fazenda.' });
    const talhao = (await this.todos(orgId)).find((t) => t.id === id);
    if (!talhao) {
      // Talhão da John Deere arquivado: ela não o devolve mais na lista, mas ele continua lá e pode ser apagado.
      const arquivado = (await this.repositorio.arquivados(orgId)).find((a) => a.id === id && a.origem === 'deere');
      if (!arquivado) throw new NotFoundException({ codigo: 'TALHAO_NAO_ENCONTRADO', mensagem: 'Talhão não encontrado.' });
      if (!naDeere) throw new ConflictException({ codigo: 'TALHAO_DE_FORA', mensagem: 'Este talhão está na conta John Deere da fazenda. Para apagar, confirme que ele sai de lá também.' });
      try {
        if (!this.provedor.apagarTalhao) throw new Error('este servidor não está ligado à John Deere');
        await this.provedor.apagarTalhao(orgId, id);
      } catch (erro) {
        this.log.warn(`talhão arquivado ${id} da conta John Deere não foi apagado: ${erro instanceof Error ? erro.message : String(erro)}`);
        throw naoApagou();
      }
      this.log.log(`talhão ${id} (${arquivado.nome}), arquivado, foi apagado da conta John Deere da fazenda ${orgId} a pedido do administrador`);
      return { naDeere: 'arquivado' };
    }

    if (talhao.deArquivo) {
      const copia = (await this.repositorio.naDeere(orgId)).get(id) ?? null;
      const fazenda = await this.importadas?.buscar(orgId);
      if (fazenda && this.importadas) {
        const semEle = { ...fazenda, talhoes: fazenda.talhoes.filter((t) => t.id !== id), linhas: fazenda.linhas.filter((l) => l.talhaoId !== id) };
        await this.provedor.importarFazenda(orgId, semEle);
        await this.importadas.salvar(orgId, semEle);
      }
      await this.repositorio.apagarDeArquivo(orgId, id);
      if (!copia) return { naDeere: 'nao-tinha' };
      if (!naDeere) return { naDeere: 'mantido' };
      try {
        if (!this.provedor.apagarTalhao) throw new Error('este servidor não está ligado à John Deere');
        await this.provedor.apagarTalhao(orgId, copia);
        return { naDeere: 'arquivado' };
      } catch (erro) {
        this.log.warn(`talhão de arquivo ${id} apagado, mas a cópia ${copia} não foi apagada na John Deere: ${erro instanceof Error ? erro.message : String(erro)}`);
        return { naDeere: 'recusado' };
      }
    }

    if (!naDeere) throw new ConflictException({ codigo: 'TALHAO_DE_FORA', mensagem: 'Este talhão está na conta John Deere da fazenda. Para apagar, confirme que ele sai de lá também.' });
    if (!this.provedor.apagarTalhao) throw new ServiceUnavailableException({ codigo: 'DEERE_NAO_LIGADA', mensagem: 'Este servidor não está ligado à John Deere.' });
    try {
      await this.provedor.apagarTalhao(orgId, id);
    } catch (erro) {
      this.log.warn(`talhão ${id} da conta John Deere não foi apagado: ${erro instanceof Error ? erro.message : String(erro)}`);
      throw naoApagou();
    }
    // Confere em vez de confiar: talhão de outra organização da conta, ou que a John Deere não apagou, continua na lista.
    if ((await this.provedor.listarTalhoes(orgId)).some((t) => t.id === id)) throw naoApagou();
    await this.repositorio.apagarDeArquivo(orgId, id);
    this.log.log(`talhão ${id} (${talhao.nome}) da conta John Deere da fazenda ${orgId} foi apagado a pedido do administrador`);
    return { naDeere: 'arquivado' };
  }

  /**
   * Arquiva um talhão de qualquer origem (decisão do Alisson em 23/11: no mapa só se ARQUIVA; apagar de vez é pela
   * tela de arquivados). Ele some do mapa, das listas e do envio em lote, e fica anotado em `talhoes_arquivados`. Se
   * existe na John Deere (a cópia que o Talhio criou, ou ele mesmo), é arquivado lá também; recusa de lá não desfaz:
   * no Talhio ele continua arquivado. Linhas AB, planos e escalas não são mexidos.
   */
  async arquivar(orgId: string, id: string): Promise<ArquivamentoDoTalhao> {
    const talhao = (await this.todos(orgId)).find((t) => t.id === id);
    if (!talhao) throw new NotFoundException({ codigo: 'TALHAO_NAO_ENCONTRADO', mensagem: 'Talhão não encontrado.' });
    const origem = talhao.doApp ? ('app' as const) : talhao.deArquivo ? ('arquivo' as const) : ('deere' as const);
    const deereId = origem === 'deere' ? id : ((await this.repositorio.naDeere(orgId)).get(id) ?? null);
    await this.repositorio.arquivar(orgId, { id, nome: talhao.nome, areaHa: talhao.areaHa, origem, deereId });
    return { naDeere: await this.arquivarNaDeere(orgId, deereId, true) };
  }

  /** Os talhões arquivados da fazenda, do mais recente ao mais antigo. */
  async arquivados(orgId: string): Promise<TalhaoArquivado[]> {
    return (await this.repositorio.arquivados(orgId)).map((a) => ({ id: a.id, nome: a.nome, areaHa: a.areaHa, origem: a.origem, naDeere: a.deereId !== null, arquivadoEm: a.arquivadoEm.toISOString() }));
  }

  /**
   * Traz um talhão arquivado de volta. O que veio da John Deere só volta se ela desarquivar (ele vem da lista dela):
   * se ela recusa, o pedido falha e o talhão continua arquivado. Os outros voltam no Talhio de qualquer jeito.
   */
  async restaurar(orgId: string, id: string): Promise<ArquivamentoDoTalhao> {
    const arquivado = (await this.repositorio.arquivados(orgId)).find((a) => a.id === id);
    if (!arquivado) throw new NotFoundException({ codigo: 'TALHAO_NAO_ENCONTRADO', mensagem: 'Esse talhão não está arquivado.' });
    const naDeere = await this.arquivarNaDeere(orgId, arquivado.deereId, false);
    if (arquivado.origem === 'deere' && naDeere !== 'feito') {
      throw new BadGatewayException({ codigo: 'TALHAO_NAO_RESTAURADO', mensagem: 'A John Deere não desarquivou este talhão. Tente de novo ou desarquive no Operations Center.' });
    }
    await this.repositorio.desarquivar(orgId, id);
    return { naDeere };
  }

  private async arquivarNaDeere(orgId: string, deereId: string | null, arquivado: boolean): Promise<ArquivamentoDoTalhao['naDeere']> {
    if (!deereId) return 'nao-tinha';
    try {
      if (!this.provedor.arquivarTalhao) throw new Error('este servidor não está ligado à John Deere');
      await this.provedor.arquivarTalhao(orgId, deereId, arquivado);
      return 'feito';
    } catch (erro) {
      this.log.warn(`talhão ${deereId} não foi ${arquivado ? 'arquivado' : 'desarquivado'} na John Deere: ${erro instanceof Error ? erro.message : String(erro)}`);
      return 'recusado';
    }
  }

  /**
   * Para onde mandar na John Deere o que é de um talhão (a linha AB): o id dele LÁ. Talhão desenhado no app sem cópia
   * na Deere devolve nulo (não há para onde mandar); talhão que veio da própria Deere usa o id que já tem.
   */
  /** Id na John Deere de cada talhão do Talhio que tem cópia lá (desenhado no app ou de arquivo): talhão do Talhio -> id lá. */
  copiasNaDeere(orgId: string): Promise<Map<string, string>> {
    return this.repositorio.naDeere(orgId);
  }

  async idNaDeere(orgId: string, talhaoId: string): Promise<string | null> {
    const copia = (await this.repositorio.naDeere(orgId)).get(talhaoId);
    if (copia) return copia;
    if ((await this.repositorio.ids(orgId)).has(talhaoId)) return null;
    // Talhão de arquivo sem cópia também não tem para onde mandar.
    return (await this.provedor.listarTalhoes(orgId).catch(() => [])).some((t) => t.id === talhaoId && t.deArquivo) ? null : talhaoId;
  }
}
