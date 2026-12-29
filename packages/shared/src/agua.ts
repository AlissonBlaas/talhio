import { z } from 'zod';

/**
 * A água nos talhões, vista na imagem de satélite (Sentinel-2) mais nova que dá para ver. É o que se via de cima NAQUELE
 * dia, seja chuva ou irrigação: embaixo de nuvem e de lavoura fechada o satélite não vê, e isso nunca vira "sem água".
 */

/** O que se vê em cada ponto. `FECHADO` = planta fechada, que esconde o chão; `FORA` = fora dos talhões. */
export const PONTO_DA_AGUA = { SECO: 0, MOLHADO: 1, AGUA: 2, ESCONDIDO: 3, FECHADO: 4, FORA: 5 } as const;

export const AguaDoTalhaoSchema = z.object({ /** Partes do que se viu do talhão, de 0 a 100. */ aguaPct: z.number(), molhadoPct: z.number(), fechadoPct: z.number() });
export type AguaDoTalhao = z.infer<typeof AguaDoTalhaoSchema>;

export const RegiaoDaAguaSchema = z.object({
  /** O dia da imagem (AAAA-MM-DD). */
  dia: z.string(),
  /** Parte da área dos talhões que a nuvem não escondeu, de 0 a 100. */
  vistoPct: z.number(),
  /** O canto noroeste da grade e o tamanho de cada ponto, em graus. As linhas descem para o sul. */
  oeste: z.number(),
  norte: z.number(),
  passoLng: z.number().positive(),
  passoLat: z.number().positive(),
  colunas: z.number().int().min(1).max(4000),
  linhas: z.number().int().min(1).max(4000),
  /** Os pontos, linha por linha, em pares: o que se vê e por quantos pontos seguidos. */
  trechos: z.array(z.number().int().min(0)),
});
export type RegiaoDaAgua = z.infer<typeof RegiaoDaAguaSchema>;

export const AguaSchema = z.object({
  /** Vazio = nenhuma imagem dos últimos 45 dias mostra os talhões. */
  regioes: z.array(RegiaoDaAguaSchema),
  /** Só os talhões lidos; `agua` nula = a nuvem escondeu metade ou mais. */
  talhoes: z.array(z.object({ talhaoId: z.string(), agua: AguaDoTalhaoSchema.nullable() })),
});
export type Agua = z.infer<typeof AguaSchema>;

export const CREDITO_DA_AGUA = 'Água: contém dados Copernicus Sentinel-2 modificados, processados pela ESA e pelo Talhio';

export function fecharPontosDaAgua(pontos: Uint8Array): number[] {
  const trechos: number[] = [];
  for (let i = 0; i < pontos.length; ) {
    let fim = i + 1;
    while (fim < pontos.length && pontos[fim] === pontos[i]) fim++;
    trechos.push(pontos[i]!, fim - i);
    i = fim;
  }
  return trechos;
}

export function abrirPontosDaAgua({ colunas, linhas, trechos }: Pick<RegiaoDaAgua, 'colunas' | 'linhas' | 'trechos'>): Uint8Array {
  const pontos = new Uint8Array(colunas * linhas).fill(PONTO_DA_AGUA.FORA);
  for (let k = 0, i = 0; k + 1 < trechos.length; k += 2) pontos.fill(trechos[k]!, i, (i += trechos[k + 1]!));
  return pontos;
}

/** Quase tudo debaixo de planta fechada e nenhuma água à vista: "0%" diria que está seco, e não dá para saber. */
export const lavouraFechada = (a: AguaDoTalhao) => a.fechadoPct > 75 && a.aguaPct < 1;

/** A parte com água à vista, para escrever: "12%", "<1%", "fechada" ou "nuvem". */
export const textoDaAgua = (a: AguaDoTalhao | null) => (!a ? 'nuvem' : lavouraFechada(a) ? 'fechada' : a.aguaPct > 0 && a.aguaPct < 1 ? '<1%' : `${Math.round(a.aguaPct)}%`);

/** O mesmo, por extenso, para a ficha do talhão. */
export const aguaPorExtenso = (a: AguaDoTalhao | null) => (!a ? 'Escondida por nuvem' : lavouraFechada(a) ? 'Lavoura fechada, não dá para ver' : `${textoDaAgua(a)} do talhão`);
