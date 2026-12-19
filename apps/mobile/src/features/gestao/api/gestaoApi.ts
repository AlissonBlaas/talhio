import { AreaFeitaNoTalhaoSchema, CadernoDoTalhaoSchema, EstoqueSchema, ResumoDaSafraSchema, type AreaFeitaNoTalhao, type CadernoDoTalhao, type EditarCompra, type EditarInsumo, type InsumoDoEstoque, type NovaEntrada, type NovoManejo, type ResumoDaSafra, type TipoDeManejo } from '@talhio/shared';

import { apiClient } from '@/shared/lib/apiClient';

/** Gestão da safra (`/v1/gestao`). As contas (custo, saldo, estimativa pelo plano) são todas do servidor. */
export const gestaoApi = {
  resumo: async (): Promise<ResumoDaSafra> => ResumoDaSafraSchema.parse(await apiClient.get('/gestao/resumo')),
  caderno: async (talhaoId: string): Promise<CadernoDoTalhao> => CadernoDoTalhaoSchema.parse(await apiClient.get(`/gestao/talhoes/${encodeURIComponent(talhaoId)}`)),
  estoque: async (): Promise<InsumoDoEstoque[]> => EstoqueSchema.parse(await apiClient.get('/gestao/estoque')),
  /** Observação não tem área: nem pergunta ao servidor. */
  areaFeita: async (talhaoId: string, _tipo: TipoDeManejo, dia: string): Promise<AreaFeitaNoTalhao> =>
    AreaFeitaNoTalhaoSchema.parse(await apiClient.get(`/gestao/area-feita?talhaoId=${encodeURIComponent(talhaoId)}&dia=${dia}`)),
  lancarManejo: async (novo: NovoManejo): Promise<void> => {
    await apiClient.post('/gestao/manejos', novo);
  },
  apagarManejo: async (id: string): Promise<void> => {
    await apiClient.apagar(`/gestao/manejos/${encodeURIComponent(id)}`);
  },
  registrarEntrada: async (nova: NovaEntrada): Promise<void> => {
    await apiClient.post('/gestao/compras', nova);
  },
  editarManejo: async (id: string, novo: NovoManejo): Promise<void> => {
    await apiClient.put(`/gestao/manejos/${encodeURIComponent(id)}`, novo);
  },
  editarCompra: async (id: string, compra: EditarCompra): Promise<void> => {
    await apiClient.put(`/gestao/compras/${encodeURIComponent(id)}`, compra);
  },
  apagarCompra: async (id: string): Promise<void> => {
    await apiClient.apagar(`/gestao/compras/${encodeURIComponent(id)}`);
  },
  editarInsumo: async (id: string, edicao: EditarInsumo): Promise<void> => {
    await apiClient.put(`/gestao/insumos/${encodeURIComponent(id)}`, edicao);
  },
  apagarInsumo: async (id: string): Promise<void> => {
    await apiClient.apagar(`/gestao/insumos/${encodeURIComponent(id)}`);
  },
};
