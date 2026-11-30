import { DIAS_MAXIMOS_DO_FECHAMENTO, type NumerosDoDiesel } from "@talhio/shared";
import { Fragment, useState } from "react";
import { useSearchParams } from "react-router";

import { Cabecalho } from "~/shared/components/Cabecalho";
import { Carregando, ErroComTentarDeNovo, Vazio } from "~/shared/components/EstadoTela";
import { Icone } from "~/shared/components/Icone";
import { decimal, diaPorExtenso, hectares, hoje, horas, litros, reais, somarDias } from "~/shared/lib/formato";
import { duracao } from "~/shared/lib/tempo";

import { useArquivosDoRelatorio, useFechamentoDeDiesel } from "../hooks/useRelatorio";

const DIA = /^\d{4}-\d{2}-\d{2}$/;

function Numeros({ n }: { n: NumerosDoDiesel }) {
  return (
    <>
      <td className="tabela__numero">{horas(n.horas)}</td>
      <td className="tabela__numero">{litros(n.litros)}</td>
      <td className="tabela__numero">{decimal(n.lPorHora)}</td>
      <td className="tabela__numero">{litros(n.litrosParada)}</td>
      <td className="tabela__numero">{duracao(n.paradoMin)}</td>
      <td className="tabela__numero">{hectares(n.areaHa)}</td>
      <td className="tabela__numero">{decimal(n.lPorHa)}</td>
      <td className="tabela__numero">{reais(n.custo)}</td>
    </>
  );
}

/** O fechamento de diesel que o agrônomo fazia na mão: máquina por máquina, com os dias dentro, e a planilha. */
export function FechamentoDeDieselScreen() {
  const [parametros, setParametros] = useSearchParams();
  const ate = DIA.test(parametros.get("ate") ?? "") ? parametros.get("ate")! : hoje();
  const pedido = DIA.test(parametros.get("de") ?? "") ? parametros.get("de")! : somarDias(ate, -6);
  // O servidor aceita até 62 dias: um período maior é cortado no começo.
  const de = pedido < somarDias(ate, -(DIAS_MAXIMOS_DO_FECHAMENTO - 1)) ? somarDias(ate, -(DIAS_MAXIMOS_DO_FECHAMENTO - 1)) : pedido > ate ? ate : pedido;
  const { fechamento, carregando, trocando, erro, atualizar } = useFechamentoDeDiesel(de, ate);
  const arquivos = useArquivosDoRelatorio("dia", null);
  const [aberta, setAberta] = useState<string | null>(null);
  const mudar = (qual: "de" | "ate", valor: string) => valor && setParametros({ de, ate, [qual]: valor }, { replace: true });
  return (
    <section className="tela">
      <Cabecalho
        titulo="Fechamento de diesel"
        subtitulo={`${diaPorExtenso(de)} a ${diaPorExtenso(ate)}`}
        voltar="/relatorios"
        direita={
          <button type="button" className="botao botao--principal" disabled={arquivos.baixandoPlanilha} onClick={() => arquivos.baixarPlanilha({ de, ate })}>
            <Icone nome="baixar" tamanho={18} /> {arquivos.baixandoPlanilha ? "Gerando…" : "Baixar planilha"}
          </button>
        }
      />
      <div className="filtros">
        <label className="so-leitor" htmlFor="diesel-de">Do dia</label>
        <input id="diesel-de" type="date" value={de} max={ate} onChange={(e) => mudar("de", e.target.value)} />
        <span className="apoio">até</span>
        <label className="so-leitor" htmlFor="diesel-ate">Até o dia</label>
        <input id="diesel-ate" type="date" value={ate} max={hoje()} onChange={(e) => mudar("ate", e.target.value)} />
        <span className="filtros__conta">Até {DIAS_MAXIMOS_DO_FECHAMENTO} dias por vez</span>
      </div>
      {arquivos.erro ? <p className="erro">{arquivos.erro.message}</p> : null}
      {carregando ? (
        <Carregando texto="Somando o diesel…" />
      ) : erro || !fechamento ? (
        <ErroComTentarDeNovo mensagem={erro?.message ?? "Não consegui montar o fechamento."} aoTentar={atualizar} />
      ) : fechamento.maquinas.length === 0 ? (
        <Vazio>Nenhuma máquina com motor ligado neste período.</Vazio>
      ) : (
        <div className={trocando ? "pilha pilha--esmaecida" : "pilha"}>
          <div className="tabela-rolavel">
            <table className="tabela">
              <thead>
                <tr>
                  <th>Máquina</th>
                  <th className="tabela__numero">Horas</th>
                  <th className="tabela__numero">Diesel</th>
                  <th className="tabela__numero">L/h</th>
                  <th className="tabela__numero">Diesel parada</th>
                  <th className="tabela__numero">Parada</th>
                  <th className="tabela__numero">Área</th>
                  <th className="tabela__numero">L/ha</th>
                  <th className="tabela__numero">Custo</th>
                </tr>
              </thead>
              <tbody>
                {fechamento.maquinas.map((m) => (
                  <Fragment key={m.id}>
                    <tr className="tabela__linha--clicavel" onClick={() => setAberta((a) => (a === m.id ? null : m.id))}>
                      <td className="tabela__nome">
                        <button type="button" className="elo elo--discreto" aria-expanded={aberta === m.id}>
                          {m.nome}
                        </button>
                        {m.diasSemLeitura > 0 ? <span className="nota"> · {m.diasSemLeitura} dia(s) sem leitura</span> : null}
                      </td>
                      <Numeros n={m.total} />
                    </tr>
                    {aberta === m.id
                      ? m.dias.map((d) => (
                          <tr key={d.dia} className="tabela__linha--dentro">
                            <td>{diaPorExtenso(d.dia)}</td>
                            <Numeros n={d} />
                          </tr>
                        ))
                      : null}
                  </Fragment>
                ))}
              </tbody>
              <tfoot>
                <tr>
                  <td className="tabela__nome">Total</td>
                  <Numeros n={fechamento.total} />
                </tr>
              </tfoot>
            </table>
          </div>
          <p className="nota">
            Clique na máquina para ver os dias. "—" é dia sem leitura do motor (não é zero); L/h e L/ha usam só os dias com leitura.
            {fechamento.precoDoDiesel === null ? " Sem preço do diesel em Config, o custo não aparece." : ` Custo com o diesel a R$ ${fechamento.precoDoDiesel.toLocaleString("pt-BR", { minimumFractionDigits: 2 })} por litro.`}
          </p>
        </div>
      )}
    </section>
  );
}
