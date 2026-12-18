import { CONVERSAO_DA_DOSE, type EditarCompra, type GrupoDeInsumo, type InsumoDoEstoque, type Movimento, type NovaEntrada } from '@talhio/shared';
import { useState } from 'react';

import { diaIso } from '@/shared/lib/calendario';

import { lerNumero } from './useFormularioDoManejo';

type GrupoDoEstoque = Exclude<GrupoDeInsumo, 'combustivel'>;
/** Unidades que fazem sentido em cada grupo (a primeira é a sugerida). */
export const UNIDADES_DO_GRUPO: Record<GrupoDoEstoque, string[]> = { semente: ['sc', 'kg'], fertilizante: ['kg', 't', 'sc'], defensivo: ['L', 'kg'], outro: ['un', 'kg', 'L'] };

const texto = (n: number | null | undefined) => (n === null || n === undefined ? '' : n.toLocaleString('pt-BR'));

/** Em que unidade o plano dá a dose de cada grupo (semente é em sementes; outro depende da operação). */
export const BASE_DA_DOSE: Partial<Record<GrupoDeInsumo, string>> = { fertilizante: 'kg', defensivo: 'L' };
/**
 * A unidade do estoque não converte sozinha para a da dose do plano (ex.: adubo em sacos): é preciso dizer quanto da
 * dose cabe em cada unidade. Devolve a unidade da dose ("kg", "L") quando precisa; nulo quando não.
 */
export function precisaDaConversao(grupo: GrupoDeInsumo, unidade: string): string | null {
  const base = BASE_DA_DOSE[grupo];
  if (!base) return null;
  return CONVERSAO_DA_DOSE[base]?.[unidade.trim().toLowerCase()] !== undefined ? null : base;
}

/**
 * Estado da tela "Registrar compra" e a regra do que pode ser salvo. Com `insumo`, a compra é dele; sem, cadastra um
 * insumo novo junto (nome, grupo e unidade). Mínimo e "sementes por unidade" vêm preenchidos com o que já existe.
 */
export function useFormularioDeCompra(insumo: InsumoDoEstoque | undefined, compra?: Movimento) {
  const [nome, setNome] = useState('');
  const [grupo, setGrupoBruto] = useState<GrupoDoEstoque>('defensivo');
  const [unidade, setUnidade] = useState(UNIDADES_DO_GRUPO.defensivo[0]!);
  const [dia, setDia] = useState(compra?.dia ?? diaIso(new Date()));
  const [qtd, setQtd] = useState(texto(compra?.quantidade));
  const [preco, setPreco] = useState(texto(compra?.precoUnitario));
  const [descricao, setDescricao] = useState(compra && compra.descricao !== 'Compra' ? compra.descricao : '');
  const [porUnidade, setPorUnidade] = useState<string | null>(null);
  // null = ainda não mexeu: mostra o valor guardado no insumo.
  const [minimo, setMinimo] = useState<string | null>(null);
  const [sementes, setSementes] = useState<string | null>(null);

  const grupoFinal: GrupoDeInsumo = insumo?.grupo ?? grupo;
  const unidadeFinal = insumo?.unidade ?? unidade;
  const quantidade = lerNumero(qtd);
  const baseDaDose = precisaDaConversao(grupoFinal, unidadeFinal);
  const pronto = quantidade !== null && (insumo !== undefined || nome.trim().length >= 2);

  return {
    novo: !insumo,
    nome,
    setNome,
    grupo,
    setGrupo: (g: GrupoDoEstoque) => {
      setGrupoBruto(g);
      setUnidade(UNIDADES_DO_GRUPO[g][0]!);
    },
    unidade: unidadeFinal,
    setUnidade,
    unidades: UNIDADES_DO_GRUPO[grupo],
    semente: grupoFinal === 'semente',
    dia,
    setDia,
    qtd,
    setQtd,
    preco,
    setPreco,
    descricao,
    setDescricao,
    minimo: minimo ?? texto(insumo?.minimo),
    setMinimo,
    sementes: sementes ?? texto(insumo?.sementesPorUnidade),
    setSementes,
    /** Unidade da dose do plano quando é preciso dizer quanto dela cabe em cada unidade do estoque ("kg" em cada sc). */
    baseDaDose,
    porUnidade: porUnidade ?? texto(insumo?.dosePorUnidade),
    setPorUnidade,
    corrigindo: !!compra,
    montarCorrecao: (): EditarCompra => ({ dia, quantidade: quantidade ?? 0, precoUnitario: lerNumero(preco), descricao: descricao.trim() || null }),
    pronto,
    montar: (): NovaEntrada => ({
      insumoId: insumo?.id ?? null,
      novo: insumo ? null : { nome: nome.trim(), grupo, unidade },
      dia,
      quantidade: quantidade ?? 0,
      precoUnitario: lerNumero(preco),
      descricao: descricao.trim() || null,
      ...(minimo !== null ? { minimo: lerNumero(minimo) } : {}),
      ...(sementes !== null && grupoFinal === 'semente' ? { sementesPorUnidade: lerNumero(sementes) } : {}),
      ...(porUnidade !== null && baseDaDose ? { dosePorUnidade: lerNumero(porUnidade) } : {}),
    }),
  };
}
