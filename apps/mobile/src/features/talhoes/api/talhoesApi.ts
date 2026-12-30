import {
  AndamentoDosTalhoesSchema,
  ArquivamentoDoTalhaoSchema,
  CoberturaDoTalhaoOuNadaSchema,
  EnvioDosTalhoesSchema,
  ListaDeTalhoesArquivadosSchema,
  ListaTalhoesSchema,
  AguaSchema,
  DatasDaAguaSchema,
  HistoricoDaAguaSchema,
  RelevoSchema,
  TalhaoApagadoSchema,
  TalhaoSchema,
  type AndamentoDosTalhoes,
  type ArquivamentoDoTalhao,
  type CoberturaDoTalhao,
  type EditarTalhao,
  type EnvioDosTalhoes,
  type NovoTalhao,
  type Agua,
  type DatasDaAgua,
  type HistoricoDaAgua,
  type PedidoDaAgua,
  type Relevo,
  type Talhao,
  type TalhaoApagado,
  type TalhaoArquivado,
} from '@talhio/shared';

import { apiClient } from '@/shared/lib/apiClient';

export const talhoesApi = {
  // Um talhão com dado estranho (área zero, contorno incompleto) fica de fora sozinho: antes, um só inválido
  // derrubava a lista inteira e o mapa abria sem nenhum talhão.
  listar: async (): Promise<Talhao[]> => {
    const bruto = await apiClient.get('/talhoes');
    if (!Array.isArray(bruto)) return ListaTalhoesSchema.parse(bruto);
    return bruto.flatMap((item) => {
      const lido = TalhaoSchema.safeParse(item);
      return lido.success ? [lido.data] : [];
    });
  },
  /** Quanto de cada talhão já foi coberto, por operação (sem os mapas): colore os talhões no mapa da fazenda. */
  andamento: async (): Promise<AndamentoDosTalhoes> => AndamentoDosTalhoesSchema.parse(await apiClient.get('/talhoes/andamento')),
  /** Por onde as máquinas já passaram no talhão (últimos dias). Nulo = nenhuma passada guardada. */
  cobertura: async (id: string): Promise<CoberturaDoTalhao | null> => CoberturaDoTalhaoOuNadaSchema.parse(await apiClient.get(`/talhoes/${encodeURIComponent(id)}/cobertura`)),
  criar: async (dados: NovoTalhao): Promise<Talhao> => TalhaoSchema.parse(await apiClient.post('/talhoes', dados)),
  /** Cria na John Deere um talhão que só existe no Talhio (do app ou de arquivo). */
  criarNaDeere: async (id: string): Promise<Talhao> => TalhaoSchema.parse(await apiClient.post(`/talhoes/${encodeURIComponent(id)}/deere`, {})),
  /** Quantos talhões só existem no Talhio e como anda o envio em lote deles. */
  envioParaDeere: async (): Promise<EnvioDosTalhoes> => EnvioDosTalhoesSchema.parse(await apiClient.get('/talhoes/deere')),
  /** Começa a criar na John Deere todos os que faltam. O servidor responde na hora e segue por trás. */
  enviarTodosParaDeere: async (): Promise<EnvioDosTalhoes> => EnvioDosTalhoesSchema.parse(await apiClient.post('/talhoes/deere', {})),
  /** Põe os talhões num grupo (quarteirão, fazenda...) ou tira do grupo (`grupo: null`). */
  agrupar: (dados: { ids: string[]; grupo: string | null }) => apiClient.post('/talhoes/grupo', dados),
  /** O terreno em volta dos talhões e a altitude de cada um. */
  relevo: async (): Promise<Relevo> => RelevoSchema.parse(await apiClient.get('/relevo')),
  /** A água nos talhões na última imagem de satélite que dá para ver. */
  agua: async ({ dia, antes }: PedidoDaAgua): Promise<Agua> => AguaSchema.parse(await apiClient.get(`/relevo/agua${dia ? `?dia=${dia}${antes ? `&antes=${antes}` : ''}` : ''}`)),
  datasDaAgua: async (): Promise<DatasDaAgua> => DatasDaAguaSchema.parse(await apiClient.get('/relevo/agua/datas')),
  /** O mapa do relevo, os talhões do mais alto ao mais baixo e a água na última imagem de satélite, em PDF. */
  historicoDaAgua: async (): Promise<HistoricoDaAgua> => HistoricoDaAguaSchema.parse(await apiClient.get('/relevo/agua/historico')),
  relevoPdf: (): Promise<Uint8Array> => apiClient.baixar('/relevo/pdf'),
  arquivados: async (): Promise<TalhaoArquivado[]> => ListaDeTalhoesArquivadosSchema.parse(await apiClient.get('/talhoes/arquivados')),
  arquivar: async (id: string): Promise<ArquivamentoDoTalhao> => ArquivamentoDoTalhaoSchema.parse(await apiClient.post(`/talhoes/${encodeURIComponent(id)}/arquivar`, {})),
  restaurar: async (id: string): Promise<ArquivamentoDoTalhao> => ArquivamentoDoTalhaoSchema.parse(await apiClient.post(`/talhoes/${encodeURIComponent(id)}/restaurar`, {})),
  editar: async ({ id, ...dados }: EditarTalhao & { id: string }): Promise<Talhao> => TalhaoSchema.parse(await apiClient.put(`/talhoes/${encodeURIComponent(id)}`, dados)),
  apagar: async ({ id, naDeere }: { id: string; naDeere: boolean }): Promise<TalhaoApagado> =>
    TalhaoApagadoSchema.parse(await apiClient.apagar(`/talhoes/${encodeURIComponent(id)}${naDeere ? '?naDeere=1' : ''}`)),
};
