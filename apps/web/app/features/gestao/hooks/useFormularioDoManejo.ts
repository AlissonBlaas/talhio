import type { GrupoDeInsumo, Manejo, NovoManejo, TipoDeManejo } from "@talhio/shared";
import { useState } from "react";

import { hoje } from "~/shared/lib/formato";

import { lerNumero, paraTexto } from "../textos";
import { useAreaFeita } from "./useGestao";

/** Que insumos cada manejo leva (para a lista não mostrar semente na pulverização). */
const GRUPOS_DO_MANEJO: Record<TipoDeManejo, GrupoDeInsumo[]> = { preparo: [], plantio: ["semente", "fertilizante"], adubacao: ["fertilizante", "outro"], pulverizacao: ["defensivo", "outro"], colheita: [], observacao: [] };

/**
 * Estado do formulário "Lançar manejo" e a regra do que pode ser salvo (a mesma do aplicativo). Com `plano` (o manejo
 * do plano no caderno), é a CONFIRMAÇÃO dele: já vem com o tipo, o dia, a área que as máquinas cobriram e as doses.
 */
export function useFormularioDoManejo(talhaoId: string, plano?: Manejo) {
  const dataDeHoje = hoje();
  const [tipo, setTipoBruto] = useState<TipoDeManejo>(plano?.tipo ?? "pulverizacao");
  const [dia, setDiaBruto] = useState(plano && plano.dia <= dataDeHoje ? plano.dia : dataDeHoje);
  /** null = vale a área que o Talhio mediu no dia; texto = a pessoa corrigiu (ou veio do plano). */
  const [areaDigitada, setAreaDigitada] = useState<string | null>(plano?.areaFeitaHa ? paraTexto(plano.areaFeitaHa) : null);
  const [produtividade, setProdutividade] = useState("");
  const [umidade, setUmidade] = useState("");
  const [doses, setDoses] = useState<Record<string, string>>(() => Object.fromEntries((plano?.insumos ?? []).flatMap((i) => (i.insumoId ? [[i.insumoId, paraTexto(i.dose)]] : []))));
  const [observacao, setObservacao] = useState("");
  const { medida, medindo } = useAreaFeita(talhaoId, dia, tipo !== "observacao");
  const medidaHa = medida?.areaHa ?? null;
  const area = areaDigitada ?? (medidaHa !== null ? medidaHa.toLocaleString("pt-BR") : "");

  const grupos = GRUPOS_DO_MANEJO[tipo];
  const escolhidos = Object.keys(doses);
  const insumosOk = escolhidos.every((id) => lerNumero(doses[id] ?? "") !== null);
  const temObservacao = observacao.trim().length >= 3;
  const pronto = !!dia && dia <= dataDeHoje && (tipo === "observacao" ? temObservacao : insumosOk && (grupos.length === 0 || escolhidos.length > 0 || temObservacao));

  return {
    tipo,
    /** Trocar o tipo tira os insumos que ele não leva. */
    setTipo: (novo: TipoDeManejo) => {
      setTipoBruto(novo);
      setDoses({});
      setAreaDigitada(null);
    },
    dia,
    hoje: dataDeHoje,
    /** Outro dia, outra medida: volta a valer a do Talhio. */
    setDia: (novo: string) => {
      setDiaBruto(novo);
      setAreaDigitada(null);
    },
    area,
    setArea: setAreaDigitada,
    medida,
    medindo,
    areaDaMedida: areaDigitada === null && medidaHa !== null,
    usarMedida: () => setAreaDigitada(null),
    grupos,
    doses,
    alternarInsumo: (id: string) => setDoses((atual) => (id in atual ? Object.fromEntries(Object.entries(atual).filter(([k]) => k !== id)) : { ...atual, [id]: "" })),
    mudarDose: (id: string, texto: string) => setDoses((atual) => ({ ...atual, [id]: texto })),
    observacao,
    setObservacao,
    produtividade,
    setProdutividade,
    umidade,
    setUmidade,
    pronto,
    montar: (): NovoManejo => ({
      talhaoId,
      tipo,
      dia,
      areaHa: lerNumero(area),
      insumos: escolhidos.flatMap((insumoId) => {
        const dose = lerNumero(doses[insumoId] ?? "");
        return dose === null ? [] : [{ insumoId, dose }];
      }),
      observacao: observacao.trim() || null,
      planoId: plano?.planoId ?? null,
      ...(tipo === "colheita" ? { produtividadeScHa: lerNumero(produtividade), umidadePct: lerNumero(umidade) } : {}),
    }),
  };
}
