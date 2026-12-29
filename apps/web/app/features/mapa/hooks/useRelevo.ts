import { aumentoSugerido, potreirosPorAltitude, type Relevo, type RelevoDoTalhao, type TalhaoDoRelevo } from "@talhio/shared";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useMemo, useState } from "react";

import { talhoesKeys } from "~/features/talhoes";
import type { RelevoNoMapa } from "~/mapa-motor";
import { decimal, salvarArquivo } from "~/shared/lib/formato";

import { relevoApi } from "../api/relevoApi";
import { imagemDoRelevo } from "../imagemDoRelevo";

/** Quem já tem o terreno (a página do aplicativo) entrega aqui, em vez de buscar no servidor. */
type Opcoes = { dados?: Relevo | null; /** Abre direto no 3D. */ comecaEm3D?: boolean; /** A imagem em PNG menor, para o aplicativo que não compartilha JPEG. */ imagemEmPng?: boolean; salvar?: (arquivo: Blob, nome: string) => void | Promise<void> };

export const metros = (m: number) => `${decimal(m)} m`;

/**
 * O relevo do mapa: o botão 2D/3D, a camada de altitude (azul no baixo, vermelho no alto) e a imagem e o PDF (relevo e água) para baixar. O
 * terreno só é pedido ao servidor quando alguém liga um dos dois, e uma vez: ele não muda.
 */
export function useRelevo(talhoes: TalhaoDoRelevo[], { dados: recebido, comecaEm3D = false, imagemEmPng = false, salvar = salvarArquivo }: Opcoes = {}) {
  const [tresD, setTresD] = useState(comecaEm3D);
  const [cores, setCores] = useState(false);
  const [tamanhoReal, setTamanhoReal] = useState(false);
  const [erroDaImagem, setErroDaImagem] = useState(false);
  const [montandoImagem, setMontandoImagem] = useState(false);
  const ligado = tresD || cores;
  const pdf = useMutation({ mutationFn: relevoApi.pdf, onSuccess: ({ arquivo, nome }) => salvarArquivo(arquivo, nome ?? "relevo-e-agua.pdf") });
  const consulta = useQuery({ queryKey: talhoesKeys.relevo(), queryFn: relevoApi.daFazenda, enabled: ligado && recebido === undefined, staleTime: Infinity, refetchOnWindowFocus: false });
  const dados = recebido ?? consulta.data ?? null;

  const altitudes = useMemo(() => (dados ? new Map<string, RelevoDoTalhao>(dados.talhoes.map((t) => [t.talhaoId, t])) : null), [dados]);
  const sugerido = useMemo(() => (dados ? aumentoSugerido(dados) : 1), [dados]);
  const contornos = useMemo(() => talhoes.map((t) => t.contorno), [talhoes]);
  const aumento = tamanhoReal ? 1 : sugerido;
  const noMapa = useMemo<RelevoNoMapa | null>(() => (dados && ligado && dados.regioes.length > 0 ? { dados, contornos, tresD, cores, aumento, aumentoSugerido: sugerido } : null), [dados, ligado, contornos, tresD, cores, aumento, sugerido]);
  /** Os potreiros (grupos de talhões) do mapa, do mais alto ao mais baixo. */
  const ordem = useMemo(() => potreirosPorAltitude(talhoes, new Map([...(altitudes ?? [])].map(([id, a]) => [id, a.mediaM]))), [talhoes, altitudes]);

  return {
    tresD,
    cores,
    ligado,
    lendo: ligado && !dados && (recebido === null || consulta.isFetching),
    erro: ligado && !dados ? consulta.error : null,
    /** Lido, mas sem terreno nenhum para mostrar (fazenda sem talhão). */
    vazio: dados !== null && dados.regioes.length === 0,
    tentarDeNovo: () => void consulta.refetch(),
    alternar3D: setTresD,
    alternarCores: () => setCores((c) => !c),
    escala: dados?.escala ?? null,
    aumento,
    sugerido,
    tamanhoReal,
    mudarTamanho: setTamanhoReal,
    altitudes,
    ordem,
    noMapa,
    erroDaImagem,
    montandoImagem,
    baixarPdf: () => pdf.mutate(),
    baixandoPdf: pdf.isPending,
    erroDoPdf: pdf.error,
    baixarImagem: () => {
      if (!dados || montandoImagem) return;
      setMontandoImagem(true);
      setErroDaImagem(false);
      imagemDoRelevo(dados, talhoes, { emPng: imagemEmPng })
        .then((arquivo) => salvar(arquivo, "relevo-dos-talhoes.jpg"))
        .catch(() => setErroDaImagem(true))
        .finally(() => setMontandoImagem(false));
    },
  };
}
export type RelevoDaTela = ReturnType<typeof useRelevo>;
