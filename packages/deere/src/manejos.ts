/**
 * Manejos lidos das operações de campo da John Deere (Field Operations, escopo `ag2`): o que foi plantado, aplicado e
 * colhido em cada talhão, com o produto, a variedade, a dose REAL que o monitor registrou e a produtividade. Funções
 * puras, sem rede: o `DeereProvedor` busca, isto traduz.
 *
 * Formas conferidas com a documentação da John Deere em 18/12/2026 (especificação OpenAPI da Field Operations API e os
 * exemplos de resposta de `measurementTypes/{tipo}`). NÃO conferidas com uma conta real: nenhuma fazenda ligada ao
 * Talhio documenta as operações no Operations Center até esta data.
 */

type Numero = number | string | null | undefined;
const num = (v: Numero): number | null => {
  const n = typeof v === 'string' ? Number(v) : v;
  return typeof n === 'number' && Number.isFinite(n) ? n : null;
};

/** `{ value, unitId }` da John Deere ("EventMeasurement"). As unidades seguem o sistema da ADAPT. */
export interface MedidaDeere {
  value?: Numero;
  unitId?: string;
}

/** Produto como vem na operação de aplicação (`products`): um produto só, ou "Tank Mix" com os componentes. */
export interface ProdutoDaOperacaoDeere {
  name?: string;
  productType?: string;
  tankMix?: boolean;
  rate?: MedidaDeere;
  carrier?: { name?: string; rate?: MedidaDeere };
  components?: { name?: string; rate?: MedidaDeere; productType?: string }[];
}

/** Operação de campo com o que a lista da John Deere traz além do que o resto do Talhio já lia. */
export interface OperacaoComProdutosDeere {
  id: string;
  fieldOperationType?: string;
  cropSeason?: string | number;
  cropName?: string;
  startDate?: string;
  endDate?: string;
  modifiedTime?: string;
  varieties?: { name?: string; productType?: string }[];
  /** A documentação mostra um objeto só; aceitamos lista também. */
  products?: ProdutoDaOperacaoDeere | ProdutoDaOperacaoDeere[];
  fieldOperationMachines?: { machineId?: Numero; vin?: string; operators?: { name?: string }[] }[];
}

/** Total de um produto ou variedade dentro da medição (`productTotals`, `varietyTotals`, `applicationProductTotals`). */
export interface TotalDeere {
  name?: string;
  carrier?: boolean;
  productType?: string;
  area?: MedidaDeere;
  appliedArea?: MedidaDeere;
  totalMaterial?: MedidaDeere;
  averageMaterial?: MedidaDeere;
  yield?: MedidaDeere;
  averageYield?: MedidaDeere;
  averageMoisture?: MedidaDeere;
  productTotals?: TotalDeere[];
}

/** Resposta de `GET /fieldOperations/{id}/measurementTypes/{tipo}` (só o que o Talhio usa). */
export interface MedicaoDoManejoDeere extends TotalDeere {
  measurementName?: string;
  measurementCategory?: string;
  varietyTotals?: TotalDeere[];
  applicationProductTotals?: TotalDeere[];
}

export type TipoDoManejoDeere = 'preparo' | 'plantio' | 'adubacao' | 'pulverizacao' | 'colheita';
/** Em que unidade está a dose: sementes, quilos ou litros (sempre por hectare; o total, sem o "por hectare"). */
export type BaseDoInsumo = 'sementes' | 'kg' | 'L';

export interface InsumoDaOperacao {
  nome: string;
  grupo: 'semente' | 'fertilizante' | 'defensivo';
  /** Dose média REAL por hectare (o que o monitor mediu), na `base`. Nulo = não veio. */
  dose: number | null;
  /** Total aplicado na operação, na `base`. Nulo = não veio (aí o Talhio usa dose x área). */
  total: number | null;
  base: BaseDoInsumo;
}

/** Um manejo do caderno, tirado de uma operação de campo. */
export interface ManejoDaOperacao {
  operacaoId: string;
  /** Id do talhão NA John Deere (quem chama traduz para o id do Talhio). */
  talhaoDeereId: string;
  tipo: TipoDoManejoDeere;
  inicio: string;
  fim: string | null;
  /** `modifiedTime` da operação: mudou, a operação é lida de novo. */
  modificadoEm: string | null;
  /** Nome em português quando conhecido ("Soja"); senão o da John Deere ("CANOLA"). */
  cultura: string | null;
  areaHa: number | null;
  insumos: InsumoDaOperacao[];
  /** Só colheita: produtividade seca em kg por hectare e umidade média. */
  produtividadeKgHa: number | null;
  umidadePct: number | null;
  maquinaIds: string[];
  operadores: string[];
  /** A medição com os totais foi lida. Falso = só o que a lista traz (nome do produto e taxa, sem total). */
  comTotais: boolean;
}

/** Tipo de operação da John Deere -> manejo do caderno. "Carting" e o resto não entram. */
export function tipoDoManejo(op: Pick<OperacaoComProdutosDeere, 'fieldOperationType' | 'products'>): TipoDoManejoDeere | null {
  const t = (op.fieldOperationType ?? '').toLowerCase();
  if (t.includes('till')) return 'preparo';
  if (t.includes('seed') || t.includes('plant')) return 'plantio';
  if (t.includes('harvest')) return 'colheita';
  if (t.includes('applic')) return ehAdubacao(produtosDe(op)) ? 'adubacao' : 'pulverizacao';
  return null;
}

/** A medição com os totais de cada tipo de manejo ("Result" = o que a máquina fez, não o que era para fazer). */
export const MEDICAO_DO_MANEJO: Record<TipoDoManejoDeere, string | null> = {
  plantio: 'SeedingVarietiesResult',
  pulverizacao: 'ApplicationRateResult',
  adubacao: 'ApplicationRateResult',
  colheita: 'HarvestYieldResult',
  preparo: null,
};

const produtosDe = (op: Pick<OperacaoComProdutosDeere, 'products'>): ProdutoDaOperacaoDeere[] => (Array.isArray(op.products) ? op.products : op.products ? [op.products] : []);

/** Os produtos de verdade da operação (componentes da calda, sem a água). */
function componentesDe(produtos: ProdutoDaOperacaoDeere[]): { name?: string; rate?: MedidaDeere; productType?: string }[] {
  return produtos.flatMap((p) => (p.tankMix || p.components?.length ? (p.components ?? []) : [p]));
}

/**
 * Aplicação é adubação quando todo produto é fertilizante (`productType: FERTILIZER`), ou, sem o tipo, quando a dose é
 * em massa (kg/ha, lb/ac: adubo sólido). Calda em litros sem tipo conta como pulverização. A regra da massa é SUPOSIÇÃO.
 */
function ehAdubacao(produtos: ProdutoDaOperacaoDeere[]): boolean {
  const itens = componentesDe(produtos);
  if (itens.length === 0) return false;
  return itens.every((c) => {
    const tipo = (c.productType ?? '').toUpperCase();
    if (tipo) return tipo === 'FERTILIZER';
    return paraBase(num(c.rate?.value), c.rate?.unitId)?.base === 'kg';
  });
}

/** Quanto vale 1 unidade do numerador na base do Talhio. */
const FATORES: Record<string, { base: BaseDoInsumo; fator: number }> = {
  l: { base: 'L', fator: 1 },
  ml: { base: 'L', fator: 0.001 },
  gal: { base: 'L', fator: 3.785_41 },
  qt: { base: 'L', fator: 0.946_353 },
  pt: { base: 'L', fator: 0.473_176 },
  floz: { base: 'L', fator: 0.029_573_5 },
  kg: { base: 'kg', fator: 1 },
  g: { base: 'kg', fator: 0.001 },
  t: { base: 'kg', fator: 1000 },
  lb: { base: 'kg', fator: 0.453_592 },
  oz: { base: 'kg', fator: 0.028_349_5 },
  seeds: { base: 'sementes', fator: 1 },
  seed: { base: 'sementes', fator: 1 },
  ksds: { base: 'sementes', fator: 1000 },
  thousandseeds: { base: 'sementes', fator: 1000 },
};
const HECTARES_POR_ACRE = 0.404_686;

/**
 * Valor da John Deere na base do Talhio. "l1ha-1" (litros por hectare) e "gal1ac-1" viram L/ha; "seeds" vira sementes.
 * `porHa` diz se o valor é por área. Unidade desconhecida = nulo (o Talhio não chuta conversão).
 */
export function paraBase(valor: number | null, unitId: string | undefined): { valor: number; base: BaseDoInsumo; porHa: boolean } | null {
  if (valor === null || !unitId) return null;
  const u = unitId.trim();
  const taxa = /^(.+?)1(ha|ac)-1$/i.exec(u);
  const numerador = taxa ? taxa[1]! : u;
  // "Mg" (megagrama) é tonelada; "mg" (miligrama) não aparece em dose de lavoura e fica sem conversão.
  const f = numerador === 'Mg' ? FATORES.t : FATORES[numerador.toLowerCase()];
  if (!f) return null;
  let v = valor * f.fator;
  if (taxa && taxa[2]!.toLowerCase() === 'ac') v /= HECTARES_POR_ACRE;
  return { valor: v, base: f.base, porHa: !!taxa };
}

/** Hectares (converte acres). */
export function hectares(m: MedidaDeere | undefined): number | null {
  const v = num(m?.value);
  if (v === null) return null;
  const u = (m?.unitId ?? 'ha').toLowerCase();
  if (u === 'ha') return v;
  if (u.startsWith('ac')) return v * HECTARES_POR_ACRE;
  if (u === 'm2') return v / 10_000;
  return null;
}

/** Quilos por bushel, para quando a colheita vem em volume (sem `Accept-Yield-Preference: MASS`). */
const KG_POR_BUSHEL: Record<string, number> = { SOYBEANS: 27.215_5, WHEAT: 27.215_5, CORN_WET: 25.401_2, CORN: 25.401_2, SORGHUM: 25.401_2, BARLEY: 21.772_4, OATS: 14.515_0 };

/** Produtividade em kg/ha: em massa direto; em bushels, pelo peso do bushel da cultura (só as conhecidas). */
export function produtividadeKgHa(m: MedidaDeere | undefined, cultura: string | undefined): number | null {
  const v = num(m?.value);
  if (v === null || !m?.unitId) return null;
  const massa = paraBase(v, m.unitId);
  if (massa?.base === 'kg' && massa.porHa) return massa.valor;
  const bu = /^bu1(ha|ac)-1$/i.exec(m.unitId);
  const kg = KG_POR_BUSHEL[(cultura ?? '').toUpperCase()];
  if (!bu || !kg) return null;
  return (v * kg) / (bu[1]!.toLowerCase() === 'ac' ? HECTARES_POR_ACRE : 1);
}

/** Nome da cultura da John Deere em português, nas que o Talhio mais vê. */
const CULTURAS: Record<string, string> = { SOYBEANS: 'Soja', CORN_WET: 'Milho', CORN: 'Milho', WHEAT: 'Trigo', SORGHUM: 'Sorgo', BARLEY: 'Cevada', OATS: 'Aveia', COTTON: 'Algodão', RICE: 'Arroz', BEANS: 'Feijão', CANOLA: 'Canola', SUNFLOWER: 'Girassol' };
export const culturaEmPortugues = (nome: string | undefined): string | null => (nome ? (CULTURAS[nome.toUpperCase()] ?? nome) : null);

const arredonda = (n: number | null, casas = 2) => (n === null ? null : Math.round(n * 10 ** casas) / 10 ** casas);

/** Insumo a partir de um total da medição. A dose vem por hectare; o total, sem área. */
function doTotal(t: TotalDeere, grupo: InsumoDaOperacao['grupo']): InsumoDaOperacao | null {
  if (!t.name || t.carrier) return null;
  const dose = paraBase(num(t.averageMaterial?.value), t.averageMaterial?.unitId);
  const total = paraBase(num(t.totalMaterial?.value), t.totalMaterial?.unitId);
  const base = dose?.base ?? total?.base;
  if (!base) return { nome: t.name.trim(), grupo, dose: null, total: null, base: grupo === 'semente' ? 'sementes' : grupo === 'fertilizante' ? 'kg' : 'L' };
  return { nome: t.name.trim(), grupo, dose: dose?.porHa ? arredonda(dose.valor, 4) : null, total: total && !total.porHa && total.base === base ? arredonda(total.valor) : null, base };
}

const grupoDoProduto = (tipo: string | undefined, adubacao: boolean): InsumoDaOperacao['grupo'] => {
  const t = (tipo ?? '').toUpperCase();
  if (t === 'FERTILIZER') return 'fertilizante';
  if (t === 'CHEMICAL') return 'defensivo';
  return adubacao ? 'fertilizante' : 'defensivo';
};

/**
 * Monta o manejo de uma operação. `medicao` é a resposta da medição de `MEDICAO_DO_MANEJO` (nula se não foi lida ou não
 * existe): com ela vêm a área, a dose média REAL e o total de cada produto ou variedade; sem ela, só o que a lista da
 * operação traz (nome do produto e a taxa, sem área nem total).
 */
export function manejoDaOperacao(op: OperacaoComProdutosDeere, talhaoDeereId: string, medicao: MedicaoDoManejoDeere | null): ManejoDaOperacao | null {
  const tipo = tipoDoManejo(op);
  if (!tipo || !op.startDate) return null;
  const adubacao = tipo === 'adubacao';
  const produtos = componentesDe(produtosDe(op));
  const tipoDoNome = new Map(produtos.flatMap((p) => (p.name && p.productType ? [[p.name.trim().toLowerCase(), p.productType] as const] : [])));
  let insumos: InsumoDaOperacao[] = [];
  let area: number | null = null;
  let produtividade: number | null = null;
  let umidade: number | null = null;

  if (medicao) {
    area = hectares(medicao.area);
    if (tipo === 'plantio') {
      insumos = (medicao.varietyTotals ?? []).flatMap((v) => doTotal(v, 'semente') ?? []);
      // Sem divisão por variedade: a variedade da lista com o total da operação.
      if (insumos.length === 0 && op.varieties?.length === 1 && op.varieties[0]!.name) insumos = [doTotal({ ...medicao, name: op.varieties[0]!.name }, 'semente')].flatMap((i) => i ?? []);
    } else if (tipo === 'pulverizacao' || tipo === 'adubacao') {
      for (const app of medicao.applicationProductTotals ?? []) {
        area ??= hectares(app.area);
        // Calda: um total por componente (a água sai); produto só: o próprio total.
        const itens = app.productTotals?.length ? app.productTotals : [app];
        for (const t of itens) {
          const i = doTotal(t, grupoDoProduto(t.productType ?? tipoDoNome.get((t.name ?? '').trim().toLowerCase()), adubacao));
          if (i) insumos.push(i);
        }
      }
    } else if (tipo === 'colheita') {
      produtividade = produtividadeKgHa(medicao.averageYield, op.cropName);
      umidade = num(medicao.averageMoisture?.value);
    }
  }

  // Sem a medição (ou ela sem produtos): o que a lista traz, com a taxa por hectare e sem total.
  if (insumos.length === 0 && (tipo === 'pulverizacao' || tipo === 'adubacao')) {
    insumos = produtos.flatMap((p) => {
      if (!p.name) return [];
      const taxa = paraBase(num(p.rate?.value), p.rate?.unitId);
      return [{ nome: p.name.trim(), grupo: grupoDoProduto(p.productType, adubacao), dose: taxa?.porHa ? arredonda(taxa.valor, 4) : null, total: null, base: taxa?.base ?? (adubacao ? 'kg' : 'L') }];
    });
  }
  if (insumos.length === 0 && tipo === 'plantio') {
    insumos = (op.varieties ?? []).flatMap((v) => (v.name ? [{ nome: v.name.trim(), grupo: 'semente' as const, dose: null, total: null, base: 'sementes' as const }] : []));
  }

  const maquinas = op.fieldOperationMachines ?? [];
  return {
    operacaoId: op.id,
    talhaoDeereId,
    tipo,
    inicio: op.startDate,
    fim: op.endDate ?? null,
    modificadoEm: op.modifiedTime ?? null,
    cultura: tipo === 'plantio' || tipo === 'colheita' ? culturaEmPortugues(op.cropName) : null,
    areaHa: arredonda(area),
    insumos,
    produtividadeKgHa: arredonda(produtividade, 1),
    umidadePct: arredonda(umidade, 1),
    maquinaIds: [...new Set(maquinas.flatMap((m) => (m.machineId === undefined || m.machineId === null ? [] : [String(m.machineId)])))],
    operadores: [...new Set(maquinas.flatMap((m) => (m.operators ?? []).flatMap((o) => (o.name ? [o.name.trim()] : []))))],
    comTotais: medicao !== null,
  };
}
