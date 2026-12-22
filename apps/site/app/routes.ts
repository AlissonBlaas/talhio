import { type RouteConfig, index, route } from "@react-router/dev/routes";

export default [
  index("routes/home.tsx"),
  route("privacidade", "routes/privacidade.tsx"),
  route("termos", "routes/termos.tsx"),
  route("excluir-conta", "routes/excluir-conta.tsx"),
  // Arquivos para os buscadores, gerados no build com o endereço do site.
  route("sitemap.xml", "routes/sitemap.ts"),
  route("robots.txt", "routes/robots.ts"),
] satisfies RouteConfig;
