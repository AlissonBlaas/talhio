import { type RouteConfig, index, layout, route } from "@react-router/dev/routes";

// Arquivos de rota são finos: só reexportam a tela da feature.
export default [
  route("entrar", "routes/entrar.tsx"),
  // Tela cheia, fora da casca: a volta do login da John Deere e a importação que vem depois.
  route("conexao-deere", "routes/conexao-deere.tsx"),
  route("importando", "routes/importando.tsx"),
  // Mostrada DENTRO do aplicativo do celular: sem login e sem API (os dados vêm do aplicativo).
  route("mapa-3d-do-aplicativo", "routes/mapa-do-aplicativo.tsx"),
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
    route("gestao", "routes/gestao.tsx"),
    route("gestao/comecar", "routes/gestao-comecar.tsx"),
    route("gestao/estoque", "routes/gestao-estoque.tsx"),
    route("gestao/compra", "routes/gestao-compra.tsx"),
    route("gestao/insumo", "routes/gestao-insumo.tsx"),
    route("gestao/talhoes/:id", "routes/gestao-caderno.tsx"),
    route("gestao/talhoes/:id/lancar", "routes/gestao-lancar.tsx"),
    route("notificacoes", "routes/notificacoes.tsx"),
    route("registros", "routes/registros.tsx"),
    route("equipe", "routes/equipe.tsx"),
    route("config", "routes/config.tsx"),
  ]),
] satisfies RouteConfig;
