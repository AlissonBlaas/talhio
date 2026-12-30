import type { PedidoDaAgua, SelecaoNoMapa3D, StatusMaquina } from "@talhio/shared";
import { useEffect, useMemo, useState } from "react";

import type { AreaFeitaGeo, Foco, Limites, MaquinasGeo, Rotulo, TalhoesGeo } from "~/mapa-motor";

import { avisarAoAplicativo, entregarAoAplicativo, useDadosDoAplicativo } from "./useDadosDoAplicativo";
import { useRelevo } from "./useRelevo";

const NENHUM: never[] = [];
const ZOOM_NA_MAQUINA = 15;
/** Quanto da altura da tela a ficha do aplicativo cobre: o que foi tocado vai para a parte livre. */
const PARTE_DA_FICHA = 0.5;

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
  const agua = dados.agua === undefined ? null : { dados: dados.agua, erro: dados.erroDaAgua ?? null, datas: dados.datasDaAgua ?? null, pedir: (pedido: PedidoDaAgua) => avisarAoAplicativo({ tipo: "agua", ...pedido }) };
  const relevo = useRelevo(talhoes, { dados: dados.relevo ?? null, agua, comecaEm3D: true, imagemEmPng: dados.selecao === undefined, salvar: entregarAoAplicativo });
  const [selecao, setSelecao] = useState<SelecaoNoMapa3D>(null);
  // O aplicativo novo mostra a ficha dele, a mesma do mapa normal: a página só avisa o toque e acompanha a escolha.
  const fichaNoAplicativo = dados.selecao !== undefined;
  useEffect(() => {
    if (dados.selecao !== undefined) setSelecao(dados.selecao);
  }, [dados.selecao]);
  const escolher = (nova: SelecaoNoMapa3D) => {
    setSelecao(nova);
    avisarAoAplicativo({ tipo: "toque", selecao: nova });
  };
  const [foco, setFoco] = useState<Foco | null>(null);
  const altitudes = relevo.altitudes;

  const talhoesGeo = useMemo<TalhoesGeo>(
    () => ({ type: "FeatureCollection", features: talhoes.map((t) => ({ type: "Feature", id: t.id, properties: { id: t.id, nome: t.nome, ...(t.feita ? { feita: t.feita, feito: t.feito ?? 0 } : {}) }, geometry: t.contorno })) }),
    [talhoes],
  );
  const { textoNoNome } = relevo;
  const rotulos = useMemo<Rotulo[]>(
    () =>
      [...talhoes]
        .sort((a, b) => b.areaHa - a.areaHa)
        .flatMap((t) => {
          const caixa = limitesDe([t.contorno]);
          const daCamada = textoNoNome?.(t.id);
          return caixa ? [{ id: t.id, texto: daCamada ? `${t.curto} · ${daCamada}` : t.curto, centro: [(caixa[0] + caixa[2]) / 2, (caixa[1] + caixa[3]) / 2] as [number, number] }] : [];
        }),
    [talhoes, textoNoNome],
  );
  const maquinasGeo = useMemo<MaquinasGeo>(
    () => ({ type: "FeatureCollection", features: maquinas.map((m) => ({ type: "Feature", id: m.id, properties: { id: m.id, nome: m.nome, status: m.status, desenho: m.desenho }, geometry: { type: "Point", coordinates: [m.lng, m.lat] } })) }),
    [maquinas],
  );
  const areaFeitaGeo = useMemo<AreaFeitaGeo>(
    () => ({ type: "FeatureCollection", features: (dados.areaFeita ?? NENHUM).map(({ operacao, rastro, retangulos }) => ({ type: "Feature", properties: { operacao, rastro }, geometry: { type: "MultiPolygon", coordinates: retangulos } })) }),
    [dados.areaFeita],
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
    areaFeitaGeo,
    fichaNoAplicativo,
    rotulos,
    limites,
    foco,
    talhao: talhao ? { ...talhao, altitude: altitudes?.get(talhao.id) ?? null } : null,
    maquina: (maquina ?? null) as { id: string; nome: string; status: StatusMaquina } | null,
    selecionarTalhao: (id: string | null) => {
      escolher(id ? { tipo: "talhao", id } : null);
      const caixa = limitesDe(talhoes.filter((t) => t.id === id).map((t) => t.contorno));
      if (caixa && fichaNoAplicativo) setFoco({ limites: caixa, livreEmbaixo: PARTE_DA_FICHA });
    },
    selecionarMaquina: (id: string) => {
      const m = maquinas.find((x) => x.id === id);
      if (!m) return;
      escolher({ tipo: "maquina", id });
      setFoco({ centro: [m.lng, m.lat], zoom: ZOOM_NA_MAQUINA, livreEmbaixo: fichaNoAplicativo ? PARTE_DA_FICHA : 0 });
    },
    fechar: () => escolher(null),
  };
}
