import { z } from 'zod';
import { PosicaoSchema } from './geo';

/**
 * Registro de campo: o que alguém VIU na lavoura, num lugar exato (infestação de daninha, inseto, doença, um problema
 * no talhão). É da fazenda inteira: todos os usuários veem, no mapa e na lista, com quem registrou e quando. O Talhio
 * não interpreta nada: guarda o que a pessoa escreveu e onde ela estava.
 */
export const CategoriaDoRegistroSchema = z.enum(['daninha', 'praga', 'doenca', 'fitotoxidade', 'outro']);
export type CategoriaDoRegistro = z.infer<typeof CategoriaDoRegistroSchema>;

/**
 * As quatro categorias do primeiro aplicativo com registros, que valida `categoria` com esta lista fechada. Categoria
 * criada depois (fitotoxidade) vai a ele como `outro` em `categoria` e com o nome de verdade em `tipo`. Categoria nova
 * entra SÓ em `CategoriaDoRegistroSchema`, nunca aqui.
 */
export const CategoriaAntigaSchema = z.enum(['daninha', 'praga', 'doenca', 'outro']);
export const categoriaAntiga = (categoria: CategoriaDoRegistro): z.infer<typeof CategoriaAntigaSchema> => (CategoriaAntigaSchema.safeParse(categoria).success ? (categoria as z.infer<typeof CategoriaAntigaSchema>) : 'outro');

/** O nome de cada categoria, como aparece nas telas e para a IA. */
export const NOME_DA_CATEGORIA: Record<CategoriaDoRegistro, string> = { daninha: 'Planta daninha', praga: 'Inseto ou praga', doenca: 'Doença', fitotoxidade: 'Fitotoxidade', outro: 'Outra observação' };

/** Foto do registro: JPEG já reduzido pelo aplicativo. O servidor recusa acima disto. */
export const FOTO_BYTES_MAXIMOS = 3 * 1024 * 1024;
/** Quantas fotos um registro leva (o mesmo problema visto de perto, de longe, na folha, na raiz). */
export const FOTOS_MAXIMAS_POR_REGISTRO = 5;

export const RegistroDeCampoSchema = z.object({
  id: z.string(),
  /** Para o aplicativo antigo (lista fechada). O aplicativo novo lê `tipo`. */
  categoria: CategoriaAntigaSchema,
  /** A categoria de verdade. Ausente = servidor antigo (vale `categoria`); nome que este aplicativo não conhece vira `outro`. */
  tipo: CategoriaDoRegistroSchema.catch('outro').optional(),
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
  /** Tem foto: `GET /v1/registros/:id/foto` devolve o JPEG. Ausente = servidor antigo. */
  temFoto: z.boolean().optional(),
  /** Quantas fotos tem: `GET /v1/registros/:id/foto?n=0` até `n = qtdFotos - 1`. Ausente = servidor antigo (no máximo uma). */
  qtdFotos: z.number().int().min(0).optional(),
});
/** A categoria do registro, venha ele de servidor novo ou antigo. */
export const tipoDoRegistro = (r: Pick<RegistroDeCampo, 'categoria' | 'tipo'>): CategoriaDoRegistro => r.tipo ?? r.categoria;
export type RegistroDeCampo = z.infer<typeof RegistroDeCampoSchema>;

export const ListaDeRegistrosSchema = z.array(RegistroDeCampoSchema);

export const NovoRegistroSchema = z.object({
  /**
   * Criado pelo aplicativo, que guarda o registro no celular e envia quando há sinal: mandar o MESMO id de novo não
   * duplica o registro. Ausente = aplicativo antigo (o servidor cria).
   */
  id: z.uuid().optional(),
  /** Quando a pessoa registrou no campo (o envio pode acontecer horas depois). Ausente = agora. */
  criadoEm: z.iso.datetime().optional(),
  categoria: CategoriaDoRegistroSchema,
  texto: z.string().trim().min(3, 'Escreva o que você viu.').max(1000, 'A observação pode ter até 1000 letras.'),
  lat: z.number().min(-90).max(90),
  lng: z.number().min(-180).max(180),
  precisaoM: z.number().min(0).max(100_000).nullable().optional(),
  /** A foto em base64 (JPEG, sem o prefixo `data:`). Só é aceita quando `GET /v1/registros/fotos` diz que há onde guardar. */
  foto: z.string().min(100).max(Math.ceil((FOTO_BYTES_MAXIMOS * 4) / 3) + 16).optional(),
  /** Várias fotos do mesmo problema (até `FOTOS_MAXIMAS_POR_REGISTRO`), cada uma como `foto`. Vale no lugar de `foto`. */
  fotos: z.array(z.string().min(100).max(Math.ceil((FOTO_BYTES_MAXIMOS * 4) / 3) + 16)).max(FOTOS_MAXIMAS_POR_REGISTRO, `Até ${FOTOS_MAXIMAS_POR_REGISTRO} fotos por registro.`).optional(),
});

/** Se o servidor tem onde guardar fotos (o aplicativo só mostra o botão da foto com `disponivel`). */
export const FotosDosRegistrosSchema = z.object({ disponivel: z.boolean() });
export type FotosDosRegistros = z.infer<typeof FotosDosRegistrosSchema>;
export type NovoRegistro = z.infer<typeof NovoRegistroSchema>;
