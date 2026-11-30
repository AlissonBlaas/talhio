import { type RouteConfig, index, layout, route } from "@react-router/dev/routes";

// Arquivos de rota são finos: só reexportam a tela da feature.
export default [
  route("entrar", "routes/entrar.tsx"),
  layout("routes/painel.tsx", [
    index("routes/inicio.tsx"),
    route("talhoes", "routes/talhoes.tsx"),
    route("mapa", "routes/mapa.tsx"),
    route("relatorios", "routes/relatorios.tsx"),
  ]),
] satisfies RouteConfig;
