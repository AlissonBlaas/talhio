import {
  AreaFeitaNoTalhaoSchema,
  CadernoDoTalhaoSchema,
  EstoqueSchema,
  NovaEntradaSchema,
  NovoManejoSchema,
  ResumoDaSafraSchema,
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
  type TalhaoDaSafra,
  type TipoDeManejo,
} from '@talhio/shared';

import { diaIso } from '@/shared/lib/calendario';

import { emFalta } from '../textos';
import { insumos, lancar, manejos, registrarEntrada, SAFRA, talhoes, type ManejoGuardado, type TalhaoGuardado } from './dadosDeExemplo';

/**
 * Camada de dados da gestão da safra. VERSÃO DE TESTE: ainda não há rota na API; tudo sai de `dadosDeExemplo.ts`,
 * com uma pequena espera para a tela se comportar como se fosse buscar no servidor. As contas (custo, saldo,
 * estágio) ficam aqui só enquanto é exemplo: na versão de verdade elas vão para o servidor (o backend calcula os
 * números) e este arquivo volta a ser só `apiClient.get(...)` + o schema.
 */

const esperar = () => new Promise((ok) => setTimeout(ok, 300));
const hojeIso = () => diaIso(new Date());
const diasEntre = (de: string, ate: string) => Math.round((Date.parse(`${ate}T12:00:00Z`) - Date.parse(`${de}T12:00:00Z`)) / 86_400_000);
const GRUPOS: GrupoDeInsumo[] = ['semente', 'fertilizante', 'defensivo', 'combustivel', 'outro'];
const MAQUINA_DO_MANEJO: Record<TipoDeManejo, string[]> = { preparo: ['Trator 6150J'], plantio: ['Trator 8270R (24)'], adubacao: [], pulverizacao: ['Pulverizador 4730'], colheita: ['Colheitadeira S550'], observacao: [] };
const diesel = () => insumos.find((i) => i.grupo === 'combustivel');

/** Área que conta para o estoque e o custo: a feita, no manejo em andamento; a do manejo, nos outros. */
const areaQueConta = (m: ManejoGuardado) => (m.situacao === 'em-andamento' ? m.areaFeitaHa : m.areaHa);
/** Começou: feito ou em andamento (já mexeu no estoque e no custo). */
const comecou = (m: ManejoGuardado, hoje: string) => m.situacao !== 'planejado' && m.dia <= hoje;

/**
 * Insumos do manejo com o total e o custo. No manejo em andamento o total é ESTIMADO: dose do plano x área que as
 * máquinas já cobriram. No feito vindo da John Deere a dose é a lida do monitor (aqui, de exemplo).
 */
function usados(m: ManejoGuardado): InsumoUsado[] {
  const area = areaQueConta(m);
  return m.insumos.flatMap(({ insumoId, dose }) => {
    const ins = insumos.find((i) => i.id === insumoId);
    if (!ins) return [];
    const total = area === null ? null : Math.round(dose * area * 10) / 10;
    return [{ insumoId, nome: ins.nome, grupo: ins.grupo, dose, unidadeDose: ins.unidadeDose, total, unidade: ins.unidade, custo: total !== null && ins.precoMedio !== null ? Math.round(total * ins.precoMedio) : null, estimado: m.situacao === 'em-andamento' }];
  });
}

/** O que ainda falta do manejo: a área toda se não começou, o que sobra se está em andamento. */
function previstoDe(m: ManejoGuardado, insumoId: string): number {
  const dose = m.insumos.find((i) => i.insumoId === insumoId)?.dose ?? 0;
  const falta = m.situacao === 'em-andamento' ? Math.max(0, (m.areaHa ?? 0) - (m.areaFeitaHa ?? 0)) : (m.areaHa ?? 0);
  return dose * falta;
}

function paraManejo(m: ManejoGuardado): Manejo {
  return { ...m, insumos: usados(m) };
}

function custoDe(talhao: TalhaoGuardado, feitos: ManejoGuardado[], producaoSc: number | null): CustoDoTalhao {
  const soma = new Map<GrupoDeInsumo, number>();
  const precoDiesel = diesel()?.precoMedio ?? 0;
  for (const m of feitos) {
    for (const u of usados(m)) soma.set(u.grupo, (soma.get(u.grupo) ?? 0) + (u.custo ?? 0));
    if (m.dieselL) soma.set('combustivel', (soma.get('combustivel') ?? 0) + m.dieselL * precoDiesel);
  }
  const total = Math.round([...soma.values()].reduce((s, v) => s + v, 0));
  return {
    total,
    porHa: Math.round(total / talhao.areaHa),
    porSaca: producaoSc ? Math.round((total / producaoSc) * 100) / 100 : null,
    porGrupo: GRUPOS.flatMap((grupo) => (soma.get(grupo) ? [{ grupo, valor: Math.round(soma.get(grupo)!) }] : [])),
  };
}

function talhaoDaSafra(talhao: TalhaoGuardado, hoje: string): TalhaoDaSafra {
  const doTalhao = manejos.filter((m) => m.talhaoId === talhao.id);
  const feitos = doTalhao.filter((m) => comecou(m, hoje)).sort((a, b) => a.dia.localeCompare(b.dia));
  const marcos = feitos.filter((m) => m.situacao === 'feito').filter((m) => m.tipo === 'plantio' || m.tipo === 'colheita' || m.tipo === 'preparo');
  const ultimoMarco = marcos.at(-1);
  const plantio = [...feitos].reverse().find((m) => m.tipo === 'plantio');
  const colheita = ultimoMarco?.tipo === 'colheita' ? ultimoMarco : null;
  let estagio: Estagio = 'pousio';
  if (ultimoMarco?.tipo === 'preparo') estagio = 'preparo';
  if (ultimoMarco?.tipo === 'plantio') estagio = diasEntre(ultimoMarco.dia, hoje) < 20 ? 'plantado' : 'em-desenvolvimento';
  if (colheita) estagio = colheita.diaFim && colheita.diaFim > hoje ? 'colhendo' : 'colhido';
  const semente = plantio ? usados(plantio).find((u) => u.grupo === 'semente') : undefined;
  const [cultura, ...variedade] = semente?.nome.split(' ') ?? [];
  const produtividade = colheita?.produtividadeScHa ?? null;
  return {
    id: talhao.id,
    nome: talhao.nome,
    grupo: talhao.grupo,
    areaHa: talhao.areaHa,
    cultura: cultura ?? null,
    variedade: variedade.length ? variedade.join(' ') : null,
    estagio,
    plantioEm: plantio?.dia ?? null,
    diasDesdePlantio: plantio && !colheita ? diasEntre(plantio.dia, hoje) : null,
    aplicacoes: feitos.filter((m) => m.tipo === 'pulverizacao').length,
    ultimoManejo: feitos.length ? { tipo: feitos.at(-1)!.tipo, dia: feitos.at(-1)!.dia } : null,
    custo: custoDe(talhao, feitos, produtividade ? produtividade * talhao.areaHa : null),
    produtividadeScHa: produtividade,
  };
}

/**
 * Entradas e saídas de cada insumo. Saída de manejo vindo da John Deere é baixa automática; a de manejo em andamento é
 * ESTIMADA (dose do plano x área já feita) e vira previsto o que falta. Sem compra lançada, não há saldo.
 */
function estoque(hoje: string): InsumoDoEstoque[] {
  return insumos.map((ins) => {
    const saidas: Movimento[] = [];
    let previsto = 0;
    for (const m of manejos) {
      const talhao = talhoes.find((t) => t.id === m.talhaoId)?.nome ?? '';
      const diesel = ins.grupo === 'combustivel';
      if (!diesel && !m.insumos.some((i) => i.insumoId === ins.id)) continue;
      if (!diesel) previsto += comecou(m, hoje) && m.situacao === 'feito' ? 0 : previstoDe(m, ins.id);
      if (!comecou(m, hoje)) continue;
      const quantidade = diesel ? (m.dieselL ?? 0) : (usados(m).find((u) => u.insumoId === ins.id)?.total ?? 0);
      if (!quantidade) continue;
      const andamento = m.situacao === 'em-andamento';
      saidas.push({
        id: `s-${m.id}-${ins.id}`,
        dia: m.dia,
        tipo: 'saida',
        quantidade,
        descricao: andamento ? `${talhao} · ${m.titulo} (${m.areaFeitaHa?.toLocaleString('pt-BR')} de ${m.areaHa?.toLocaleString('pt-BR')} ha feitos)` : `${talhao} · ${m.titulo}`,
        automatica: m.origem !== 'manual',
        estimado: andamento,
      });
    }
    const comprado = ins.entradas.reduce((s, e) => s + e.quantidade, 0);
    const usado = saidas.reduce((s, e) => s + e.quantidade, 0);
    const estimado = saidas.filter((e) => e.estimado).reduce((s, e) => s + e.quantidade, 0);
    const movimentos = [...ins.entradas, ...saidas].sort((a, b) => b.dia.localeCompare(a.dia)).slice(0, 30);
    return {
      id: ins.id,
      nome: ins.nome,
      grupo: ins.grupo,
      unidade: ins.unidade,
      saldo: ins.entradas.length ? Math.round(comprado - usado) : null,
      minimo: ins.minimo,
      precoMedio: ins.precoMedio,
      usadoNaSafra: Math.round(usado),
      estimadoNaSafra: Math.round(estimado),
      previsto: Math.round(previsto),
      movimentos,
    };
  });
}

export const gestaoApi = {
  resumo: async (): Promise<ResumoDaSafra> => {
    await esperar();
    const hoje = hojeIso();
    const lista = talhoes.map((t) => talhaoDaSafra(t, hoje));
    const areaHa = lista.reduce((s, t) => s + t.areaHa, 0);
    const colhidos = lista.filter((t) => t.produtividadeScHa !== null);
    const areaColhidaHa = colhidos.reduce((s, t) => s + t.areaHa, 0);
    const custoTotal = lista.reduce((s, t) => s + t.custo.total, 0);
    const porGrupo = GRUPOS.map((grupo) => ({ grupo, valor: lista.reduce((s, t) => s + (t.custo.porGrupo.find((g) => g.grupo === grupo)?.valor ?? 0), 0) })).filter((g) => g.valor > 0);
    const feitos = manejos.filter((m) => m.situacao === 'feito' && m.dia <= hoje);
    return ResumoDaSafraSchema.parse({
      safra: SAFRA,
      areaHa,
      areaPlantadaHa: lista.filter((t) => t.plantioEm).reduce((s, t) => s + t.areaHa, 0),
      areaColhidaHa,
      custoTotal,
      custoPorHa: Math.round(custoTotal / areaHa),
      porGrupo,
      produtividadeScHa: areaColhidaHa ? Math.round((colhidos.reduce((s, t) => s + t.produtividadeScHa! * t.areaHa, 0) / areaColhidaHa) * 10) / 10 : null,
      talhoes: lista,
      insumosEmFalta: estoque(hoje).filter(emFalta).length,
      manejosAutomaticos: feitos.filter((m) => m.origem === 'john-deere').length,
      manejosTotal: feitos.length,
    });
  },

  caderno: async (talhaoId: string): Promise<CadernoDoTalhao> => {
    await esperar();
    const hoje = hojeIso();
    const talhao = talhoes.find((t) => t.id === talhaoId);
    if (!talhao) throw new Error('Talhão não encontrado.');
    const doTalhao = manejos.filter((m) => m.talhaoId === talhaoId).map(paraManejo);
    const planejados = doTalhao.filter((m) => m.situacao === 'planejado' || m.dia > hoje).map((m) => ({ ...m, situacao: 'planejado' as const })).sort((a, b) => a.dia.localeCompare(b.dia));
    const andamento = doTalhao.filter((m) => m.situacao === 'em-andamento' && m.dia <= hoje);
    const feitos = doTalhao.filter((m) => m.situacao === 'feito' && m.dia <= hoje).sort((a, b) => b.dia.localeCompare(a.dia));
    return CadernoDoTalhaoSchema.parse({ talhao: talhaoDaSafra(talhao, hoje), manejos: [...planejados, ...andamento, ...feitos] });
  },

  /**
   * EXEMPLO da cobertura do mapa: na versão de verdade é a soma das passadas das máquinas no talhão naquele dia
   * (`cobertura_diaria`), só das máquinas cujo implemento é dessa operação. Aqui: um número fixo por talhão e dia,
   * e nenhuma medida na adubação (distribuidor sem monitor, como na Mangueira).
   */
  areaFeita: async (talhaoId: string, tipo: TipoDeManejo, dia: string): Promise<AreaFeitaNoTalhao> => {
    await esperar();
    const talhao = talhoes.find((t) => t.id === talhaoId);
    if (!talhao) throw new Error('Talhão não encontrado.');
    const semMedida = tipo === 'observacao' || tipo === 'adubacao' || dia > hojeIso();
    const sorteio = [...`${talhaoId}${tipo}${dia}`].reduce((s, c) => (s * 31 + c.charCodeAt(0)) % 997, 7) / 997;
    const parte = sorteio < 0.5 ? 1 : 0.55 + sorteio * 0.4;
    return AreaFeitaNoTalhaoSchema.parse({
      talhaoId,
      dia,
      areaHa: semMedida ? null : Math.round(talhao.areaHa * parte * 10) / 10,
      areaDoTalhaoHa: talhao.areaHa,
      maquinas: semMedida ? [] : MAQUINA_DO_MANEJO[tipo],
    });
  },

  estoque: async (): Promise<InsumoDoEstoque[]> => {
    await esperar();
    return EstoqueSchema.parse(estoque(hojeIso()));
  },

  lancarManejo: async (novo: NovoManejo): Promise<void> => {
    await esperar();
    lancar(NovoManejoSchema.parse(novo));
  },

  registrarEntrada: async (nova: NovaEntrada): Promise<void> => {
    await esperar();
    registrarEntrada(NovaEntradaSchema.parse(nova));
  },
};
