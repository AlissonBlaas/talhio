import type { Maquina } from "@talhio/shared";
import { useState, type FormEvent } from "react";

import { useSouAdmin } from "~/shared/lib/sessao";

import { useAjustarMaquina } from "../hooks/useMaquinas";

const paraNumero = (texto: string) => Number(texto.replace(",", "."));

/** A largura do implemento é o que transforma o caminho da máquina em hectares. Sem ela, o Talhio usa a das linhas do talhão. */
export function LarguraDoImplemento({ maquina }: { maquina: Maquina }) {
  const admin = useSouAdmin();
  const { definirLargura, salvandoLargura, erroDaLargura } = useAjustarMaquina(maquina.id);
  const [texto, setTexto] = useState(maquina.larguraImplementoM?.toLocaleString("pt-BR") ?? "");
  const valor = paraNumero(texto);
  const valido = texto.trim() !== "" && valor >= 0.5 && valor <= 60;
  const salvar = (evento: FormEvent) => {
    evento.preventDefault();
    if (valido) definirLargura(valor);
  };
  return (
    <div className="cartao">
      <h2>Largura do implemento</h2>
      <p className="apoio">{maquina.larguraImplementoM === null ? "Não informada: os hectares desta máquina usam a largura das linhas do talhão." : `${maquina.larguraImplementoM.toLocaleString("pt-BR")} m. É com ela que o Talhio calcula os hectares desta máquina.`}</p>
      {admin ? (
        <form className="linha-de-campos" onSubmit={salvar}>
          <label className="campo">
            Largura em metros
            <input inputMode="decimal" value={texto} onChange={(e) => setTexto(e.target.value)} placeholder="Ex.: 12" />
          </label>
          <button type="submit" className="botao botao--principal" disabled={!valido || salvandoLargura}>
            {salvandoLargura ? "Salvando…" : "Salvar"}
          </button>
          {maquina.larguraImplementoM !== null ? (
            <button type="button" className="botao botao--neutro" disabled={salvandoLargura} onClick={() => { setTexto(""); definirLargura(null); }}>
              Tirar
            </button>
          ) : null}
        </form>
      ) : null}
      {erroDaLargura ? <p className="erro">{erroDaLargura.message}</p> : null}
    </div>
  );
}
