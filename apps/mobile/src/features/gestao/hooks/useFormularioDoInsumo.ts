import type { EditarInsumo, GrupoDeInsumo, InsumoDoEstoque } from '@talhio/shared';
import { useState } from 'react';

import { precisaDaConversao, UNIDADES_DO_GRUPO } from './useFormularioDeCompra';
import { lerNumero } from './useFormularioDoManejo';

type GrupoDoEstoque = Exclude<GrupoDeInsumo, 'combustivel'>;
const texto = (n: number | null | undefined) => (n === null || n === undefined ? '' : n.toLocaleString('pt-BR'));

/**
 * Estado da tela "Editar insumo": nome, grupo, unidade, mínimo e conversões. Trocando a unidade de um insumo que já tem
 * compra ou lançamento, pede quantas unidades novas há em uma antiga (o servidor converte tudo junto).
 */
export function useFormularioDoInsumo(insumo: InsumoDoEstoque) {
  const grupoInicial: GrupoDoEstoque = insumo.grupo === 'combustivel' ? 'outro' : insumo.grupo;
  const [nome, setNome] = useState(insumo.nome);
  const [grupo, setGrupoBruto] = useState<GrupoDoEstoque>(grupoInicial);
  const [unidade, setUnidade] = useState(insumo.unidade);
  const [fator, setFator] = useState('');
  const [minimo, setMinimo] = useState(texto(insumo.minimo));
  const [sementes, setSementes] = useState(texto(insumo.sementesPorUnidade));
  const [porUnidade, setPorUnidade] = useState(texto(insumo.dosePorUnidade));

  const trocouUnidade = unidade.trim().toLowerCase() !== insumo.unidade.trim().toLowerCase();
  // Sem compra (saldo nulo) e sem nada usado, não há o que converter.
  const temOQueConverter = insumo.saldo !== null || insumo.usadoNaSafra > 0;
  const pedeFator = trocouUnidade && temOQueConverter;
  const baseDaDose = precisaDaConversao(grupo, unidade);
  const unidades = [...new Set([insumo.unidade, ...UNIDADES_DO_GRUPO[grupo]])];
  const pronto = nome.trim().length >= 2 && (!pedeFator || lerNumero(fator) !== null);

  return {
    nome,
    setNome,
    grupo,
    setGrupo: (g: GrupoDoEstoque) => {
      setGrupoBruto(g);
      if (!UNIDADES_DO_GRUPO[g].includes(unidade)) setUnidade(UNIDADES_DO_GRUPO[g][0]!);
    },
    unidade,
    setUnidade,
    unidades,
    unidadeAntiga: insumo.unidade,
    pedeFator,
    fator,
    setFator,
    minimo,
    setMinimo,
    semente: grupo === 'semente',
    sementes,
    setSementes,
    baseDaDose,
    porUnidade,
    setPorUnidade,
    pronto,
    montar: (): EditarInsumo => ({
      nome: nome.trim(),
      grupo,
      unidade,
      fator: pedeFator ? lerNumero(fator) : null,
      // Campo vazio = sem valor. O servidor converte sozinho o que não foi mexido.
      minimo: lerNumero(minimo),
      sementesPorUnidade: grupo === 'semente' ? lerNumero(sementes) : null,
      dosePorUnidade: baseDaDose ? lerNumero(porUnidade) : null,
    }),
  };
}
