import { useMemo, useState } from "react";

import { useMaquinas } from "~/features/maquinas";
import { Dialogo } from "~/shared/components/Dialogo";
import { semAcento } from "~/shared/lib/formato";

/**
 * Relatório só de algumas máquinas: UMA linha ("Máquinas · Todas") que abre a lista, como no aplicativo (nada de
 * fileira de etiquetas). As ativas hoje vêm primeiro. Lista vazia = a fazenda inteira.
 */
export function SeletorDeMaquinas({ escolhidas, aoEscolher }: { escolhidas: string[]; aoEscolher: (ids: string[]) => void }) {
  const { maquinas } = useMaquinas();
  const [aberto, setAberto] = useState(false);
  const [marcadas, setMarcadas] = useState<ReadonlySet<string>>(new Set());
  const [busca, setBusca] = useState("");
  const ativa = (m: (typeof maquinas)[number]) => m.status === "trabalhando" || m.motorLigado || m.horasHoje > 0;
  const lista = useMemo(() => {
    const termo = semAcento(busca.trim());
    return maquinas.filter((m) => !termo || semAcento(m.nome).includes(termo)).sort((a, b) => Number(ativa(b)) - Number(ativa(a)));
  }, [maquinas, busca]);
  const rotulo = escolhidas.length === 0 ? "Todas" : escolhidas.length === 1 ? (maquinas.find((m) => m.id === escolhidas[0])?.nome ?? "1 máquina") : `${escolhidas.length} máquinas`;
  const abrir = () => {
    setMarcadas(new Set(escolhidas));
    setBusca("");
    setAberto(true);
  };
  const alternar = (id: string) =>
    setMarcadas((antes) => {
      const novo = new Set(antes);
      if (!novo.delete(id)) novo.add(id);
      return novo;
    });
  if (maquinas.length === 0) return null;
  return (
    <>
      <button type="button" className="botao botao--neutro" onClick={abrir}>
        Máquinas · {rotulo}
      </button>
      <Dialogo aberto={aberto} titulo="Relatório de quais máquinas?" aoFechar={() => setAberto(false)}>
        {maquinas.length >= 8 ? <input type="search" placeholder="Buscar máquina" value={busca} onChange={(e) => setBusca(e.target.value)} /> : null}
        <div className="acoes acoes--inicio">
          <button type="button" className="elo" onClick={() => setMarcadas(new Set(maquinas.filter(ativa).map((m) => m.id)))}>
            Marcar as ativas hoje
          </button>
          <button type="button" className="elo" onClick={() => setMarcadas(new Set())}>
            Todas (limpar)
          </button>
        </div>
        <div className="grupo-de-opcoes lista-rolavel">
          {lista.map((m) => (
            <label key={m.id} className="opcao">
              <input type="checkbox" checked={marcadas.has(m.id)} onChange={() => alternar(m.id)} />
              <span>
                {m.nome}
                {ativa(m) ? <small>Ativa hoje</small> : null}
              </span>
            </label>
          ))}
        </div>
        <div className="acoes">
          <button type="button" className="botao botao--neutro" onClick={() => setAberto(false)}>
            Cancelar
          </button>
          <button type="button" className="botao botao--principal" onClick={() => { aoEscolher([...marcadas]); setAberto(false); }}>
            Ver relatório{marcadas.size > 0 ? ` (${marcadas.size})` : " da fazenda"}
          </button>
        </div>
      </Dialogo>
    </>
  );
}
