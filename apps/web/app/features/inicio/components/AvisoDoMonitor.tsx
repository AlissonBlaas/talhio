import { avisoDoMonitor } from "@talhio/shared";
import { useState } from "react";

import { Icone } from "~/shared/components/Icone";
import { useSouAdmin } from "~/shared/lib/sessao";

const CHAVE = "talhio:aviso-do-monitor-25.4";

/** O navegador pode recusar o armazenamento (janela anônima, dados bloqueados): aí o aviso só some até recarregar. */
function jaFechou(): boolean {
  try {
    return localStorage.getItem(CHAVE) === "1";
  } catch {
    return false;
  }
}

/**
 * Aviso da John Deere sobre a versão do monitor para receber planos à distância. Só para o administrador, que é quem
 * envia planos (pelo aplicativo). "Entendi" esconde neste navegador.
 */
export function AvisoDoMonitor() {
  const admin = useSouAdmin();
  const [fechado, setFechado] = useState(jaFechou);
  if (!admin || fechado) return null;
  const fechar = () => {
    setFechado(true);
    try {
      localStorage.setItem(CHAVE, "1");
    } catch {
      // sem armazenamento: vale só para esta abertura
    }
  };
  return (
    <div className="aviso aviso--atencao aviso-do-monitor" role="status">
      <Icone nome="atencao" />
      <span>
        <strong>Envio de plano ao trator.</strong> {avisoDoMonitor()}
      </span>
      <button type="button" className="aviso-do-monitor__fechar" onClick={fechar}>
        Entendi
      </button>
    </div>
  );
}
