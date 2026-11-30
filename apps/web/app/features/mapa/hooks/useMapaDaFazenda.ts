import { useQuery } from "@tanstack/react-query";
import { useMemo, useState } from "react";

import { situacao, useTalhoes } from "~/features/talhoes";
import type { Limites, MaquinasGeo, TalhoesGeo } from "~/mapa-motor";

import { maquinasApi } from "../api/maquinasApi";
import { mapaKeys } from "../mapa.keys";

/**
 * Lógica da tela de mapa: junta talhões e máquinas, monta o GeoJSON das camadas, cuida dos grupos escondidos e do
 * que está selecionado. A tela só desenha. A posição das máquinas é buscada de novo a cada 30 s.
 */
export function useMapaDaFazenda() {
  const { talhoes: todos, carregando, erro, atualizar } = useTalhoes();
  const maquinasQ = useQuery({ queryKey: mapaKeys.maquinas(), queryFn: maquinasApi.listar, refetchInterval: 30_000 });
  const maquinas = maquinasQ.data ?? [];
  /** Grupos escondidos, pelo nome; "" = os talhões sem grupo. */
  const [escondidos, setEscondidos] = useState<ReadonlySet<string>>(new Set());
  const [selecionadoId, setSelecionadoId] = useState<string | null>(null);

  const grupos = useMemo(() => {
    const soma = new Map<string, { quantos: number; areaHa: number }>();
    for (const t of todos) {
      const g = soma.get(t.grupo ?? "") ?? { quantos: 0, areaHa: 0 };
      soma.set(t.grupo ?? "", { quantos: g.quantos + 1, areaHa: g.areaHa + t.areaHa });
    }
    return [...soma].map(([nome, g]) => ({ nome, ...g })).sort((a, b) => (a.nome === "" ? 1 : b.nome === "" ? -1 : a.nome.localeCompare(b.nome, "pt-BR", { numeric: true })));
  }, [todos]);
  const talhoes = useMemo(() => (escondidos.size === 0 ? todos : todos.filter((t) => !escondidos.has(t.grupo ?? ""))), [todos, escondidos]);

  const talhoesGeo = useMemo<TalhoesGeo>(() => ({ type: "FeatureCollection", features: talhoes.map((t) => ({ type: "Feature", id: t.id, properties: { id: t.id, nome: t.nome }, geometry: t.contorno })) }), [talhoes]);
  const maquinasGeo = useMemo<MaquinasGeo>(
    () => ({ type: "FeatureCollection", features: maquinas.flatMap((m) => (m.posicao ? [{ type: "Feature" as const, id: m.id, properties: { id: m.id, nome: m.nome, status: m.status }, geometry: { type: "Point" as const, coordinates: [m.posicao.lng, m.posicao.lat] } }] : [])) }),
    [maquinas],
  );
  // Enquadra os talhões visíveis; sem nenhum, as máquinas.
  const limites = useMemo<Limites | null>(() => {
    const pontos = talhoes.length ? talhoes.flatMap((t) => t.contorno.coordinates[0] ?? []) : maquinas.flatMap((m) => (m.posicao ? [[m.posicao.lng, m.posicao.lat] as [number, number]] : []));
    if (pontos.length === 0) return null;
    const lngs = pontos.map((p) => p[0]);
    const lats = pontos.map((p) => p[1]);
    return [Math.min(...lngs), Math.min(...lats), Math.max(...lngs), Math.max(...lats)];
  }, [talhoes, maquinas.length === 0]); // eslint-disable-line react-hooks/exhaustive-deps

  const selecionado = talhoes.find((t) => t.id === selecionadoId) ?? null;
  return {
    carregando,
    erro,
    atualizar,
    talhoesGeo,
    maquinasGeo,
    limites,
    grupos,
    escondidos,
    alternarGrupo: (nome: string) =>
      setEscondidos((antes) => {
        const novo = new Set(antes);
        if (!novo.delete(nome)) novo.add(nome);
        return novo;
      }),
    maquinas,
    quantosTalhoes: talhoes.length,
    selecionado: selecionado ? { ...selecionado, onde: situacao(selecionado).texto, maquinas: maquinas.filter((m) => m.talhaoId === selecionado.id).map((m) => m.nome) } : null,
    selecionar: setSelecionadoId,
    irParaMaquina: (id: string) => setSelecionadoId(maquinas.find((m) => m.id === id)?.talhaoId ?? null),
  };
}
