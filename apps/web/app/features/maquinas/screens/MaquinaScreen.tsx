import type { Maquina } from "@talhio/shared";
import { useParams } from "react-router";

import { Cabecalho } from "~/shared/components/Cabecalho";
import { Carregando, ErroComTentarDeNovo } from "~/shared/components/EstadoTela";
import { hectares, litros } from "~/shared/lib/formato";
import { diaEHora, horasMinutos } from "~/shared/lib/tempo";

import { LarguraDoImplemento } from "../components/LarguraDoImplemento";
import { ManutencaoDaMaquina } from "../components/ManutencaoDaMaquina";
import { SeloDeStatus } from "../components/SeloDeStatus";
import { useFalhasDaMaquina, useMaquina } from "../hooks/useMaquinas";
import { agora } from "../textos";

export function MaquinaScreen() {
  const { id = "" } = useParams();
  const { maquina, carregando, erro, atualizar } = useMaquina(id);
  return (
    <section className="tela">
      <Cabecalho titulo={maquina?.nome ?? "Máquina"} subtitulo={maquina ? [maquina.implemento, maquina.operador].filter(Boolean).join(" · ") || null : null} voltar="/maquinas" direita={maquina ? <SeloDeStatus status={maquina.status} /> : null} />
      {carregando ? <Carregando /> : erro || !maquina ? <ErroComTentarDeNovo mensagem={erro?.message ?? "Máquina não encontrada."} aoTentar={atualizar} /> : <Detalhe maquina={maquina} />}
    </section>
  );
}

function Detalhe({ maquina }: { maquina: Maquina }) {
  const uso = maquina.usoHoje;
  return (
    <div className="colunas">
      <div className="pilha">
        <div className="cartao">
          <h2>Agora</h2>
          <p>{agora(maquina)}</p>
          <dl className="dados">
            <dt>Operador</dt>
            <dd>{maquina.operador ?? "—"}</dd>
            <dt>Motor</dt>
            <dd>{maquina.motorLigado ? "Ligado" : "Desligado"}</dd>
            <dt>Tanque</dt>
            <dd>{maquina.combustivelPct === null ? "—" : `${Math.round(maquina.combustivelPct)}%${maquina.combustivelSuspeito ? " (leitura a conferir)" : ""}`}</dd>
            <dt>Último sinal</dt>
            <dd>{diaEHora(maquina.ultimoSinal)}</dd>
          </dl>
        </div>
        <div className="cartao">
          <h2>Hoje</h2>
          <dl className="trio">
            <div>
              <dt>Motor ligado</dt>
              <dd>{horasMinutos(maquina.horasHoje)}</dd>
            </div>
            <div>
              <dt>Área</dt>
              <dd>{hectares(maquina.areaHojeHa)}</dd>
            </div>
            <div>
              <dt>Diesel</dt>
              <dd>{litros(uso?.combustivelL ?? null)}</dd>
            </div>
          </dl>
          {uso ? (
            <dl className="dados">
              <dt>Trabalhando</dt>
              <dd>{horasMinutos(uso.trabalhandoH)}</dd>
              <dt>Parada com motor ligado</dt>
              <dd>{horasMinutos(uso.ociosoH)}</dd>
              <dt>Em transporte</dt>
              <dd>{horasMinutos(uso.transporteH)}</dd>
              {uso.semPosicaoH > 0 ? (
                <>
                  <dt>Ligado sem posição</dt>
                  <dd>{horasMinutos(uso.semPosicaoH)}</dd>
                </>
              ) : null}
              <dt>Área dentro dos talhões</dt>
              <dd>{hectares(uso.areaDentroHa)}</dd>
              <dt>Área fora dos talhões</dt>
              <dd>{hectares(uso.areaForaHa)}</dd>
            </dl>
          ) : (
            <p className="apoio">Sem o caminho de hoje ainda.</p>
          )}
          {uso && uso.semPosicaoH >= 1 ? <p className="nota">Mais de 1 h de motor ligado sem posição lida: vale conferir com o operador.</p> : null}
        </div>
        {uso && uso.porTalhao.length > 0 ? (
          <div className="cartao">
            <h2>Por talhão, hoje</h2>
            <div className="tabela-rolavel">
              <table className="tabela">
                <thead>
                  <tr>
                    <th>Talhão</th>
                    <th className="tabela__numero">Andando</th>
                    <th className="tabela__numero">Parada</th>
                  </tr>
                </thead>
                <tbody>
                  {uso.porTalhao.map((t) => (
                    <tr key={t.talhaoId ?? t.nome}>
                      <td className="tabela__nome">{t.nome}</td>
                      <td className="tabela__numero">{horasMinutos(t.andandoH)}</td>
                      <td className="tabela__numero">{horasMinutos(t.paradoH)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        ) : null}
      </div>
      <div className="pilha">
        <LarguraDoImplemento maquina={maquina} />
        <ManutencaoDaMaquina maquina={maquina} />
        <Falhas maquinaId={maquina.id} />
        <div className="cartao">
          <h2>Dados da máquina</h2>
          <dl className="dados">
            <dt>Modelo</dt>
            <dd>{maquina.modelo ?? "—"}</dd>
            <dt>Ano</dt>
            <dd>{maquina.ano ?? "—"}</dd>
            <dt>Número de série</dt>
            <dd>{maquina.numeroSerie ?? "—"}</dd>
            <dt>Horímetro</dt>
            <dd>{maquina.horimetro === null ? "—" : `${Math.round(maquina.horimetro).toLocaleString("pt-BR")} h`}</dd>
            <dt>Telemetria</dt>
            <dd>{maquina.telemetriaAtiva ? "Ativa" : "Sem telemetria"}</dd>
          </dl>
        </div>
      </div>
    </div>
  );
}

function Falhas({ maquinaId }: { maquinaId: string }) {
  const { falhas, dias } = useFalhasDaMaquina(maquinaId);
  if (falhas.length === 0) return null;
  return (
    <div className="cartao">
      <h2>Falhas nos últimos {dias} dias</h2>
      <ul className="destaques">
        {falhas.map((falha) => (
          <li key={falha.texto} className={`destaque ${falha.severidade === "alta" ? "destaque--atencao" : ""}`}>
            <strong>{falha.vezes}×</strong> {falha.texto} <span className="nota">· última em {diaEHora(falha.ultimaEm)}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
