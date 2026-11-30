import { EscalaSchema, type DefinirEscala, type Escala, type Turno } from "@talhio/shared";

import { apiClient } from "~/shared/lib/apiClient";

const maquina = (maquinaId: string, dia: string) => `/escala/maquinas/${encodeURIComponent(maquinaId)}?dia=${dia}`;

export const escalaApi = {
  buscar: async (dia: string): Promise<Escala> => EscalaSchema.parse(await apiClient.get(`/escala?dia=${dia}`)),
  definir: async ({ maquinaId, dados, dia }: { maquinaId: string; dados: DefinirEscala; dia: string }): Promise<Escala> => EscalaSchema.parse(await apiClient.post(maquina(maquinaId, dia), dados)),
  /** Com `turno`, tira só a linha desse turno; sem ele, a máquina inteira sai da escala do dia. */
  tirar: async ({ maquinaId, turno, dia }: { maquinaId: string; turno?: Turno; dia: string }): Promise<Escala> => EscalaSchema.parse(await apiClient.apagar(`${maquina(maquinaId, dia)}${turno ? `&turno=${turno}` : ""}`)),
  /** Grava de uma vez todas as linhas sugeridas. */
  confirmar: async (dia: string): Promise<Escala> => EscalaSchema.parse(await apiClient.post(`/escala/confirmar?dia=${dia}`, {})),
  marcarEnviada: async (dia: string): Promise<Escala> => EscalaSchema.parse(await apiClient.post(`/escala/envio?dia=${dia}`, {})),
};
