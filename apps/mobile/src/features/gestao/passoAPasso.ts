import * as SecureStore from 'expo-secure-store';

/**
 * Se esta pessoa já viu o passo a passo da gestão da safra neste aparelho. Fica no cofre do aparelho (a mesma
 * biblioteca da sessão): é só uma marca, sem dado da fazenda. A memória do módulo evita ler o cofre de novo a cada
 * vez que a gestão abre.
 */
const CHAVE = 'talhio.gestao.passo-a-passo';
let visto: boolean | null = null;

export async function jaViuOPassoAPasso(): Promise<boolean> {
  if (visto !== null) return visto;
  const guardado = await SecureStore.getItemAsync(CHAVE).catch(() => null);
  visto = guardado === '1';
  return visto;
}

export function marcarPassoAPassoVisto(): void {
  visto = true;
  void SecureStore.setItemAsync(CHAVE, '1').catch(() => undefined);
}

/** Leitura síncrona da memória: nulo enquanto o cofre ainda não foi lido nesta abertura do app. */
export function passoAPassoVistoNaMemoria(): boolean | null {
  return visto;
}
