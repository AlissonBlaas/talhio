import { z } from 'zod';

import { AguaSchema, DatasDaAguaSchema } from './agua';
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

/** O que está selecionado no mapa: um talhão ou uma máquina. */
export const SelecaoNoMapa3DSchema = z.object({ tipo: z.enum(['talhao', 'maquina']), id: z.string() }).nullable();
export type SelecaoNoMapa3D = z.infer<typeof SelecaoNoMapa3DSchema>;

/** O chão já coberto no talhão selecionado: os retângulos de cada operação (`rastro` = sem área medida, sai mais apagado). */
export const AreaFeitaNoMapa3DSchema = z.object({ operacao: z.string(), rastro: z.boolean().optional(), retangulos: z.array(PoligonoSchema.shape.coordinates) });

/** Do aplicativo para a página (`window.receberDoApp`). Vai só a parte que mudou: as posições não levam o terreno junto. */
export const DadosDoMapa3DSchema = z
  .object({
    talhoes: z.array(TalhaoNoMapa3DSchema),
    maquinas: z.array(MaquinaNoMapa3DSchema),
    relevo: RelevoSchema,
    /** Aplicativo que manda isto (mesmo nulo) mostra a ficha dele por cima da página; sem isto, a página mostra a dela. */
    selecao: SelecaoNoMapa3DSchema,
    areaFeita: z.array(AreaFeitaNoMapa3DSchema),
    /** Aplicativo que manda isto (mesmo nulo) sabe buscar a água quando a página pede; sem isto, o botão não aparece. */
    agua: AguaSchema.nullable(),
    /** Por que a água não veio, para a página dizer; nulo = sem erro. */
    erroDaAgua: z.string().nullable(),
    /** Aplicativo que manda isto (mesmo nulo, enquanto procura) sabe buscar a água de outro dia e comparar dois; sem isto, a página não deixa escolher. */
    datasDaAgua: DatasDaAguaSchema.shape.datas.nullable(),
  })
  .partial();
export type DadosDoMapa3D = z.infer<typeof DadosDoMapa3DSchema>;

/** Da página para o aplicativo: abriu e pode receber os dados; a imagem do relevo (JPEG em base64; PNG para o aplicativo que não manda `selecao`) para compartilhar; o que a pessoa tocou no mapa; ou a pessoa ligou a água (ou escolheu outro dia, ou outro para comparar) e a página precisa dela. Aplicativo antigo ignora aviso que não conhece. */
export const AvisoDoMapa3DSchema = z.discriminatedUnion('tipo', [z.object({ tipo: z.literal('pronto') }), z.object({ tipo: z.literal('imagem'), base64: z.string().min(1) }), z.object({ tipo: z.literal('toque'), selecao: SelecaoNoMapa3DSchema }), z.object({ tipo: z.literal('agua'), dia: z.string().optional(), antes: z.string().optional() })]);
export type AvisoDoMapa3D = z.infer<typeof AvisoDoMapa3DSchema>;
