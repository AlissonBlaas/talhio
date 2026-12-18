import type { AreaFeitaNoTalhao } from "@talhio/shared";

import { ha } from "../textos";

type Props = { medida?: AreaFeitaNoTalhao; medindo: boolean; daMedida: boolean; aoUsarMedida: () => void };

/** Diz de onde veio a área feita: medida pelo caminho das máquinas, corrigida à mão, ou sem medida no dia. */
export function AjudaDaArea({ medida, medindo, daMedida, aoUsarMedida }: Props) {
  if (medindo && !medida) return <p className="apoio">Procurando o que as máquinas fizeram nesse talhão nesse dia…</p>;
  if (!medida) return null;
  if (medida.areaHa === null) {
    return (
      <p className="apoio">
        Nenhuma máquina com sinal trabalhou neste talhão nesse dia. <strong>Veio a área do talhão inteiro: {ha(medida.areaDoTalhaoHa)}.</strong>
        {daMedida ? (
          " Corrija se foi só uma parte."
        ) : (
          <>
            {" "}
            <button type="button" className="elo" onClick={aoUsarMedida}>
              Usar a área do talhão
            </button>
          </>
        )}
      </p>
    );
  }
  const pct = Math.round((medida.areaHa / medida.areaDoTalhaoHa) * 100);
  const quem = medida.maquinas.length ? ` (${medida.maquinas.join(", ")})` : "";
  return (
    <p className="apoio">
      <strong>Medido pelo Talhio: {ha(medida.areaHa)}</strong> de {ha(medida.areaDoTalhaoHa)} ({pct}%), pelo caminho das máquinas{quem}.
      {daMedida ? (
        " Pode corrigir se precisar."
      ) : (
        <>
          {" "}
          <button type="button" className="elo" onClick={aoUsarMedida}>
            Usar a medida do Talhio
          </button>
        </>
      )}
    </p>
  );
}
