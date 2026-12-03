import { useEffect, useState, type FormEvent } from "react";

import type { Canto } from "~/mapa-motor";

import { escreverCoordenada, lerCoordenada } from "../coordenada";

const EXEMPLO = "-31.765432, -52.345678";

/**
 * A coordenada do canto marcado, para conferir ou trocar por um valor exato (medido no GPS, tirado do CAD ou copiado
 * de outro programa de mapa). Enter ou sair do campo aplica; texto que não é coordenada não mexe no canto.
 */
export function CoordenadaDoCanto({ numero, canto, aoMudar }: { numero: number; canto: Canto; aoMudar: (para: Canto) => void }) {
  const escrita = escreverCoordenada(canto);
  const [texto, setTexto] = useState(escrita);
  // O canto andou (arrasto, setas, desfazer) ou outro foi marcado: o campo acompanha.
  useEffect(() => {
    setTexto(escrita);
  }, [escrita, numero]);
  const lida = lerCoordenada(texto);
  const aplicar = () => {
    if (lida && escreverCoordenada(lida) !== escrita) aoMudar(lida);
  };
  return (
    <form
      className="pilha pilha--junta"
      onSubmit={(evento) => {
        evento.preventDefault();
        aplicar();
      }}
    >
      <label className="campo">
        Canto {numero}: latitude, longitude
        <input value={texto} inputMode="text" spellCheck={false} autoComplete="off" onChange={(e) => setTexto(e.target.value)} onBlur={aplicar} aria-invalid={!lida} />
      </label>
      <p className="nota">{lida ? "Setas do teclado movem este canto 0,5 m; com Shift, 5 m." : `Não entendi a coordenada. Escreva como ${EXEMPLO}.`}</p>
    </form>
  );
}

type Lugar = { ponto: Canto; precisaoM: number | null };

/**
 * Ir a um lugar exato: uma coordenada digitada ou onde a pessoa está (a localização do navegador). O mapa vai até lá
 * e marca o ponto; "Pôr canto aqui" transforma o ponto num canto do talhão.
 */
export function IrParaUmLugar({ lugar, aoIr, aoPorCanto }: { lugar: Lugar | null; aoIr: (lugar: Lugar | null) => void; aoPorCanto: (em: Canto) => void }) {
  const [texto, setTexto] = useState("");
  const [aviso, setAviso] = useState<string | null>(null);
  const [procurando, setProcurando] = useState(false);
  const ir = (evento: FormEvent) => {
    evento.preventDefault();
    const ponto = lerCoordenada(texto);
    if (!ponto) return setAviso(`Não entendi a coordenada. Escreva como ${EXEMPLO}.`);
    setAviso(null);
    aoIr({ ponto, precisaoM: null });
  };
  const ondeEstou = () => {
    if (!("geolocation" in navigator)) return setAviso("Este navegador não informa a localização.");
    setProcurando(true);
    setAviso(null);
    navigator.geolocation.getCurrentPosition(
      (posicao) => {
        setProcurando(false);
        aoIr({ ponto: [posicao.coords.longitude, posicao.coords.latitude], precisaoM: posicao.coords.accuracy });
      },
      (erro) => {
        setProcurando(false);
        setAviso(erro.code === erro.PERMISSION_DENIED ? "O navegador não tem permissão para ver a localização. Libere nas permissões do site e tente de novo." : "Não consegui achar a localização agora.");
      },
      { enableHighAccuracy: true, timeout: 15_000, maximumAge: 0 },
    );
  };
  return (
    <div className="pilha pilha--junta">
      <form className="pilha pilha--junta" onSubmit={ir}>
        <label className="campo">
          Ir para uma coordenada
          <input value={texto} placeholder={EXEMPLO} spellCheck={false} autoComplete="off" onChange={(e) => setTexto(e.target.value)} />
        </label>
        <div className="acoes acoes--inicio">
          <button type="submit" className="botao botao--neutro botao--pequeno" disabled={texto.trim() === ""}>
            Ir
          </button>
          <button type="button" className="botao botao--neutro botao--pequeno" disabled={procurando} onClick={ondeEstou}>
            {procurando ? "Procurando…" : "Onde estou"}
          </button>
        </div>
      </form>
      {aviso ? <p className="erro">{aviso}</p> : null}
      {lugar ? (
        <>
          <p className="nota">
            Ponto azul em {escreverCoordenada(lugar.ponto)}
            {lugar.precisaoM !== null ? `. A localização deste aparelho pode estar até ${Math.round(lugar.precisaoM).toLocaleString("pt-BR")} m fora.` : "."}
          </p>
          <div className="acoes acoes--inicio">
            <button type="button" className="botao botao--neutro botao--pequeno" onClick={() => aoPorCanto(lugar.ponto)}>
              Pôr canto aqui
            </button>
            <button type="button" className="botao botao--neutro botao--pequeno" onClick={() => aoIr(null)}>
              Tirar o ponto
            </button>
          </div>
        </>
      ) : null}
    </div>
  );
}
