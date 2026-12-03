import { z } from 'zod';
import { PosicaoSchema } from './geo';

/**
 * Registro de campo: o que alguém VIU na lavoura, num lugar exato (infestação de daninha, inseto, doença, um problema
 * no talhão). É da fazenda inteira: todos os usuários veem, no mapa e na lista, com quem registrou e quando. O Talhio
 * não interpreta nada: guarda o que a pessoa escreveu e onde ela estava.
 */
export const CategoriaDoRegistroSchema = z.enum(['daninha', 'praga', 'doenca', 'outro']);
export type CategoriaDoRegistro = z.infer<typeof CategoriaDoRegistroSchema>;

/** O nome de cada categoria, como aparece nas telas e para a IA. */
export const NOME_DA_CATEGORIA: Record<CategoriaDoRegistro, string> = { daninha: 'Planta daninha', praga: 'Inseto ou praga', doenca: 'Doença', outro: 'Outra observação' };

export const RegistroDeCampoSchema = z.object({
  id: z.string(),
  categoria: CategoriaDoRegistroSchema,
  texto: z.string(),
  /** Onde a pessoa estava (a leitura do celular). */
  posicao: PosicaoSchema,
  /** Quantos metros a leitura do celular podia estar fora; nulo = o aparelho não informou. */
  precisaoM: z.number().nullable(),
  /** O talhão em que o ponto caiu NA HORA do registro; nulo = fora de todos. O nome fica guardado mesmo se o talhão sumir. */
  talhaoId: z.string().nullable(),
  talhaoNome: z.string().nullable(),
  autorNome: z.string(),
  /** Foi quem está logado que registrou (pode apagar; o administrador apaga qualquer um). */
  meu: z.boolean(),
  criadoEm: z.string(),
});
export type RegistroDeCampo = z.infer<typeof RegistroDeCampoSchema>;

export const ListaDeRegistrosSchema = z.array(RegistroDeCampoSchema);

export const NovoRegistroSchema = z.object({
  categoria: CategoriaDoRegistroSchema,
  texto: z.string().trim().min(3, 'Escreva o que você viu.').max(1000, 'A observação pode ter até 1000 letras.'),
  lat: z.number().min(-90).max(90),
  lng: z.number().min(-180).max(180),
  precisaoM: z.number().min(0).max(100_000).nullable().optional(),
});
export type NovoRegistro = z.infer<typeof NovoRegistroSchema>;
