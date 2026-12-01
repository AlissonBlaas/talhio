import { useEffect, useState, type FormEvent } from "react";
import { Link, useNavigate, useParams } from "react-router";

import { MapaDeDesenho } from "~/mapa-motor";
import { Dialogo } from "~/shared/components/Dialogo";
import { Carregando } from "~/shared/components/EstadoTela";
import { Icone } from "~/shared/components/Icone";
import { useSouAdmin } from "~/shared/lib/sessao";

import { useDesenhoDoTalhao } from "../hooks/useDesenhoDoTalhao";

const CULTURAS = ["Soja", "Milho", "Trigo", "Arroz", "Aveia", "Pastagem"];
const area = (ha: number) => `${ha.toLocaleString("pt-BR", { minimumFractionDigits: ha < 10 ? 2 : 1, maximumFractionDigits: ha < 10 ? 2 : 1 })} ha`;

/**
 * Desenhar um talhão novo ou editar um que foi desenhado no Talhio (rota com `:id`), com o mouse: o mesmo que o
 * aplicativo faz com o dedo. Com a John Deere conectada o talhão também é criado ou atualizado na conta da fazenda;
 * ao CRIAR a tela avisa antes, ao editar segue direto (igual ao aplicativo).
 */
export function NovoTalhaoScreen() {
  const admin = useSouAdmin();
  const navegar = useNavigate();
  const { id } = useParams();
  const d = useDesenhoDoTalhao(id);
  const [nome, setNome] = useState("");
  const [cultura, setCultura] = useState("");
  // Edição: os campos começam com o que o talhão tem.
  const editadoId = d.editado?.id;
  useEffect(() => {
    if (!d.editado) return;
    setNome(d.editado.nome);
    setCultura(d.editado.cultura ?? "");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editadoId]);
  const [confirmando, setConfirmando] = useState(false);
  const [recusado, setRecusado] = useState(false);

  // Teclado: apagar tira o canto marcado; Ctrl/Cmd+Z desfaz. Fora dos campos de texto.
  useEffect(() => {
    const tecla = (evento: KeyboardEvent) => {
      if (evento.target instanceof HTMLInputElement) return;
      if ((evento.key === "Delete" || evento.key === "Backspace") && d.selecionado !== null) d.apagarSelecionado();
      if (evento.key.toLowerCase() === "z" && (evento.ctrlKey || evento.metaKey)) d.desfazer();
    };
    window.addEventListener("keydown", tecla);
    return () => window.removeEventListener("keydown", tecla);
  });

  if (!admin) {
    return (
      <section className="tela tela--estreita">
        <div className="estado">
          <p>Só o administrador desenha talhões.</p>
          <Link to="/talhoes" className="botao botao--neutro">
            Voltar aos talhões
          </Link>
        </div>
      </section>
    );
  }

  if (id && d.carregando) return <Carregando />;
  if (id && (!d.editado || !d.editado.doApp)) {
    return (
      <section className="tela tela--estreita">
        <div className="estado">
          <p>{d.editado ? "Este talhão veio da John Deere ou de um arquivo: o contorno dele é mudado na origem. Aqui dá para arquivar ou apagar, pela lista." : "Talhão não encontrado."}</p>
          <Link to="/talhoes" className="botao botao--neutro">
            Voltar aos talhões
          </Link>
        </div>
      </section>
    );
  }

  const nomeLimpo = nome.trim();
  const repetido = nomeLimpo !== "" && d.nomesEmUso.has(nomeLimpo.toLowerCase());
  const falta = d.cantos.length < 3 ? `Marque pelo menos 3 cantos (${d.cantos.length} até agora)` : d.cruzado ? "O contorno está cruzando: arrume os cantos" : nomeLimpo === "" ? "Dê um nome ao talhão" : null;
  const gravar = () =>
    d.salvar({ nome: nomeLimpo, cultura: cultura.trim() || null }, (envio) => {
      setConfirmando(false);
      if (envio === "recusado") setRecusado(true);
      else void navegar("/talhoes");
    });
  const enviar = (evento: FormEvent) => {
    evento.preventDefault();
    if (falta) return;
    // Escrever na conta da fazenda tem aviso antes; só no Talhio, salva direto.
    if (d.deereLigada && !id) setConfirmando(true);
    else gravar();
  };

  return (
    <section className="tela tela--mapa">
      <aside className="lateral" aria-label="Dados do talhão">
        <div className="tela__topo-linha">
          <Link to="/talhoes" className="redondo" aria-label="Voltar aos talhões">
            <Icone nome="voltar" tamanho={20} espessura={2.2} />
          </Link>
          <h1>{id ? "Editar talhão" : "Novo talhão"}</h1>
        </div>
        <ol className="passos">
          <li>Clique no mapa para pôr cada canto, dando a volta no talhão.</li>
          <li>Arraste um canto para ajustar.</li>
          <li>Clique no ponto branco de um lado para criar um canto ali (bom para curvas).</li>
        </ol>

        <div className="numero">
          <span className="numero__rotulo">Área</span>
          <strong>{d.areaHa === null ? "—" : area(d.areaHa)}</strong>
          <span className="numero__apoio">{d.cantos.length === 1 ? "1 canto" : `${d.cantos.length} cantos`}</span>
        </div>
        {d.cruzado ? <p className="aviso aviso--atencao">O contorno está cruzando por cima dele mesmo. Arraste os cantos até as linhas não se cruzarem.</p> : null}

        <div className="acoes acoes--inicio">
          <button type="button" className="botao botao--neutro botao--pequeno" disabled={!d.podeDesfazer} onClick={d.desfazer}>
            Desfazer
          </button>
          <button type="button" className="botao botao--neutro botao--pequeno" disabled={d.selecionado === null} onClick={d.apagarSelecionado}>
            Apagar canto
          </button>
          <button type="button" className="botao botao--neutro botao--pequeno" disabled={d.cantos.length === 0} onClick={d.recomecar}>
            Recomeçar
          </button>
        </div>

        <form className="pilha" onSubmit={enviar}>
          <label className="campo">
            Nome do talhão
            <input value={nome} maxLength={60} onChange={(e) => setNome(e.target.value)} placeholder="Ex.: Talhão 12" />
          </label>
          {repetido ? <p className="nota">Já existe um talhão com esse nome. Pode salvar assim mesmo, mas na John Deere o de mesmo nome é reaproveitado.</p> : null}
          <label className="campo">
            Cultura (se quiser)
            <input list="culturas-comuns" value={cultura} maxLength={40} onChange={(e) => setCultura(e.target.value)} placeholder="Ex.: Soja" />
            <datalist id="culturas-comuns">
              {CULTURAS.map((c) => (
                <option key={c} value={c} />
              ))}
            </datalist>
          </label>
          {d.erroAoSalvar && !confirmando ? <p className="erro">{d.erroAoSalvar.message}</p> : null}
          <button type="submit" className="botao botao--principal" disabled={falta !== null || d.salvando}>
            <Icone nome="confere" tamanho={18} /> {d.salvando ? "Salvando…" : id ? "Salvar mudanças" : "Salvar talhão"}
          </button>
          {falta ? <p className="nota">{falta}.</p> : null}
          {id && d.deereLigada && d.editado?.naDeere ? <p className="nota">A cópia deste talhão na John Deere também é atualizada.</p> : null}
        </form>
      </aside>
      <MapaDeDesenho talhoes={d.referencia} limites={d.limites} cantos={d.cantos} selecionado={d.selecionado} aoMudar={d.mudar} aoArrastar={d.arrastar} aoSelecionar={d.selecionar} />

      <Dialogo aberto={confirmando} titulo={`Criar ${nomeLimpo}?`} aoFechar={() => setConfirmando(false)}>
        <p>O talhão também será criado na conta John Deere da fazenda, com este contorno{d.areaHa !== null ? ` (${area(d.areaHa)})` : ""}.</p>
        {d.erroAoSalvar ? <p className="erro">{d.erroAoSalvar.message}</p> : null}
        <div className="acoes">
          <button type="button" className="botao botao--neutro" onClick={() => setConfirmando(false)}>
            Cancelar
          </button>
          <button type="button" className="botao botao--principal" disabled={d.salvando} onClick={gravar}>
            {d.salvando ? "Criando…" : "Criar talhão"}
          </button>
        </div>
      </Dialogo>
      <Dialogo aberto={recusado} titulo="Salvo só no Talhio" aoFechar={() => void navegar("/talhoes")}>
        <p>O talhão foi salvo, mas a John Deere não aceitou a mudança na conta da fazenda. Na lista de talhões dá para tentar de novo com "Enviar para a John Deere".</p>
        <div className="acoes">
          <button type="button" className="botao botao--principal" onClick={() => void navegar("/talhoes")}>
            Ver os talhões
          </button>
        </div>
      </Dialogo>
    </section>
  );
}
