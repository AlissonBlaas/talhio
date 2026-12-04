import { useEffect } from 'react';

import { pedirLocalizacaoAoAbrir } from '@/mapa-motor';
import { PortaDoOnboarding } from '@/features/onboarding';
import { AbasDoApp } from '@/shared/components/BarraDeAbas';

export default function AbasLayout() {
  // Já logado, ao abrir o app: a janela do sistema pergunta pela localização (iPhone e Android).
  useEffect(() => {
    pedirLocalizacaoAoAbrir();
  }, []);
  return (
    <>
      <PortaDoOnboarding />
      <AbasDoApp />
    </>
  );
}
