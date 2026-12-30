import { CREDITO_DA_AGUA, PONTO_DA_AGUA, PONTO_DA_COMPARACAO } from "@talhio/shared";

import { CORES_DA_AGUA, CORES_DA_COMPARACAO } from "~/mapa-motor";
import { decimal } from "~/shared/lib/formato";

import type { RelevoDaTela } from "../hooks/useRelevo";

const LINHAS = [
  [PONTO_DA_AGUA.AGUA, "Água à vista"],
  [PONTO_DA_AGUA.MOLHADO, "Solo molhado"],
  [PONTO_DA_AGUA.SECO, "Solo seco"],
  [PONTO_DA_AGUA.FECHADO, "Lavoura fechada"],
  [PONTO_DA_AGUA.ESCONDIDO, "Nuvem"],
] as const;
const LINHAS_DA_COMPARACAO = [
  [PONTO_DA_COMPARACAO.ENTROU, "Entrou água", "entrouHa"],
  [PONTO_DA_COMPARACAO.SAIU, "Saiu água", "saiuHa"],
  [PONTO_DA_COMPARACAO.FICOU, "Continuou com água", "ficouHa"],
  [PONTO_DA_COMPARACAO.SEM_AGUA, "Sem água nos dois", null],
  [PONTO_DA_COMPARACAO.SEM_COMPARAR, "Não dá para comparar", null],
] as const;
const dataCurta = (dia: string) => dia.split("-").reverse().join("/");
/** Sem o século: cabe inteira na caixa do celular. */
const dataDaLista = (dia: string) => dataCurta(dia.slice(2));
const Cor = ({ cor }: { cor: readonly number[] }) => <span style={{ background: `rgb(${cor.slice(0, 3).join(",")})` }} />;

/** O dia da imagem e, se a pessoa quiser, um dia mais antigo para comparar. */
function EscolhaDoDia({ agua }: { agua: RelevoDaTela["agua"] }) {
  return (
    <div className="dias-da-agua">
      <label>
        Imagem de
        <select value={agua.dia ?? ""} onChange={(e) => agua.escolherDia(e.target.value || null)}>
          <option value="">Mais nova</option>
          {agua.dias.map((d) => (
            <option key={d} value={d}>
              {dataDaLista(d)}
            </option>
          ))}
        </select>
      </label>
      <label>
        Comparar com
        <select value={agua.antes ?? ""} disabled={agua.maisAntigos.length === 0} onChange={(e) => agua.compararCom(e.target.value || null)}>
          <option value="">Nenhuma</option>
          {agua.maisAntigos.map((d) => (
            <option key={d} value={d}>
              {dataDaLista(d)}
            </option>
          ))}
        </select>
      </label>
    </div>
  );
}

/** O dia da imagem vem primeiro: a água é daquele dia, não de agora. */
export function LegendaDaAgua({ agua }: { agua: RelevoDaTela["agua"] }) {
  return (
    <>
      {agua.dias.length > 0 ? <EscolhaDoDia agua={agua} /> : null}
      <Conteudo agua={agua} />
    </>
  );
}

function Conteudo({ agua }: { agua: RelevoDaTela["agua"] }) {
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
  const { regioes, comparacao } = agua.dados;
  if (regioes.length === 0) return <p>{agua.dia ? "Nesse dia a nuvem escondeu os talhões. Escolha outro." : "Nenhuma imagem dos últimos 45 dias mostra os talhões sem nuvem."}</p>;
  const dias = [...new Set(regioes.map((r) => r.dia))];
  return (
    <>
      {/* Com um dia escolhido, ele já está escrito na escolha. */}
      {agua.dia ? null : (
        <p>
          <strong>
            {dias.length === 1 ? `Imagem de satélite de ${dataCurta(dias[0]!)}` : `Imagens de ${new Intl.ListFormat("pt-BR").format(dias.map((d) => dataCurta(d.slice(5))))}`}
          </strong>
          {dias.length > 1 ? <span className="nota"> Cada talhão na mais nova que o mostra; toque nele para ver o dia.</span> : null}
        </p>
      )}
      <ul className="legenda-da-agua">
        {comparacao
          ? LINHAS_DA_COMPARACAO.map(([ponto, nome, medida]) => (
              <li key={ponto}>
                <Cor cor={CORES_DA_COMPARACAO[ponto]!} />
                {nome}
                {medida ? <strong>{decimal(comparacao.total[medida], 0)} ha</strong> : null}
              </li>
            ))
          : LINHAS.map(([ponto, nome]) => (
              <li key={ponto}>
                <Cor cor={CORES_DA_AGUA[ponto]!} />
                {nome}
              </li>
            ))}
      </ul>
      <details className="legenda-do-relevo__sobre">
        <summary>Não é muito preciso</summary>
        {comparacao ? (
          <p className="nota">Só entra na conta o que se vê nos dois dias: {decimal(comparacao.total.comparadoHa, 0)} ha. Onde havia nuvem ou a lavoura fechou, não dá para saber se a água saiu. Pode ser chuva ou irrigação.</p>
        ) : (
          <p className="nota">É o que se via de cima naquele dia, seja chuva ou irrigação, e pode ter mudado depois. A lavoura fechada esconde a água embaixo dela. No nome do talhão vai a parte com água à vista.</p>
        )}
        <p className="nota">{CREDITO_DA_AGUA}.</p>
      </details>
    </>
  );
}
