import { areaHaDoPoligono, contornoSeCruza, type Poligono } from "@talhio/shared";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import type { Canto, Limites, TalhoesGeo } from "~/mapa-motor";

import { talhoesApi } from "../api/talhoesApi";
import { talhoesKeys } from "../talhoes.keys";
import { useTalhoes } from "./useTalhoes";

type Passo = { cantos: Canto[]; selecionado: number | null };
const VAZIO: Passo = { cantos: [], selecionado: null };

/**
 * A lógica de desenhar um talhão: os cantos, o desfazer, a área (a mesma conta do servidor), se o contorno se cruza e
 * o salvar. Com `id`, EDITA esse talhão: começa pelo contorno atual e grava por cima (só talhão desenhado no Talhio;
 * o que veio da John Deere ou de arquivo é alterado na origem). A tela só desenha.
 */
export function useDesenhoDoTalhao(id?: string) {
  const queryClient = useQueryClient();
  const { talhoes: todos, carregando, deereLigada } = useTalhoes();
  const editado = id ? (todos.find((t) => t.id === id) ?? null) : null;
  // O talhão em edição não entra na referência: o contorno antigo ficaria por baixo do novo.
  const talhoes = useMemo(() => (id ? todos.filter((t) => t.id !== id) : todos), [todos, id]);
  // O histórico guarda cada mudança pronta; o arrasto em andamento fica à parte e não entra no desfazer.
  const [historico, setHistorico] = useState<Passo[]>([VAZIO]);
  const [arrastando, setArrastando] = useState<Canto[] | null>(null);
  // Edição: quando o talhão chega, o desenho começa pelo contorno dele (uma vez só).
  const comecou = useRef(false);
  useEffect(() => {
    if (!editado || comecou.current) return;
    comecou.current = true;
    const anel = editado.contorno.coordinates[0] ?? [];
    const fechado = anel.length > 1 && anel[0]![0] === anel[anel.length - 1]![0] && anel[0]![1] === anel[anel.length - 1]![1];
    setHistorico([{ cantos: (fechado ? anel.slice(0, -1) : anel).map((p) => [p[0], p[1]] as Canto), selecionado: null }]);
  }, [editado]);
  const passo = historico[historico.length - 1]!;
  const cantos = arrastando ?? passo.cantos;

  const mudar = useCallback((novos: Canto[], selecionado: number | null) => {
    setArrastando(null);
    setHistorico((antes) => [...antes, { cantos: novos, selecionado }]);
  }, []);
  const selecionar = useCallback((indice: number | null) => setHistorico((antes) => [...antes.slice(0, -1), { ...antes[antes.length - 1]!, selecionado: indice }]), []);

  const contorno = useMemo<Poligono | null>(() => (cantos.length >= 3 ? { type: "Polygon", coordinates: [[...cantos, cantos[0]!]] } : null), [cantos]);
  const cruzado = useMemo(() => cantos.length >= 4 && contornoSeCruza(cantos), [cantos]);
  const referencia = useMemo<TalhoesGeo>(() => ({ type: "FeatureCollection", features: talhoes.map((t) => ({ type: "Feature", id: t.id, properties: { id: t.id, nome: t.nome }, geometry: t.contorno })) }), [talhoes]);
  const limites = useMemo<Limites | null>(() => {
    const pontos = editado ? (editado.contorno.coordinates[0] ?? []) : talhoes.flatMap((t) => t.contorno.coordinates[0] ?? []);
    if (pontos.length === 0) return null;
    const lngs = pontos.map((p) => p[0]);
    const lats = pontos.map((p) => p[1]);
    return [Math.min(...lngs), Math.min(...lats), Math.max(...lngs), Math.max(...lats)];
  }, [talhoes, editado]);

  const criacao = useMutation({
    mutationFn: (dados: { nome: string; cultura: string | null; contorno: Poligono; enviarParaDeere: boolean }) => (id ? talhoesApi.editar({ id, ...dados }) : talhoesApi.criar(dados)),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: talhoesKeys.todas });
      // O talhão novo muda em que talhão cada máquina está.
      void queryClient.invalidateQueries({ queryKey: ["maquinas"] });
    },
  });

  return {
    /** Na edição: o talhão que está sendo mudado (nulo enquanto carrega ou se não existe). */
    editado,
    carregando: Boolean(id) && carregando,
    cantos,
    selecionado: passo.selecionado,
    referencia,
    limites,
    areaHa: contorno ? areaHaDoPoligono(contorno) : null,
    cruzado,
    deereLigada,
    nomesEmUso: useMemo(() => new Set(talhoes.map((t) => t.nome.trim().toLowerCase())), [talhoes]),
    mudar,
    arrastar: setArrastando,
    selecionar,
    podeDesfazer: historico.length > 1,
    desfazer: () => setHistorico((antes) => (antes.length > 1 ? antes.slice(0, -1) : antes)),
    apagarSelecionado: () => passo.selecionado !== null && mudar(passo.cantos.filter((_, i) => i !== passo.selecionado), null),
    recomecar: () => mudar([], null),
    salvar: (dados: { nome: string; cultura: string | null }, aoSalvar: (envioDeere: "enviado" | "recusado" | "nao-pedido" | undefined) => void) =>
      contorno && criacao.mutate({ ...dados, contorno, enviarParaDeere: deereLigada }, { onSuccess: (talhao) => aoSalvar(talhao.envioDeere) }),
    salvando: criacao.isPending,
    erroAoSalvar: criacao.error,
  };
}
