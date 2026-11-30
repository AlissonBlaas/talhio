import type { TalhaoArquivado } from "@talhio/shared";
import { useState } from "react";

import { Cabecalho } from "~/shared/components/Cabecalho";
import { Dialogo } from "~/shared/components/Dialogo";
import { Carregando, ErroComTentarDeNovo, Vazio } from "~/shared/components/EstadoTela";
import { hectares, quantos } from "~/shared/lib/formato";
import { useSouAdmin } from "~/shared/lib/sessao";

import { useTalhoesArquivados } from "../hooks/useTalhoesArquivados";

const ORIGEM: Record<TalhaoArquivado["origem"], string> = { app: "Desenhado no Talhio", arquivo: "Importado de arquivo", deere: "Veio da John Deere" };

export function TalhoesArquivadosScreen() {
  const admin = useSouAdmin();
  const a = useTalhoesArquivados();
  const [apagando, setApagando] = useState<TalhaoArquivado | null>(null);
  return (
    <section className="tela tela--estreita">
      <Cabecalho titulo="Talhões arquivados" subtitulo={a.carregando ? null : quantos(a.arquivados.length, "talhão fora do mapa", "talhões fora do mapa")} voltar="/config" />
      {a.carregando ? (
        <Carregando />
      ) : a.erro ? (
        <ErroComTentarDeNovo mensagem={a.erro.message} aoTentar={a.atualizar} />
      ) : a.arquivados.length === 0 ? (
        <Vazio>Nenhum talhão arquivado. Arquivar tira o talhão do mapa e das listas sem apagar nada.</Vazio>
      ) : (
        <div className="cartao">
          <ul className="lista-de-pessoas">
            {a.arquivados.map((talhao) => (
              <li key={talhao.id}>
                <div>
                  <strong>{talhao.nome}</strong>
                  <span className="apoio">
                    {hectares(talhao.areaHa)} · {ORIGEM[talhao.origem]}
                    {talhao.naDeere ? " · também na John Deere" : ""}
                  </span>
                </div>
                {admin ? (
                  <div className="acoes">
                    <button type="button" className="botao botao--neutro" disabled={a.ocupadoCom !== null} onClick={() => a.restaurar(talhao.id)}>
                      {a.ocupadoCom === talhao.id ? "Aguarde…" : "Restaurar"}
                    </button>
                    <button type="button" className="botao botao--perigo" disabled={a.ocupadoCom !== null} onClick={() => setApagando(talhao)}>
                      Apagar de vez
                    </button>
                  </div>
                ) : null}
              </li>
            ))}
          </ul>
        </div>
      )}
      {a.resultado?.naDeere === "recusado" ? <p className="aviso aviso--atencao">Restaurado no Talhio, mas a John Deere não aceitou desarquivar lá.</p> : null}
      {a.erroDaAcao && !apagando ? <p className="erro">{a.erroDaAcao.message}</p> : null}
      <Dialogo aberto={apagando !== null} titulo={apagando ? `Apagar ${apagando.nome} de vez?` : ""} aoFechar={() => setApagando(null)}>
        <p>
          {apagando?.naDeere ? "Ele sai do Talhio e também da conta John Deere da fazenda." : "Ele sai do Talhio."} As linhas AB dele são apagadas junto. Não tem volta.
        </p>
        {a.erroDaAcao ? <p className="erro">{a.erroDaAcao.message}</p> : null}
        <div className="acoes">
          <button type="button" className="botao botao--neutro" onClick={() => setApagando(null)}>
            Cancelar
          </button>
          <button type="button" className="botao botao--perigo-cheio" disabled={a.ocupadoCom !== null} onClick={() => apagando && a.apagar(apagando.id, { onSuccess: () => setApagando(null) })}>
            Apagar de vez
          </button>
        </div>
      </Dialogo>
    </section>
  );
}
