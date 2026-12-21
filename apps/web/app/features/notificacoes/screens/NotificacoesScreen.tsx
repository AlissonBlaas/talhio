import type { Notificacao } from "@talhio/shared";
import { useEffect, useState } from "react";
import { Link } from "react-router";

import { Cabecalho } from "~/shared/components/Cabecalho";
import { Dialogo } from "~/shared/components/Dialogo";
import { Carregando, ErroComTentarDeNovo, Vazio } from "~/shared/components/EstadoTela";
import { Icone, type NomeIcone } from "~/shared/components/Icone";
import { diaEHora } from "~/shared/lib/tempo";

import { useNotificacoes } from "../hooks/useNotificacoes";

const ICONE: Record<Notificacao["tipo"], NomeIcone> = { "maquina-parada": "trator", "sem-sinal": "historico", "combustivel-baixo": "atencao", "falha-maquina": "atencao" };

export function NotificacoesScreen() {
  const { avisos, naoLidas, carregando, erro, atualizar, marcarLidas, limpar, limpando } = useNotificacoes();
  const [confirmando, setConfirmando] = useState(false);
  // Abrir a tela é ler: a contagem do menu zera.
  useEffect(() => {
    if (naoLidas > 0) marcarLidas();
  }, [naoLidas, marcarLidas]);
  return (
    <section className="tela tela--estreita">
      <Cabecalho
        titulo="Notificações"
        subtitulo="O que as máquinas avisaram"
        direita={
          avisos.length > 0 ? (
            <button type="button" className="botao botao--neutro" onClick={() => setConfirmando(true)}>
              Limpar
            </button>
          ) : null
        }
      />
      {carregando ? (
        <Carregando />
      ) : erro ? (
        <ErroComTentarDeNovo mensagem={erro.message} aoTentar={atualizar} />
      ) : avisos.length === 0 ? (
        <Vazio>Nenhum aviso. Quando uma máquina parar, perder o sinal, ficar com pouco combustível ou acusar falha, ou quando um insumo estiver acabando, aparece aqui.</Vazio>
      ) : (
        <ul className="lista-de-avisos">
          {avisos.map((aviso) => (
            <li key={aviso.id} className={`aviso-da-maquina aviso-da-maquina--${aviso.resolvidaEm ? "resolvido" : aviso.severidade}`}>
              <span className="bolha">
                <Icone nome={ICONE[aviso.tipo]} tamanho={20} />
              </span>
              <div>
                <strong>{aviso.titulo}</strong>
                <p>{aviso.texto}</p>
                <span className="nota">
                  {diaEHora(aviso.criadaEm)}
                  {aviso.resolvidaEm ? ` · resolvido ${diaEHora(aviso.resolvidaEm)}` : ""}
                  {aviso.maquinaId ? (
                    <>
                      {" · "}
                      <Link to={`/maquinas/${encodeURIComponent(aviso.maquinaId)}`}>Ver máquina</Link>
                    </>
                  ) : aviso.destino === "estoque" ? (
                    <>
                      {" · "}
                      <Link to="/gestao/estoque">Ver estoque</Link>
                    </>
                  ) : null}
                </span>
              </div>
            </li>
          ))}
        </ul>
      )}
      <Dialogo aberto={confirmando} titulo="Limpar as notificações?" aoFechar={() => setConfirmando(false)}>
        <p>A lista fica vazia só para você. As outras pessoas da fazenda continuam vendo, e avisos novos voltam a aparecer.</p>
        <div className="acoes">
          <button type="button" className="botao botao--neutro" onClick={() => setConfirmando(false)}>
            Cancelar
          </button>
          <button type="button" className="botao botao--principal" disabled={limpando} onClick={() => limpar(undefined, { onSuccess: () => setConfirmando(false) })}>
            Limpar
          </button>
        </div>
      </Dialogo>
    </section>
  );
}
