import { useEffect, useRef, useState } from "react";
import { Navigate, NavLink, Outlet, useLocation } from "react-router";

import { useSair } from "~/features/auth";
import { useNaoLidas } from "~/features/notificacoes";
import { Carregando } from "~/shared/components/EstadoTela";
import { Icone, type NomeIcone } from "~/shared/components/Icone";
import { Marca } from "~/shared/components/Marca";
import { useSessao } from "~/shared/lib/sessao";

const PAPEL = { admin: "Administrador", leitura: "Só consulta" } as const;
/** As mesmas telas e os mesmos ícones das abas e do menu lateral do aplicativo. */
const TELAS: { para: string; rotulo: string; icone: NomeIcone; soAdmin?: boolean; fim?: boolean }[] = [
  { para: "/", rotulo: "Início", icone: "inicio", fim: true },
  { para: "/maquinas", rotulo: "Máquinas", icone: "trator" },
  { para: "/mapa", rotulo: "Mapa", icone: "mapa" },
  { para: "/talhoes", rotulo: "Talhões", icone: "expandir" },
  { para: "/relatorios", rotulo: "Relatórios", icone: "grafico" },
  { para: "/escala", rotulo: "Escala", icone: "calendario" },
  { para: "/gestao", rotulo: "Gestão da safra", icone: "historico" },
];
const CONTA: typeof TELAS = [
  { para: "/notificacoes", rotulo: "Notificações", icone: "sino" },
  { para: "/registros", rotulo: "Registros de campo", icone: "atencao" },
  { para: "/equipe", rotulo: "Pessoas da fazenda", icone: "pessoas", soAdmin: true },
  { para: "/config", rotulo: "Config", icone: "ajustes" },
];

/** O menu começa recolhido (só os ícones). A escolha de quem abre fica guardada neste navegador. */
const CHAVE_DO_MENU = "talhio.menu";
function useMenuAberto() {
  const [aberto, setAberto] = useState(false);
  useEffect(() => {
    try {
      setAberto(localStorage.getItem(CHAVE_DO_MENU) === "aberto");
    } catch {
      // Sem armazenamento: fica recolhido.
    }
  }, []);
  const alternar = () =>
    setAberto((antes) => {
      try {
        localStorage.setItem(CHAVE_DO_MENU, antes ? "recolhido" : "aberto");
      } catch {
        // Vale só até recarregar.
      }
      return !antes;
    });
  return [aberto, alternar] as const;
}

const iniciais = (nome: string) =>
  nome
    .trim()
    .split(/\s+/)
    .filter((_, i, partes) => i === 0 || i === partes.length - 1)
    .map((parte) => parte[0]?.toUpperCase() ?? "")
    .join("");

/** A casca de quem entrou: trilho de ícones à esquerda e a tela numa folha clara. Sem sessão, leva para a tela de entrar. */
export function Painel() {
  const sessao = useSessao();
  if (sessao.status === "carregando") return <Carregando />;
  if (sessao.status === "deslogado") return <Navigate to="/entrar" replace />;
  return <Casca nome={sessao.usuario.nome} acesso={sessao.usuario.dono ? "Dono da fazenda" : PAPEL[sessao.usuario.papel]} admin={sessao.usuario.papel === "admin"} />;
}

function Casca({ nome, acesso, admin }: { nome: string; acesso: string; admin: boolean }) {
  const sair = useSair();
  const naoLidas = useNaoLidas();
  const [aberto, alternar] = useMenuAberto();
  const folha = useRef<HTMLElement>(null);
  const { pathname } = useLocation();
  // Quem rola é a folha, não a janela: tela nova começa do topo.
  // Com chaves: em navegador novo `scrollTo` devolve uma promessa, e efeito só pode devolver função de limpeza.
  useEffect(() => {
    folha.current?.scrollTo(0, 0);
  }, [pathname]);
  const item = (tela: (typeof TELAS)[number]) =>
    tela.soAdmin && !admin ? null : (
      <NavLink key={tela.para} to={tela.para} end={tela.fim} viewTransition data-rotulo={tela.rotulo} aria-label={tela.rotulo} className={({ isActive }) => `menu__item${isActive ? " menu__item--ativo" : ""}`}>
        <Icone nome={tela.icone} />
        <span className="menu__rotulo">{tela.rotulo}</span>
        {tela.para === "/notificacoes" && naoLidas > 0 ? (
          <span className="menu__conta-de-avisos" aria-label={`${naoLidas} não lidas`}>
            {naoLidas > 99 ? "99+" : naoLidas}
          </span>
        ) : null}
      </NavLink>
    );
  return (
    <div className={aberto ? "painel painel--aberto" : "painel"}>
      <aside className="menu">
        <div className="menu__topo">
          <button type="button" className="menu__alternar" aria-expanded={aberto} aria-label={aberto ? "Recolher o menu" : "Abrir o menu"} data-rotulo={aberto ? "Recolher" : "Abrir o menu"} onClick={alternar}>
            <Icone nome="menu" />
          </button>
          <span className="menu__marca">
            <Marca clara tamanho={24} />
          </span>
        </div>
        <nav aria-label="Telas">{TELAS.map(item)}</nav>
        <nav aria-label="Conta" className="menu__fim">
          {CONTA.map(item)}
        </nav>
        <div className="menu__conta">
          <span className="menu__avatar" title={`${nome} · ${acesso}`} aria-hidden>
            {iniciais(nome)}
          </span>
          <span className="menu__quem">
            <strong>{nome}</strong>
            <span>{acesso}</span>
          </span>
          <button type="button" className="menu__sair" aria-label="Sair" data-rotulo="Sair" onClick={sair}>
            <Icone nome="sair" tamanho={18} />
          </button>
        </div>
      </aside>
      <main className="painel__tela" ref={folha}>
        <Outlet />
      </main>
    </div>
  );
}
