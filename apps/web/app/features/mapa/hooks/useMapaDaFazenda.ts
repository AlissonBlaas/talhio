import { aguaPorExtenso, type Maquina, type OperacaoNoMapa, type StatusMaquina } from "@talhio/shared";
import { useQuery } from "@tanstack/react-query";
import { useEffect, useMemo, useState } from "react";
import { useSearchParams } from "react-router";

import { useRegistros, type RegistrosGeo } from "~/features/registros";
import { situacao, useAndamentoDosTalhoes, useCoberturaDoTalhao, useTalhoes } from "~/features/talhoes";
import type { AreaFeitaGeo, Foco, Limites, MaquinasGeo, ParadasGeo, RastrosGeo, Rotulo, TalhoesGeo } from "~/mapa-motor";

import { maquinasApi } from "../api/maquinasApi";
import { SEM_AREA, areaFeita } from "../areaFeita";
import { mapaKeys } from "../mapa.keys";
import { useHistoricoDaAgua } from "./useHistoricoDaAgua";
import { useRelevo } from "./useRelevo";

export const OPERACOES: { valor: OperacaoNoMapa; rotulo: string; cor: string }[] = [
  { valor: "plantio", rotulo: "Plantio", cor: "#F08A3C" },
  { valor: "pulverizacao", rotulo: "Pulverização", cor: "#5AA9E6" },
  { valor: "colheita", rotulo: "Colheita", cor: "#56C486" },
];
const ESTADOS: StatusMaquina[] = ["trabalhando", "parada", "sem-sinal"];
const ZOOM_NA_MAQUINA = 15;
const ZOOM_NO_REGISTRO = 17;
const SEM_REGISTROS: RegistrosGeo = { type: "FeatureCollection", features: [] };

type Selecao = { tipo: "talhao" | "maquina" | "registro"; id: string } | null;
type Filtros = { operacoes: ReadonlySet<OperacaoNoMapa>; estados: ReadonlySet<StatusMaquina>; caminho: boolean; registros: boolean; grupos: ReadonlySet<string> };
const alternarEm = <T,>(conjunto: ReadonlySet<T>, item: T): ReadonlySet<T> => {
  const novo = new Set(conjunto);
  if (!novo.delete(item)) novo.add(item);
  return novo;
};
const limitesDe = (pontos: number[][]): Limites | null => {
  if (pontos.length === 0) return null;
  const lngs = pontos.map((p) => p[0]!);
  const lats = pontos.map((p) => p[1]!);
  return [Math.min(...lngs), Math.min(...lats), Math.max(...lngs), Math.max(...lats)];
};
/** "Talhão 7" -> "T7", como no aplicativo. */
const sigla = (nome: string) => {
  const numero = /(\d+)/.exec(nome)?.[1];
  return numero && /^talh[aã]o/i.test(nome) ? `T${numero}` : nome;
};

/**
 * A lógica da tela de mapa, a mesma do aplicativo: talhões pintados pelo que já foi feito, o chão coberto do talhão
 * selecionado, máquinas, caminho de hoje, filtros e seleção. A tela só desenha. Tudo que é número vem do servidor.
 */
export function useMapaDaFazenda() {
  const { talhoes: todos, carregando, erro, atualizar } = useTalhoes();
  const maquinasQ = useQuery({ queryKey: mapaKeys.maquinas(), queryFn: maquinasApi.listar, refetchInterval: 15_000 });
  const rastrosQ = useQuery({ queryKey: mapaKeys.rastros(), queryFn: maquinasApi.rastros, refetchInterval: 30_000 });
  const andamento = useAndamentoDosTalhoes();
  const todasAsMaquinas = maquinasQ.data ?? [];

  // Os filtros valem enquanto a tela está aberta (como no aplicativo). O conjunto guarda o que está LIGADO, menos nos grupos (escondidos).
  const [filtros, setFiltros] = useState<Filtros>({ operacoes: new Set(OPERACOES.map((o) => o.valor)), estados: new Set(ESTADOS), caminho: true, registros: true, grupos: new Set() });
  const [selecao, setSelecao] = useState<Selecao>(null);
  const [foco, setFoco] = useState<Foco | null>(null);
  const registrosQ = useRegistros();
  // `/mapa?registro=<id>` (o "Ver no mapa" da lista de registros) abre o mapa já no ponto, com o registro aberto.
  const [parametros, setParametros] = useSearchParams();
  const registroPedido = parametros.get("registro");
  useEffect(() => {
    if (!registroPedido) return;
    const registro = registrosQ.registros.find((r) => r.id === registroPedido);
    if (!registro && registrosQ.carregando) return;
    if (registro) {
      setSelecao({ tipo: "registro", id: registro.id });
      setFiltros((f) => ({ ...f, registros: true }));
      setFoco({ centro: [registro.posicao.lng, registro.posicao.lat], zoom: ZOOM_NO_REGISTRO });
    }
    setParametros((p) => (p.delete("registro"), p), { replace: true });
  }, [registroPedido, registrosQ.registros, registrosQ.carregando, setParametros]);

  const grupos = useMemo(() => {
    const soma = new Map<string, { quantos: number; areaHa: number }>();
    for (const t of todos) {
      const g = soma.get(t.grupo ?? "") ?? { quantos: 0, areaHa: 0 };
      soma.set(t.grupo ?? "", { quantos: g.quantos + 1, areaHa: g.areaHa + t.areaHa });
    }
    return [...soma].map(([nome, g]) => ({ nome, ...g })).sort((a, b) => (a.nome === "" ? 1 : b.nome === "" ? -1 : a.nome.localeCompare(b.nome, "pt-BR", { numeric: true })));
  }, [todos]);
  const talhoes = useMemo(() => (filtros.grupos.size === 0 ? todos : todos.filter((t) => !filtros.grupos.has(t.grupo ?? ""))), [todos, filtros.grupos]);
  // A máquina selecionada fica no mapa mesmo se o estado dela está escondido.
  const maquinaSelecionadaId = selecao?.tipo === "maquina" ? selecao.id : null;
  const maquinas = useMemo(() => todasAsMaquinas.filter((m) => filtros.estados.has(m.status) || m.id === maquinaSelecionadaId), [todasAsMaquinas, filtros.estados, maquinaSelecionadaId]);

  // O que já foi feito em cada talhão: a operação mais recente entre as LIGADAS e quanto dela cobriu o talhão, de 5 em 5
  // (para o mapa só ser refeito quando a cor muda de verdade).
  const feitoPorTalhao = useMemo(() => {
    const mapa = new Map<string, { feita: OperacaoNoMapa; feito: number; pct: number }>();
    for (const t of andamento ?? []) {
      const ultima = t.porOperacao.filter((o) => filtros.operacoes.has(o.operacao)).sort((a, b) => b.ate.localeCompare(a.ate) || b.cobertaPct - a.cobertaPct)[0];
      if (ultima && ultima.cobertaPct >= 1) mapa.set(t.talhaoId, { feita: ultima.operacao, feito: Math.min(100, Math.round(ultima.cobertaPct / 5) * 5), pct: Math.round(ultima.cobertaPct) });
    }
    return mapa;
  }, [andamento, filtros.operacoes]);

  const relevo = useRelevo(talhoes);
  const { textoNoNome } = relevo;

  const talhoesGeo = useMemo<TalhoesGeo>(
    () => ({
      type: "FeatureCollection",
      features: talhoes.map((t) => {
        const feito = feitoPorTalhao.get(t.id);
        return { type: "Feature", id: t.id, properties: { id: t.id, nome: t.nome, ...(feito ? { feita: feito.feita, feito: feito.feito } : {}) }, geometry: t.contorno };
      }),
    }),
    [talhoes, feitoPorTalhao],
  );
  // O nome leva a porcentagem feita, para ler a fazenda inteira sem clicar em nenhum talhão. Vão todos, os maiores
  // primeiro: o mapa mostra só os que cabem sem se cobrir.
  const rotulos = useMemo<Rotulo[]>(
    () =>
      [...talhoes]
        .sort((a, b) => b.areaHa - a.areaHa)
        .flatMap((t) => {
          const caixa = limitesDe(t.contorno.coordinates[0] ?? []);
          const feito = feitoPorTalhao.get(t.id);
          const daCamada = textoNoNome?.(t.id);
          return caixa ? [{ id: t.id, texto: daCamada ? `${sigla(t.nome)} · ${daCamada}` : feito && !textoNoNome ? `${sigla(t.nome)} · ${feito.pct}%` : sigla(t.nome), centro: [(caixa[0] + caixa[2]) / 2, (caixa[1] + caixa[3]) / 2] as [number, number] }] : [];
        }),
    [talhoes, feitoPorTalhao, textoNoNome],
  );
  const maquinasGeo = useMemo<MaquinasGeo>(
    () => ({ type: "FeatureCollection", features: maquinas.flatMap((m) => (m.posicao ? [{ type: "Feature" as const, id: m.id, properties: { id: m.id, nome: m.nome, status: m.status, desenho: m.tipo === "trator" && m.operacaoDoImplemento === "plantio" ? "trator-plantadeira" : m.tipo }, geometry: { type: "Point" as const, coordinates: [m.posicao.lng, m.posicao.lat] } }] : [])) }),
    [maquinas],
  );
  // Caminho de hoje: só das máquinas que estão no mapa.
  const { rastrosGeo, paradasGeo } = useMemo(() => {
    const visiveis = new Set(maquinas.map((m) => m.id));
    const doMapa = filtros.caminho ? (rastrosQ.data ?? []).filter((r) => visiveis.has(r.maquinaId)) : [];
    const rastros: RastrosGeo = { type: "FeatureCollection", features: doMapa.filter((r) => r.trechos.length > 0).map((r) => ({ type: "Feature", properties: { id: r.maquinaId }, geometry: { type: "MultiLineString", coordinates: r.trechos } })) };
    const paradas: ParadasGeo = { type: "FeatureCollection", features: doMapa.flatMap((r) => r.paradas.map((p) => ({ type: "Feature" as const, properties: { minutos: p.minutos }, geometry: { type: "Point" as const, coordinates: [p.lng, p.lat] } }))) };
    return { rastrosGeo: rastros, paradasGeo: paradas };
  }, [rastrosQ.data, maquinas, filtros.caminho]);

  // Enquadra os talhões visíveis; sem nenhum, as máquinas.
  const limites = useMemo<Limites | null>(
    () => limitesDe(talhoes.length ? talhoes.flatMap((t) => t.contorno.coordinates[0] ?? []) : todasAsMaquinas.flatMap((m) => (m.posicao ? [[m.posicao.lng, m.posicao.lat]] : []))),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [talhoes, todasAsMaquinas.length === 0],
  );

  const talhaoSelecionado = selecao?.tipo === "talhao" ? (talhoes.find((t) => t.id === selecao.id) ?? null) : null;
  const historicoDaAgua = useHistoricoDaAgua(relevo.agua.ligada, talhoes, talhaoSelecionado?.id ?? null);
  const maquinaSelecionada = selecao?.tipo === "maquina" ? (todasAsMaquinas.find((m) => m.id === selecao.id) ?? null) : null;
  const { cobertura, carregando: lendoCobertura } = useCoberturaDoTalhao(talhaoSelecionado?.id ?? null);
  const areaFeitaGeo = useMemo<AreaFeitaGeo>(() => (cobertura ? areaFeita(cobertura, (operacao) => filtros.operacoes.has(operacao)) : SEM_AREA), [cobertura, filtros.operacoes]);

  const irParaMaquina = (maquina: Maquina) => {
    setSelecao({ tipo: "maquina", id: maquina.id });
    if (maquina.posicao) setFoco({ centro: [maquina.posicao.lng, maquina.posicao.lat], zoom: ZOOM_NA_MAQUINA });
  };
  const trabalhando = todasAsMaquinas.filter((m) => m.status === "trabalhando");
  const escondido = OPERACOES.length - filtros.operacoes.size + (ESTADOS.length - filtros.estados.size) + (filtros.caminho ? 0 : 1) + (filtros.registros ? 0 : 1) + filtros.grupos.size;
  const registroSelecionado = selecao?.tipo === "registro" ? (registrosQ.registros.find((r) => r.id === selecao.id) ?? null) : null;

  return {
    carregando,
    erro,
    atualizar,
    /** Os talhões em que a água mais apareceu; vazio com a camada de água desligada. */
    ondeAAguaAparece: historicoDaAgua.onde,
    talhoesGeo,
    maquinasGeo,
    rastrosGeo,
    paradasGeo,
    areaFeitaGeo,
    rotulos,
    limites,
    foco,
    relevo,
    grupos,
    filtros,
    /** Quantas coisas os filtros estão escondendo (para o botão "Filtros · N"). */
    escondido,
    alternarOperacao: (operacao: OperacaoNoMapa) => setFiltros((f) => ({ ...f, operacoes: alternarEm(f.operacoes, operacao) })),
    alternarEstado: (estado: StatusMaquina) => setFiltros((f) => ({ ...f, estados: alternarEm(f.estados, estado) })),
    alternarCaminho: () => setFiltros((f) => ({ ...f, caminho: !f.caminho })),
    /** Registros de campo no mapa: `disponivel` falso = servidor sem registros (o filtro não aparece). */
    registros: { disponivel: registrosQ.disponivel, quantos: registrosQ.registros.length },
    registrosGeo: filtros.registros ? registrosQ.pontos : SEM_REGISTROS,
    alternarRegistros: () => setFiltros((f) => ({ ...f, registros: !f.registros })),
    registroSelecionado,
    registroSelecionadoId: registroSelecionado?.id ?? null,
    selecionarRegistro: (id: string) => setSelecao({ tipo: "registro", id }),
    alternarGrupo: (nome: string) => setFiltros((f) => ({ ...f, grupos: alternarEm(f.grupos, nome) })),
    maquinas: todasAsMaquinas,
    quantosTalhoes: talhoes.length,
    trabalhando: trabalhando.length,
    /** Leva a câmera a todas as que estão trabalhando. */
    verAsQueTrabalham: () => {
      const caixa = limitesDe(trabalhando.flatMap((m) => (m.posicao ? [[m.posicao.lng, m.posicao.lat]] : [])));
      if (caixa) setFoco({ limites: caixa });
    },
    talhaoSelecionado: talhaoSelecionado
      ? {
          ...talhaoSelecionado,
          onde: situacao(talhaoSelecionado).texto,
          altitude: relevo.altitudes?.get(talhaoSelecionado.id) ?? null,
          /** Só com a água lida: a parte do talhão com água à vista no dia da imagem. */
          agua: relevo.agua.aguas?.has(talhaoSelecionado.id) ? aguaPorExtenso(relevo.agua.aguas.get(talhaoSelecionado.id)!) : null,
          aguaNoTempo: historicoDaAgua.doTalhao,
          maquinas: todasAsMaquinas.filter((m) => m.talhaoId === talhaoSelecionado.id),
          /** Quanto de cada operação cobriu o talhão. `medido` falso = só o rastro (falta a largura do implemento): sem porcentagem. */
          feito: (cobertura?.porOperacao ?? []).map((o) => ({ operacao: o.operacao, medido: o.medido, pct: Math.round(o.cobertaPct), ate: o.ate, oculto: !filtros.operacoes.has(o.operacao) })),
          lendoPassadas: lendoCobertura,
        }
      : null,
    maquinaSelecionada,
    talhaoSelecionadoId: talhaoSelecionado?.id ?? null,
    maquinaSelecionadaId,
    /** Leva a câmera a um conjunto de talhões (um potreiro); sendo um só, seleciona ele. */
    irParaTalhoes: (ids: string[]) => {
      const caixa = limitesDe(talhoes.filter((t) => ids.includes(t.id)).flatMap((t) => t.contorno.coordinates[0] ?? []));
      setSelecao(ids.length === 1 ? { tipo: "talhao", id: ids[0]! } : null);
      if (caixa) setFoco({ limites: caixa });
    },
    /** Clicar no talhão seleciona e leva a câmera até ele. */
    selecionarTalhao: (id: string | null) => {
      setSelecao(id ? { tipo: "talhao", id } : null);
      const caixa = id ? limitesDe(talhoes.find((t) => t.id === id)?.contorno.coordinates[0] ?? []) : null;
      if (caixa) setFoco({ limites: caixa });
    },
    selecionarMaquina: (id: string) => {
      const maquina = todasAsMaquinas.find((m) => m.id === id);
      if (maquina) irParaMaquina(maquina);
    },
    fechar: () => setSelecao(null),
  };
}
