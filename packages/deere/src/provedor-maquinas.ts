import type { FazendaImportada } from './gen4';
import type {
  AtividadeDiariaExterna,
  AtividadeExterna,
  LinhaExterna,
  MaquinaExterna,
  MedicoesExternas,
  PlanoExterno,
  PosicaoExterna,
  UsoDoDiaExterno,
  ResultadoSincronizacao,
  ResumoFazendaExterno,
  TalhaoExterno, PlanoEnviado, SituacaoDoPlano, CulturaExterna, InsumosExternos, ImplementoExterno, NovoImplementoExterno } from './tipos';

/**
 * Porta única para qualquer fonte de dados de máquinas.
 * Implementações: FakeProvedor (dados falsos) e DeereProvedor (API real).
 * Outras marcas entram como novas implementações desta mesma interface.
 */
export interface ProvedorMaquinas {
  listarMaquinas(orgId: string): Promise<MaquinaExterna[]>;
  ultimaPosicao(orgId: string, maquinaId: string): Promise<PosicaoExterna | null>;
  listarTalhoes(orgId: string): Promise<TalhaoExterno[]>;
  medicoes(orgId: string, maquinaId: string): Promise<MedicoesExternas>;
  /** Caminho feito hoje pela máquina, em trechos de [lng, lat]. Devolve o que já tem e completa por trás. */
  /** Horas trabalhando, ocioso e em transporte hoje, e litros gastos. Nulo se a fonte não informa. */
  usoDeHoje?(orgId: string, maquinaId: string): Promise<UsoDoDiaExterno | null>;
  /** Consumo de combustível e horas de motor por dia (Machine Measurements), de `desde` a `ate` (AAAA-MM-DD). Até 30 dias por chamada. */
  /** Todas as medições do Analisador da Máquina no período (de a ate, AAAA-MM-DD, até 30 dias). */
  analiseDaMaquina?(orgId: string, maquinaId: string, de: string, ate: string): Promise<import('./medicoes-analise').AnaliseDaMaquina>;
  /** Alertas (falhas, cerca eletrônica, manutenção) que a máquina registrou no período, do mais antigo para o mais novo. */
  alertasDaMaquina?(orgId: string, maquinaId: string, desde: Date, ate?: Date): Promise<import('./alertas').AlertaDaMaquina[]>;
  consumoDiario?(orgId: string, maquinaId: string, desde: string, ate: string): Promise<import('./medicoes').ConsumoDoDia[]>;
  /** Área e horas por máquina e dia, de `de` a `ate` (AAAA-MM-DD), pelas operações de campo. Espera a John Deere. */
  areaDasOperacoes?(orgId: string, de: string, ate: string): Promise<import('./deere-provedor').AreaDoDia[]>;
  /** Manejos (plantio, aplicação, colheita, preparo) das operações de campo desde `desde`, com produto, dose real e produtividade. */
  manejosDasOperacoes?(orgId: string, desde: string, jaLidos: Map<string, string | null>): Promise<{ manejos: import('./manejos').ManejoDaOperacao[]; existentes: string[]; medicoesLidas: number; falhas: number; faltam: number }>;
  rastroDeHoje?(orgId: string, maquinaId: string): Promise<[number, number][][]>;
  /** Pontos do caminho de hoje, em ordem de hora (o que `rastroDeHoje` já guardou). Não consulta o fornecedor. */
  caminhoDeHoje?(orgId: string, maquinaId: string): { t: number; lng: number; lat: number; kmh: number }[];
  /** Paradas de hoje ao longo do caminho (2 min ou mais). Lê do que `rastroDeHoje` já guardou. */
  paradasDeHoje?(orgId: string, maquinaId: string): Promise<{ lng: number; lat: number; inicio: string; minutos: number }[]>;
  atividadeDoDia(orgId: string, maquinaId: string): Promise<AtividadeExterna>;
  /** Totais da máquina no dia informado (AAAA-MM-DD, no fuso da fazenda). */
  atividadeNoDia(orgId: string, maquinaId: string, dia: string): Promise<AtividadeDiariaExterna>;
  /**
   * O dia de uma máquina separado por turno (manhã, tarde, noite): horas em cada estado e hectares, pelo caminho.
   * Nulo = não há essa separação guardada para o dia (não é zero). Lista vazia = a máquina não andou no dia.
   */
  /** Chão coberto por talhão, máquina e dia, entre dois dias (ver `coberturaDoCaminho`). */
  coberturaNoPeriodo?(orgId: string, de: string, ate: string, talhaoIds?: string[], comRastro?: boolean): Promise<(import('./cobertura').CoberturaDoTalhao & { maquinaId: string; dia: string })[]>;
  /** Por onde a máquina andou entre dois dias (ver `simplificarCaminho`): um item por dia que tem caminho. */
  caminhoNoPeriodo?(orgId: string, maquinaId: string, de: string, ate: string): Promise<{ dia: string; trechos: number[][] }[]>;
  /** Tempo da máquina em cada talhão no dia (andando e parada), ou nulo se o dia ainda não foi fechado. */
  tempoPorTalhaoNoDia?(orgId: string, maquinaId: string, dia: string): Promise<{ talhaoId: string | null; nome: string; andandoH: number; paradoH: number }[] | null>;
  usoPorTurnoNoDia?(orgId: string, maquinaId: string, dia: string): Promise<{ turno: 'manha' | 'tarde' | 'noite'; trabalhandoH: number; ociosoH: number; transporteH: number; areaHa: number }[] | null>;
  resumoDaFazenda(orgId: string): Promise<ResumoFazendaExterno>;
  /** Só o nome da fazenda, sem o andamento por talhão (barato; o relatório usa este). */
  nomeDaFazenda?(orgId: string): Promise<string>;
  listarLinhas(orgId: string): Promise<LinhaExterna[]>;
  enviarLinha(orgId: string, linha: LinhaExterna, chaveIdempotencia: string): Promise<void>;
  /**
   * Cria UM talhão (com o contorno) na conta do fabricante e devolve o id dele lá. Talhão com o mesmo nome que já
   * exista é reaproveitado, sem contorno novo. ESCREVE na conta do cliente: só a pedido explícito de quem salva.
   */
  enviarTalhao?(orgId: string, talhao: { nome: string; contorno: [number, number][] }): Promise<string>;
  /**
   * Leva para um talhão que o Talhio criou na conta (`deereId`) o nome e o contorno como ficaram depois de editado:
   * o contorno novo passa a ser o ativo. ESCREVE na conta do cliente: só a pedido explícito de quem salva.
   */
  atualizarTalhao?(orgId: string, deereId: string, talhao: { nome: string; contorno: [number, number][] }): Promise<void>;
  /**
   * APAGA de vez um talhão da conta (o que o Talhio criou lá, ou um talhão da conta que o administrador mandou
   * apagar pela tela de arquivados). Não tem volta. ESCREVE na conta do cliente: só a pedido explícito.
   */
  apagarTalhao?(orgId: string, deereId: string): Promise<void>;
  /**
   * Arquiva (ou, com `arquivado: false`, desarquiva) um talhão na conta. Arquivado some do mapa e das listas e pode
   * voltar. ESCREVE na conta do cliente: só a pedido explícito.
   */
  arquivarTalhao?(orgId: string, deereId: string, arquivado?: boolean): Promise<void>;
  /**
   * Recebe talhões e linhas lidos de arquivo (ver `lerArquivosGen4`).
   * No provedor real: cria talhões, contornos e linhas de guia no Operations Center.
   */
  importarFazenda(orgId: string, fazenda: FazendaImportada, opcoes?: { aoSubir?: boolean }): Promise<void>;
  /** Traz para o banco do Talhio o que demora para chegar (exports da Deere). Só o provedor real tem. */
  sincronizar?(orgId: string): Promise<ResultadoSincronizacao>;
  /** Lê, aos poucos, o caminho dos dias passados e guarda o fechamento de cada dia. Só o provedor real tem. */
  recuperarPassado?(orgId: string, limite?: number, diasAtras?: number): Promise<{ fechados: number; faltam: number }>;
  /** Refaz, com o caminho guardado e sem a fonte, o que depende dos talhões nos dias passados. Devolve quantos dias de máquina refez. */
  refazerPeloCaminho?(orgId: string): Promise<number>;
  /** A largura do implemento de uma máquina mudou: refaz os hectares calculados pelo caminho. */
  larguraMudou?(orgId: string): Promise<void>;
  /** Deixa em memória o que as telas pedem ao abrir, para o primeiro acesso não esperar o fornecedor. */
  aquecer?(orgId: string): Promise<void>;
  /** Joga fora o que estava guardado da fazenda (ex.: trocou de organização). */
  esquecer?(orgId: string): void;
  /** O mapa mudou no fornecedor (talhão, contorno, linha): relê o mapa SEM perder o caminho do dia das máquinas. */
  mapaMudou?(orgId: string, opcoes?: { semEsperar?: boolean }): void;
  /** Ao subir: devolve à memória o último estado conhecido da fazenda, para o primeiro pedido não esperar o fornecedor. Devolve quantos itens. */
  restaurar?(orgId: string): Promise<number>;
  /** Tira da memória o que ficou velho (ver `DeereProvedor.faxina`). Devolve quantos itens saíram. */
  faxina?(agora?: number, forcar?: boolean): number;
  /** O fornecedor avisou de operação de campo nova ou alterada: as operações guardadas da fazenda são relidas. */
  operacoesMudaram?(orgId: string, talhaoIds?: string[]): void;
  /** Alguém está com o app aberto nesta fazenda (e, se souber, quais máquinas estão na tela): elas são lidas no ritmo ao vivo. */
  alguemOlhando?(orgId: string, visiveis?: string[] | null): void;
  /**
   * Cria o plano no fornecedor (John Deere: Work Planner, de onde ele segue ao monitor). `chaveIdempotencia` é um GUID:
   * repetir a mesma chave não cria um segundo plano. `plano.talhaoId` é o id do talhão NO FORNECEDOR.
   */
  enviarPlano(orgId: string, plano: PlanoExterno, chaveIdempotencia: string): Promise<PlanoEnviado>;
  /** Apaga no fornecedor um plano que o Talhio criou lá. Plano que já não existe lá não é erro. */
  apagarPlano?(orgId: string, talhaoId: string, planoId: string): Promise<void>;
  /** Em que pé está um plano já enviado. Nulo = o fornecedor não o encontrou mais (apagado lá). */
  situacaoDoPlano?(orgId: string, talhaoId: string, planoId: string): Promise<SituacaoDoPlano | null>;
  /** As culturas que um plano pode levar, do cadastro do fornecedor. Nulo = sem acesso ao cadastro. */
  culturas?(orgId: string): Promise<CulturaExterna[] | null>;
  /** Variedades e produtos do cadastro do fornecedor em uso na fazenda. Lista que não abre vem vazia. Só leitura. */
  insumos?(orgId: string): Promise<InsumosExternos>;
  /** Implementos do cadastro de equipamentos do fornecedor (sem os arquivados). Só leitura. */
  implementosExternos?(orgId: string): Promise<ImplementoExterno[]>;
  /** Cria o implemento no cadastro de equipamentos do fornecedor. Devolve o id de lá, ou nulo se não foi possível criar. */
  criarImplemento?(orgId: string, dados: NovoImplementoExterno): Promise<string | null>;
}
