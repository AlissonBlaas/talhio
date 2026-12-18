/**
 * Onde a pessoa estava quando foi entrar na John Deere. O login sai do painel (vai ao site da John Deere e volta numa
 * página nova), então o caminho fica guardado na aba até a importação terminar e devolver a pessoa para lá.
 */
const CHAVE = "talhio:volta-da-deere";

export function guardarOrigem(caminho: string): void {
  try {
    sessionStorage.setItem(CHAVE, caminho);
  } catch {
    // Sem armazenamento (navegação privada restrita): a volta cai na Config.
  }
}

/** Só caminho do próprio painel ("/..."), nunca endereço de fora. Sem nada guardado, a Config. */
export function origem(): string {
  try {
    const c = sessionStorage.getItem(CHAVE);
    return c && c.startsWith("/") && !c.startsWith("//") ? c : "/config";
  } catch {
    return "/config";
  }
}
