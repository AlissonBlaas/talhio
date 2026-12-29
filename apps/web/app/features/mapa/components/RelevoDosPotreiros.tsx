import type { Potreiro } from "@talhio/shared";

import { quantos } from "~/shared/lib/formato";

import { metros } from "../hooks/useRelevo";

type Props = { potreiros: Potreiro[]; aoEscolher: (ids: string[]) => void };

/** Os potreiros do mais alto ao mais baixo, pela altitude média; clicar leva o mapa até ele. */
export function RelevoDosPotreiros({ potreiros, aoEscolher }: Props) {
  if (potreiros.length === 0) return null;
  return (
    <details className="filtros-do-mapa" open>
      <summary>Do mais alto ao mais baixo</summary>
      <ul className="lista-de-maquinas lista-do-relevo">
        {potreiros.map((p) => (
          <li key={p.nome}>
            <button type="button" onClick={() => aoEscolher(p.ids)}>
              <span>
                {p.nome}
                {p.ids.length > 1 ? <small>{quantos(p.ids.length, "talhão", "talhões")}</small> : null}
              </span>
              <strong>{metros(p.mediaM)}</strong>
            </button>
          </li>
        ))}
      </ul>
    </details>
  );
}
