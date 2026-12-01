import { useEffect, useState, type FormEvent } from "react";

import { useSouAdmin } from "~/shared/lib/sessao";

import { useAjustes } from "../hooks/useAjustes";

/** O preço do litro de diesel. Com ele o relatório mostra o custo em reais; sem ele, só os litros. */
export function PrecoDoDiesel() {
  const admin = useSouAdmin();
  const { ajustes, mudar, mudando, erroAoMudar } = useAjustes();
  const [texto, setTexto] = useState("");
  useEffect(() => {
    setTexto(ajustes?.precoDoDiesel?.toLocaleString("pt-BR", { minimumFractionDigits: 2 }) ?? "");
  }, [ajustes?.precoDoDiesel]);
  const valor = Number(texto.replace(",", "."));
  const valido = texto.trim() !== "" && valor >= 1 && valor <= 30;
  const salvar = (evento: FormEvent) => {
    evento.preventDefault();
    if (valido) mudar({ precoDoDiesel: valor });
  };
  if (!ajustes) return null;
  return (
    <div className="cartao">
      <h2>Preço do diesel</h2>
      <p className="apoio">{ajustes.precoDoDiesel === null ? "Sem preço, os relatórios mostram só os litros." : "Os relatórios usam este preço para mostrar o custo em reais."}</p>
      {admin ? (
        <form className="linha-de-campos" onSubmit={salvar}>
          <label className="campo">
            Reais por litro
            <input inputMode="decimal" value={texto} onChange={(e) => setTexto(e.target.value)} placeholder="Ex.: 6,20" />
          </label>
          <button type="submit" className="botao botao--principal" disabled={!valido || mudando}>
            {mudando ? "Salvando…" : "Salvar"}
          </button>
          {ajustes.precoDoDiesel !== null ? (
            <button type="button" className="botao botao--neutro" disabled={mudando} onClick={() => mudar({ precoDoDiesel: null })}>
              Tirar
            </button>
          ) : null}
        </form>
      ) : (
        <p>{ajustes.precoDoDiesel === null ? "—" : `R$ ${ajustes.precoDoDiesel.toLocaleString("pt-BR", { minimumFractionDigits: 2 })} por litro`}</p>
      )}
      {erroAoMudar ? <p className="erro">{erroAoMudar.message}</p> : null}
    </div>
  );
}
