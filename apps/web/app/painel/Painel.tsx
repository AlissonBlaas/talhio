import { Navigate, NavLink, Outlet } from "react-router";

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
];
const CONTA: typeof TELAS = [
  { para: "/notificacoes", rotulo: "Notificações", icone: "sino" },
  { para: "/equipe", rotulo: "Pessoas da fazenda", icone: "pessoas", soAdmin: true },
  { para: "/config", rotulo: "Config", icone: "ajustes" },
];

/** A casca de quem entrou: menu à esquerda e a tela à direita. Sem sessão, leva para a tela de entrar. */
export function Painel() {
  const sessao = useSessao();
  if (sessao.status === "carregando") return <Carregando />;
  if (sessao.status === "deslogado") return <Navigate to="/entrar" replace />;
  return <Casca nome={sessao.usuario.nome} acesso={sessao.usuario.dono ? "Dono da fazenda" : PAPEL[sessao.usuario.papel]} admin={sessao.usuario.papel === "admin"} />;
}

function Casca({ nome, acesso, admin }: { nome: string; acesso: string; admin: boolean }) {
  const sair = useSair();
  const naoLidas = useNaoLidas();
  const item = (tela: (typeof TELAS)[number]) =>
    tela.soAdmin && !admin ? null : (
      <NavLink key={tela.para} to={tela.para} end={tela.fim} className={({ isActive }) => `menu__item${isActive ? " menu__item--ativo" : ""}`}>
        <Icone nome={tela.icone} />
        <span>{tela.rotulo}</span>
        {tela.para === "/notificacoes" && naoLidas > 0 ? <span className="menu__conta-de-avisos" aria-label={`${naoLidas} não lidas`}>{naoLidas > 99 ? "99+" : naoLidas}</span> : null}
      </NavLink>
    );
  return (
    <div className="painel">
      <aside className="menu">
        <Marca clara />
        <nav aria-label="Telas">{TELAS.map(item)}</nav>
        <nav aria-label="Conta" className="menu__fim">
          {CONTA.map(item)}
        </nav>
        <div className="menu__conta">
          <strong>{nome}</strong>
          <span>{acesso}</span>
          <button type="button" className="menu__sair" onClick={sair}>
            <Icone nome="sair" tamanho={16} /> Sair
          </button>
        </div>
      </aside>
      <main className="painel__tela">
        <Outlet />
      </main>
    </div>
  );
}
