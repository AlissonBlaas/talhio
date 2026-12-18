type Props = { passos: string[]; atual: number; aoEscolher: (n: number) => void };

/**
 * O andamento da apresentação no desenho da marca: passada cheia = feito, tracejada = falta, a de agora em destaque.
 * Cada passada é um botão para pular direto ao passo.
 */
export function Passadas({ passos, atual, aoEscolher }: Props) {
  return (
    <ol className="passadas" aria-label="Passos da apresentação">
      {passos.map((titulo, i) => {
        const n = i + 1;
        const estado = n < atual ? "feita" : n === atual ? "atual" : "falta";
        return (
          <li key={titulo}>
            <button type="button" className={`passada passada--${estado}`} aria-current={n === atual ? "step" : undefined} aria-label={`Passo ${n}: ${titulo}`} title={titulo} onClick={() => aoEscolher(n)}>
              <span className="passada__traco" />
            </button>
          </li>
        );
      })}
    </ol>
  );
}
