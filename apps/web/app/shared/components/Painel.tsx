import { Navigate, NavLink, Outlet } from "react-router";

import { useSair } from "~/features/auth";
import { useSessao } from "~/shared/lib/sessao";

import { Carregando } from "./EstadoTela";
import { Marca } from "./Marca";

const PAPEL = { admin: "Administrador", leitura: "Só consulta" } as const;
const TELAS = [
  { para: "/talhoes", rotulo: "Talhões" },
  { para: "/mapa", rotulo: "Mapa" },
  { para: "/relatorios", rotulo: "Relatórios" },
];

/** A casca de quem entrou: menu à esquerda e a tela à direita. Sem sessão, leva para a tela de entrar. */
export function Painel() {
  const sessao = useSessao();
  const sair = useSair();
  if (sessao.status === "carregando") return <Carregando />;
  if (sessao.status === "deslogado") return <Navigate to="/entrar" replace />;
  const { usuario } = sessao;
  return (
    <div className="painel">
      <aside className="menu">
        <Marca clara />
        <nav aria-label="Telas">
          {TELAS.map((tela) => (
            <NavLink key={tela.para} to={tela.para} className={({ isActive }) => `menu__item${isActive ? " menu__item--ativo" : ""}`}>
              {tela.rotulo}
            </NavLink>
          ))}
        </nav>
        <div className="menu__conta">
          <strong>{usuario.nome}</strong>
          <span>{usuario.dono ? "Dono da fazenda" : PAPEL[usuario.papel]}</span>
          <button type="button" className="menu__sair" onClick={sair}>
            Sair
          </button>
        </div>
      </aside>
      <main className="painel__tela">
        <Outlet />
      </main>
    </div>
  );
}
