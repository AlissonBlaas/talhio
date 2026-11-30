import type { DefinirEscala, EscalaItem, Turno } from "@talhio/shared";
import { useState, type FormEvent } from "react";

import { useTalhoes } from "~/features/talhoes";

import { TAREFAS, TURNOS } from "../textos";

type Props = {
  /** A linha que está sendo mudada; `nova` = turno a acrescentar na máquina. */
  linha: EscalaItem;
  nova: boolean;
  operadoresConhecidos: string[];
  salvando: boolean;
  erro: string | null;
  aoSalvar: (dados: DefinirEscala) => void;
  aoTirar: () => void;
  aoCancelar: () => void;
};

/** Formulário de uma linha da escala: quem opera, o que faz, onde e em que turno. */
export function EditorDaEscala({ linha, nova, operadoresConhecidos, salvando, erro, aoSalvar, aoTirar, aoCancelar }: Props) {
  const { talhoes } = useTalhoes();
  const [operador, setOperador] = useState(linha.operador ?? "");
  const [tarefa, setTarefa] = useState(linha.tarefa ?? "");
  const [talhaoId, setTalhaoId] = useState(linha.talhaoId ?? "");
  const [turno, setTurno] = useState<Turno>(linha.turno);
  const enviar = (evento: FormEvent) => {
    evento.preventDefault();
    aoSalvar({ operador: operador.trim(), tarefa: tarefa.trim() || null, talhaoId: talhaoId || null, turno, ...(linha.definida && !nova && linha.turno !== turno ? { substitui: linha.turno } : {}) });
  };
  return (
    <form className="pilha" onSubmit={enviar}>
      <label className="campo">
        Quem vai operar
        <input list="operadores-conhecidos" required maxLength={40} value={operador} onChange={(e) => setOperador(e.target.value)} autoFocus />
        <datalist id="operadores-conhecidos">
          {operadoresConhecidos.map((nome) => (
            <option key={nome} value={nome} />
          ))}
        </datalist>
      </label>
      <label className="campo">
        O que vai fazer
        <input list="tarefas-comuns" maxLength={40} value={tarefa} onChange={(e) => setTarefa(e.target.value)} placeholder="Ex.: Plantio" />
        <datalist id="tarefas-comuns">
          {TAREFAS.map((t) => (
            <option key={t} value={t} />
          ))}
        </datalist>
      </label>
      <div className="linha-de-campos">
        <label className="campo">
          Talhão
          <select value={talhaoId} onChange={(e) => setTalhaoId(e.target.value)}>
            <option value="">Sem talhão definido</option>
            {talhoes.map((t) => (
              <option key={t.id} value={t.id}>
                {t.nome}
              </option>
            ))}
          </select>
        </label>
        <label className="campo">
          Turno
          <select value={turno} onChange={(e) => setTurno(e.target.value as Turno)}>
            {TURNOS.map((t) => (
              <option key={t.valor} value={t.valor}>
                {t.rotulo}
              </option>
            ))}
          </select>
        </label>
      </div>
      {turno === "dia-todo" && linha.turno !== "dia-todo" ? <p className="nota">"Dia todo" substitui os turnos separados desta máquina.</p> : null}
      {erro ? <p className="erro">{erro}</p> : null}
      <div className="acoes">
        {!nova && linha.operador ? (
          <button type="button" className="botao botao--perigo" disabled={salvando} onClick={aoTirar}>
            {linha.definida ? "Tirar da escala" : "Deixar sem operador"}
          </button>
        ) : null}
        <span className="selecao__espaco" />
        <button type="button" className="botao botao--neutro" onClick={aoCancelar}>
          Cancelar
        </button>
        <button type="submit" className="botao botao--principal" disabled={salvando || operador.trim() === ""}>
          {salvando ? "Salvando…" : "Salvar"}
        </button>
      </div>
    </form>
  );
}
