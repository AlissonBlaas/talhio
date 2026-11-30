import { useMutation, useQueryClient } from "@tanstack/react-query";

import { importacaoApi } from "../api/importacaoApi";

/** Importar talhões de arquivo. Deu certo, tudo que depende de talhão (lista, mapa, relatório) é buscado de novo. */
export function useImportar() {
  const queryClient = useQueryClient();
  const envio = useMutation({ mutationFn: importacaoApi.importar, onSuccess: () => queryClient.invalidateQueries() });
  return { importar: envio.mutate, importando: envio.isPending, resultado: envio.data, erro: envio.error, recomecar: envio.reset };
}
