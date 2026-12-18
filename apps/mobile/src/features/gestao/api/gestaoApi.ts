import {
  CadernoDoTalhaoSchema,
  EstoqueSchema,
  NovaEntradaSchema,
  NovoManejoSchema,
  ResumoDaSafraSchema,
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
const diesel = () => insumos.find((i) => i.grupo === 'combustivel');

function usados(m: ManejoGuardado): InsumoUsado[] {
  return m.insumos.flatMap(({ insumoId, dose }) => {
    const ins = insumos.find((i) => i.id === insumoId);
    if (!ins) return [];
    const total = m.areaHa === null ? null : Math.round(dose * m.areaHa * 10) / 10;
    return [{ insumoId, nome: ins.nome, grupo: ins.grupo, dose, unidadeDose: ins.unidadeDose, total, unidade: ins.unidade, custo: total !== null && ins.precoMedio !== null ? Math.round(total * ins.precoMedio) : null }];
  });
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
  const feitos = doTalhao.filter((m) => m.situacao === 'feito' && m.dia <= hoje).sort((a, b) => a.dia.localeCompare(b.dia));
  const marcos = feitos.filter((m) => m.tipo === 'plantio' || m.tipo === 'colheita' || m.tipo === 'preparo');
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

/** Entradas e saídas de cada insumo. Saída de manejo feito é baixa automática quando o manejo veio da John Deere. */
function estoque(hoje: string): InsumoDoEstoque[] {
  return insumos.map((ins) => {
    const saidas: Movimento[] = [];
    let previsto = 0;
    for (const m of manejos) {
      const talhao = talhoes.find((t) => t.id === m.talhaoId)?.nome ?? '';
      const feito = m.situacao === 'feito' && m.dia <= hoje;
      const quantidade = ins.grupo === 'combustivel' ? (m.dieselL ?? 0) : (usados(m).find((u) => u.insumoId === ins.id)?.total ?? 0);
      if (!quantidade) continue;
      if (!feito) previsto += quantidade;
      else saidas.push({ id: `s-${m.id}-${ins.id}`, dia: m.dia, tipo: 'saida', quantidade, descricao: `${talhao} · ${m.titulo}`, automatica: m.origem === 'john-deere' });
    }
    const comprado = ins.entradas.reduce((s, e) => s + e.quantidade, 0);
    const usado = saidas.reduce((s, e) => s + e.quantidade, 0);
    const movimentos = [...ins.entradas, ...saidas].sort((a, b) => b.dia.localeCompare(a.dia)).slice(0, 30);
    return { id: ins.id, nome: ins.nome, grupo: ins.grupo, unidade: ins.unidade, saldo: Math.round(comprado - usado), minimo: ins.minimo, precoMedio: ins.precoMedio, usadoNaSafra: Math.round(usado), previsto: Math.round(previsto), movimentos };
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
    const feitos = doTalhao.filter((m) => m.situacao === 'feito' && m.dia <= hoje).sort((a, b) => b.dia.localeCompare(a.dia));
    return CadernoDoTalhaoSchema.parse({ talhao: talhaoDaSafra(talhao, hoje), manejos: [...planejados, ...feitos] });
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
