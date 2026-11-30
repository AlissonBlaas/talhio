import type { Maquina } from "@talhio/shared";
import { useState, type FormEvent } from "react";

import { useSouAdmin } from "~/shared/lib/sessao";

import { useAjustarMaquina } from "../hooks/useMaquinas";

const horas = (h: number) => `${Math.round(h).toLocaleString("pt-BR")} h`;

/** Manutenção por horímetro: o Talhio avisa uma vez quando faltam 25 h ou menos. */
export function ManutencaoDaMaquina({ maquina }: { maquina: Maquina }) {
  const admin = useSouAdmin();
  const { definirManutencao, salvandoManutencao, erroDaManutencao } = useAjustarMaquina(maquina.id);
  const m = maquina.manutencao;
  const [intervalo, setIntervalo] = useState(m ? String(m.intervaloH) : "");
  const [feita, setFeita] = useState(m ? String(Math.round(m.feitaComH)) : maquina.horimetro !== null ? String(Math.round(maquina.horimetro)) : "");
  const intervaloH = Number(intervalo);
  const valido = intervaloH >= 10 && intervaloH <= 5000 && feita.trim() !== "" && Number(feita) >= 0;
  const salvar = (evento: FormEvent) => {
    evento.preventDefault();
    if (valido) definirManutencao({ intervaloH, feitaComH: Number(feita) });
  };
  return (
    <div className="cartao">
      <h2>Manutenção</h2>
      <p className="apoio">
        {m === null
          ? "Sem intervalo definido."
          : m.faltamH === null
            ? `A cada ${horas(m.intervaloH)}. Próxima com ${horas(m.proximaComH)} no horímetro.`
            : m.faltamH <= 0
              ? `Vencida: era com ${horas(m.proximaComH)} no horímetro.`
              : `Faltam ${horas(m.faltamH)} (próxima com ${horas(m.proximaComH)} no horímetro).`}
      </p>
      {admin ? (
        <form className="linha-de-campos" onSubmit={salvar}>
          <label className="campo">
            A cada quantas horas
            <input inputMode="numeric" value={intervalo} onChange={(e) => setIntervalo(e.target.value.replace(/\D/g, ""))} placeholder="Ex.: 250" />
          </label>
          <label className="campo">
            Horímetro da última
            <input inputMode="numeric" value={feita} onChange={(e) => setFeita(e.target.value.replace(/\D/g, ""))} />
          </label>
          <button type="submit" className="botao botao--principal" disabled={!valido || salvandoManutencao}>
            {salvandoManutencao ? "Salvando…" : "Salvar"}
          </button>
          {m ? (
            <button type="button" className="botao botao--neutro" disabled={salvandoManutencao} onClick={() => definirManutencao({ intervaloH: null })}>
              Desligar
            </button>
          ) : null}
        </form>
      ) : null}
      {erroDaManutencao ? <p className="erro">{erroDaManutencao.message}</p> : null}
    </div>
  );
}
