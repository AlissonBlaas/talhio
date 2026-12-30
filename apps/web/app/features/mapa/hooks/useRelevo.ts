import { aumentoSugerido, potreirosPorAltitude, textoDaAgua, textoDaMudanca, type Agua, type DatasDaAgua, type PedidoDaAgua, type Relevo, type RelevoDoTalhao, type TalhaoDoRelevo } from "@talhio/shared";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useMemo, useState } from "react";

import { talhoesKeys } from "~/features/talhoes";
import type { RelevoNoMapa } from "~/mapa-motor";
import { decimal, salvarArquivo } from "~/shared/lib/formato";

import { relevoApi } from "../api/relevoApi";
import { imagemDoRelevo } from "../imagemDoRelevo";

/** Quem já tem o terreno (a página do aplicativo) entrega aqui, em vez de buscar no servidor. */
type AguaRecebida = { dados: Agua | null; erro: string | null; pedir: (pedido: PedidoDaAgua) => void; /** Nulo = o aplicativo não sabe buscar outro dia, ou ainda procura. */ datas: DatasDaAgua["datas"] | null };
type Opcoes = { /** Nulo = quem abriu a página não sabe buscar a água (aplicativo antigo): sem o botão. */ agua?: AguaRecebida | null; dados?: Relevo | null; /** Abre direto no 3D. */ comecaEm3D?: boolean; /** A imagem em PNG menor, para o aplicativo que não compartilha JPEG. */ imagemEmPng?: boolean; salvar?: (arquivo: Blob, nome: string) => void | Promise<void> };

export const metros = (m: number) => `${decimal(m)} m`;

/**
 * O relevo do mapa: o botão 2D/3D, a camada de altitude (azul no baixo, vermelho no alto) ou a de água, e a imagem e o PDF (relevo e água) para baixar. O
 * terreno só é pedido ao servidor quando alguém liga um dos dois, e uma vez: ele não muda.
 */
export function useRelevo(talhoes: TalhaoDoRelevo[], { dados: recebido, agua: aguaRecebida, comecaEm3D = false, imagemEmPng = false, salvar = salvarArquivo }: Opcoes = {}) {
  const [tresD, setTresD] = useState(comecaEm3D);
  const [camada, setCamada] = useState<"relevo" | "agua" | null>(null);
  const cores = camada === "relevo";
  const comAgua = camada === "agua";
  const [tamanhoReal, setTamanhoReal] = useState(false);
  const [erroDaImagem, setErroDaImagem] = useState(false);
  const [montandoImagem, setMontandoImagem] = useState(false);
  const ligado = tresD || camada !== null;
  const pdf = useMutation({ mutationFn: relevoApi.pdf, onSuccess: ({ arquivo, nome }) => salvarArquivo(arquivo, nome ?? "relevo-e-agua.pdf") });
  const consulta = useQuery({ queryKey: talhoesKeys.relevo(), queryFn: relevoApi.daFazenda, enabled: ligado && recebido === undefined, staleTime: Infinity, refetchOnWindowFocus: false });
  const dados = recebido ?? consulta.data ?? null;

  /** A imagem escolhida; vazio = a mais nova de cada talhão. */
  const [pedido, setPedido] = useState<PedidoDaAgua>({});
  const consultaDaAgua = useQuery({ queryKey: talhoesKeys.agua(pedido.dia, pedido.antes), queryFn: () => relevoApi.agua(pedido), enabled: comAgua && aguaRecebida === undefined, staleTime: 60 * 60_000, refetchOnWindowFocus: false });
  const agua = aguaRecebida === undefined ? (consultaDaAgua.data ?? null) : (aguaRecebida?.dados ?? null);
  const erroDaAgua = agua ? null : aguaRecebida === undefined ? (consultaDaAgua.error?.message ?? null) : (aguaRecebida?.erro ?? null);
  const pedirAgua = () => (aguaRecebida === undefined ? void consultaDaAgua.refetch() : aguaRecebida?.pedir(pedido));
  // As outras datas são procuradas junto: demoram mais, e a última imagem não espera por elas. Sem elas, fica só a última.
  const consultaDasDatas = useQuery({ queryKey: talhoesKeys.datasDaAgua(), queryFn: relevoApi.datasDaAgua, enabled: comAgua && aguaRecebida === undefined, staleTime: 60 * 60_000, refetchOnWindowFocus: false });
  const datas = (aguaRecebida === undefined ? consultaDasDatas.data?.datas : aguaRecebida?.datas) ?? null;
  // Comparar é sempre entre dois dias: sem dia escolhido, o mais novo é o primeiro da lista.
  const diaParaComparar = pedido.dia ?? datas?.[0]?.dia ?? null;
  const escolher = (novo: PedidoDaAgua) => {
    setPedido(novo);
    aguaRecebida?.pedir(novo);
  };
  const textosDaAgua = useMemo(() => (agua ? new Map(agua.talhoes.map((t) => [t.talhaoId, agua.comparacao ? textoDaMudanca(t.mudou ?? null) : textoDaAgua(t.agua)])) : null), [agua]);

  const altitudes = useMemo(() => (dados ? new Map<string, RelevoDoTalhao>(dados.talhoes.map((t) => [t.talhaoId, t])) : null), [dados]);
  const sugerido = useMemo(() => (dados ? aumentoSugerido(dados) : 1), [dados]);
  const contornos = useMemo(() => talhoes.map((t) => t.contorno), [talhoes]);
  const aumento = tamanhoReal ? 1 : sugerido;
  const noMapa = useMemo<RelevoNoMapa | null>(() => (dados && ligado && dados.regioes.length > 0 ? { dados, contornos, tresD, cores, agua: comAgua ? agua : null, aumento, aumentoSugerido: sugerido } : null), [dados, ligado, contornos, tresD, cores, comAgua, agua, aumento, sugerido]);
  /** Os potreiros (grupos de talhões) do mapa, do mais alto ao mais baixo. */
  const ordem = useMemo(() => potreirosPorAltitude(talhoes, new Map([...(altitudes ?? [])].map(([id, a]) => [id, a.mediaM]))), [talhoes, altitudes]);

  /** O que vai ao lado do nome de cada talhão com uma camada ligada: a altitude ou a parte com água. */
  const textoNoNome = useMemo(() => {
    if (cores && altitudes) return (id: string) => (altitudes.has(id) ? metros(altitudes.get(id)!.mediaM) : null);
    if (comAgua && textosDaAgua) return (id: string) => textosDaAgua.get(id) ?? null;
    return null;
  }, [cores, comAgua, altitudes, textosDaAgua]);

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
    alternarCores: () => setCamada(cores ? null : "relevo"),
    /** A água vista na imagem de satélite, a última ou a escolhida. `disponivel` falso = aplicativo que não sabe buscá-la. */
    agua: {
      disponivel: aguaRecebida !== null,
      ligada: comAgua,
      dados: agua,
      erro: erroDaAgua,
      tentarDeNovo: pedirAgua,
      /** Os dias que dá para escolher. Vazio = sem escolha. */
      dias: datas?.map((d) => d.dia) ?? [],
      /** Nulo = a imagem mais nova de cada talhão. */
      dia: pedido.dia ?? null,
      maisAntigos: diaParaComparar ? (datas ?? []).map((d) => d.dia).filter((d) => d < diaParaComparar) : [],
      antes: pedido.antes ?? agua?.comparacao?.antes ?? null,
      escolherDia: (dia: string | null) => escolher(!dia ? {} : { dia, ...(pedido.antes && pedido.antes < dia ? { antes: pedido.antes } : {}) }),
      compararCom: (antes: string | null) => diaParaComparar && escolher({ dia: diaParaComparar, ...(antes ? { antes } : {}) }),
    },
    alternarAgua: () => {
      setCamada(comAgua ? null : "agua");
      if (!comAgua && !agua) aguaRecebida?.pedir(pedido);
    },
    textoNoNome,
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
