import { z } from 'zod';

/**
 * Excluir a própria conta. Quem não é o dono sai sozinho; a conta do DONO leva junto a fazenda inteira (dados e
 * logins das outras pessoas), por isso ele precisa confirmar com `apagarFazenda`.
 */
export const ExcluirContaSchema = z.object({
  senha: z.string().min(1, 'Digite sua senha').max(200),
  apagarFazenda: z.boolean().optional(),
});
export type ExcluirConta = z.infer<typeof ExcluirContaSchema>;
