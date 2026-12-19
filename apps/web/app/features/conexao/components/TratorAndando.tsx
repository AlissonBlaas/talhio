import { Icone } from "~/shared/components/Icone";

/**
 * O tratorzinho fazendo a passada: atrás dele a linha cheia (feito), na frente a tracejada (falta), como no símbolo do
 * Talhio. Em cima, duas passadas já feitas. Só CSS (`.trator-andando` em `web.css`); com "reduzir movimento", fica
 * parado no meio da linha.
 */
export function TratorAndando() {
  return (
    <div className="trator-andando" role="img" aria-label="Trator fazendo uma passada">
      <span className="trator-andando__antiga" />
      <span className="trator-andando__antiga" />
      <span className="trator-andando__falta" />
      <span className="trator-andando__feito" />
      <span className="trator-andando__trator">
        <Icone nome="trator" tamanho={56} espessura={1.9} />
      </span>
    </div>
  );
}
