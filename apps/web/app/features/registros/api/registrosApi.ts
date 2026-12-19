import { ListaDeRegistrosSchema, type RegistroDeCampo } from "@talhio/shared";

import { apiClient } from "~/shared/lib/apiClient";

/** Camada de dados: só fala com o backend e devolve dados validados pelo contrato. */
export const registrosApi = {
  listar: async (): Promise<RegistroDeCampo[]> => ListaDeRegistrosSchema.parse(await apiClient.get("/registros")),
  /** O JPEG da foto de índice `n` (0 = a primeira), baixado com o login. */
  foto: async (id: string, n = 0): Promise<Blob> => (await apiClient.baixar(`/registros/${encodeURIComponent(id)}/foto?n=${n}`)).arquivo,
  apagar: async (id: string): Promise<void> => void (await apiClient.apagar(`/registros/${encodeURIComponent(id)}`)),
};
