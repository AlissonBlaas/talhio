import { useEffect, useState } from 'react';
import { Keyboard, Platform } from 'react-native';

/**
 * Quanto o teclado ocupa da tela (0 = fechado). O painel do mapa fica preso no pé da tela, por cima do mapa: com um
 * campo dentro dele (a largura do implemento), sobe essa altura para o teclado não cobrir o que se digita.
 */
export function useAlturaDoTeclado(): number {
  const [altura, setAltura] = useState(0);
  useEffect(() => {
    const ios = Platform.OS === 'ios';
    const abriu = Keyboard.addListener(ios ? 'keyboardWillShow' : 'keyboardDidShow', (e) => setAltura(e.endCoordinates.height));
    const fechou = Keyboard.addListener(ios ? 'keyboardWillHide' : 'keyboardDidHide', () => setAltura(0));
    return () => {
      abriu.remove();
      fechou.remove();
    };
  }, []);
  return altura;
}
