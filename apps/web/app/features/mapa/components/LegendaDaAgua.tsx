import { CREDITO_DA_AGUA, PONTO_DA_AGUA } from "@talhio/shared";

import { CORES_DA_AGUA } from "~/mapa-motor";

import type { RelevoDaTela } from "../hooks/useRelevo";

const LINHAS = [
  [PONTO_DA_AGUA.AGUA, "Água à vista"],
  [PONTO_DA_AGUA.MOLHADO, "Solo molhado"],
  [PONTO_DA_AGUA.SECO, "Solo seco"],
  [PONTO_DA_AGUA.FECHADO, "Lavoura fechada"],
  [PONTO_DA_AGUA.ESCONDIDO, "Nuvem"],
] as const;
const dataCurta = (dia: string) => dia.split("-").reverse().join("/");

/** O dia da imagem vem primeiro: a água é daquele dia, não de agora. */
export function LegendaDaAgua({ agua }: { agua: RelevoDaTela["agua"] }) {
  if (agua.erro)
    return (
      <p>
        {agua.erro}{" "}
        <button type="button" className="elo" onClick={agua.tentarDeNovo}>
          Tentar de novo
        </button>
      </p>
    );
  if (!agua.dados) return <p>Lendo a imagem de satélite, leva uns segundos…</p>;
  if (agua.dados.regioes.length === 0) return <p>Nenhuma imagem dos últimos 45 dias mostra os talhões sem nuvem.</p>;
  const dias = [...new Set(agua.dados.regioes.map((r) => dataCurta(r.dia)))];
  return (
    <>
      <p>
        <strong>
          Imagem de satélite de {dias.join(" e ")}
        </strong>
      </p>
      <ul className="legenda-da-agua">
        {LINHAS.map(([ponto, nome]) => (
          <li key={ponto}>
            <span style={{ background: `rgb(${CORES_DA_AGUA[ponto]!.slice(0, 3).join(",")})` }} />
            {nome}
          </li>
        ))}
      </ul>
      <details className="legenda-do-relevo__sobre">
        <summary>Não é muito preciso</summary>
        <p className="nota">É o que se via de cima naquele dia, seja chuva ou irrigação, e pode ter mudado depois. A lavoura fechada esconde a água embaixo dela. No nome do talhão vai a parte com água à vista.</p>
        <p className="nota">{CREDITO_DA_AGUA}.</p>
      </details>
    </>
  );
}
