import { useEffect, useMemo, useState, type FormEvent } from "react";
import { Link, useNavigate, useParams } from "react-router";

import { MapaDeDesenho, type Canto } from "~/mapa-motor";
import { Dialogo } from "~/shared/components/Dialogo";
import { Carregando } from "~/shared/components/EstadoTela";
import { Icone } from "~/shared/components/Icone";
import { useSouAdmin } from "~/shared/lib/sessao";

import { CoordenadaDoCanto, IrParaUmLugar } from "../components/Precisao";
import { useDesenhoDoTalhao } from "../hooks/useDesenhoDoTalhao";

const CULTURAS = ["Soja", "Milho", "Trigo", "Arroz", "Aveia", "Pastagem"];
const area = (ha: number) => `${ha.toLocaleString("pt-BR", { minimumFractionDigits: ha < 10 ? 2 : 1, maximumFractionDigits: ha < 10 ? 2 : 1 })} ha`;

/** Abaixo de 100 m com uma casa (meio metro faz diferença no canto de um talhão); acima, metro inteiro. */
const metros = (m: number) => `${m.toLocaleString("pt-BR", m < 100 ? { minimumFractionDigits: 1, maximumFractionDigits: 1 } : { maximumFractionDigits: 0 })} m`;
/** Quanto cada seta do teclado move o canto marcado: o passo fino e o largo (com Shift), em metros. */
const PASSO_M = 0.5;
const PASSO_LARGO_M = 5;
const SETAS: Record<string, [leste: number, norte: number]> = { ArrowUp: [0, 1], ArrowDown: [0, -1], ArrowLeft: [-1, 0], ArrowRight: [1, 0] };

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
  // Onde o mapa foi mandado (coordenada digitada ou "onde estou"): o ponto azul e o pedido de câmera.
  const [lugar, setLugar] = useState<{ ponto: Canto; precisaoM: number | null } | null>(null);
  const foco = useMemo(() => (lugar ? { centro: lugar.ponto, zoom: 17 } : null), [lugar]);
  const medidas = useMemo(() => d.ladosM.map(metros), [d.ladosM]);

  // Teclado: apagar tira o canto marcado; Ctrl/Cmd+Z desfaz; as setas ajustam o canto marcado; Esc sai da régua.
  // Fora dos campos de texto.
  useEffect(() => {
    const tecla = (evento: KeyboardEvent) => {
      if (evento.target instanceof HTMLInputElement) return;
      const seta = SETAS[evento.key];
      if (seta && d.selecionado !== null && !d.regua) {
        // A seta move o canto, não rola a página.
        evento.preventDefault();
        const passo = evento.shiftKey ? PASSO_LARGO_M : PASSO_M;
        return d.empurrar(seta[0] * passo, seta[1] * passo);
      }
      if (evento.key === "Escape" && d.regua) return d.alternarRegua();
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
  if (id && (!d.editado || !(d.editado.doApp || d.editado.deArquivo))) {
    return (
      <section className="tela tela--estreita">
        <div className="estado">
          <p>{d.editado ? "Este talhão veio da conta John Deere da fazenda: o contorno dele é mudado lá, no Operations Center. Aqui dá para arquivar ou apagar, pela lista." : "Talhão não encontrado."}</p>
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
          <li>Arraste um canto para ajustar. Perto de um talhão vizinho ele encaixa no canto ou na borda dele.</li>
          <li>Clique no ponto branco de um lado para criar um canto ali (bom para curvas).</li>
        </ol>

        <div className="numero">
          <span className="numero__rotulo">Área</span>
          <strong>{d.areaHa === null ? "—" : area(d.areaHa)}</strong>
          <span className="numero__apoio">
            {d.perimetroM !== null ? `${metros(d.perimetroM)} de perímetro · ` : ""}
            {d.cantos.length === 1 ? "1 canto" : `${d.cantos.length} cantos`}
          </span>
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

        {d.selecionado !== null && d.cantos[d.selecionado] ? <CoordenadaDoCanto numero={d.selecionado + 1} canto={d.cantos[d.selecionado]!} aoMudar={d.moverSelecionado} /> : null}

        <details className="filtros-do-mapa">
          <summary>Medir e localizar</summary>
          <div className="pilha">
            <label className="interruptor">
              <input type="checkbox" checked={d.encaixar} onChange={d.alternarEncaixe} />
              Encaixar nos talhões vizinhos
            </label>
            <p className="nota">Segurar Alt enquanto arrasta solta o encaixe só naquele momento.</p>
            <div className="acoes acoes--inicio">
              <button type="button" className="botao botao--neutro botao--pequeno" aria-pressed={d.regua !== null} onClick={d.alternarRegua}>
                {d.regua ? "Fechar a régua" : "Régua"}
              </button>
              {d.regua && d.regua.length > 0 ? (
                <button type="button" className="botao botao--neutro botao--pequeno" onClick={() => d.medir([])}>
                  Medir de novo
                </button>
              ) : null}
            </div>
            {d.regua ? (
              <p className="nota" aria-live="polite">
                {d.reguaM !== null ? <strong className="medida">{metros(d.reguaM)}</strong> : null}
                {d.reguaM !== null ? ` em ${d.regua.length - 1} ${d.regua.length === 2 ? "trecho" : "trechos"}. ` : "Clique em dois ou mais pontos do mapa para medir a distância. "}
                Com a régua aberta o clique não põe canto.
              </p>
            ) : null}
            <IrParaUmLugar lugar={lugar} aoIr={setLugar} aoPorCanto={d.porCanto} />
          </div>
        </details>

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
          {id && d.editado?.deArquivo ? <p className="nota">Este talhão veio de um arquivo importado. Se o mesmo arquivo for importado de novo, o contorno do arquivo volta a valer.</p> : null}
        </form>
      </aside>
      <MapaDeDesenho
        talhoes={d.referencia}
        limites={d.limites}
        cantos={d.cantos}
        selecionado={d.selecionado}
        medidas={medidas}
        regua={d.regua}
        marca={lugar?.ponto ?? null}
        foco={foco}
        encaixar={d.encaixar}
        aoMudar={d.mudar}
        aoArrastar={d.arrastar}
        aoSelecionar={d.selecionar}
        aoMedir={d.medir}
      />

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
