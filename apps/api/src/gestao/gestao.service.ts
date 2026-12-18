import { BadRequestException, ConflictException, Inject, Injectable, NotFoundException, Optional } from '@nestjs/common';
import { somarCoberturas, type ProvedorMaquinas } from '@talhio/deere';
import {
  emFalta,
  NOME_DO_MANEJO,
  type AreaFeitaNoTalhao,
  type CadernoDoTalhao,
  type CustoDoTalhao,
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
import { PROVEDOR_MAQUINAS } from '../integracoes/deere/deere.tokens.js';
import { PlanosRepository, type PlanoGravado } from '../planos/planos.repository.js';
import { TalhoesService } from '../talhoes/talhoes.service.js';
import { textoDosInsumosParaWhatsapp } from './texto-insumos.js';
import { GestaoRepository, nomeDeBusca, type GrupoDoEstoque, type InsumoGuardado, type ManejoGuardado } from './gestao.repository.js';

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

/** Insumo de um manejo, por hectare: a dose da semente é em sementes; a dos outros, na unidade do estoque. */
type Dose = { insumo: InsumoGuardado | null; nome: string; grupo: GrupoDoEstoque; dose: number | null };
/** O manejo pronto para a tela + o que o estoque precisa saber dele. */
type Montado = { manejo: Manejo; doses: Dose[]; areaDoPlano: number | null; areaQueConta: number | null; cultura: string | null };
type Cobertura = Awaited<ReturnType<TalhoesService['coberturaPorDia']>>;

/** Total na unidade do estoque. Semente sem "sementes por unidade" não converte: nulo (aparece, mas não baixa). */
function totalNoEstoque(d: Dose, area: number | null): number | null {
  if (area === null || d.dose === null) return null;
  if (d.grupo !== 'semente') return umaCasa(d.dose * area);
  const porUnidade = d.insumo?.sementesPorUnidade ?? null;
  return porUnidade ? umaCasa((d.dose * area) / porUnidade) : null;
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

    // Todo produto e variedade escrito num plano vira insumo do estoque (sem compra, até alguém lançar uma).
    let insumos = await this.repositorio.insumos(orgId);
    const conhecidos = new Set(insumos.map((i) => i.nomeBusca));
    const faltam = new Map<string, { nome: string; grupo: GrupoDoEstoque; unidade: string }>();
    for (const p of planos) {
      for (const d of dosesDoPlano(p, () => null)) {
        const chave = nomeDeBusca(d.nome);
        if (!conhecidos.has(chave) && !faltam.has(chave)) faltam.set(chave, { nome: d.nome, grupo: d.grupo, unidade: UNIDADE_PADRAO[d.grupo] });
      }
    }
    if (faltam.size > 0) {
      await this.repositorio.garantirInsumos(orgId, [...faltam.values()]);
      insumos = await this.repositorio.insumos(orgId);
    }
    const porId = new Map(insumos.map((i) => [i.id, i]));
    const precos = precosMedios(compras);
    const porNome = new Map(insumos.map((i) => [i.nomeBusca, i]));
    const nomeDaMaquina = new Map(maquinas.map((m) => [m.id, m.nome]));
    const doTalhio = new Map(talhoes.map((t) => [t.id, t]));

    // Quanto de cada talhão as máquinas de cada plano já cobriram. Cada passada vai para o plano MAIS NOVO já começado
    // que inclui a máquina e o talhão (`planos` vem do mais novo ao mais antigo), como no relatório.
    const confirmados = new Set(lancados.filter((m) => m.planoId).map((m) => `${m.planoId}/${m.talhaoId}`));
    const abertos = planos.filter((p) => p.dataInicio <= hoje && p.talhaoIds.some((t) => !confirmados.has(`${p.id}/${t}`)));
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
        if (!talhao || confirmados.has(`${p.id}/${talhaoId}`)) continue;
        const lista = passadas.get(`${p.id}/${talhaoId}`) ?? [];
        const soma = lista.length ? somarCoberturas(lista)[0] : undefined;
        const feita = soma ? umaCasa(talhao.areaHa * soma.parteCoberta) : null;
        const antigo = p.dataInicio < limite;
        const situacao: Manejo['situacao'] = p.dataInicio > hoje ? 'planejado' : antigo || (feita !== null && feita >= talhao.areaHa * PARTE_QUE_FECHA) ? 'feito' : 'em-andamento';
        // Plano mais velho que a cobertura guardada: sem medida, conta o talhão inteiro (continua estimado).
        const areaQueConta = situacao === 'planejado' ? null : antigo && feita === null ? talhao.areaHa : (feita ?? 0);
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
              observacao: p.recado,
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
    return { hoje, safra, talhoes, montados, insumos, compras, precos };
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

  async lancar(orgId: string, usuarioId: string, novo: NovoManejo, agora = Date.now()): Promise<void> {
    const hoje = diaNaFazenda(agora);
    if (novo.dia > hoje) throw new BadRequestException({ codigo: 'MANEJO_NO_FUTURO', mensagem: 'O caderno guarda o que já foi feito. Para o que vem, faça um plano.' });
    const talhao = (await this.talhoes.listar(orgId)).find((t) => t.id === novo.talhaoId);
    if (!talhao) throw new NotFoundException({ codigo: 'TALHAO_NAO_ENCONTRADO', mensagem: 'Talhão não encontrado.' });
    const insumos = new Map((await this.repositorio.insumos(orgId)).map((i) => [i.id, i]));
    if (novo.insumos.some((i) => !insumos.has(i.insumoId))) throw new NotFoundException({ codigo: 'INSUMO_NAO_ENCONTRADO', mensagem: 'Um dos insumos não está no estoque.' });
    let cultura = novo.cultura ?? null;
    if (novo.planoId) {
      const plano = await this.planos.buscar(orgId, novo.planoId);
      if (!plano || !plano.talhaoIds.includes(novo.talhaoId)) throw new NotFoundException({ codigo: 'PLANO_NAO_ENCONTRADO', mensagem: 'Este plano não é deste talhão.' });
      const ja = await this.repositorio.manejos(orgId, '0000-01-01', '9999-12-31', novo.talhaoId);
      if (ja.some((m) => m.planoId === novo.planoId)) throw new ConflictException({ codigo: 'PLANO_JA_CONFIRMADO', mensagem: 'Este plano já foi confirmado neste talhão.' });
      cultura ??= plano.cultura;
    }
    const anotacao = novo.tipo === 'observacao';
    await this.repositorio.lancar(orgId, usuarioId, {
      talhaoId: novo.talhaoId,
      planoId: novo.planoId ?? null,
      tipo: novo.tipo,
      dia: novo.dia,
      areaHa: anotacao ? null : (novo.areaHa ?? talhao.areaHa),
      insumos: anotacao ? [] : novo.insumos,
      cultura: novo.tipo === 'plantio' ? cultura : null,
      produtividadeScHa: novo.tipo === 'colheita' ? (novo.produtividadeScHa ?? null) : null,
      umidadePct: novo.tipo === 'colheita' ? (novo.umidadePct ?? null) : null,
      observacao: novo.observacao,
    });
    this.esquecer(orgId);
  }

  /** Só o que foi lançado à mão sai do caderno; o que vem do plano some apagando o plano. */
  async apagarManejo(orgId: string, id: string): Promise<void> {
    const manejo = await this.repositorio.manejo(orgId, id);
    if (!manejo) throw new NotFoundException({ codigo: 'MANEJO_NAO_ENCONTRADO', mensagem: 'Este lançamento não existe mais.' });
    await this.repositorio.apagarManejo(orgId, id);
    this.esquecer(orgId);
  }

  async comprar(orgId: string, entrada: NovaEntrada, agora = Date.now()): Promise<void> {
    const insumo = entrada.insumoId ? await this.repositorio.insumo(orgId, entrada.insumoId) : await this.repositorio.insumoPeloNome(orgId, entrada.novo!);
    if (!insumo) throw new NotFoundException({ codigo: 'INSUMO_NAO_ENCONTRADO', mensagem: 'Este insumo não está no estoque.' });
    await this.repositorio.acertarInsumo(orgId, insumo.id, { minimo: entrada.minimo, sementesPorUnidade: insumo.grupo === 'semente' ? entrada.sementesPorUnidade : undefined });
    await this.repositorio.comprar(orgId, { insumoId: insumo.id, dia: entrada.dia ?? diaNaFazenda(agora), quantidade: entrada.quantidade, precoUnitario: entrada.precoUnitario, descricao: entrada.descricao });
    this.esquecer(orgId);
  }
}

/** O que o plano leva, por hectare: variedade (sementes/ha) e o produto com a dose. */
function dosesDoPlano(p: PlanoGravado, achar: (nome: string) => InsumoGuardado | null): Dose[] {
  const doses: Dose[] = [];
  if (p.operacao === 'plantio' && p.variedade) doses.push({ insumo: achar(p.variedade), nome: p.variedade, grupo: 'semente', dose: p.sementesPorHa });
  if (p.produto && (p.operacao === 'plantio' || p.operacao === 'adubacao' || p.operacao === 'pulverizacao')) {
    doses.push({ insumo: achar(p.produto), nome: p.produto, grupo: p.operacao === 'pulverizacao' ? 'defensivo' : 'fertilizante', dose: p.doseProduto });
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

const unidadeDaDose = (d: Dose) => (d.grupo === 'semente' ? 'sem/ha' : d.insumo ? `${d.insumo.unidade}/ha` : d.grupo === 'defensivo' ? 'L/ha' : 'kg/ha');

/** Monta o manejo com o total e o custo de cada insumo (custo = total x preço médio das compras). */
function montado(base: Omit<Manejo, 'insumos'>, doses: Dose[], areaQueConta: number | null, estimado: boolean, precos: Precos, cultura: string | null = null): Montado {
  const insumos: InsumoUsado[] = doses.map((d) => {
    const total = totalNoEstoque(d, areaQueConta);
    const preco = d.insumo ? (precos.get(d.insumo.id) ?? null) : null;
    return { insumoId: d.insumo?.id ?? null, nome: d.nome, grupo: d.grupo, dose: d.dose, unidadeDose: unidadeDaDose(d), total, unidade: d.insumo?.unidade ?? null, custo: total !== null && preco !== null ? Math.round(total * preco) : null, estimado };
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
    return insumo ? [{ insumo, nome: insumo.nome, grupo: insumo.grupo, dose: u.dose }] : [];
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
      .map((c) => ({ id: c.id, dia: c.dia, tipo: 'entrada', quantidade: c.quantidade, descricao: c.descricao ?? 'Compra', automatica: false, estimado: false }));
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
        descricao: estimado ? `${talhao} · ${m.manejo.titulo} (${m.areaQueConta?.toLocaleString('pt-BR')} de ${m.areaDoPlano?.toLocaleString('pt-BR')} ha feitos)` : `${talhao} · ${m.manejo.titulo}`,
        automatica: estimado,
        estimado,
      });
    }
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
      usadoNaSafra: umaCasa(usado),
      estimadoNaSafra: umaCasa(saidas.filter((e) => e.estimado).reduce((s, e) => s + e.quantidade, 0)),
      previsto: umaCasa(previsto),
      movimentos: [...entradas, ...saidas].sort((a, b) => b.dia.localeCompare(a.dia)).slice(0, 40),
    };
  });
}

