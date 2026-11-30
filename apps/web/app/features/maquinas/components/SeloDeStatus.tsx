import type { StatusMaquina } from "@talhio/shared";

import { ROTULO_DO_STATUS } from "../textos";

/** Pílula com o estado da máquina, nas cores do aplicativo (verde trabalhando, milho parada, cinza sem sinal). */
export function SeloDeStatus({ status, rotulo }: { status: StatusMaquina; rotulo?: string }) {
  return <span className={`selo selo--${status}`}>{rotulo ?? ROTULO_DO_STATUS[status]}</span>;
}
