import type { GrupoDeInsumo, Manejo, NovoManejo, TipoDeManejo } from '@talhio/shared';
import { useState } from 'react';

import { diaIso } from '@/shared/lib/calendario';

import { useAreaFeita } from './useGestao';

/** Que insumos cada manejo leva (para a lista não mostrar diesel no plantio nem semente na pulverização). */
const GRUPOS_DO_MANEJO: Record<TipoDeManejo, GrupoDeInsumo[]> = { preparo: [], plantio: ['semente', 'fertilizante'], adubacao: ['fertilizante', 'outro'], pulverizacao: ['defensivo', 'outro'], colheita: [], observacao: [] };

/** "2,5" -> 2.5; vazio ou inválido -> null. */
export const lerNumero = (texto: string): number | null => {
  const n = Number(texto.replace(/\./g, '').replace(',', '.').trim());
  return texto.trim() && Number.isFinite(n) && n > 0 ? n : null;
};

const texto = (n: number | null | undefined) => (n === null || n === undefined ? '' : n.toLocaleString('pt-BR'));

/**
 * Estado do formulário de "Lançar manejo" e a regra do que pode ser salvo. Com `inicial`:
 * - manejo do PLANO no caderno: é a CONFIRMAÇÃO dele, já com o tipo, o dia, a área que as máquinas cobriram e a dose de
 *   cada insumo do plano convertida para a unidade do estoque;
 * - lançamento à mão (ou confirmação já feita): é a CORREÇÃO dele, com tudo como foi lançado.
 */
export function useFormularioDoManejo(talhaoId: string, inicial?: Manejo) {
  const hoje = diaIso(new Date());
  const plano = inicial?.origem === 'plano' ? inicial : undefined;
  const corrigindo = inicial?.origem === 'manual' ? inicial : undefined;
  const [tipo, setTipoBruto] = useState<TipoDeManejo>(inicial?.tipo ?? 'pulverizacao');
  const [dia, setDiaBruto] = useState(inicial && inicial.dia <= hoje ? inicial.dia : hoje);
  /** null = vale a área que o Talhio mediu no dia; texto = a pessoa corrigiu (ou veio do plano ou do lançamento). */
  const [areaDigitada, setAreaDigitada] = useState<string | null>(plano?.areaFeitaHa ? texto(plano.areaFeitaHa) : corrigindo?.areaHa ? texto(corrigindo.areaHa) : null);
  const [produtividade, setProdutividade] = useState(texto(corrigindo?.produtividadeScHa));
  const [umidade, setUmidade] = useState(texto(corrigindo?.umidadePct));
  const { medida, medindo } = useAreaFeita(talhaoId, tipo, dia);
  // Sem máquina com sinal no dia, vem a área do talhão inteiro (o caso comum do serviço à mão); a pessoa corrige se foi parte.
  const medidaHa = medida ? (medida.areaHa ?? medida.areaDoTalhaoHa) : null;
  const area = areaDigitada ?? (medidaHa !== null ? medidaHa.toLocaleString('pt-BR') : '');
  // A dose do formulário é na unidade do estoque (semente: sementes/ha). Do plano vem convertida; sem conversão, vazia.
  const [doses, setDoses] = useState<Record<string, string>>(() =>
    Object.fromEntries((inicial?.insumos ?? []).flatMap((i) => (i.insumoId ? [[i.insumoId, texto(i.doseNoEstoque ?? (corrigindo ? i.dose : null))]] : []))),
  );
  const [observacao, setObservacao] = useState(corrigindo?.observacao ?? '');

  const grupos = GRUPOS_DO_MANEJO[tipo];
  const escolhidos = Object.keys(doses);
  const insumosOk = escolhidos.every((id) => lerNumero(doses[id] ?? '') !== null);
  const pronto = tipo === 'observacao' ? observacao.trim().length >= 3 : insumosOk && (grupos.length === 0 || escolhidos.length > 0 || observacao.trim().length >= 3);

  return {
    tipo,
    /** Trocar o tipo tira os insumos que ele não leva. */
    setTipo: (novo: TipoDeManejo) => {
      setTipoBruto(novo);
      setDoses({});
      setAreaDigitada(null);
    },
    dia,
    /** Outro dia, outra medida: volta a valer a do Talhio. */
    setDia: (novo: string) => {
      setDiaBruto(novo);
      setAreaDigitada(null);
    },
    area,
    setArea: setAreaDigitada,
    /** O que o Talhio mediu nesse talhão e dia (nulo enquanto busca). */
    medida,
    medindo,
    /** A área na tela é a que o Talhio mediu (não foi corrigida). */
    areaDaMedida: areaDigitada === null && medidaHa !== null,
    usarMedida: () => setAreaDigitada(null),
    grupos,
    doses,
    alternarInsumo: (id: string) => setDoses((atual) => (id in atual ? Object.fromEntries(Object.entries(atual).filter(([k]) => k !== id)) : { ...atual, [id]: '' })),
    mudarDose: (id: string, texto: string) => setDoses((atual) => ({ ...atual, [id]: texto })),
    observacao,
    setObservacao,
    produtividade,
    setProdutividade,
    umidade,
    setUmidade,
    confirmando: !!plano,
    corrigindo: !!corrigindo,
    pronto,
    montar: (): NovoManejo => ({
      talhaoId,
      tipo,
      dia,
      areaHa: lerNumero(area),
      insumos: escolhidos.flatMap((insumoId) => {
        const dose = lerNumero(doses[insumoId] ?? '');
        return dose === null ? [] : [{ insumoId, dose }];
      }),
      observacao: observacao.trim() || null,
      planoId: (plano ?? corrigindo)?.planoId ?? null,
      ...(tipo === 'colheita' ? { produtividadeScHa: lerNumero(produtividade), umidadePct: lerNumero(umidade) } : {}),
    }),
  };
}
