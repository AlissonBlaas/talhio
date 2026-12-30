import { aguaNoTempoPorExtenso, textoDaAgua, type AguaNoTempo } from "@talhio/shared";

const dataCurta = (dia: string) => dia.split("-").reverse().join("/");

/** Na ficha do talhão: em quantas imagens teve água e, aberto, o que se viu em cada dia. */
export function HistoricoDaAgua({ tempo }: { tempo: AguaNoTempo }) {
  return (
    <details className="historico-da-agua">
      <summary>
        Água nas imagens: <strong>{aguaNoTempoPorExtenso(tempo)}</strong>
      </summary>
      <ul>
        {tempo.leituras.map(({ dia, agua }) => (
          <li key={dia}>
            <span>{dataCurta(dia)}</span>
            <strong>{textoDaAgua(agua)}</strong>
          </li>
        ))}
      </ul>
      <p className="nota">A parte do talhão com água à vista em cada imagem sem nuvem dos últimos meses. "Fechada" = a lavoura esconde a água.</p>
    </details>
  );
}
