import { EstadoWhatsappSchema, type EstadoWhatsapp, type Periodo } from "@talhio/shared";
import { z } from "zod";

import { apiClient } from "~/shared/lib/apiClient";

const EnvioSchema = z.object({ grupoNome: z.string() });

/** Na web o WhatsApp só é USADO (mandar ao grupo já escolhido). Conectar o número e escolher o grupo é no aplicativo. */
export const whatsappApi = {
  estado: async (): Promise<EstadoWhatsapp> => EstadoWhatsappSchema.parse(await apiClient.get("/whatsapp")),
  enviarMensagem: async (texto: string) => EnvioSchema.parse(await apiClient.post("/whatsapp/mensagem", { texto })),
  /** O servidor monta o PDF e o resumo: o mesmo que o botão do aplicativo manda. */
  enviarRelatorio: async ({ periodo, consulta }: { periodo: Periodo; consulta: string }) => EnvioSchema.parse(await apiClient.post(`/relatorios/${periodo}/envio${consulta}`, {})),
};
