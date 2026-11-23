import { useEffect, useState } from 'react';
import { Keyboard, Platform } from 'react-native';

/**
 * O teclado está na tela? No iPhone avisa ANTES de o teclado subir (`keyboardWillShow`), para o rodapé já
 * acompanhar a animação; no Android só existe o aviso de depois.
 */
export function useTecladoAberto(): boolean {
  const [aberto, setAberto] = useState(false);
  useEffect(() => {
    const ios = Platform.OS === 'ios';
    const abriu = Keyboard.addListener(ios ? 'keyboardWillShow' : 'keyboardDidShow', () => setAberto(true));
    const fechou = Keyboard.addListener(ios ? 'keyboardWillHide' : 'keyboardDidHide', () => setAberto(false));
    return () => {
      abriu.remove();
      fechou.remove();
    };
  }, []);
  return aberto;
}
