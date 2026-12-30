import type { AguaNoTempo } from "@talhio/shared";

type Props = { onde: { talhao: { id: string; nome: string }; tempo: AguaNoTempo }[]; aoEscolher: (ids: string[]) => void };

/** Os talhões em que a água mais apareceu nas imagens guardadas; clicar leva o mapa até ele. */
export function OndeAAguaAparece({ onde, aoEscolher }: Props) {
  if (onde.length === 0) return null;
  return (
    <details className="filtros-do-mapa" open>
      <summary>Onde a água mais apareceu</summary>
      <p className="nota">Em quantas imagens dos últimos meses o talhão tinha água à vista. Pode ser chuva ou irrigação.</p>
      <ul className="lista-de-maquinas lista-do-relevo">
        {onde.map(({ talhao, tempo }) => (
          <li key={talhao.id}>
            <button type="button" onClick={() => aoEscolher([talhao.id])}>
              <span>{talhao.nome}</span>
              <strong>
                {tempo.comAgua} de {tempo.vistas}
              </strong>
            </button>
          </li>
        ))}
      </ul>
    </details>
  );
}
