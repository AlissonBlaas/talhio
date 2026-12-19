import { type RouteConfig, index, layout, route } from "@react-router/dev/routes";

// Arquivos de rota são finos: só reexportam a tela da feature.
export default [
  route("entrar", "routes/entrar.tsx"),
  layout("routes/painel.tsx", [
    index("routes/inicio.tsx"),
    route("maquinas", "routes/maquinas.tsx"),
    route("maquinas/:id", "routes/maquina.tsx"),
    route("mapa", "routes/mapa.tsx"),
    route("talhoes", "routes/talhoes.tsx"),
    route("talhoes/novo", "routes/novo-talhao.tsx"),
    route("talhoes/:id/editar", "routes/editar-talhao.tsx"),
    route("talhoes/arquivados", "routes/talhoes-arquivados.tsx"),
    route("relatorios", "routes/relatorios.tsx"),
    route("relatorios/diesel", "routes/fechamento-diesel.tsx"),
    route("escala", "routes/escala.tsx"),
    route("notificacoes", "routes/notificacoes.tsx"),
    route("registros", "routes/registros.tsx"),
    route("equipe", "routes/equipe.tsx"),
    route("config", "routes/config.tsx"),
  ]),
] satisfies RouteConfig;
