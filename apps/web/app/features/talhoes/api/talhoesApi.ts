import { AndamentoDosTalhoesSchema, ArquivamentoDoTalhaoSchema, CoberturaDoTalhaoOuNadaSchema, ListaDeTalhoesArquivadosSchema, TalhaoApagadoSchema, TalhaoSchema, type AndamentoDosTalhoes, type ArquivamentoDoTalhao, type CoberturaDoTalhao, type EditarTalhao, type NovoTalhao, type Talhao, type TalhaoApagado, type TalhaoArquivado } from "@talhio/shared";

import { apiClient } from "~/shared/lib/apiClient";

export const talhoesApi = {
  // Um talhão com dado estranho (área zero, contorno incompleto) fica de fora sozinho, em vez de derrubar a lista inteira.
  listar: async (): Promise<Talhao[]> => {
    const bruto = await apiClient.get("/talhoes");
    if (!Array.isArray(bruto)) return [];
    return bruto.flatMap((item) => {
      const lido = TalhaoSchema.safeParse(item);
      return lido.success ? [lido.data] : [];
    });
  },
  /** A fazenda está com a John Deere conectada e pronta? (Sem isso não há para onde enviar talhão.) */
  deereLigada: async (): Promise<boolean> => {
    const conexao = (await apiClient.get("/deere/conexao")) as { modo?: string; estado?: string } | null;
    return conexao?.modo === "deere" && conexao.estado === "pronto";
  },
  /** Quanto de cada talhão já foi coberto, por operação (sem os mapas): é o que pinta a fazenda inteira. */
  andamento: async (): Promise<AndamentoDosTalhoes> => AndamentoDosTalhoesSchema.parse(await apiClient.get("/talhoes/andamento")),
  /** O chão por onde as máquinas já passaram num talhão (nulo = nenhuma passada guardada). */
  cobertura: async (id: string): Promise<CoberturaDoTalhao | null> => CoberturaDoTalhaoOuNadaSchema.parse(await apiClient.get(`/talhoes/${encodeURIComponent(id)}/cobertura`)),
  /** Talhão desenhado aqui. Com `enviarParaDeere`, a API também o cria na conta John Deere da fazenda. */
  criar: async (dados: NovoTalhao): Promise<Talhao> => TalhaoSchema.parse(await apiClient.post("/talhoes", dados)),
  /** Muda nome, cultura e contorno de um talhão desenhado no Talhio. O id continua o mesmo (linhas, planos e escala seguem valendo). */
  editar: async ({ id, ...dados }: EditarTalhao & { id: string }): Promise<Talhao> => TalhaoSchema.parse(await apiClient.put(`/talhoes/${encodeURIComponent(id)}`, dados)),
  criarNaDeere: async (id: string): Promise<Talhao> => TalhaoSchema.parse(await apiClient.post(`/talhoes/${encodeURIComponent(id)}/deere`, {})),
  arquivar: async (id: string): Promise<ArquivamentoDoTalhao> => ArquivamentoDoTalhaoSchema.parse(await apiClient.post(`/talhoes/${encodeURIComponent(id)}/arquivar`, {})),
  arquivados: async (): Promise<TalhaoArquivado[]> => ListaDeTalhoesArquivadosSchema.parse(await apiClient.get("/talhoes/arquivados")),
  restaurar: async (id: string): Promise<ArquivamentoDoTalhao> => ArquivamentoDoTalhaoSchema.parse(await apiClient.post(`/talhoes/${encodeURIComponent(id)}/restaurar`, {})),
  /** Apaga de vez: do Talhio e, se o talhão existe lá, da conta John Deere da fazenda. */
  apagar: async (id: string): Promise<TalhaoApagado> => TalhaoApagadoSchema.parse(await apiClient.apagar(`/talhoes/${encodeURIComponent(id)}?naDeere=1`)),
  /** Põe os talhões num grupo (quarteirão, fazenda...) ou tira do grupo (`grupo: null`). */
  agrupar: (dados: { ids: string[]; grupo: string | null }) => apiClient.post("/talhoes/grupo", dados),
};
