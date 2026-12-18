import { ConexaoDeereSchema, InicioDaConexaoSchema, ListaOrganizacoesDeereSchema, type ConexaoDeere, type InicioDaConexao, type OrganizacaoDeere } from "@talhio/shared";

import { apiClient } from "~/shared/lib/apiClient";

export const conexaoApi = {
  estado: async (): Promise<ConexaoDeere> => ConexaoDeereSchema.parse(await apiClient.get("/deere/conexao")),
  /** `destino: web`: depois do login, a John Deere volta para a página `/conexao-deere` deste painel. */
  iniciar: async (): Promise<InicioDaConexao> => InicioDaConexaoSchema.parse(await apiClient.post("/deere/conexao/iniciar", { destino: "web" })),
  concluir: async (codigo: string, estado: string): Promise<ConexaoDeere> => ConexaoDeereSchema.parse(await apiClient.post("/deere/conexao/concluir", { codigo, estado })),
  organizacoes: async (): Promise<OrganizacaoDeere[]> => ListaOrganizacoesDeereSchema.parse(await apiClient.get("/deere/organizacoes")).organizacoes,
  escolher: async (organizacaoIds: string[]): Promise<ConexaoDeere> => ConexaoDeereSchema.parse(await apiClient.post("/deere/organizacao", { organizacaoIds })),
  conferir: async (): Promise<ConexaoDeere> => ConexaoDeereSchema.parse(await apiClient.post("/deere/conexao/conferir", {})),
};
