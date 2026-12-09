import { CulturasSchema, ListaPlanosSchema, OpcoesDoPlanoSchema, type OpcoesDoPlano, PlanoApagadoSchema, PlanoSchema, type Culturas, type NovoPlano, type Plano, type PlanoApagado } from '@talhio/shared';

import { apiClient } from '@/shared/lib/apiClient';

export const planosApi = {
  /** As culturas que o plano pode levar (cadastro da John Deere, ou a lista curta do Talhio). */
  culturas: async (): Promise<Culturas> => CulturasSchema.parse(await apiClient.get('/planos/culturas')),
  /** O que o formulário oferece para escolher em vez de digitar (cadastro da John Deere + o que a fazenda já usou). */
  opcoes: async (): Promise<OpcoesDoPlano> => OpcoesDoPlanoSchema.parse(await apiClient.get('/planos/opcoes')),
  listar: async (): Promise<Plano[]> => ListaPlanosSchema.parse(await apiClient.get('/planos?comPreparo=1')),
  buscar: async (id: string): Promise<Plano> => PlanoSchema.parse(await apiClient.get(`/planos/${encodeURIComponent(id)}`)),
  /** Manda o plano para a John Deere (Work Planner). Repetir não cria plano em dobro. */
  enviar: async (id: string): Promise<Plano> => PlanoSchema.parse(await apiClient.post(`/planos/${encodeURIComponent(id)}/envio`, {})),
  apagar: async ({ id, naDeere }: { id: string; naDeere: boolean }): Promise<PlanoApagado> => PlanoApagadoSchema.parse(await apiClient.apagar(`/planos/${encodeURIComponent(id)}${naDeere ? '?naDeere=1' : ''}`)),
  criar: async (dados: NovoPlano): Promise<Plano> => PlanoSchema.parse(await apiClient.post('/planos', dados)),
  /** Muda um plano salvo que ainda não foi enviado à John Deere. */
  editar: async ({ id, dados }: { id: string; dados: NovoPlano }): Promise<Plano> => PlanoSchema.parse(await apiClient.put(`/planos/${encodeURIComponent(id)}`, dados)),
};
