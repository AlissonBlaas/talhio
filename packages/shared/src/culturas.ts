import { z } from 'zod';

/**
 * Uma cultura que o plano pode levar. `nome` é o nome técnico no cadastro do fornecedor (na John Deere,
 * `/cropTypes/{nome}`, ex.: `CORN_WET`); nulo = o Talhio não sabe o nome de lá (lista padrão, sem acesso ao cadastro).
 * `ativa` = está em uso na organização da fazenda.
 */
export const CulturaSchema = z.object({ nome: z.string().nullable(), rotulo: z.string().min(1), ativa: z.boolean() });
export type Cultura = z.infer<typeof CulturaSchema>;

/** `origem`: `fornecedor` = a lista veio do cadastro da John Deere; `padrao` = a lista curta do Talhio. */
export const CulturasSchema = z.object({ origem: z.enum(['fornecedor', 'padrao']), culturas: z.array(CulturaSchema) });
export type Culturas = z.infer<typeof CulturasSchema>;

/** As culturas oferecidas quando não dá para ler o cadastro do fornecedor. */
export const CULTURAS_PADRAO: Cultura[] = ['Soja', 'Milho', 'Trigo', 'Feijão', 'Arroz'].map((rotulo) => ({ nome: null, rotulo, ativa: false }));
