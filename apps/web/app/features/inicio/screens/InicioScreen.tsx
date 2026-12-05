import { useState } from "react";
import { Link } from "react-router";

import { detalheDoItem, itensComOperador, useEscala } from "~/features/escala";
import { ImportarTalhoes } from "~/features/importacao";
import { MapaResumo } from "~/features/mapa";
import { useRelatorio } from "~/features/relatorios";
import { useEnviarAoGrupo } from "~/features/whatsapp";
import { Cabecalho } from "~/shared/components/Cabecalho";
import { Dialogo } from "~/shared/components/Dialogo";
import { Carregando, ErroComTentarDeNovo } from "~/shared/components/EstadoTela";
import { Icone } from "~/shared/components/Icone";
import { hectares, hoje, litros } from "~/shared/lib/formato";
import { useSouAdmin } from "~/shared/lib/sessao";
import { duracaoDesde, horasMinutos } from "~/shared/lib/tempo";

import { AvisoDoMonitor } from "../components/AvisoDoMonitor";
import { usePainel } from "../hooks/usePainel";

const dataDeHoje = () => {
  const texto = new Date().toLocaleDateString("pt-BR", { weekday: "long", day: "numeric", month: "long", timeZone: "America/Sao_Paulo" });
  return texto.charAt(0).toUpperCase() + texto.slice(1);
};

/** Só monta a tela: cada bloco busca e decide o que mostra por conta própria, como no aplicativo. */
export function InicioScreen() {
  const { painel, erro, atualizar } = usePainel();
  if (erro) return <ErroComTentarDeNovo mensagem={erro.message} aoTentar={atualizar} />;
  return (
    <section className="tela">
      <Cabecalho titulo={painel?.fazendaNome ?? "Início"} subtitulo={dataDeHoje()}>
        {painel ? (
          <div className="contagem">
            <Link to="/maquinas" className="contagem__item">
              <span className="ponto ponto--trabalhando" /> <strong>{painel.contagem.trabalhando}</strong> trabalhando
            </Link>
            <Link to="/maquinas" className="contagem__item">
              <span className="ponto ponto--parada" /> <strong>{painel.contagem.parada}</strong> {painel.contagem.parada === 1 ? "parada" : "paradas"}
            </Link>
            <Link to="/maquinas" className="contagem__item">
              <span className="ponto" /> <strong>{painel.contagem.semSinal}</strong> sem sinal
            </Link>
          </div>
        ) : null}
      </Cabecalho>
      {painel?.alerta ? (
        <Link to={`/maquinas/${encodeURIComponent(painel.alerta.maquinaId)}`} className="aviso aviso--atencao aviso--elo">
          <Icone nome="atencao" />
          <span>
            <strong>{painel.alerta.maquinaNome}</strong> parada há {duracaoDesde(painel.alerta.desde)}
            {painel.alerta.talhaoNome ? ` em ${painel.alerta.talhaoNome}` : ""}
            {painel.alerta.motorLigado ? ", com o motor ligado" : ""}.
          </span>
        </Link>
      ) : null}
      <AvisoDoMonitor />
      <div className="colunas">
        <div className="pilha">
          <Link to="/mapa" className="quadro-do-mapa" aria-label="Abrir o mapa da fazenda">
            <MapaResumo />
            <span className="quadro-do-mapa__abrir">
              <Icone nome="expandir" tamanho={18} /> Abrir o mapa
            </span>
          </Link>
          {painel?.operacaoAtual ? (
            <div className="cartao">
              <h2>{painel.operacaoAtual.nome}</h2>
              <div className="barra" role="progressbar" aria-valuenow={Math.round(painel.operacaoAtual.percentual)} aria-valuemin={0} aria-valuemax={100}>
                <span style={{ width: `${painel.operacaoAtual.percentual}%` }} />
              </div>
              <p className="apoio">{Math.round(painel.operacaoAtual.percentual)}% feito</p>
            </div>
          ) : null}
        </div>
        <RelatorioDeHoje />
      </div>
      <div className="colunas">
        <EscalaDeHoje />
        <ImportarNoInicio />
      </div>
    </section>
  );
}

/** O relatório de hoje em papel: três números, barras por máquina, resumo e os botões. */
function RelatorioDeHoje() {
  const { relatorio, carregando, buscando } = useRelatorio("dia", null);
  const grupo = useEnviarAoGrupo();
  if (carregando) return <div className="papel"><Carregando /></div>;
  if (!relatorio) return null;
  const i = relatorio.indicadores;
  const maior = Math.max(...relatorio.porMaquina.map((m) => m.areaHa), 0);
  const comArea = relatorio.porMaquina.filter((m) => m.areaHa > 0).sort((a, b) => b.areaHa - a.areaHa).slice(0, 6);
  return (
    <div className="papel">
      <h2>Relatório de hoje</h2>
      <dl className="trio trio--grande">
        <div>
          <dt>Área</dt>
          <dd>{hectares(i.areaHa.valor)}</dd>
        </div>
        <div>
          <dt>Horas</dt>
          <dd>{horasMinutos(i.horas.valor)}</dd>
        </div>
        <div>
          <dt>Diesel</dt>
          <dd>{litros(i.litros.valor)}</dd>
        </div>
      </dl>
      {comArea.length > 0 ? (
        <ul className="barras">
          {comArea.map((m) => (
            <li key={m.maquinaId}>
              <span>{m.nome}</span>
              <span className="barra"><span style={{ width: `${maior > 0 ? (m.areaHa / maior) * 100 : 0}%` }} /></span>
              <strong>{hectares(m.areaHa)}</strong>
            </li>
          ))}
        </ul>
      ) : null}
      <p>{relatorio.resumo}</p>
      {grupo.enviadoPara ? <p className="aviso">Enviado ao grupo {grupo.enviadoPara}.</p> : null}
      {grupo.erro ? <p className="erro">{grupo.erro.message}</p> : null}
      <div className="acoes acoes--inicio">
        <button type="button" className="botao botao--principal" disabled={grupo.falta !== null || grupo.enviando || buscando} onClick={() => grupo.enviarRelatorio({ periodo: "dia", consulta: "" })}>
          <Icone nome="enviar" tamanho={18} /> {buscando ? "Atualizando o relatório…" : grupo.enviando ? "Enviando…" : (grupo.falta ?? "Enviar ao grupo")}
        </button>
        <Link to="/relatorios" className="botao botao--neutro">
          Ver semana
        </Link>
      </div>
    </div>
  );
}

function EscalaDeHoje() {
  const { escala } = useEscala(hoje());
  if (!escala) return null;
  const comOperador = itensComOperador(escala);
  return (
    <div className="cartao">
      <div className="cartao__topo">
        <h2 className="cartao__titulo">Escala de hoje</h2>
        <Link to="/escala" className="botao botao--neutro botao--pequeno">
          {comOperador.length === 0 ? "Montar" : "Completar"}
        </Link>
      </div>
      {comOperador.length === 0 ? (
        <p className="apoio">Ninguém escalado ainda.</p>
      ) : (
        <ul className="turnos">
          {comOperador.slice(0, 8).map((item) => (
            <li key={`${item.maquinaId}-${item.turno}`}>
              <div>
                <strong>{item.maquinaNome}</strong>
                <span className="apoio">{detalheDoItem(item)}</span>
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/** Importar talhões direto do Início (como no aplicativo): abre a mesma janela da tela Talhões. Só administrador. */
function ImportarNoInicio() {
  const admin = useSouAdmin();
  const [aberto, setAberto] = useState(false);
  if (!admin) return null;
  return (
    <div className="cartao">
      <div className="cartao__topo">
        <h2 className="cartao__titulo">Talhões</h2>
        <Link to="/talhoes" className="botao botao--neutro botao--pequeno">
          Ver todos
        </Link>
      </div>
      <p className="apoio">Traga os talhões de um arquivo (KML, KMZ, DXF do CAD, Shapefile ou a pasta do monitor) ou desenhe no mapa.</p>
      <div className="acoes acoes--inicio">
        <button type="button" className="botao botao--principal" onClick={() => setAberto(true)}>
          <Icone nome="baixar" tamanho={18} /> Importar talhões
        </button>
        <Link to="/talhoes/novo" className="botao botao--neutro">
          <Icone nome="mais" tamanho={18} /> Desenhar talhão
        </Link>
      </div>
      <Dialogo aberto={aberto} titulo="Importar talhões" aoFechar={() => setAberto(false)}>
        <ImportarTalhoes aoTerminar={() => setAberto(false)} />
      </Dialogo>
    </div>
  );
}
