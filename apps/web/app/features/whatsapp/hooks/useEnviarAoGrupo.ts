import { useMutation, useQuery } from "@tanstack/react-query";

import { useSouAdmin } from "~/shared/lib/sessao";

import { whatsappApi } from "../api/whatsappApi";
import { whatsappKeys } from "../whatsapp.keys";

/**
 * Mandar algo ao grupo do WhatsApp da fazenda. `falta` diz por que não dá (nulo = pode); o botão fica desligado com
 * esse texto, como no aplicativo. Quem conecta o número e escolhe o grupo é o aplicativo.
 */
export function useEnviarAoGrupo() {
  const admin = useSouAdmin();
  const estado = useQuery({ queryKey: whatsappKeys.estado(), queryFn: whatsappApi.estado, staleTime: 60_000 });
  const mensagem = useMutation({ mutationFn: whatsappApi.enviarMensagem });
  const relatorio = useMutation({ mutationFn: whatsappApi.enviarRelatorio });
  const w = estado.data;
  const falta = !admin
    ? "Só o administrador envia"
    : !w
      ? "Conferindo o WhatsApp…"
      : w.estado === "indisponivel"
        ? "WhatsApp indisponível"
        : w.estado !== "conectado"
          ? "Conecte o WhatsApp pelo aplicativo"
          : !w.grupo
            ? "Escolha o grupo pelo aplicativo"
            : null;
  return {
    falta,
    grupoNome: w?.grupo?.nome ?? null,
    enviarMensagem: mensagem.mutate,
    enviarRelatorio: relatorio.mutate,
    enviando: mensagem.isPending || relatorio.isPending,
    enviadoPara: (mensagem.data ?? relatorio.data)?.grupoNome ?? null,
    erro: mensagem.error ?? relatorio.error,
    limpar: () => {
      mensagem.reset();
      relatorio.reset();
    },
  };
}
