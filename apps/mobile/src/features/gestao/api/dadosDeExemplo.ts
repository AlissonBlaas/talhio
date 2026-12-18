import type { GrupoDeInsumo, Manejo, Movimento, NovaEntrada, NovoManejo, TipoDeManejo } from '@talhio/shared';

import { diaIso } from '@/shared/lib/calendario';

/**
 * DADOS DE EXEMPLO da gestão da safra (versão de teste, 18/12). Nada aqui vem da fazenda: é uma fazenda inventada de
 * 627 ha com soja, milho e trigo, para ver como as telas ficam. Fica na memória do aparelho: o que for lançado vale
 * até fechar o app. Quando a API existir, este arquivo sai e `gestaoApi.ts` passa a chamar o servidor.
 */

export type InsumoGuardado = { id: string; nome: string; grupo: GrupoDeInsumo; unidade: string; unidadeDose: string; minimo: number | null; precoMedio: number | null; entradas: Movimento[] };
export type TalhaoGuardado = { id: string; nome: string; grupo: string; areaHa: number };
/** Insumo dentro do manejo: o total sai da dose x área. */
export type ManejoGuardado = Omit<Manejo, 'insumos'> & { insumos: { insumoId: string; dose: number }[] };

export const SAFRA = '2026/27';
/** Diesel por hectare em cada manejo, só para o exemplo (no real vem do monitor). */
const DIESEL_POR_HA: Record<TipoDeManejo, number> = { preparo: 9, plantio: 7, adubacao: 2.5, pulverizacao: 1.2, colheita: 12, observacao: 0 };

const entrada = (dia: string, quantidade: number, descricao: string, n: number): Movimento => ({ id: `e-${n}-${dia}`, dia, tipo: 'entrada', quantidade, descricao, automatica: false, estimado: false });

export const talhoes: TalhaoGuardado[] = [
  { id: 'g1', nome: 'Q1', grupo: 'Sede', areaHa: 82 },
  { id: 'g2', nome: 'Q2', grupo: 'Sede', areaHa: 64 },
  { id: 'g3', nome: 'Q3', grupo: 'Sede', areaHa: 110 },
  { id: 'g4', nome: 'Q4', grupo: 'Coxilha', areaHa: 95 },
  { id: 'g5', nome: 'Q5', grupo: 'Coxilha', areaHa: 48 },
  { id: 'g6', nome: 'Q6', grupo: 'Coxilha', areaHa: 70 },
  { id: 'g7', nome: 'Q7', grupo: 'Várzea', areaHa: 120 },
  { id: 'g8', nome: 'Q8', grupo: 'Várzea', areaHa: 38 },
];

export const insumos: InsumoGuardado[] = [
  { id: 'soja-tmg', nome: 'Soja TMG 7063 IPRO', grupo: 'semente', unidade: 'kg', unidadeDose: 'kg/ha', minimo: null, precoMedio: 8.5, entradas: [entrada('2026-09-10', 13_000, 'Compra Agro Sul, nota 4411', 1)] },
  { id: 'soja-ns', nome: 'Soja NS 5933 IPRO', grupo: 'semente', unidade: 'kg', unidadeDose: 'kg/ha', minimo: null, precoMedio: 9.1, entradas: [entrada('2026-09-10', 12_000, 'Compra Agro Sul, nota 4411', 2)] },
  { id: 'milho', nome: 'Milho P3016 VYHR', grupo: 'semente', unidade: 'sc', unidadeDose: 'sc/ha', minimo: null, precoMedio: 1_350, entradas: [entrada('2026-08-20', 240, 'Compra Pioneer, nota 9902', 3)] },
  { id: 'trigo', nome: 'Trigo TBIO Audaz', grupo: 'semente', unidade: 'kg', unidadeDose: 'kg/ha', minimo: null, precoMedio: 3.2, entradas: [entrada('2026-06-25', 16_000, 'Semente própria', 4)] },
  { id: 'npk', nome: 'NPK 02-20-20', grupo: 'fertilizante', unidade: 'kg', unidadeDose: 'kg/ha', minimo: 10_000, precoMedio: 3.4, entradas: [entrada('2026-06-15', 120_000, 'Compra Coop. Tritícola, nota 1207', 5), entrada('2026-09-02', 90_000, 'Compra Coop. Tritícola, nota 1388', 6)] },
  { id: 'ureia', nome: 'Ureia 45%', grupo: 'fertilizante', unidade: 'kg', unidadeDose: 'kg/ha', minimo: 8_000, precoMedio: 3.1, entradas: [entrada('2026-08-01', 80_000, 'Compra Coop. Tritícola, nota 1301', 7)] },
  { id: 'kcl', nome: 'Cloreto de potássio', grupo: 'fertilizante', unidade: 'kg', unidadeDose: 'kg/ha', minimo: 5_000, precoMedio: 3, entradas: [entrada('2026-10-01', 40_000, 'Compra Coop. Tritícola, nota 1420', 8)] },
  { id: 'glifosato', nome: 'Glifosato 480', grupo: 'defensivo', unidade: 'L', unidadeDose: 'L/ha', minimo: 300, precoMedio: 28, entradas: [entrada('2026-07-10', 3_000, 'Compra Agro Sul, nota 4120', 9)] },
  { id: 'cletodim', nome: 'Cletodim 240', grupo: 'defensivo', unidade: 'L', unidadeDose: 'L/ha', minimo: 40, precoMedio: 85, entradas: [entrada('2026-10-20', 200, 'Compra Agro Sul, nota 4480', 10)] },
  { id: 'atrazina', nome: 'Atrazina 500', grupo: 'defensivo', unidade: 'L', unidadeDose: 'L/ha', minimo: 100, precoMedio: 26, entradas: [entrada('2026-09-01', 900, 'Compra Agro Sul, nota 4302', 11)] },
  { id: 'fungicida', nome: 'Fox Xpro', grupo: 'defensivo', unidade: 'L', unidadeDose: 'L/ha', minimo: 60, precoMedio: 210, entradas: [entrada('2026-11-25', 240, 'Compra Bayer, nota 7710', 12)] },
  { id: 'inseticida', nome: 'Engeo Pleno S', grupo: 'defensivo', unidade: 'L', unidadeDose: 'L/ha', minimo: 30, precoMedio: null, entradas: [] },
  { id: 'diesel', nome: 'Diesel S10', grupo: 'combustivel', unidade: 'L', unidadeDose: 'L/ha', minimo: 3_000, precoMedio: 6.2, entradas: [entrada('2026-07-01', 15_000, 'Tanque da sede, nota 88120', 14), entrada('2026-10-05', 15_000, 'Tanque da sede, nota 88544', 15)] },
];

let proximo = 1;
const manejo = (talhaoId: string, tipo: TipoDeManejo, dia: string, titulo: string, uso: { insumoId: string; dose: number }[], extra: Partial<ManejoGuardado> = {}): ManejoGuardado => {
  const talhao = talhoes.find((t) => t.id === talhaoId)!;
  const situacao = extra.situacao ?? 'feito';
  return {
    id: `m${proximo++}`,
    talhaoId,
    tipo,
    origem: situacao === 'feito' ? 'john-deere' : 'plano',
    situacao,
    dia,
    diaFim: null,
    titulo,
    areaHa: talhao.areaHa,
    areaFeitaHa: null,
    insumos: uso,
    maquinas: tipo === 'pulverizacao' ? ['Pulverizador 4730'] : tipo === 'colheita' ? ['Colheitadeira S550'] : tipo === 'preparo' ? ['Trator 6150J'] : ['Trator 8270R (24)'],
    operadores: tipo === 'pulverizacao' ? ['João'] : ['Mário'],
    produtividadeScHa: null,
    umidadePct: null,
    dieselL: situacao === 'feito' ? Math.round(DIESEL_POR_HA[tipo] * talhao.areaHa) : situacao === 'em-andamento' ? Math.round(DIESEL_POR_HA[tipo] * (extra.areaFeitaHa ?? 0)) : null,
    observacao: null,
    autor: null,
    ...extra,
  };
};

/** Soja: dessecação, plantio com adubo de base, herbicida, fungicida e o inseticida planejado. */
const soja = (t: string, semente: string, plantio: string, dias: { pos?: string; fungicida?: string; inseticida?: string }) => [
  manejo(t, 'pulverizacao', somar(plantio, -12), 'Dessecação antes do plantio', [{ insumoId: 'glifosato', dose: 2.5 }]),
  manejo(t, 'plantio', plantio, semente.startsWith('soja-tmg') ? 'Soja TMG 7063 IPRO' : 'Soja NS 5933 IPRO', [{ insumoId: semente, dose: semente === 'soja-tmg' ? 55 : 60 }, { insumoId: 'npk', dose: 300 }], { diaFim: somar(plantio, 2) }),
  ...(dias.pos ? [manejo(t, 'pulverizacao', dias.pos, 'Herbicida em pós-emergência', [{ insumoId: 'glifosato', dose: 2 }, { insumoId: 'cletodim', dose: 0.45 }])] : []),
  ...(dias.fungicida ? [manejo(t, 'pulverizacao', dias.fungicida, 'Fungicida, 1ª aplicação', [{ insumoId: 'fungicida', dose: 0.5 }])] : []),
  ...(dias.inseticida ? [manejo(t, 'pulverizacao', dias.inseticida, 'Inseticida para percevejo', [{ insumoId: 'inseticida', dose: 0.25 }], { situacao: 'planejado' })] : []),
];

/** Milho: plantio com base, atrazina, ureia em cobertura (lançada à mão: o distribuidor não tem monitor). */
const milho = (t: string, plantio: string) => [
  manejo(t, 'pulverizacao', somar(plantio, -10), 'Dessecação antes do plantio', [{ insumoId: 'glifosato', dose: 2.5 }]),
  manejo(t, 'plantio', plantio, 'Milho P3016 VYHR', [{ insumoId: 'milho', dose: 1.3 }, { insumoId: 'npk', dose: 350 }], { diaFim: somar(plantio, 3) }),
  manejo(t, 'pulverizacao', somar(plantio, 20), 'Herbicida em pós-emergência', [{ insumoId: 'atrazina', dose: 4 }]),
  manejo(t, 'adubacao', somar(plantio, 32), 'Ureia em cobertura (V4)', [{ insumoId: 'ureia', dose: 250 }], { origem: 'manual', maquinas: ['Distribuidor Hércules'], autor: 'Maurício', observacao: 'Distribuidor sem monitor, lançado à mão.' }),
  manejo(t, 'pulverizacao', somar(plantio, 55), 'Fungicida, 1ª aplicação', [{ insumoId: 'fungicida', dose: 0.5 }]),
  manejo(t, 'colheita', '2027-02-10', 'Colheita do milho', [], { situacao: 'planejado' }),
];

function somar(dia: string, dias: number): string {
  const d = new Date(`${dia}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + dias);
  return d.toISOString().slice(0, 10);
}

export const manejos: ManejoGuardado[] = [
  ...soja('g1', 'soja-tmg', '2026-10-28', { pos: '2026-11-20', fungicida: '2026-12-10', inseticida: '2026-12-28' }),
  manejo('g1', 'observacao', '2026-12-15', 'Percevejo no monitoramento', [], { origem: 'manual', autor: 'Maurício', maquinas: [], operadores: [], dieselL: null, areaHa: null, observacao: '2 percevejos por pano de batida na borda leste. Reavaliar em 7 dias.' }),
  ...soja('g2', 'soja-ns', '2026-11-05', { pos: '2026-11-28', inseticida: '2026-12-30' }),
  ...milho('g3', '2026-09-18'),
  ...soja('g4', 'soja-tmg', '2026-11-12', { pos: '2026-12-05' }),
  // Planos que as máquinas estão fazendo agora: o estoque já baixou a parte feita, ESTIMADA pela dose do plano.
  manejo('g4', 'pulverizacao', '2026-12-17', 'Fungicida, 1ª aplicação', [{ insumoId: 'fungicida', dose: 0.5 }], { situacao: 'em-andamento', areaFeitaHa: 58 }),
  ...soja('g5', 'soja-ns', '2026-11-20', {}),
  manejo('g5', 'pulverizacao', '2026-12-18', 'Herbicida em pós-emergência', [{ insumoId: 'glifosato', dose: 2 }, { insumoId: 'cletodim', dose: 0.45 }], { situacao: 'em-andamento', areaFeitaHa: 21 }),
  ...milho('g6', '2026-09-25'),
  // Q7: trigo de inverno já colhido, soja planejada em seguida.
  manejo('g7', 'plantio', '2026-07-05', 'Trigo TBIO Audaz', [{ insumoId: 'trigo', dose: 130 }, { insumoId: 'npk', dose: 250 }], { diaFim: '2026-07-07' }),
  manejo('g7', 'adubacao', '2026-08-12', 'Ureia em cobertura (perfilhamento)', [{ insumoId: 'ureia', dose: 150 }], { origem: 'manual', maquinas: ['Distribuidor Hércules'], autor: 'Maurício' }),
  manejo('g7', 'pulverizacao', '2026-09-08', 'Fungicida no trigo', [{ insumoId: 'fungicida', dose: 0.5 }]),
  manejo('g7', 'colheita', '2026-11-22', 'Colheita do trigo', [], { diaFim: '2026-11-25', produtividadeScHa: 54, umidadePct: 13.2 }),
  manejo('g7', 'plantio', '2026-12-22', 'Soja NS 5933 IPRO (depois do trigo)', [{ insumoId: 'soja-ns', dose: 60 }, { insumoId: 'kcl', dose: 100 }], { situacao: 'planejado' }),
  // Q8: só o preparo até agora.
  manejo('g8', 'preparo', '2026-12-12', 'Gradagem para correção', [], { maquinas: ['Trator 6150J'], diaFim: '2026-12-13' }),
];

/** Lança um manejo à mão: entra no caderno e dá baixa no estoque (as saídas são calculadas dos manejos). */
export function lancar(novo: NovoManejo): ManejoGuardado {
  const talhao = talhoes.find((t) => t.id === novo.talhaoId);
  if (!talhao) throw new Error('Talhão não encontrado.');
  const nomes = novo.insumos.map((i) => insumos.find((x) => x.id === i.insumoId)?.nome).filter(Boolean);
  const titulo = novo.tipo === 'observacao' ? (novo.observacao?.split('\n')[0]?.slice(0, 60) ?? 'Anotação') : nomes.length ? nomes.join(' + ') : `${novo.tipo === 'preparo' ? 'Preparo do solo' : 'Manejo'} lançado à mão`;
  const area = novo.tipo === 'observacao' ? null : (novo.areaHa ?? talhao.areaHa);
  const criado: ManejoGuardado = {
    ...manejo(talhao.id, novo.tipo, novo.dia, titulo, novo.insumos),
    origem: 'manual',
    areaHa: area,
    areaFeitaHa: null,
    maquinas: [],
    operadores: [],
    dieselL: null,
    observacao: novo.observacao,
    autor: 'Você',
  };
  manejos.push(criado);
  return criado;
}

/** Registra uma compra: soma ao saldo e refaz o preço médio. */
export function registrarEntrada(nova: NovaEntrada): void {
  const insumo = insumos.find((i) => i.id === nova.insumoId);
  if (!insumo) throw new Error('Insumo não encontrado.');
  const comprado = insumo.entradas.reduce((s, e) => s + e.quantidade, 0);
  if (nova.precoUnitario !== null) insumo.precoMedio = insumo.precoMedio === null ? nova.precoUnitario : (insumo.precoMedio * comprado + nova.precoUnitario * nova.quantidade) / (comprado + nova.quantidade);
  const hoje = diaIso(new Date());
  insumo.entradas.push(entrada(hoje, nova.quantidade, nova.descricao ?? 'Compra', insumo.entradas.length + 100 + Math.round(Math.random() * 1e6)));
}
