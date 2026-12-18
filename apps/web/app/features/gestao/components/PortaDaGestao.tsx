import { useEffect } from "react";
import { useNavigate } from "react-router";

import { jaViuAApresentacao } from "../hooks/useApresentacao";

/** Na primeira vez que alguém abre a Gestão da safra neste navegador, leva para a apresentação passo a passo. */
export function PortaDaGestao() {
  const navegar = useNavigate();
  useEffect(() => {
    if (!jaViuAApresentacao()) navegar("/gestao/comecar", { replace: true });
  }, [navegar]);
  return null;
}
