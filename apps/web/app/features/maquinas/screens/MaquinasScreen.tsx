import type { Maquina } from "@talhio/shared";
import { Link } from "react-router";

import { Cabecalho } from "~/shared/components/Cabecalho";
import { Carregando, ErroComTentarDeNovo, Vazio } from "~/shared/components/EstadoTela";
import { Icone } from "~/shared/components/Icone";
import { hectares, quantos } from "~/shared/lib/formato";
import { horasMinutos } from "~/shared/lib/tempo";

import { SeloDeStatus } from "../components/SeloDeStatus";
import { useMaquinas } from "../hooks/useMaquinas";
import { ICONE_DO_TIPO, ORDEM_DO_STATUS, agora } from "../textos";

export function MaquinasScreen() {
  const { maquinas, carregando, erro, atualizar } = useMaquinas();
  const trabalhando = maquinas.filter((m) => m.status === "trabalhando").length;
  const ordenadas = [...maquinas].sort((a, b) => ORDEM_DO_STATUS.indexOf(a.status) - ORDEM_DO_STATUS.indexOf(b.status));
  return (
    <section className="tela">
      <Cabecalho titulo="Máquinas" subtitulo={carregando ? null : `${quantos(maquinas.length, "máquina", "máquinas")} · ${trabalhando} trabalhando agora`} />
      {carregando ? (
        <Carregando />
      ) : erro ? (
        <ErroComTentarDeNovo mensagem={erro.message} aoTentar={atualizar} />
      ) : maquinas.length === 0 ? (
        <Vazio>Nenhuma máquina ainda. Elas aparecem aqui quando a John Deere da fazenda está conectada (isso é feito pelo aplicativo).</Vazio>
      ) : (
        <div className="grade-de-cartoes">
          {ordenadas.map((maquina) => (
            <CartaoDaMaquina key={maquina.id} maquina={maquina} />
          ))}
        </div>
      )}
    </section>
  );
}

function CartaoDaMaquina({ maquina }: { maquina: Maquina }) {
  return (
    <Link to={`/maquinas/${encodeURIComponent(maquina.id)}`} className="cartao cartao--elo">
      <div className="cartao__topo">
        <span className={`bolha bolha--${maquina.status}`}>
          <Icone nome={ICONE_DO_TIPO[maquina.tipo]} />
        </span>
        <div className="cartao__titulo">
          <strong>{maquina.nome}</strong>
          <span className="apoio">{maquina.operador ?? "Sem operador na escala"}</span>
        </div>
        <SeloDeStatus status={maquina.status} />
      </div>
      <p>{agora(maquina)}</p>
      <dl className="trio">
        <div>
          <dt>Hoje</dt>
          <dd>{horasMinutos(maquina.horasHoje)}</dd>
        </div>
        <div>
          <dt>Área</dt>
          <dd>{hectares(maquina.areaHojeHa)}</dd>
        </div>
        <div>
          <dt>Tanque</dt>
          <dd>{maquina.combustivelPct === null ? "—" : `${Math.round(maquina.combustivelPct)}%`}</dd>
        </div>
      </dl>
    </Link>
  );
}
