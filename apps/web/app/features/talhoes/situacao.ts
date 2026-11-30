import type { Talhao } from "@talhio/shared";

/** De onde o talhão é e se já está na conta John Deere da fazenda. */
export function situacao(t: Talhao): { texto: string; soNoTalhio: boolean } {
  if (!t.doApp && !t.deArquivo) return { texto: "Veio da John Deere", soNoTalhio: false };
  return t.naDeere ? { texto: "Na John Deere", soNoTalhio: false } : { texto: "Só no Talhio", soNoTalhio: true };
}

/** Talhão do app ou de arquivo que o Talhio criou na conta John Deere: é o que dá para limpar de lá por aqui. */
export const criadoLaPeloTalhio = (t: Talhao) => (t.doApp === true || t.deArquivo === true) && t.naDeere === true;

/** Por grupo (os sem grupo no fim) e, dentro dele, pelo nome. */
export const porGrupoENome = (a: Talhao, b: Talhao) => {
  if ((a.grupo ?? "") !== (b.grupo ?? "")) return !a.grupo ? 1 : !b.grupo ? -1 : a.grupo.localeCompare(b.grupo, "pt-BR", { numeric: true });
  return a.nome.localeCompare(b.nome, "pt-BR", { numeric: true });
};
