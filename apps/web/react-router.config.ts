import type { Config } from "@react-router/dev/config";

export default {
  // Aplicativo de quem já entrou: não precisa aparecer no Google nem de servidor Node. O build sai como arquivos
  // estáticos (um index.html que carrega o app), publicado do mesmo jeito que o site.
  ssr: false,
} satisfies Config;
