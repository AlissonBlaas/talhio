import { z } from 'zod';

/**
 * Pessoas da fazenda. Cada uma tem o seu login. O DONO (um por fazenda) é quem convida, remove e muda o acesso;
 * `admin` faz tudo o mais (planos, talhões, larguras, conexões); `leitura` só consulta.
 * O dono é uma marca à parte, não um papel novo: builds antigos do app só conhecem `admin` e `leitura`.
 */
export const PapelNaFazendaSchema = z.enum(['admin', 'leitura']);
export type PapelNaFazenda = z.infer<typeof PapelNaFazendaSchema>;

export const PessoaDaEquipeSchema = z.object({
  id: z.string(),
  nome: z.string(),
  email: z.string(),
  papel: PapelNaFazendaSchema,
  dono: z.boolean(),
  /** É quem está olhando a lista. */
  voce: z.boolean(),
});
export type PessoaDaEquipe = z.infer<typeof PessoaDaEquipeSchema>;

export const ConvitePendenteSchema = z.object({ id: z.string(), email: z.string(), papel: PapelNaFazendaSchema, expiraEm: z.string() });
export type ConvitePendente = z.infer<typeof ConvitePendenteSchema>;

export const EquipeSchema = z.object({
  fazenda: z.string(),
  /** Quem está olhando é o dono: pode convidar, remover e mudar acessos. */
  souDono: z.boolean(),
  pessoas: z.array(PessoaDaEquipeSchema),
  convites: z.array(ConvitePendenteSchema),
});
export type Equipe = z.infer<typeof EquipeSchema>;

export const ConvidarSchema = z.object({
  email: z.string().trim().toLowerCase().pipe(z.email('Digite um e-mail válido').max(254)),
  papel: PapelNaFazendaSchema,
});
export type Convidar = z.input<typeof ConvidarSchema>;

/** O código aparece UMA vez, na criação: o servidor guarda só o resumo dele. */
export const ConviteCriadoSchema = ConvitePendenteSchema.extend({
  codigo: z.string(),
  fazenda: z.string(),
  /** O Talhio mandou o código por e-mail à pessoa. Falso ou ausente (API antiga) = o dono precisa mandar. */
  emailEnviado: z.boolean().optional(),
});
export type ConviteCriado = z.infer<typeof ConviteCriadoSchema>;

export const MudarPapelSchema = z.object({ papel: PapelNaFazendaSchema });
export type MudarPapel = z.infer<typeof MudarPapelSchema>;

/** Passar a fazenda para outra pessoa pede a senha de quem passa. */
export const PassarFazendaSchema = z.object({ usuarioId: z.string().min(1).max(100), senha: z.string().min(1).max(200) });
export type PassarFazenda = z.infer<typeof PassarFazendaSchema>;

/** Código como a pessoa digita ("abcd-efgh", com espaço, minúsculas) vira só letras e números em maiúsculas. */
export const limparCodigoDeConvite = (texto: string): string => texto.toUpperCase().replace(/[^A-Z0-9]/g, '');
export const TAMANHO_DO_CODIGO_DE_CONVITE = 8;
const CodigoSchema = z.string().max(40).transform(limparCodigoDeConvite).pipe(z.string().length(TAMANHO_DO_CODIGO_DE_CONVITE, 'O código tem 8 letras e números'));

export const ConsultarConviteSchema = z.object({ codigo: CodigoSchema });
/** O que o convidado vê antes de criar a senha. */
export const ConviteAbertoSchema = z.object({ fazenda: z.string(), email: z.string(), papel: PapelNaFazendaSchema });
export type ConviteAberto = z.infer<typeof ConviteAbertoSchema>;

export const AceitarConviteSchema = z.object({
  codigo: CodigoSchema,
  nome: z.string().trim().min(2, 'Digite seu nome').max(80),
  senha: z.string().min(8, 'A senha precisa de pelo menos 8 caracteres').max(200),
});
export type AceitarConvite = z.input<typeof AceitarConviteSchema>;
