import { ResultadoImportacaoSchema, type ResultadoImportacao } from "@talhio/shared";

import { apiClient } from "~/shared/lib/apiClient";

/** Lê o arquivo escolhido como base64 (é como a API recebe: o mesmo pedido do aplicativo). */
function emBase64(arquivo: File): Promise<string> {
  return new Promise((ok, falha) => {
    const leitor = new FileReader();
    leitor.onerror = () => falha(new Error(`Não consegui ler "${arquivo.name}".`));
    leitor.onload = () => ok(String(leitor.result).replace(/^data:[^,]*,/, ""));
    leitor.readAsDataURL(arquivo);
  });
}

export const importacaoApi = {
  /** KML, KMZ, DXF, Shapefile (zip ou soltos) ou a pasta do monitor em .zip. A rota é a mesma para todos. */
  importar: async (arquivos: File[]): Promise<ResultadoImportacao> =>
    ResultadoImportacaoSchema.parse(await apiClient.post("/importacoes/gen4", { arquivos: await Promise.all(arquivos.map(async (a) => ({ nome: a.name, conteudoBase64: await emBase64(a) }))) })),
};
