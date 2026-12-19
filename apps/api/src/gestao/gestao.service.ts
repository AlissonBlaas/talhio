import { BadRequestException, ConflictException, Inject, Injectable, NotFoundException, Optional } from '@nestjs/common';
import { somarCoberturas, type ProvedorMaquinas } from '@talhio/deere';
import {
  CONVERSAO_DA_DOSE,
  emFalta,
  NOME_DO_MANEJO,
  type AreaFeitaNoTalhao,
  type CadernoDoTalhao,
  type CustoDoTalhao,
  type EditarCompra,
  type EditarInsumo,
  type Estagio,
  type GrupoDeInsumo,
  type InsumoDoEstoque,
  type InsumoUsado,
  type Manejo,
  type Movimento,
  type NovaEntrada,
  type NovoManejo,
  type ResumoDaSafra,
  type Talhao,
  type TalhaoDaSafra,
} from '@talhio/shared';
import { AjustesRepository } from '../ajustes/ajustes.repository.js';
import { ConsumoDeereRepository } from '../integracoes/deere/consumo-deere.repository.js';
import { ManejosDaDeereRepository, type ManejoDaDeereGuardado } from '../integracoes/deere/manejos-da-deere.repository.js';
import { PROVEDOR_MAQUINAS } from '../integracoes/deere/deere.tokens.js';
import { PlanosRepository, type PlanoGravado } from '../planos/planos.repository.js';
import { TalhoesService } from '../talhoes/talhoes.service.js';
import { textoDosInsumosParaWhatsapp } from './texto-insumos.js';
import { GestaoRepository, nomeDeBusca, type CamposDoManejo, type GrupoDoEstoque, type InsumoGuardado, type ManejoGuardado } from './gestao.repository.js';

const DIA_MS = 86_400_000;
/** Dia no fuso da fazenda (America/Sao_Paulo, sem horário de verão). */
export const diaNaFazenda = (ms: number) => new Date(ms - 3 * 3_600_000).toISOString().slice(0, 10);
const diasEntre = (de: string, ate: string) => Math.round((Date.parse(`${ate}T12:00:00Z`) - Date.parse(`${de}T12:00:00Z`)) / DIA_MS);
const somarDias = (dia: string, n: number) => new Date(Date.parse(`${dia}T12:00:00Z`) + n * DIA_MS).toISOString().slice(0, 10);
const umaCasa = (n: number) => Math.round(n * 10) / 10;

/** Unidade do estoque de um insumo criado sozinho a partir do plano (a pessoa troca na primeira compra). */
export const UNIDADE_PADRAO: Record<GrupoDoEstoque, string> = { semente: 'sc', fertilizante: 'kg', defensivo: 'L', outro: 'un' };
const GRUPOS: GrupoDeInsumo[] = ['semente', 'fertilizante', 'defensivo', 'combustivel', 'outro'];
/** A cobertura das máquinas é lida no máximo até aqui para trás (a mesma janela do mapa). */
const DIAS_DA_COBERTURA = 184;
/** Talhão com esta parte coberta pelas máquinas do plano conta como feito (bordadura, cabeceira). */
const PARTE_QUE_FECHA = 0.95;

/** Safra de 1º de julho a 30 de junho: "2026/27". */
export function safraDe(hoje: string): { nome: string; inicio: string; fim: string } {
  const ano = Number(hoje.slice(0, 4));
  const comeco = Number(hoje.slice(5, 7)) >= 7 ? ano : ano - 1;
  return { nome: `${comeco}/${String(comeco + 1).slice(2)}`, inicio: `${comeco}-07-01`, fim: `${comeco + 1}-06-30` };
}

/**
 * Em que unidade está a dose: `sementes` (por hectare), `kg` (adubo do plano), `L` (defensivo do plano) ou nulo = já
 * na unidade do estoque (lançado à mão).
 */
type BaseDaDose = 'sementes' | 'kg' | 'L' | null;
/** Insumo de um manejo, por hectare, na unidade `base`. */
type Dose = { insumo: InsumoGuardado | null; nome: string; grupo: GrupoDoEstoque; dose: number | null; base: BaseDaDose; totalReal?: number | null };

/** Em que unidade o PLANO dá a dose de um insumo deste grupo (semente é em sementes; outro depende da operação). */
const BASE_DO_GRUPO: Record<GrupoDoEstoque, 'kg' | 'L' | null> = { semente: null, fertilizante: 'kg', defensivo: 'L', outro: null };

/** Quanto da dose (na `base`) cabe em uma unidade do estoque. Nulo = não converte (falta a informação). */
function fatorDaDose(insumo: InsumoGuardado | null, base: BaseDaDose): number | null {
  if (!insumo) return null;
  if (base === null) return 1;
  if (base === 'sementes') return insumo.sementesPorUnidade ?? null;
  return CONVERSAO_DA_DOSE[base]?.[insumo.unidade.trim().toLowerCase()] ?? insumo.dosePorUnidade ?? null;
}
const duasCasas = (n: number) => Math.round(n * 100) / 100;
/** O manejo pronto para a tela + o que o estoque precisa saber dele. */
type Montado = { manejo: Manejo; doses: Dose[]; areaDoPlano: number | null; areaQueConta: number | null; cultura: string | null };
type Cobertura = Awaited<ReturnType<TalhoesService['coberturaPorDia']>>;

/** Total na unidade do estoque. Dose que não converte (semente sem "sementes por unidade", adubo em sacos sem o peso do saco): nulo (aparece, mas não baixa). */
function totalNoEstoque(d: Dose, area: number | null): number | null {
  const fator = fatorDaDose(d.insumo, d.base);
  // O total que o monitor mediu (John Deere) vale mais que dose x área.
  if (d.totalReal !== undefined && d.totalReal !== null) return fator ? duasCasas(d.totalReal / fator) : null;
  if (area === null || d.dose === null) return null;
  return fator ? duasCasas((d.dose * area) / fator) : null;
}

/**
 * Gestão da safra: caderno de campo por talhão, estoque de insumos e custo de produção. Tudo é montado na hora a partir
 * de três fontes: os PLANOS da safra (o que foi planejado, com dose), a COBERTURA das máquinas em cada talhão (quanto
 * do plano já foi feito, a mesma do mapa) e o que foi LANÇADO à mão (manejos e compras). O consumo de um plano ainda
 * não confirmado é ESTIMADO: dose do plano x área coberta. Lançar com `planoId` confirma o plano naquele talhão.
 */
@Injectable()
export class GestaoService {
  constructor(
    @Inject(GestaoRepository) private readonly repositorio: GestaoRepository,
    @Inject(PlanosRepository) private readonly planos: PlanosRepository,
    @Inject(TalhoesService) private readonly talhoes: TalhoesService,
    @Inject(PROVEDOR_MAQUINAS) private readonly provedor: ProvedorMaquinas,
    @Optional() @Inject(AjustesRepository) private readonly ajustes?: AjustesRepository,
    @Optional() @Inject(ConsumoDeereRepository) private readonly consumo?: ConsumoDeereRepository,
    @Optional() @Inject(ManejosDaDeereRepository) private readonly daDeere?: ManejosDaDeereRepository,
  ) {}

  /** Resumo, caderno e estoque saem da mesma montagem: pedidos juntos (as três telas) dividem uma só por 5 s. */
  private readonly montagens = new Map<string, { ate: number; dado: Promise<Awaited<ReturnType<GestaoService['montarTudo']>>> }>();
  /** Cobertura da fazenda (a parte pesada), 2 min por fazenda. */
  private readonly coberturas = new Map<string, { ate: number; de: string; dado: Promise<Cobertura> }>();

  private montar(orgId: string, agora: number) {
    const guardada = this.montagens.get(orgId);
    if (guardada && guardada.ate > Date.now()) return guardada.dado;
    const dado = this.montarTudo(orgId, agora).catch((erro) => {
      this.montagens.delete(orgId);
      throw erro;
    });
    this.montagens.set(orgId, { ate: Date.now() + 5_000, dado });
    return dado;
  }

  /** Depois de lançar ou comprar: a próxima leitura refaz as contas (a cobertura, que não mudou, fica). */
  private esquecer(orgId: string) {
    this.montagens.delete(orgId);
  }

  private cobertura(orgId: string, de: string, ate: string): Promise<Cobertura> {
    const guardada = this.coberturas.get(orgId);
    if (guardada && guardada.ate > Date.now() && guardada.de <= de) return guardada.dado;
    const dado = this.talhoes.coberturaPorDia(orgId, de, ate).catch(() => [] as Cobertura);
    this.coberturas.set(orgId, { ate: Date.now() + 120_000, de, dado });
    return dado;
  }

  private async montarTudo(orgId: string, agora: number) {
    const hoje = diaNaFazenda(agora);
    const safra = safraDe(hoje);
    const [talhoes, planos, lancados, maquinas, compras] = await Promise.all([
      this.talhoes.listar(orgId),
      this.planos.daSafra(orgId, safra.inicio, safra.fim),
      this.repositorio.manejos(orgId, safra.inicio, safra.fim),
      this.provedor.listarMaquinas(orgId).catch(() => []),
      this.repositorio.compras(orgId),
    ]);
    const daDeere = await this.operacoesDaDeere(orgId, safra.inicio, safra.fim, talhoes);

    // Todo produto e variedade escrito num plano ou lido da John Deere vira insumo do estoque (sem compra, até alguém lançar uma).
    let insumos = await this.repositorio.insumos(orgId);
    const conhecidos = new Set(insumos.flatMap((i) => [i.nomeBusca, ...i.apelidos]));
    const faltam = new Map<string, { nome: string; grupo: GrupoDoEstoque; unidade: string }>();
    for (const p of planos) {
      for (const d of dosesDoPlano(p, () => null)) {
        const chave = nomeDeBusca(d.nome);
        if (!conhecidos.has(chave) && !faltam.has(chave)) faltam.set(chave, { nome: d.nome, grupo: d.grupo, unidade: UNIDADE_PADRAO[d.grupo] });
      }
    }
    for (const { m } of daDeere) {
      for (const u of m.insumos) {
        const chave = nomeDeBusca(u.nome);
        // A unidade sai do que o monitor mediu: litros, quilos; semente em sacos (a pessoa diz quantas sementes por saco).
        if (!conhecidos.has(chave) && !faltam.has(chave)) faltam.set(chave, { nome: u.nome, grupo: u.grupo, unidade: u.base === 'sementes' ? UNIDADE_PADRAO.semente : u.base });
      }
    }
    if (faltam.size > 0) {
      await this.repositorio.garantirInsumos(orgId, [...faltam.values()]);
      insumos = await this.repositorio.insumos(orgId);
    }
    const porId = new Map(insumos.map((i) => [i.id, i]));
    const precos = precosMedios(compras);
    const porNome = new Map(insumos.flatMap((i) => [...i.apelidos.map((a) => [a, i] as const), [i.nomeBusca, i] as const]));
    const nomeDaMaquina = new Map(maquinas.map((m) => [m.id, m.nome]));
    const doTalhio = new Map(talhoes.map((t) => [t.id, t]));

    // Quanto de cada talhão as máquinas de cada plano já cobriram. Cada passada vai para o plano MAIS NOVO já começado
    // que inclui a máquina e o talhão (`planos` vem do mais novo ao mais antigo), como no relatório.
    const confirmados = new Set(lancados.filter((m) => m.planoId).map((m) => `${m.planoId}/${m.talhaoId}`));
    // Operação documentada na John Deere que corresponde a um plano do Talhio (mesmo talhão, mesmo serviço, começada
    // depois do plano) SUBSTITUI a estimativa dele: o plano some daquele talhão e vale o que o monitor mediu.
    const planoDaOperacao = new Map(daDeere.flatMap(({ m, talhaoId }) => {
      const plano = planoQueAOperacaoFez(planos, talhaoId, m.tipo, m.dia);
      return plano ? [[m.operacaoId, plano.id] as const] : [];
    }));
    const feitosNaDeere = new Set(daDeere.flatMap(({ m, talhaoId }) => (planoDaOperacao.has(m.operacaoId) ? [`${planoDaOperacao.get(m.operacaoId)}/${talhaoId}`] : [])));
    const resolvido = (planoId: string, talhaoId: string) => confirmados.has(`${planoId}/${talhaoId}`) || feitosNaDeere.has(`${planoId}/${talhaoId}`);
    const abertos = planos.filter((p) => p.dataInicio <= hoje && p.talhaoIds.some((t) => !resolvido(p.id, t)));
    const limite = somarDias(hoje, -(DIAS_DA_COBERTURA - 1));
    const desde = abertos.reduce((menor, p) => (p.dataInicio < menor ? p.dataInicio : menor), hoje);
    const dias = abertos.length ? await this.cobertura(orgId, desde < limite ? limite : desde, hoje) : [];
    const passadas = new Map<string, Cobertura>();
    for (const c of dias) {
      const plano = planos.find((p) => p.dataInicio <= c.dia && p.dataInicio <= hoje && p.maquinaIds.includes(c.maquinaId) && p.talhaoIds.includes(c.talhaoId));
      if (!plano) continue;
      const chave = `${plano.id}/${c.talhaoId}`;
      passadas.set(chave, [...(passadas.get(chave) ?? []), c]);
    }

    const montados: Montado[] = [];
    for (const p of planos) {
      const doses = dosesDoPlano(p, (nome) => porNome.get(nomeDeBusca(nome)) ?? null);
      for (const talhaoId of p.talhaoIds) {
        const talhao = doTalhio.get(talhaoId);
        if (!talhao || resolvido(p.id, talhaoId)) continue;
        const lista = passadas.get(`${p.id}/${talhaoId}`) ?? [];
        const soma = lista.length ? somarCoberturas(lista)[0] : undefined;
        const feita = soma ? umaCasa(talhao.areaHa * soma.parteCoberta) : null;
        const antigo = p.dataInicio < limite;
        const situacao: Manejo['situacao'] = p.dataInicio > hoje ? 'planejado' : antigo || (feita !== null && feita >= talhao.areaHa * PARTE_QUE_FECHA) ? 'feito' : 'em-andamento';
        // Plano mais velho que a cobertura guardada e sem medida: o Talhio não sabe se foi feito, então NÃO dá baixa
        // nem conta custo (antes contava o talhão inteiro). Quem sabe confirma com "Confirmar o que foi feito".
        const semMedida = antigo && feita === null;
        const areaQueConta = situacao === 'planejado' || semMedida ? null : (feita ?? 0);
        const diasFeitos = [...new Set(lista.map((c) => c.dia))].sort();
        const maquinasQuePassaram = [...new Set(lista.map((c) => c.maquinaId))];
        montados.push(
          montado(
            {
              id: `plano:${p.id}:${talhaoId}`,
              talhaoId,
              tipo: p.operacao,
              origem: 'plano',
              situacao,
              dia: diasFeitos[0] ?? p.dataInicio,
              diaFim: diasFeitos.length > 1 ? diasFeitos[diasFeitos.length - 1]! : null,
              titulo: tituloDoPlano(p),
              areaHa: talhao.areaHa,
              areaFeitaHa: situacao === 'planejado' ? null : areaQueConta,
              planoId: p.id,
              maquinas: (maquinasQuePassaram.length ? maquinasQuePassaram : p.maquinaIds).map((id) => nomeDaMaquina.get(id) ?? 'Máquina'),
              operadores: [],
              produtividadeScHa: null,
              umidadePct: null,
              dieselL: null,
              observacao: semMedida ? [p.recado, 'Sem medida das máquinas: confirme o que foi feito para entrar no estoque e no custo.'].filter(Boolean).join('\n') : p.recado,
              autor: null,
            },
            doses,
            areaQueConta,
            true,
            precos,
            p.cultura,
          ),
        );
      }
    }
    for (const m of lancados) {
      const talhao = doTalhio.get(m.talhaoId);
      if (!talhao) continue;
      montados.push(montadoDoLancado(m, talhao, porId, precos));
    }
    for (const { m, talhaoId } of daDeere) {
      const talhao = doTalhio.get(talhaoId)!;
      const planoId = planoDaOperacao.get(m.operacaoId) ?? null;
      // O plano já foi confirmado à mão neste talhão: a pessoa disse o que saiu, então a operação aparece sem baixar de novo.
      const jaConfirmado = planoId !== null && confirmados.has(`${planoId}/${talhaoId}`);
      montados.push(montadoDaDeere(m, talhao, planoId, jaConfirmado, (nome) => porNome.get(nomeDeBusca(nome)) ?? null, nomeDaMaquina, precos));
    }
    return { hoje, safra, talhoes, montados, insumos, compras, precos };
  }

  /**
   * Manejos lidos da John Deere na safra, cada um com o id do talhão NO TALHIO: o talhão que veio de lá tem o mesmo id;
   * o desenhado no app ou importado de arquivo é achado pela cópia que o Talhio criou lá. Operação em talhão que o
   * Talhio não mostra (arquivado, de outra organização) fica de fora.
   */
  private async operacoesDaDeere(orgId: string, de: string, ate: string, talhoes: Talhao[]): Promise<{ m: ManejoDaDeereGuardado; talhaoId: string }[]> {
    if (!this.daDeere) return [];
    const [lidos, copias] = await Promise.all([this.daDeere.doPeriodo(orgId, de, ate).catch(() => []), copiasDosTalhoes(this.talhoes, orgId)]);
    if (lidos.length === 0) return [];
    const doTalhio = new Map([...copias].map(([talhio, deere]) => [deere, talhio] as const));
    const ids = new Set(talhoes.map((t) => t.id));
    return lidos.flatMap((m) => {
      const talhaoId = doTalhio.get(m.talhaoDeereId) ?? m.talhaoDeereId;
      return ids.has(talhaoId) ? [{ m, talhaoId }] : [];
    });
  }

  /** Talhão da lista da safra: estágio, cultura, aplicações e custo. */
  private talhaoDaSafra(talhao: Talhao, doTalhao: Montado[], hoje: string): TalhaoDaSafra {
    const comecados = doTalhao.filter((m) => m.manejo.situacao !== 'planejado').sort((a, b) => a.manejo.dia.localeCompare(b.manejo.dia));
    const marcos = comecados.filter((m) => m.manejo.tipo === 'plantio' || m.manejo.tipo === 'colheita' || m.manejo.tipo === 'preparo');
    const ultimo = marcos.at(-1)?.manejo;
    const plantio = [...comecados].reverse().find((m) => m.manejo.tipo === 'plantio');
    const colheita = ultimo?.tipo === 'colheita' ? ultimo : null;
    let estagio: Estagio = 'pousio';
    if (ultimo?.tipo === 'preparo') estagio = 'preparo';
    if (ultimo?.tipo === 'plantio') estagio = diasEntre(ultimo.dia, hoje) < 20 ? 'plantado' : 'em-desenvolvimento';
    if (colheita) estagio = colheita.situacao === 'em-andamento' ? 'colhendo' : 'colhido';
    const produtividade = colheita?.produtividadeScHa ?? null;
    const semente = plantio?.doses.find((d) => d.grupo === 'semente');
    return {
      id: talhao.id,
      nome: talhao.nome,
      grupo: talhao.grupo ?? null,
      areaHa: talhao.areaHa,
      cultura: plantio ? (plantio.cultura ?? null) : null,
      variedade: semente?.nome ?? null,
      estagio,
      plantioEm: plantio?.manejo.dia ?? null,
      diasDesdePlantio: plantio && !colheita ? diasEntre(plantio.manejo.dia, hoje) : null,
      aplicacoes: comecados.filter((m) => m.manejo.tipo === 'pulverizacao').length,
      ultimoManejo: comecados.length ? { tipo: comecados.at(-1)!.manejo.tipo, dia: comecados.at(-1)!.manejo.dia } : null,
      custo: custoDe(talhao.areaHa, comecados, produtividade ? produtividade * talhao.areaHa : null),
      produtividadeScHa: produtividade,
    };
  }

  async resumo(orgId: string, agora = Date.now()): Promise<ResumoDaSafra> {
    const { hoje, safra, talhoes, montados, insumos, compras, precos } = await this.montar(orgId, agora);
    const lista = talhoes.map((t) => this.talhaoDaSafra(t, montados.filter((m) => m.manejo.talhaoId === t.id), hoje));
    const areaHa = umaCasa(lista.reduce((s, t) => s + t.areaHa, 0));
    const colhidos = lista.filter((t) => t.produtividadeScHa !== null);
    const areaColhidaHa = colhidos.reduce((s, t) => s + t.areaHa, 0);
    const [ajustes, porMes] = await Promise.all([this.ajustes?.ler(orgId).catch(() => null), this.consumo?.porMes(orgId, safra.inicio).catch(() => []) ?? Promise.resolve([])]);
    const precoDoDiesel = ajustes?.precoDoDiesel ?? null;
    const dieselLitros = porMes.length ? Math.round(porMes.reduce((s, m) => s + m.litros, 0)) : null;
    const diesel = dieselLitros !== null && precoDoDiesel !== null ? Math.round(dieselLitros * precoDoDiesel) : 0;
    const insumosTotal = lista.reduce((s, t) => s + t.custo.total, 0);
    const custoTotal = insumosTotal + diesel;
    const porGrupo = GRUPOS.map((grupo) => ({ grupo, valor: grupo === 'combustivel' ? diesel : lista.reduce((s, t) => s + (t.custo.porGrupo.find((g) => g.grupo === grupo)?.valor ?? 0), 0) })).filter((g) => g.valor > 0);
    const comecados = montados.filter((m) => m.manejo.situacao !== 'planejado');
    return {
      safra: safra.nome,
      areaHa,
      areaPlantadaHa: umaCasa(lista.filter((t) => t.plantioEm).reduce((s, t) => s + t.areaHa, 0)),
      areaColhidaHa: umaCasa(areaColhidaHa),
      custoTotal,
      custoPorHa: areaHa > 0 ? Math.round(custoTotal / areaHa) : 0,
      porGrupo,
      produtividadeScHa: areaColhidaHa ? umaCasa(colhidos.reduce((s, t) => s + t.produtividadeScHa! * t.areaHa, 0) / areaColhidaHa) : null,
      talhoes: lista,
      insumosEmFalta: estoqueDe(insumos, compras, montados, talhoes, precos).filter(emFalta).length,
      manejosAutomaticos: comecados.filter((m) => m.manejo.origem === 'plano').length,
      manejosDaJohnDeere: comecados.filter((m) => m.manejo.origem === 'john-deere').length,
      manejosTotal: comecados.length,
      dieselLitros,
      precoDoDiesel,
    };
  }

  async caderno(orgId: string, talhaoId: string, agora = Date.now()): Promise<CadernoDoTalhao> {
    const { hoje, talhoes, montados } = await this.montar(orgId, agora);
    const talhao = talhoes.find((t) => t.id === talhaoId);
    if (!talhao) throw new NotFoundException({ codigo: 'TALHAO_NAO_ENCONTRADO', mensagem: 'Talhão não encontrado.' });
    const doTalhao = montados.filter((m) => m.manejo.talhaoId === talhaoId);
    const ordem = { planejado: 0, 'em-andamento': 1, feito: 2 } as const;
    const manejos = doTalhao
      .map((m) => m.manejo)
      .sort((a, b) => ordem[a.situacao] - ordem[b.situacao] || (a.situacao === 'planejado' ? a.dia.localeCompare(b.dia) : b.dia.localeCompare(a.dia)));
    return { talhao: this.talhaoDaSafra(talhao, doTalhao, hoje), manejos };
  }

  async estoque(orgId: string, agora = Date.now()): Promise<InsumoDoEstoque[]> {
    const { insumos, compras, montados, talhoes, precos } = await this.montar(orgId, agora);
    return estoqueDe(insumos, compras, montados, talhoes, precos);
  }

  /** O estoque em texto para o grupo do WhatsApp (vai depois do relatório); nulo sem insumo com compra. */
  async textoParaWhatsapp(orgId: string, inicio: string, fim: string, agora = Date.now()): Promise<string | null> {
    return textoDosInsumosParaWhatsapp(await this.estoque(orgId, agora), inicio, fim);
  }

  /** O que as máquinas cobriram no talhão num dia (só passada com largura), para o "Lançar manejo" já vir preenchido. */
  async areaFeita(orgId: string, talhaoId: string, dia: string): Promise<AreaFeitaNoTalhao> {
    const talhao = (await this.talhoes.listar(orgId)).find((t) => t.id === talhaoId);
    if (!talhao) throw new NotFoundException({ codigo: 'TALHAO_NAO_ENCONTRADO', mensagem: 'Talhão não encontrado.' });
    const [dias, maquinas] = await Promise.all([this.talhoes.coberturaPorDia(orgId, dia, dia).catch(() => []), this.provedor.listarMaquinas(orgId).catch(() => [])]);
    const doTalhao = dias.filter((c) => c.talhaoId === talhaoId);
    const soma = doTalhao.length ? somarCoberturas(doTalhao)[0] : undefined;
    const nome = new Map(maquinas.map((m) => [m.id, m.nome]));
    return {
      talhaoId,
      dia,
      areaHa: soma ? umaCasa(talhao.areaHa * soma.parteCoberta) : null,
      areaDoTalhaoHa: talhao.areaHa,
      maquinas: soma ? [...new Set(doTalhao.map((c) => nome.get(c.maquinaId) ?? 'Máquina'))] : [],
    };
  }

  /** Confere e monta os campos de um lançamento (o mesmo para lançar e para corrigir). */
  private async camposDoManejo(orgId: string, novo: NovoManejo, cultura: string | null, agora: number): Promise<{ campos: CamposDoManejo; talhao: Talhao }> {
    if (novo.dia > diaNaFazenda(agora)) throw new BadRequestException({ codigo: 'MANEJO_NO_FUTURO', mensagem: 'O caderno guarda o que já foi feito. Para o que vem, faça um plano.' });
    const talhao = (await this.talhoes.listar(orgId)).find((t) => t.id === novo.talhaoId);
    if (!talhao) throw new NotFoundException({ codigo: 'TALHAO_NAO_ENCONTRADO', mensagem: 'Talhão não encontrado.' });
    const insumos = new Map((await this.repositorio.insumos(orgId)).map((i) => [i.id, i]));
    if (novo.insumos.some((i) => !insumos.has(i.insumoId))) throw new NotFoundException({ codigo: 'INSUMO_NAO_ENCONTRADO', mensagem: 'Um dos insumos não está no estoque.' });
    const anotacao = novo.tipo === 'observacao';
    return {
      talhao,
      campos: {
        tipo: novo.tipo,
        dia: novo.dia,
        areaHa: anotacao ? null : (novo.areaHa ?? talhao.areaHa),
        insumos: anotacao ? [] : novo.insumos,
        cultura: novo.tipo === 'plantio' ? cultura : null,
        produtividadeScHa: novo.tipo === 'colheita' ? (novo.produtividadeScHa ?? null) : null,
        umidadePct: novo.tipo === 'colheita' ? (novo.umidadePct ?? null) : null,
        observacao: novo.observacao,
      },
    };
  }

  async lancar(orgId: string, usuarioId: string, novo: NovoManejo, agora = Date.now()): Promise<void> {
    let cultura = novo.cultura ?? null;
    if (novo.planoId) {
      const plano = await this.planos.buscar(orgId, novo.planoId);
      if (!plano || !plano.talhaoIds.includes(novo.talhaoId)) throw new NotFoundException({ codigo: 'PLANO_NAO_ENCONTRADO', mensagem: 'Este plano não é deste talhão.' });
      cultura ??= plano.cultura;
    }
    const { campos } = await this.camposDoManejo(orgId, novo, cultura, agora);
    const gravado = await this.repositorio.lancar(orgId, usuarioId, { ...campos, talhaoId: novo.talhaoId, planoId: novo.planoId ?? null });
    if (!gravado) throw new ConflictException({ codigo: 'PLANO_JA_CONFIRMADO', mensagem: 'Este plano já foi confirmado neste talhão. Para mudar os números, corrija a confirmação no caderno.' });
    this.esquecer(orgId);
  }

  /**
   * Corrige um lançamento à mão ou a confirmação de um plano. O talhão e o plano não mudam (para outro talhão, apague e
   * lance de novo); o resto é trocado. Apagar a confirmação volta a valer a estimativa do plano.
   */
  async editarManejo(orgId: string, id: string, novo: NovoManejo, agora = Date.now()): Promise<void> {
    const atual = await this.repositorio.manejo(orgId, id);
    if (!atual) throw new NotFoundException({ codigo: 'MANEJO_NAO_ENCONTRADO', mensagem: 'Este lançamento não existe mais.' });
    if (novo.talhaoId !== atual.talhaoId) throw new BadRequestException({ codigo: 'MANEJO_DE_OUTRO_TALHAO', mensagem: 'O lançamento não muda de talhão. Apague e lance no outro.' });
    const { campos } = await this.camposDoManejo(orgId, novo, novo.cultura ?? atual.cultura, agora);
    await this.repositorio.editarManejo(orgId, id, campos);
    this.esquecer(orgId);
  }

  /** Apaga um lançamento à mão ou uma confirmação (a estimativa do plano volta); o que vem do plano some apagando o plano. */
  async apagarManejo(orgId: string, id: string): Promise<void> {
    const manejo = await this.repositorio.manejo(orgId, id);
    if (!manejo) throw new NotFoundException({ codigo: 'MANEJO_NAO_ENCONTRADO', mensagem: 'Este lançamento não existe mais.' });
    await this.repositorio.apagarManejo(orgId, id);
    this.esquecer(orgId);
  }

  async comprar(orgId: string, entrada: NovaEntrada, agora = Date.now()): Promise<void> {
    let insumo: InsumoGuardado | null;
    if (entrada.insumoId) {
      insumo = await this.repositorio.insumo(orgId, entrada.insumoId);
    } else {
      const novo = entrada.novo!;
      const busca = nomeDeBusca(novo.nome);
      const existente = (await this.repositorio.insumos(orgId)).find((i) => i.nomeBusca === busca || i.apelidos.includes(busca)) ?? null;
      // Mesmo nome com outra unidade ou grupo: a compra seria lida na unidade errada (10 t virando 10 kg). Recusa.
      if (existente && (mesmaUnidade(existente.unidade, novo.unidade) === false || existente.grupo !== novo.grupo)) {
        throw new ConflictException({
          codigo: 'INSUMO_JA_EXISTE',
          mensagem: `Já existe "${existente.nome}" no estoque, em ${existente.unidade} (${existente.grupo}). Escolha ele na lista para somar a compra, ou mude a unidade dele em "Editar insumo".`,
        });
      }
      insumo = existente ?? (await this.repositorio.insumoPeloNome(orgId, novo));
    }
    if (!insumo) throw new NotFoundException({ codigo: 'INSUMO_NAO_ENCONTRADO', mensagem: 'Este insumo não está no estoque.' });
    await this.repositorio.acertarInsumo(orgId, insumo.id, {
      minimo: entrada.minimo,
      sementesPorUnidade: insumo.grupo === 'semente' ? entrada.sementesPorUnidade : undefined,
      dosePorUnidade: insumo.grupo !== 'semente' ? entrada.dosePorUnidade : undefined,
    });
    await this.repositorio.comprar(orgId, { insumoId: insumo.id, dia: entrada.dia ?? diaNaFazenda(agora), quantidade: entrada.quantidade, precoUnitario: entrada.precoUnitario, descricao: entrada.descricao });
    this.esquecer(orgId);
  }

  async editarCompra(orgId: string, id: string, compra: EditarCompra, agora = Date.now()): Promise<void> {
    if (!(await this.repositorio.compra(orgId, id))) throw new NotFoundException({ codigo: 'COMPRA_NAO_ENCONTRADA', mensagem: 'Esta compra não existe mais.' });
    if (compra.dia > diaNaFazenda(agora)) throw new BadRequestException({ codigo: 'COMPRA_NO_FUTURO', mensagem: 'O dia da compra não pode ser depois de hoje.' });
    await this.repositorio.editarCompra(orgId, id, compra);
    this.esquecer(orgId);
  }

  async apagarCompra(orgId: string, id: string): Promise<void> {
    if (!(await this.repositorio.compra(orgId, id))) throw new NotFoundException({ codigo: 'COMPRA_NAO_ENCONTRADA', mensagem: 'Esta compra não existe mais.' });
    await this.repositorio.apagarCompra(orgId, id);
    this.esquecer(orgId);
  }

  /**
   * Corrige o insumo. Mudar a unidade de um insumo que já tem compra ou lançamento exige o `fator` (unidades novas em uma
   * antiga), para converter tudo junto; sem ele, recusa (senão 10 sacos virariam 10 kg). Mínimo e conversões que não
   * foram mexidos (iguais aos guardados) são convertidos pelo mesmo fator.
   */
  async editarInsumo(orgId: string, id: string, edicao: EditarInsumo): Promise<void> {
    const todos = await this.repositorio.insumos(orgId);
    const atual = todos.find((i) => i.id === id);
    if (!atual) throw new NotFoundException({ codigo: 'INSUMO_NAO_ENCONTRADO', mensagem: 'Este insumo não está no estoque.' });
    const busca = nomeDeBusca(edicao.nome);
    const outro = todos.find((i) => i.id !== id && (i.nomeBusca === busca || i.apelidos.includes(busca)));
    if (outro) throw new ConflictException({ codigo: 'INSUMO_JA_EXISTE', mensagem: `Já existe outro insumo chamado "${outro.nome}".` });
    const trocouUnidade = mesmaUnidade(atual.unidade, edicao.unidade) === false;
    let fator: number | null = null;
    if (trocouUnidade) {
      const [compras, lancados] = await Promise.all([this.repositorio.compras(orgId), this.repositorio.manejos(orgId, '0000-01-01', '9999-12-31')]);
      const temCompra = compras.some((c) => c.insumoId === id);
      const temDose = atual.grupo !== 'semente' && lancados.some((m) => m.insumos.some((u) => u.insumoId === id));
      fator = edicao.fator ?? null;
      if ((temCompra || temDose) && !fator) {
        throw new BadRequestException({ codigo: 'UNIDADE_PRECISA_DE_CONVERSAO', mensagem: `Diga quantos ${edicao.unidade} há em 1 ${atual.unidade}: as compras e os lançamentos estão em ${atual.unidade} e serão convertidos.` });
      }
    }
    // Campo que a pessoa não mexeu (igual ao guardado) acompanha a conversão; o que ela digitou vale como está.
    const converter = (novo: number | null, antigo: number | null, f: (v: number) => number) => (fator && novo !== null && novo === antigo ? duasCasas(f(novo)) : novo);
    await this.repositorio.editarInsumo(
      orgId,
      atual,
      {
        nome: edicao.nome,
        grupo: edicao.grupo,
        unidade: edicao.unidade.trim(),
        minimo: converter(edicao.minimo, atual.minimo, (v) => v * fator!),
        sementesPorUnidade: edicao.grupo === 'semente' ? converter(edicao.sementesPorUnidade, atual.sementesPorUnidade, (v) => v / fator!) : null,
        dosePorUnidade: edicao.grupo !== 'semente' ? converter(edicao.dosePorUnidade, atual.dosePorUnidade, (v) => v / fator!) : null,
      },
      fator,
    );
    this.esquecer(orgId);
  }

  /** Apaga o insumo e as compras dele. Se um plano da safra usa este nome, ele volta na próxima leitura, sem compra. */
  async apagarInsumo(orgId: string, id: string): Promise<void> {
    if (!(await this.repositorio.insumo(orgId, id))) throw new NotFoundException({ codigo: 'INSUMO_NAO_ENCONTRADO', mensagem: 'Este insumo não está no estoque.' });
    await this.repositorio.apagarInsumo(orgId, id);
    this.esquecer(orgId);
  }
}

/** Mesma unidade, sem ligar para maiúsculas e espaços ("L" e "l"). */
const mesmaUnidade = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

/** O que o plano leva, por hectare: variedade (sementes/ha) e o produto com a dose. */
function dosesDoPlano(p: PlanoGravado, achar: (nome: string) => InsumoGuardado | null): Dose[] {
  const doses: Dose[] = [];
  if (p.operacao === 'plantio' && p.variedade) doses.push({ insumo: achar(p.variedade), nome: p.variedade, grupo: 'semente', dose: p.sementesPorHa, base: 'sementes' });
  if (p.produto && (p.operacao === 'plantio' || p.operacao === 'adubacao' || p.operacao === 'pulverizacao')) {
    // No plano a dose do produto é em L/ha na pulverização e em kg/ha no adubo.
    const pulverizacao = p.operacao === 'pulverizacao';
    doses.push({ insumo: achar(p.produto), nome: p.produto, grupo: pulverizacao ? 'defensivo' : 'fertilizante', dose: p.doseProduto, base: pulverizacao ? 'L' : 'kg' });
  }
  // O que já existe no estoque vale com o grupo de lá (a pessoa pode ter cadastrado diferente).
  return doses.map((d) => (d.insumo ? { ...d, nome: d.insumo.nome, grupo: d.insumo.grupo } : d));
}

function tituloDoPlano(p: PlanoGravado): string {
  if (p.operacao === 'plantio') return [p.cultura, p.variedade].filter(Boolean).join(' ') || 'Plantio';
  if (p.operacao === 'colheita') return p.cultura ? `Colheita de ${p.cultura.toLowerCase()}` : 'Colheita';
  if (p.operacao === 'preparo') return p.profundidadeCm ? `Preparo do solo a ${p.profundidadeCm} cm` : 'Preparo do solo';
  return p.produto ?? NOME_DO_MANEJO[p.operacao];
}

/** Dias depois do começo da operação em que um plano ainda pode ter sido feito (plano salvo um ou dois dias depois). */
const FOLGA_DO_PLANO_DIAS = 3;
/** Aplicação da John Deere não diz se foi adubo ou defensivo com certeza: casa com plano de pulverização ou de adubação. */
const MESMO_SERVICO: Record<string, string[]> = { plantio: ['plantio'], colheita: ['colheita'], preparo: ['preparo'], pulverizacao: ['pulverizacao', 'adubacao'], adubacao: ['adubacao', 'pulverizacao'] };

/**
 * O plano que a operação da John Deere cumpriu: o MAIS NOVO (a lista vem do mais novo ao mais antigo) que inclui o
 * talhão, é do mesmo serviço e começou até `FOLGA_DO_PLANO_DIAS` depois da operação. Nulo = operação sem plano no Talhio.
 */
export function planoQueAOperacaoFez(planos: PlanoGravado[], talhaoId: string, tipo: string, dia: string): PlanoGravado | null {
  const limite = somarDias(dia, FOLGA_DO_PLANO_DIAS);
  return planos.find((p) => p.talhaoIds.includes(talhaoId) && (MESMO_SERVICO[tipo] ?? [tipo]).includes(p.operacao) && p.dataInicio <= limite) ?? null;
}

const copiasDosTalhoes = (talhoes: TalhoesService, orgId: string) => talhoes.copiasNaDeere(orgId).catch(() => new Map<string, string>());

/** Sacas de 60 kg por hectare, com uma casa. */
const sacasPorHa = (kgHa: number | null) => (kgHa === null ? null : Math.round((kgHa / 60) * 10) / 10);

/** Monta o manejo de uma operação da John Deere: o que o monitor mediu vale como feito, com o total real de cada insumo. */
function montadoDaDeere(
  m: ManejoDaDeereGuardado,
  talhao: Talhao,
  planoId: string | null,
  jaConfirmado: boolean,
  achar: (nome: string) => InsumoGuardado | null,
  nomeDaMaquina: Map<string, string>,
  precos: Precos,
): Montado {
  const doses: Dose[] = m.insumos.map((u) => {
    const insumo = achar(u.nome);
    return { insumo, nome: insumo?.nome ?? u.nome, grupo: insumo?.grupo ?? u.grupo, dose: u.dose, base: u.base, totalReal: jaConfirmado ? null : u.total };
  });
  const sementes = doses.filter((d) => d.grupo === 'semente').map((d) => d.nome);
  const titulo =
    m.tipo === 'plantio'
      ? [m.cultura, ...sementes].filter(Boolean).join(' ') || 'Plantio'
      : m.tipo === 'colheita'
        ? m.cultura
          ? `Colheita de ${m.cultura.toLowerCase()}`
          : 'Colheita'
        : doses.length
          ? doses.map((d) => d.nome).join(' + ')
          : NOME_DO_MANEJO[m.tipo];
  const notas = [
    jaConfirmado ? 'Este plano já foi confirmado à mão no caderno: a operação da John Deere aparece aqui, mas não baixa o estoque de novo.' : null,
    !m.comTotais && doses.length ? 'A John Deere não mandou os totais desta operação: aparece a taxa, sem baixa no estoque.' : null,
  ].filter((n): n is string => n !== null);
  // Sem total medido, só a dose do monitor x a área da operação dá baixa (e só quando os dois vieram).
  const areaQueConta = jaConfirmado || !m.comTotais ? null : m.areaHa;
  return montado(
    {
      id: `deere:${m.operacaoId}`,
      talhaoId: talhao.id,
      tipo: m.tipo,
      origem: 'john-deere',
      situacao: 'feito',
      dia: m.dia,
      diaFim: m.diaFim && m.diaFim !== m.dia ? m.diaFim : null,
      titulo,
      areaHa: m.areaHa,
      areaFeitaHa: null,
      planoId,
      maquinas: m.maquinaIds.map((id) => nomeDaMaquina.get(id) ?? 'Máquina'),
      operadores: m.operadores,
      produtividadeScHa: m.tipo === 'colheita' ? sacasPorHa(m.produtividadeKgHa) : null,
      umidadePct: m.tipo === 'colheita' ? m.umidadePct : null,
      dieselL: null,
      observacao: notas.length ? notas.join('\n') : null,
      autor: null,
    },
    doses,
    areaQueConta,
    false,
    precos,
    m.cultura,
  );
}

const unidadeDaDose = (d: Dose) => (d.base === 'sementes' ? 'sem/ha' : d.base ? `${d.base}/ha` : `${d.insumo?.unidade ?? ''}/ha`);

/** A dose na unidade do estoque por hectare (semente: sementes por hectare), como o "Lançar manejo" pede. */
function doseNoEstoque(d: Dose): number | null {
  if (d.dose === null) return null;
  if (d.base === null || d.base === 'sementes') return d.dose;
  const fator = fatorDaDose(d.insumo, d.base);
  return fator ? Math.round((d.dose / fator) * 10_000) / 10_000 : null;
}

/** Monta o manejo com o total e o custo de cada insumo (custo = total x preço médio das compras). */
function montado(base: Omit<Manejo, 'insumos'>, doses: Dose[], areaQueConta: number | null, estimado: boolean, precos: Precos, cultura: string | null = null): Montado {
  const insumos: InsumoUsado[] = doses.map((d) => {
    const total = totalNoEstoque(d, areaQueConta);
    const preco = d.insumo ? (precos.get(d.insumo.id) ?? null) : null;
    return { insumoId: d.insumo?.id ?? null, nome: d.nome, grupo: d.grupo, dose: d.dose, unidadeDose: unidadeDaDose(d), total, unidade: d.insumo?.unidade ?? null, custo: total !== null && preco !== null ? Math.round(total * preco) : null, estimado, doseNoEstoque: doseNoEstoque(d) };
  });
  return { manejo: { ...base, insumos }, doses, areaDoPlano: base.areaHa, areaQueConta, cultura };
}

/** Preço médio de cada insumo, em reais por unidade, pelas compras com preço. */
type Precos = Map<string, number>;
function precosMedios(compras: { insumoId: string; quantidade: number; precoUnitario: number | null }[]): Precos {
  const soma = new Map<string, { q: number; v: number }>();
  for (const c of compras) {
    if (c.precoUnitario === null) continue;
    const s = soma.get(c.insumoId) ?? { q: 0, v: 0 };
    soma.set(c.insumoId, { q: s.q + c.quantidade, v: s.v + c.quantidade * c.precoUnitario });
  }
  return new Map([...soma].flatMap(([id, s]) => (s.q > 0 ? [[id, Math.round((s.v / s.q) * 100) / 100] as const] : [])));
}

function montadoDoLancado(m: ManejoGuardado, talhao: Talhao, porId: Map<string, InsumoGuardado>, precos: Precos): Montado {
  const doses: Dose[] = m.insumos.flatMap((u) => {
    const insumo = porId.get(u.insumoId);
    // Lançado à mão: semente em sementes por hectare; o resto já na unidade do estoque.
    return insumo ? [{ insumo, nome: insumo.nome, grupo: insumo.grupo, dose: u.dose, base: insumo.grupo === 'semente' ? ('sementes' as const) : null }] : [];
  });
  const nomes = doses.map((d) => d.nome);
  const titulo = m.tipo === 'observacao' ? (m.observacao?.split('\n')[0]?.slice(0, 60) ?? 'Anotação') : m.tipo === 'plantio' && m.cultura ? [m.cultura, ...nomes.filter((_, i) => doses[i]!.grupo === 'semente')].join(' ') : nomes.length ? nomes.join(' + ') : NOME_DO_MANEJO[m.tipo];
  return montado(
    {
      id: m.id,
      talhaoId: m.talhaoId,
      tipo: m.tipo,
      origem: 'manual',
      situacao: 'feito',
      dia: m.dia,
      diaFim: null,
      titulo,
      areaHa: m.areaHa ?? (m.tipo === 'observacao' ? null : talhao.areaHa),
      areaFeitaHa: null,
      planoId: m.planoId,
      maquinas: [],
      operadores: [],
      produtividadeScHa: m.produtividadeScHa,
      umidadePct: m.umidadePct,
      dieselL: null,
      observacao: m.observacao,
      autor: m.autorNome,
    },
    doses,
    m.areaHa,
    false,
    precos,
    m.cultura,
  );
}

function custoDe(areaHa: number, comecados: Montado[], producaoSc: number | null): CustoDoTalhao {
  const soma = new Map<GrupoDeInsumo, number>();
  for (const m of comecados) for (const u of m.manejo.insumos) soma.set(u.grupo, (soma.get(u.grupo) ?? 0) + (u.custo ?? 0));
  const total = Math.round([...soma.values()].reduce((s, v) => s + v, 0));
  return {
    total,
    porHa: areaHa > 0 ? Math.round(total / areaHa) : 0,
    porSaca: producaoSc ? Math.round((total / producaoSc) * 100) / 100 : null,
    porGrupo: GRUPOS.flatMap((grupo) => (soma.get(grupo) ? [{ grupo, valor: Math.round(soma.get(grupo)!) }] : [])),
  };
}

/**
 * Entradas (compras) e saídas (manejos começados) de cada insumo. A saída de plano não confirmado é ESTIMADA (dose do
 * plano x área coberta) e o que falta dele vira previsto. Sem compra lançada não há saldo nem aviso (decisão de 18/12).
 */
function estoqueDe(insumos: InsumoGuardado[], compras: { id: string; insumoId: string; dia: string; quantidade: number; descricao: string | null; precoUnitario: number | null }[], montados: Montado[], talhoes: Talhao[], precos: Precos): InsumoDoEstoque[] {
  const nomeDoTalhao = new Map(talhoes.map((t) => [t.id, t.nome]));
  return insumos.map((ins) => {
    const entradas: Movimento[] = compras
      .filter((c) => c.insumoId === ins.id)
      .map((c) => ({ id: c.id, dia: c.dia, tipo: 'entrada', quantidade: c.quantidade, descricao: c.descricao ?? 'Compra', automatica: false, estimado: false, precoUnitario: c.precoUnitario }));
    const saidas: Movimento[] = [];
    let previsto = 0;
    for (const m of montados) {
      const dose = m.doses.find((d) => d.insumo?.id === ins.id);
      if (!dose) continue;
      const talhao = nomeDoTalhao.get(m.manejo.talhaoId) ?? '';
      const { situacao, origem } = m.manejo;
      // O que falta: a área toda se não começou; o que sobra, se está em andamento.
      if (situacao === 'planejado') previsto += totalNoEstoque(dose, m.areaDoPlano) ?? 0;
      if (situacao === 'em-andamento') previsto += totalNoEstoque(dose, Math.max(0, (m.areaDoPlano ?? 0) - (m.areaQueConta ?? 0))) ?? 0;
      if (situacao === 'planejado') continue;
      const quantidade = totalNoEstoque(dose, m.areaQueConta);
      if (!quantidade) continue;
      const estimado = origem === 'plano';
      saidas.push({
        id: `s-${m.manejo.id}-${ins.id}`,
        dia: m.manejo.dia,
        tipo: 'saida',
        quantidade,
        descricao: estimado
          ? `${talhao} · ${m.manejo.titulo} (${m.areaQueConta?.toLocaleString('pt-BR')} de ${m.areaDoPlano?.toLocaleString('pt-BR')} ha feitos)`
          : origem === 'john-deere'
            ? `${talhao} · ${m.manejo.titulo} (medido pelo monitor, John Deere)`
            : `${talhao} · ${m.manejo.titulo}`,
        // Baixada sozinha: pelo plano (estimada) ou pela John Deere (o total que o monitor mediu).
        automatica: origem !== 'manual',
        estimado,
      });
    }
    // Dose do plano que não converte para a unidade do estoque (adubo em sacos sem o peso do saco): avisa na tela.
    const semConversao = montados.some((m) => m.manejo.situacao !== 'planejado' && m.doses.some((d) => d.insumo?.id === ins.id && d.base !== null && d.dose !== null && fatorDaDose(d.insumo, d.base) === null));
    const comprado = entradas.reduce((s, e) => s + e.quantidade, 0);
    const usado = saidas.reduce((s, e) => s + e.quantidade, 0);
    return {
      id: ins.id,
      nome: ins.nome,
      grupo: ins.grupo,
      unidade: ins.unidade,
      saldo: entradas.length ? umaCasa(comprado - usado) : null,
      minimo: ins.minimo,
      precoMedio: precos.get(ins.id) ?? null,
      sementesPorUnidade: ins.sementesPorUnidade,
      dosePorUnidade: ins.dosePorUnidade,
      unidadeDaDose: BASE_DO_GRUPO[ins.grupo],
      semConversao,
      usadoNaSafra: umaCasa(usado),
      estimadoNaSafra: umaCasa(saidas.filter((e) => e.estimado).reduce((s, e) => s + e.quantidade, 0)),
      previsto: umaCasa(previsto),
      // Todas as compras (para poder corrigir qualquer uma) e as 40 saídas mais recentes.
      movimentos: [...entradas, ...saidas.sort((a, b) => b.dia.localeCompare(a.dia)).slice(0, 40)].sort((a, b) => b.dia.localeCompare(a.dia)),
    };
  });
}

