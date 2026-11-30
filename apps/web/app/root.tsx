import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { useState } from "react";
import { isRouteErrorResponse, Links, Meta, Outlet, Scripts, ScrollRestoration } from "react-router";

import type { Route } from "./+types/root";
import "@fontsource/outfit/600";
import "@fontsource/outfit/700";
import "@fontsource/nunito-sans/400";
import "@fontsource/nunito-sans/600";
import "@fontsource/nunito-sans/700";
import "./web.css";

export const links: Route.LinksFunction = () => [{ rel: "icon", type: "image/svg+xml", href: "/favicon.svg" }];
export const meta: Route.MetaFunction = () => [{ title: "Talhio" }, { name: "robots", content: "noindex" }];

export function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="pt-BR">
      <head>
        <meta charSet="utf-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <meta name="theme-color" content="#15321F" />
        <Meta />
        <Links />
      </head>
      <body>
        {children}
        <ScrollRestoration />
        <Scripts />
      </body>
    </html>
  );
}

/** Enquanto o app carrega no navegador (o HTML publicado é só a casca). */
export function HydrateFallback() {
  return <div className="abrindo">Talhio</div>;
}

export default function App() {
  // Um cliente de dados por aba. Dado da fazenda fica fresco por 30 s; erro de permissão ou de dado não é repetido.
  const [queryClient] = useState(() => new QueryClient({ defaultOptions: { queries: { staleTime: 30_000, retry: (vezes, erro) => vezes < 2 && !(erro instanceof Error && "status" in erro && Number(erro.status) >= 400 && Number(erro.status) < 500) } } }));
  return (
    <QueryClientProvider client={queryClient}>
      <Outlet />
    </QueryClientProvider>
  );
}

export function ErrorBoundary({ error }: Route.ErrorBoundaryProps) {
  const naoEncontrada = isRouteErrorResponse(error) && error.status === 404;
  return (
    <main className="estado estado--pagina">
      <h1>{naoEncontrada ? "Página não encontrada" : "Algo deu errado"}</h1>
      <p>{naoEncontrada ? "O endereço que você abriu não existe no Talhio." : "Recarregue a página. Se continuar, avise quem cuida do Talhio."}</p>
      <a className="botao botao--principal" href="/">
        Voltar ao início
      </a>
    </main>
  );
}
