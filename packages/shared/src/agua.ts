import { z } from 'zod';

/**
 * A água nos talhões, vista na imagem de satélite (Sentinel-2) mais nova que dá para ver. É o que se via de cima NAQUELE
 * dia, seja chuva ou irrigação: embaixo de nuvem e de lavoura fechada o satélite não vê, e isso nunca vira "sem água".
 */

/** O que se vê em cada ponto. `FECHADO` = planta fechada, que esconde o chão; `FORA` = fora dos talhões. */
export const PONTO_DA_AGUA = { SECO: 0, MOLHADO: 1, AGUA: 2, ESCONDIDO: 3, FECHADO: 4, FORA: 5 } as const;

export const AguaDoTalhaoSchema = z.object({ /** Partes do que se viu do talhão, de 0 a 100. */ aguaPct: z.number(), molhadoPct: z.number(), fechadoPct: z.number() });
export type AguaDoTalhao = z.infer<typeof AguaDoTalhaoSchema>;

/**
 * O que mudou entre duas imagens, ponto a ponto. `SEM_COMPARAR` = numa das duas havia nuvem ou lavoura fechada: nunca conta
 * como água que saiu. Usa os números de `PONTO_DA_AGUA` para `SEM_COMPARAR` e `FORA`.
 */
export const PONTO_DA_COMPARACAO = { SEM_AGUA: 0, FICOU: 1, ENTROU: 2, SEM_COMPARAR: 3, SAIU: 4, FORA: 5 } as const;

/** Hectares com água à vista que apareceram, sumiram e continuaram; `comparadoHa` é o que se viu nas duas imagens. */
export const MudancaDaAguaSchema = z.object({ entrouHa: z.number(), saiuHa: z.number(), ficouHa: z.number(), comparadoHa: z.number() });
export type MudancaDaAgua = z.infer<typeof MudancaDaAguaSchema>;

/** Os dias que têm imagem boa, do mais novo ao mais velho. */
export const DatasDaAguaSchema = z.object({ datas: z.array(z.object({ dia: z.string(), /** Parte dos talhões que a nuvem não escondeu, de 0 a 100. */ vistoPct: z.number() })) });
export type DatasDaAgua = z.infer<typeof DatasDaAguaSchema>;

/** Que imagem ler. Sem `dia`, a mais nova de cada talhão; `antes` compara com um dia mais velho e pede `dia`. */
export type PedidoDaAgua = { dia?: string; antes?: string };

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
  /** Os pontos, linha por linha, em pares: o que se vê (`PONTO_DA_AGUA`; na comparação, `PONTO_DA_COMPARACAO`) e por quantos pontos seguidos. */
  trechos: z.array(z.number().int().min(0)),
});
export type RegiaoDaAgua = z.infer<typeof RegiaoDaAguaSchema>;

export const AguaSchema = z.object({
  /** Uma por área e por dia de imagem, da mais nova à mais velha. Vazio = nenhuma imagem dos últimos 45 dias (ou do dia pedido) mostra os talhões. */
  regioes: z.array(RegiaoDaAguaSchema),
  /** Só os talhões lidos; `agua` nula = a nuvem escondeu metade ou mais. */
  talhoes: z.array(
    z.object({
      talhaoId: z.string(),
      agua: AguaDoTalhaoSchema.nullable(),
      /** O dia da imagem deste talhão (AAAA-MM-DD); sem ele, nenhuma imagem o mostra ou o servidor é antigo. */
      dia: z.string().optional(),
      /** Só na comparação: o talhão na imagem mais velha, e o que mudou (nulo = menos de metade dele se vê nas duas). */
      antes: AguaDoTalhaoSchema.nullable().optional(),
      mudou: MudancaDaAguaSchema.nullable().optional(),
    }),
  ),
  /** Só quando se pediu para comparar dois dias. */
  comparacao: z.object({ antes: z.string(), depois: z.string(), total: MudancaDaAguaSchema }).optional(),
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

/** Menos de 1 ha é o tamanho do erro na beira do talhão: não vira número. */
const ha = (v: number) => (v < 1 ? 'menos de 1 ha' : `${Math.round(v)} ha`);

/** O saldo da comparação, para o lado do nome no mapa: "+12 ha", "-5 ha" ou "igual". Nulo (só o nome) = sem água nos dois dias ou sem como comparar, que a cor já diz. */
export function textoDaMudanca(m: MudancaDaAgua | null): string | null {
  if (!m) return null;
  const saldo = Math.round(m.entrouHa - m.saiuHa);
  return saldo === 0 ? (m.ficouHa + m.entrouHa + m.saiuHa >= 1 ? 'igual' : null) : `${saldo > 0 ? '+' : '-'}${Math.abs(saldo)} ha`;
}

export function mudancaPorExtenso(m: MudancaDaAgua | null): string {
  if (!m) return 'Não dá para comparar: nuvem ou lavoura fechada num dos dias';
  const partes = [m.entrouHa > 0 && `entrou em ${ha(m.entrouHa)}`, m.saiuHa > 0 && `saiu de ${ha(m.saiuHa)}`, m.ficouHa > 0 && `continuou em ${ha(m.ficouHa)}`].filter(Boolean).join(', ');
  return partes ? partes[0]!.toUpperCase() + partes.slice(1) : 'Sem água à vista nos dois dias';
}

const diaEMes = (dia: string) => dia.slice(5).split('-').reverse().join('/');

/** As linhas da ficha do talhão sobre a água lida; vazio = talhão que a imagem não leu. */
export function fichaDaAgua(agua: Agua | null, talhaoId: string): { rotulo: string; valor: string }[] {
  const lido = agua?.talhoes.find((t) => t.talhaoId === talhaoId);
  if (!agua || !lido) return [];
  if (!agua.comparacao) return [{ rotulo: lido.dia && lido.agua ? `Água em ${diaEMes(lido.dia)}` : 'Água à vista', valor: aguaPorExtenso(lido.agua) }];
  const { antes, depois } = agua.comparacao;
  return [
    { rotulo: `Água em ${diaEMes(antes)}`, valor: aguaPorExtenso(lido.antes ?? null) },
    { rotulo: `Água em ${diaEMes(depois)}`, valor: aguaPorExtenso(lido.agua) },
    { rotulo: 'O que mudou', valor: mudancaPorExtenso(lido.mudou ?? null) },
  ];
}

/**
 * As leituras da água guardadas, talhão por talhão. Cada uma: o dia e as partes com água à vista, solo molhado e planta
 * fechada, de 0 a 100. Dia de nuvem não entra.
 */
export const HistoricoDaAguaSchema = z.object({
  talhoes: z.array(z.object({ talhaoId: z.string(), /** Da mais nova à mais velha. */ leituras: z.array(z.tuple([z.string(), z.number(), z.number(), z.number()])) })),
});
export type HistoricoDaAgua = z.infer<typeof HistoricoDaAguaSchema>;

/** A partir desta parte do talhão a água à vista conta como "teve água": menos que isso é açude, canal ou beira. */
const TEVE_AGUA_PCT = 10;

export type AguaNoTempo = {
  leituras: { dia: string; agua: AguaDoTalhao }[];
  /** Imagens em que dava para ver o chão: com a lavoura fechada não se sabe se havia água. */
  vistas: number;
  comAgua: number;
  /** O último dia em que teve água à vista. */
  ultima: string | null;
};

/** O que o histórico diz de um talhão; nulo sem nenhuma leitura. */
export function aguaNoTempo(historico: HistoricoDaAgua | null, talhaoId: string): AguaNoTempo | null {
  const leituras = (historico?.talhoes.find((t) => t.talhaoId === talhaoId)?.leituras ?? []).map(([dia, aguaPct, molhadoPct, fechadoPct]) => ({ dia, agua: { aguaPct, molhadoPct, fechadoPct } }));
  if (leituras.length === 0) return null;
  const comAgua = leituras.filter((l) => l.agua.aguaPct >= TEVE_AGUA_PCT);
  return { leituras, vistas: leituras.filter((l) => !lavouraFechada(l.agua)).length, comAgua: comAgua.length, ultima: comAgua[0]?.dia ?? null };
}

/** "Em 3 de 9 imagens, a última em 27/12". */
export function aguaNoTempoPorExtenso({ vistas, comAgua, ultima }: AguaNoTempo): string {
  if (vistas === 0) return 'Lavoura fechada em todas as imagens';
  const total = `${vistas} ${vistas === 1 ? 'imagem' : 'imagens'}`;
  return comAgua === 0 ? `Nenhuma vez em ${total}` : `Em ${comAgua} de ${total}, a última em ${diaEMes(ultima!)}`;
}

/** Os talhões em que a água mais apareceu, do que teve mais vezes ao que teve menos. Quem teve uma vez só fica de fora. */
export function ondeAAguaMaisAparece<T extends { id: string }>(historico: HistoricoDaAgua | null, talhoes: T[]): { talhao: T; tempo: AguaNoTempo }[] {
  return talhoes
    .flatMap((talhao) => {
      const tempo = aguaNoTempo(historico, talhao.id);
      return tempo && tempo.comAgua > 1 ? [{ talhao, tempo }] : [];
    })
    .sort((a, b) => b.tempo.comAgua - a.tempo.comAgua || b.tempo.comAgua / b.tempo.vistas - a.tempo.comAgua / a.tempo.vistas);
}
