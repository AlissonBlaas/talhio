import { NOME_DO_MANEJO, type Manejo } from "@talhio/shared";

import { COR_DO_MANEJO, diaCurto, quantidade, reais } from "../textos";

const ORIGEM = { "john-deere": "Veio da John Deere", plano: "Feito · estimado pelo plano", manual: "Lançado à mão" } as const;

type Props = {
  manejo: Manejo;
  /** Plano começado: abrir o lançamento que confirma o que foi feito (só administrador). */
  aoConfirmar?: () => void;
  /** Lançado à mão: apagar (só administrador). */
  /** Lançado à mão ou confirmado: corrigir (só administrador). */
  aoCorrigir?: () => void;
  aoApagar?: () => void;
};

/**
 * Um manejo na linha do tempo do caderno. Feito = bolinha cheia e linha contínua; planejado e em andamento = linha
 * tracejada (a "passada" da marca: cheia é feito, tracejada é o que falta).
 */
export function ItemDoManejo({ manejo, aoConfirmar, aoCorrigir, aoApagar }: Props) {
  const cor = COR_DO_MANEJO[manejo.tipo];
  const planejado = manejo.situacao === "planejado";
  const andamento = manejo.situacao === "em-andamento";
  const pct = andamento && manejo.areaHa && manejo.areaFeitaHa !== null ? Math.min(100, Math.round((manejo.areaFeitaHa / manejo.areaHa) * 100)) : null;
  const periodo = manejo.diaFim && manejo.diaFim !== manejo.dia ? `${diaCurto(manejo.dia)} a ${diaCurto(manejo.diaFim)}` : diaCurto(manejo.dia);
  const custo = manejo.insumos.reduce((s, i) => s + (i.custo ?? 0), 0);
  const quem = [...manejo.maquinas, ...manejo.operadores, manejo.autor ? `por ${manejo.autor}` : null].filter(Boolean).join(" · ");
  const rodape = [
    manejo.areaHa !== null ? `${manejo.areaHa.toLocaleString("pt-BR")} ha` : null,
    manejo.dieselL ? `${manejo.dieselL.toLocaleString("pt-BR")} L de diesel` : null,
    custo ? (planejado ? `previsto ${reais(custo)}` : andamento ? `≈ ${reais(custo)} até agora` : reais(custo)) : null,
  ].filter(Boolean);
  const situacao = planejado ? "Ainda não começou" : andamento ? "Em andamento · estimado pelo plano" : manejo.origem === "manual" && manejo.planoId ? "Plano confirmado" : ORIGEM[manejo.origem];
  return (
    <li className={`manejo manejo--${manejo.situacao}`} style={{ ["--cor" as string]: cor }}>
      <span className="manejo__bolinha" aria-hidden />
      <article className="cartao manejo__cartao">
        <div className="manejo__cabeca">
          <strong>{NOME_DO_MANEJO[manejo.tipo]}</strong>
          <span className="apoio">{periodo}</span>
        </div>
        <p className="manejo__titulo">{manejo.titulo}</p>
        {manejo.insumos.length ? (
          <ul className="manejo__insumos">
            {manejo.insumos.map((i) => (
              <li key={`${i.nome}-${i.dose}`}>
                <span>{i.nome}</span>
                <span className="apoio">
                  {i.dose !== null && i.unidadeDose ? quantidade(i.dose, i.unidadeDose) : ""}
                  {i.total !== null && i.unidade ? ` · ${i.estimado ? "≈ " : ""}${quantidade(i.total, i.unidade)}` : ""}
                </span>
              </li>
            ))}
          </ul>
        ) : null}
        {pct !== null ? (
          <div className="manejo__andamento">
            <span className="barra" aria-hidden>
              <span style={{ width: `${pct}%` }} />
            </span>
            <p>
              {manejo.areaFeitaHa?.toLocaleString("pt-BR")} de {manejo.areaHa?.toLocaleString("pt-BR")} ha feitos ({pct}%), pelo caminho das máquinas.
            </p>
            <p className="apoio">≈ Consumo ESTIMADO: dose do plano × área já feita. Vira número certo quando alguém confirmar o que foi feito.</p>
          </div>
        ) : null}
        {manejo.produtividadeScHa !== null ? (
          <p className="manejo__destaque">
            {manejo.produtividadeScHa.toLocaleString("pt-BR")} sc/ha{manejo.umidadePct !== null ? ` · umidade ${manejo.umidadePct.toLocaleString("pt-BR")}%` : ""}
          </p>
        ) : null}
        {manejo.observacao ? <p className="manejo__observacao">{manejo.observacao}</p> : null}
        {rodape.length ? <p className="apoio">{rodape.join(" · ")}</p> : null}
        {quem ? <p className="apoio">{quem}</p> : null}
        <div className="manejo__pe">
          <span className={`selo${andamento ? " selo--parada" : ""}`}>{situacao}</span>
          {aoConfirmar ? (
            <button type="button" className="botao botao--neutro botao--pequeno" onClick={aoConfirmar}>
              Confirmar o que foi feito
            </button>
          ) : null}
          {aoCorrigir ? (
            <button type="button" className="botao botao--neutro botao--pequeno" onClick={aoCorrigir}>
              Corrigir
            </button>
          ) : null}
          {aoApagar ? (
            <button type="button" className="botao botao--perigo botao--pequeno" onClick={aoApagar}>
              Apagar
            </button>
          ) : null}
        </div>
      </article>
    </li>
  );
}
