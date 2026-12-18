import type { GrupoDeInsumo, InsumoDoEstoque, NovaEntrada } from '@talhio/shared';
import { useState } from 'react';

import { diaIso } from '@/shared/lib/calendario';

import { lerNumero } from './useFormularioDoManejo';

type GrupoDoEstoque = Exclude<GrupoDeInsumo, 'combustivel'>;
/** Unidades que fazem sentido em cada grupo (a primeira é a sugerida). */
export const UNIDADES_DO_GRUPO: Record<GrupoDoEstoque, string[]> = { semente: ['sc', 'kg'], fertilizante: ['kg', 't', 'sc'], defensivo: ['L', 'kg'], outro: ['un', 'kg', 'L'] };

const texto = (n: number | null | undefined) => (n === null || n === undefined ? '' : n.toLocaleString('pt-BR'));

/**
 * Estado da tela "Registrar compra" e a regra do que pode ser salvo. Com `insumo`, a compra é dele; sem, cadastra um
 * insumo novo junto (nome, grupo e unidade). Mínimo e "sementes por unidade" vêm preenchidos com o que já existe.
 */
export function useFormularioDeCompra(insumo: InsumoDoEstoque | undefined) {
  const [nome, setNome] = useState('');
  const [grupo, setGrupoBruto] = useState<GrupoDoEstoque>('defensivo');
  const [unidade, setUnidade] = useState(UNIDADES_DO_GRUPO.defensivo[0]!);
  const [dia, setDia] = useState(diaIso(new Date()));
  const [qtd, setQtd] = useState('');
  const [preco, setPreco] = useState('');
  const [descricao, setDescricao] = useState('');
  // null = ainda não mexeu: mostra o valor guardado no insumo.
  const [minimo, setMinimo] = useState<string | null>(null);
  const [sementes, setSementes] = useState<string | null>(null);

  const grupoFinal: GrupoDeInsumo = insumo?.grupo ?? grupo;
  const unidadeFinal = insumo?.unidade ?? unidade;
  const quantidade = lerNumero(qtd);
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
    }),
  };
}
