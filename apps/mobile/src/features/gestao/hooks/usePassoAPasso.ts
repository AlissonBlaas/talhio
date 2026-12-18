import { useEffect, useState } from 'react';

import { jaViuOPassoAPasso, passoAPassoVistoNaMemoria } from '../passoAPasso';

/** Nulo enquanto descobre; depois diz se a pessoa já passou pelo passo a passo da gestão. */
export function useJaViuOPassoAPasso(): boolean | null {
  const [visto, setVisto] = useState<boolean | null>(passoAPassoVistoNaMemoria);
  useEffect(() => {
    if (visto !== null) return;
    let ativo = true;
    void jaViuOPassoAPasso().then((v) => {
      if (ativo) setVisto(v);
    });
    return () => {
      ativo = false;
    };
  }, [visto]);
  return visto;
}
