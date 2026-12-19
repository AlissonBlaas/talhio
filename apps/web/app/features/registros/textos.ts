import { NOME_DA_CATEGORIA, tipoDoRegistro, type CategoriaDoRegistro, type RegistroDeCampo } from "@talhio/shared";

export const CATEGORIAS: { valor: CategoriaDoRegistro; rotulo: string }[] = (["daninha", "praga", "doenca", "fitotoxidade", "outro"] as const).map((valor) => ({ valor, rotulo: NOME_DA_CATEGORIA[valor] }));

/** "03/12 às 14:32", no horário de Brasília (o da fazenda). */
export function quando(iso: string): string {
  const data = new Date(iso);
  const dia = data.toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit" });
  const hora = data.toLocaleTimeString("pt-BR", { timeZone: "America/Sao_Paulo", hour: "2-digit", minute: "2-digit" });
  return `${dia} às ${hora}`;
}

/** "Maurício · 03/12 às 14:32 · Talhão 7" (o mesmo texto do aplicativo). */
export const assinatura = (r: RegistroDeCampo) => `${r.autorNome} · ${quando(r.criadoEm)} · ${r.talhaoNome ?? "fora dos talhões"}`;

export const nomeDoRegistro = (r: RegistroDeCampo) => NOME_DA_CATEGORIA[tipoDoRegistro(r)];
