import { z } from 'zod';

import { PoligonoSchema } from './geo';
import { StatusMaquinaSchema } from './maquinas';
import { RelevoSchema } from './relevo';

/**
 * O mapa 3D do aplicativo. A biblioteca de mapas do celular não desenha terreno, então a tela mostra uma página do
 * painel web (`CAMINHO_DO_MAPA_3D`), que NÃO faz login nem fala com a API: o aplicativo busca os dados e os entrega a ela.
 * A página é publicada antes do aplicativo e atende versões antigas dele: campo novo entra sempre como opcional.
 */
export const CAMINHO_DO_MAPA_3D = '/mapa-3d-do-aplicativo';

export const TalhaoNoMapa3DSchema = z.object({
  id: z.string(),
  nome: z.string(),
  /** O nome curto, o que vai escrito no mapa. */
  curto: z.string(),
  grupo: z.string().nullable().optional(),
  areaHa: z.number(),
  contorno: PoligonoSchema,
  /** A operação que mais recentemente cobriu o talhão e quanto dele (0 a 100). */
  feita: z.string().optional(),
  feito: z.number().optional(),
});
export type TalhaoNoMapa3D = z.infer<typeof TalhaoNoMapa3DSchema>;

export const MaquinaNoMapa3DSchema = z.object({ id: z.string(), nome: z.string(), status: StatusMaquinaSchema, desenho: z.string(), lng: z.number(), lat: z.number() });
export type MaquinaNoMapa3D = z.infer<typeof MaquinaNoMapa3DSchema>;

/** Do aplicativo para a página (`window.receberDoApp`). Vai só a parte que mudou: as posições não levam o terreno junto. */
export const DadosDoMapa3DSchema = z.object({ talhoes: z.array(TalhaoNoMapa3DSchema), maquinas: z.array(MaquinaNoMapa3DSchema), relevo: RelevoSchema }).partial();
export type DadosDoMapa3D = z.infer<typeof DadosDoMapa3DSchema>;

/** Da página para o aplicativo: abriu e pode receber os dados; ou a imagem do relevo (PNG em base64) para compartilhar. */
export const AvisoDoMapa3DSchema = z.discriminatedUnion('tipo', [z.object({ tipo: z.literal('pronto') }), z.object({ tipo: z.literal('imagem'), base64: z.string().min(1) })]);
export type AvisoDoMapa3D = z.infer<typeof AvisoDoMapa3DSchema>;
