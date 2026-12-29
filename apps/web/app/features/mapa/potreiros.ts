import type { Talhao } from "@talhio/shared";

/** O que o relevo precisa de um talhão (a página do aplicativo recebe só isso). */
export type TalhaoDoRelevo = Pick<Talhao, "id" | "nome" | "areaHa" | "contorno" | "grupo">;
export type Potreiro = { nome: string; ids: string[]; areaHa: number; mediaM: number };

/**
 * Os talhões juntos por potreiro, do mais alto ao mais baixo, com a altitude média pesada pela área. O potreiro é o
 * grupo do talhão; sem grupo, o começo do nome ("POTREIRO 82 - Q3" é do "POTREIRO 82"); sem nenhum, o próprio talhão.
 */
export function potreirosPorAltitude(talhoes: TalhaoDoRelevo[], media: Map<string, number>): Potreiro[] {
  const soma = new Map<string, { ids: string[]; areaHa: number; peso: number }>();
  for (const t of talhoes) {
    const m = media.get(t.id);
    if (m === undefined) continue;
    const nome = t.grupo ?? (/^(.+?)\s+-\s+\S/.exec(t.nome)?.[1] ?? t.nome);
    const p = soma.get(nome) ?? { ids: [], areaHa: 0, peso: 0 };
    // Talhão sem área ainda conta um pouco, para não dividir por zero.
    const area = Math.max(t.areaHa, 0.01);
    soma.set(nome, { ids: [...p.ids, t.id], areaHa: p.areaHa + area, peso: p.peso + area * m });
  }
  return [...soma].map(([nome, p]) => ({ nome, ids: p.ids, areaHa: p.areaHa, mediaM: p.peso / p.areaHa })).sort((a, b) => b.mediaM - a.mediaM);
}
