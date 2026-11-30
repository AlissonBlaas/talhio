import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { ajustesApi } from "../api/ajustesApi";
import { ajustesKeys } from "../ajustes.keys";

/** Os ajustes da fazenda. Mudar o preço do diesel refaz os relatórios (o custo sai dele). */
export function useAjustes() {
  const queryClient = useQueryClient();
  const consulta = useQuery({ queryKey: ajustesKeys.daFazenda(), queryFn: ajustesApi.ler });
  const mudanca = useMutation({
    mutationFn: ajustesApi.mudar,
    onSuccess: (novos) => {
      queryClient.setQueryData(ajustesKeys.daFazenda(), novos);
      void queryClient.invalidateQueries({ queryKey: ["relatorios"] });
    },
  });
  return { ajustes: consulta.data, carregando: consulta.isPending, erro: consulta.error, mudar: mudanca.mutate, mudando: mudanca.isPending, erroAoMudar: mudanca.error };
}
