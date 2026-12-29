import type { StatusMaquina } from "@talhio/shared";
import { useMemo, useState } from "react";

import type { Foco, Limites, MaquinasGeo, Rotulo, TalhoesGeo } from "~/mapa-motor";

import { entregarAoAplicativo, useDadosDoAplicativo } from "./useDadosDoAplicativo";
import { metros, useRelevo } from "./useRelevo";

const NENHUM: never[] = [];
const ZOOM_NA_MAQUINA = 15;

const limitesDe = (contornos: { coordinates: number[][][] }[]): Limites | null => {
  let [oeste, sul, leste, norte] = [Infinity, Infinity, -Infinity, -Infinity];
  for (const c of contornos)
    for (const p of c.coordinates[0] ?? []) {
      oeste = Math.min(oeste, p[0]!);
      leste = Math.max(leste, p[0]!);
      sul = Math.min(sul, p[1]!);
      norte = Math.max(norte, p[1]!);
    }
  return Number.isFinite(oeste) ? [oeste, sul, leste, norte] : null;
};

/** O mapa 3D que aparece dentro do aplicativo: os mesmos talhões, máquinas e relevo do painel, com os dados que o aplicativo entrega. */
export function useMapaDoAplicativo() {
  const dados = useDadosDoAplicativo();
  const talhoes = dados.talhoes ?? NENHUM;
  const maquinas = dados.maquinas ?? NENHUM;
  const relevo = useRelevo(talhoes, { dados: dados.relevo ?? null, comecaEm3D: true, salvar: entregarAoAplicativo });
  const [selecao, setSelecao] = useState<{ tipo: "talhao" | "maquina"; id: string } | null>(null);
  const [foco, setFoco] = useState<Foco | null>(null);
  const altitudes = relevo.altitudes;

  const talhoesGeo = useMemo<TalhoesGeo>(
    () => ({ type: "FeatureCollection", features: talhoes.map((t) => ({ type: "Feature", id: t.id, properties: { id: t.id, nome: t.nome, ...(t.feita ? { feita: t.feita, feito: t.feito ?? 0 } : {}) }, geometry: t.contorno })) }),
    [talhoes],
  );
  const comAltitude = relevo.cores ? altitudes : null;
  const rotulos = useMemo<Rotulo[]>(
    () =>
      [...talhoes]
        .sort((a, b) => b.areaHa - a.areaHa)
        .flatMap((t) => {
          const caixa = limitesDe([t.contorno]);
          const altitude = comAltitude?.get(t.id);
          return caixa ? [{ id: t.id, texto: altitude ? `${t.curto} · ${metros(altitude.mediaM)}` : t.curto, centro: [(caixa[0] + caixa[2]) / 2, (caixa[1] + caixa[3]) / 2] as [number, number] }] : [];
        }),
    [talhoes, comAltitude],
  );
  const maquinasGeo = useMemo<MaquinasGeo>(
    () => ({ type: "FeatureCollection", features: maquinas.map((m) => ({ type: "Feature", id: m.id, properties: { id: m.id, nome: m.nome, status: m.status, desenho: m.desenho }, geometry: { type: "Point", coordinates: [m.lng, m.lat] } })) }),
    [maquinas],
  );
  const limites = useMemo(() => limitesDe(talhoes.map((t) => t.contorno)), [talhoes]);

  const talhao = selecao?.tipo === "talhao" ? talhoes.find((t) => t.id === selecao.id) : undefined;
  const maquina = selecao?.tipo === "maquina" ? maquinas.find((m) => m.id === selecao.id) : undefined;
  return {
    /** Os talhões ainda não chegaram do aplicativo. */
    esperando: dados.talhoes === undefined,
    relevo,
    talhoesGeo,
    maquinasGeo,
    rotulos,
    limites,
    foco,
    talhao: talhao ? { ...talhao, altitude: altitudes?.get(talhao.id) ?? null } : null,
    maquina: (maquina ?? null) as { id: string; nome: string; status: StatusMaquina } | null,
    selecionarTalhao: (id: string | null) => setSelecao(id ? { tipo: "talhao", id } : null),
    selecionarMaquina: (id: string) => {
      const m = maquinas.find((x) => x.id === id);
      if (!m) return;
      setSelecao({ tipo: "maquina", id });
      setFoco({ centro: [m.lng, m.lat], zoom: ZOOM_NA_MAQUINA });
    },
    fechar: () => setSelecao(null),
  };
}
