import type { GrupoDeInsumo, NovoManejo, TipoDeManejo } from '@talhio/shared';
import { useState } from 'react';

import { diaIso } from '@/shared/lib/calendario';

import { useAreaFeita } from './useGestao';

/** Que insumos cada manejo leva (para a lista não mostrar diesel no plantio nem semente na pulverização). */
const GRUPOS_DO_MANEJO: Record<TipoDeManejo, GrupoDeInsumo[]> = { preparo: [], plantio: ['semente', 'fertilizante'], adubacao: ['fertilizante'], pulverizacao: ['defensivo'], colheita: [], observacao: [] };

/** "2,5" -> 2.5; vazio ou inválido -> null. */
export const lerNumero = (texto: string): number | null => {
  const n = Number(texto.replace(/\./g, '').replace(',', '.').trim());
  return texto.trim() && Number.isFinite(n) && n > 0 ? n : null;
};

/** Estado do formulário de "Lançar manejo à mão" e a regra do que pode ser salvo. */
export function useFormularioDoManejo(talhaoId: string) {
  const [tipo, setTipoBruto] = useState<TipoDeManejo>('pulverizacao');
  const [dia, setDiaBruto] = useState(diaIso(new Date()));
  /** null = vale a área que o Talhio mediu; texto = a pessoa corrigiu. */
  const [areaDigitada, setAreaDigitada] = useState<string | null>(null);
  const { medida, medindo } = useAreaFeita(talhaoId, tipo, dia);
  const medidaHa = medida?.areaHa ?? null;
  const area = areaDigitada ?? (medidaHa !== null ? medidaHa.toLocaleString('pt-BR') : '');
  const [doses, setDoses] = useState<Record<string, string>>({});
  const [observacao, setObservacao] = useState('');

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
    }),
  };
}
