import { fileURLToPath } from "node:url";
import { reactRouter } from "@react-router/dev/vite";
import { defineConfig, loadEnv } from "vite";

/**
 * Em desenvolvimento o navegador fala com `/v1` do próprio endereço e o Vite repassa à API (`VITE_API_ALVO`, por
 * padrão a de produção): assim não depende de a API liberar o `localhost` no CORS. No build publicado o app chama
 * `VITE_API_URL` direto (ver `app/shared/lib/apiClient.ts`).
 */
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), "VITE_");
  const alvo = env.VITE_API_ALVO || "https://api.talhio.com.br";
  return {
    plugins: [reactRouter()],
    resolve: {
      tsconfigPaths: true,
      // O contrato da API é lido do código-fonte (como o app do celular faz), sem depender do `pnpm build` dos pacotes.
      alias: { "@talhio/shared": fileURLToPath(new URL("../../packages/shared/src/index.ts", import.meta.url)) },
    },
    server: { proxy: { "/v1": { target: alvo, changeOrigin: true, ws: true } } },
  };
});
