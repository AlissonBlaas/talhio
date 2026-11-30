import type { EscalaItem } from "@talhio/shared";
import { useMemo, useState } from "react";

import { ICONE_DO_TIPO, SeloDeStatus } from "~/features/maquinas";
import { useEnviarAoGrupo } from "~/features/whatsapp";
import { Cabecalho } from "~/shared/components/Cabecalho";
import { Dialogo } from "~/shared/components/Dialogo";
import { Carregando, ErroComTentarDeNovo, Vazio } from "~/shared/components/EstadoTela";
import { Icone } from "~/shared/components/Icone";
import { hoje, quantos, somarDias } from "~/shared/lib/formato";
import { useSouAdmin } from "~/shared/lib/sessao";

import { EditorDaEscala } from "../components/EditorDaEscala";
import { useEscala } from "../hooks/useEscala";
import { ROTULO_DO_STATUS, diaPorExtenso, itensComOperador, porMaquina, rotuloDoTurno, textoDaEscala, turnoLivre, type MaquinaNaEscala } from "../textos";

type Edicao = { linha: EscalaItem; nova: boolean } | null;

export function EscalaScreen() {
  const admin = useSouAdmin();
  const [dia, setDia] = useState(hoje);
  const e = useEscala(dia);
  const grupo = useEnviarAoGrupo();
  const [edicao, setEdicao] = useState<Edicao>(null);
  const [mostrarInativas, setMostrarInativas] = useState(false);
  const [previa, setPrevia] = useState(false);

  const maquinas = useMemo(() => (e.escala ? porMaquina(e.escala) : []), [e.escala]);
  const semNinguem = (m: MaquinaNaEscala) => m.status === "sem-sinal" && m.linhas.every((l) => !l.operador);
  const visiveis = mostrarInativas ? maquinas : maquinas.filter((m) => !semNinguem(m));
  const escondidas = maquinas.length - maquinas.filter((m) => !semNinguem(m)).length;
  const sugestoes = e.escala?.itens.filter((i) => !i.definida && i.operador).length ?? 0;
  const comOperador = e.escala ? itensComOperador(e.escala) : [];
  const operadores = useMemo(() => [...new Set((e.escala?.itens ?? []).flatMap((i) => (i.operador ? [i.operador] : [])))].sort((a, b) => a.localeCompare(b, "pt-BR")), [e.escala]);
  const enviada = comOperador.length > 0 && comOperador.every((i) => i.enviadaEm);
  const fecharEdicao = () => {
    setEdicao(null);
    e.limparErro();
  };
  const fecharPrevia = () => {
    setPrevia(false);
    grupo.limpar();
  };

  return (
    <section className="tela">
      <Cabecalho
        titulo="Escala"
        subtitulo={diaPorExtenso(dia)}
        direita={
          <>
            <button type="button" className="redondo" aria-label="Dia anterior" onClick={() => setDia((d) => somarDias(d, -1))}>
              <Icone nome="voltar" tamanho={20} espessura={2.2} />
            </button>
            {dia !== hoje() ? (
              <button type="button" className="botao botao--neutro" onClick={() => setDia(hoje())}>
                Ir para hoje
              </button>
            ) : null}
            <button type="button" className="redondo redondo--avancar" aria-label="Dia seguinte" onClick={() => setDia((d) => somarDias(d, 1))}>
              <Icone nome="voltar" tamanho={20} espessura={2.2} />
            </button>
          </>
        }
      />
      {e.carregando ? (
        <Carregando />
      ) : e.erro || !e.escala ? (
        <ErroComTentarDeNovo mensagem={e.erro?.message ?? "Não deu para ler a escala."} aoTentar={e.atualizar} />
      ) : maquinas.length === 0 ? (
        <Vazio>Nenhuma máquina para escalar ainda.</Vazio>
      ) : (
        <>
          <div className="filtros">
            {admin && sugestoes > 0 ? (
              <button type="button" className="botao botao--principal" disabled={e.salvando} onClick={() => e.confirmar()}>
                <Icone nome="confere" tamanho={18} /> Confirmar escala sugerida ({sugestoes})
              </button>
            ) : null}
            <button type="button" className="botao botao--neutro" disabled={comOperador.length === 0} onClick={() => setPrevia(true)}>
              <Icone nome="enviar" tamanho={18} /> {enviada ? "Enviada ao grupo · enviar de novo" : "Enviar ao grupo"}
            </button>
            <span className="filtros__conta">{quantos(comOperador.length, "linha com operador", "linhas com operador")}</span>
          </div>
          {e.erroAoSalvar && !edicao ? <p className="erro">{e.erroAoSalvar.message}</p> : null}
          <div className="grade-de-cartoes">
            {visiveis.map((maquina) => (
              <div key={maquina.maquinaId} className="cartao">
                <div className="cartao__topo">
                  <span className={`bolha bolha--${maquina.status}`}>
                    <Icone nome={ICONE_DO_TIPO[maquina.tipo]} />
                  </span>
                  <div className="cartao__titulo">
                    <strong>{maquina.maquinaNome}</strong>
                    {maquina.implemento ? <span className="apoio">{maquina.implemento}</span> : null}
                  </div>
                  <SeloDeStatus status={maquina.status} rotulo={ROTULO_DO_STATUS[maquina.status]} />
                </div>
                <ul className="turnos">
                  {maquina.linhas.map((linha) => (
                    <li key={linha.turno}>
                      <div>
                        <strong>{linha.operador ?? "Sem operador"}</strong>
                        <span className="apoio">{[rotuloDoTurno(linha.turno), linha.tarefa, linha.talhaoNome].filter(Boolean).join(" · ")}</span>
                      </div>
                      {linha.operador && !linha.definida ? <span className="selo selo--parada">A confirmar</span> : null}
                      {admin ? (
                        <button type="button" className="botao botao--neutro botao--pequeno" onClick={() => setEdicao({ linha, nova: false })}>
                          {linha.operador ? "Mudar" : "Escalar"}
                        </button>
                      ) : null}
                    </li>
                  ))}
                </ul>
                {admin && maquina.linhas.some((l) => l.definida && l.turno !== "dia-todo") && turnoLivre(maquina.linhas) ? (
                  <button type="button" className="elo" onClick={() => setEdicao({ linha: { ...maquina.linhas[0]!, operador: null, tarefa: null, talhaoId: null, talhaoNome: null, turno: turnoLivre(maquina.linhas)!, definida: false, enviadaEm: null }, nova: true })}>
                    Adicionar turno
                  </button>
                ) : null}
              </div>
            ))}
          </div>
          {escondidas > 0 ? (
            <button type="button" className="elo" onClick={() => setMostrarInativas((v) => !v)}>
              {mostrarInativas ? "Esconder as inativas sem operador" : `${quantos(escondidas, "máquina inativa", "máquinas inativas")} sem operador · Mostrar`}
            </button>
          ) : null}
        </>
      )}

      <Dialogo aberto={edicao !== null} titulo={edicao ? edicao.linha.maquinaNome : ""} aoFechar={fecharEdicao}>
        {edicao ? (
          <EditorDaEscala
            key={`${edicao.linha.maquinaId}-${edicao.linha.turno}-${edicao.nova}`}
            linha={edicao.linha}
            nova={edicao.nova}
            operadoresConhecidos={operadores}
            salvando={e.salvando}
            erro={e.erroAoSalvar?.message ?? null}
            aoCancelar={fecharEdicao}
            aoSalvar={(dados) => e.definir({ maquinaId: edicao.linha.maquinaId, dados, dia }, { onSuccess: fecharEdicao })}
            aoTirar={() => e.tirar({ maquinaId: edicao.linha.maquinaId, dia, ...(edicao.linha.definida ? { turno: edicao.linha.turno } : {}) }, { onSuccess: fecharEdicao })}
          />
        ) : null}
      </Dialogo>

      <Dialogo aberto={previa} titulo="Enviar a escala ao grupo" aoFechar={fecharPrevia}>
        {e.escala ? <pre className="mensagem">{textoDaEscala(e.escala)}</pre> : null}
        {grupo.enviadoPara ? <p className="aviso">Enviada ao grupo {grupo.enviadoPara}.</p> : null}
        {grupo.erro ? <p className="erro">{grupo.erro.message}</p> : null}
        {grupo.falta ? <p className="nota">{grupo.falta}.</p> : null}
        <div className="acoes">
          <button type="button" className="botao botao--neutro" onClick={fecharPrevia}>
            Fechar
          </button>
          {!grupo.enviadoPara ? (
            <button type="button" className="botao botao--principal" disabled={grupo.falta !== null || grupo.enviando || !e.escala} onClick={() => e.escala && grupo.enviarMensagem(textoDaEscala(e.escala), { onSuccess: () => e.marcarEnviada() })}>
              {grupo.enviando ? "Enviando…" : grupo.grupoNome ? `Enviar para ${grupo.grupoNome}` : "Enviar ao grupo"}
            </button>
          ) : null}
        </div>
      </Dialogo>
    </section>
  );
}
