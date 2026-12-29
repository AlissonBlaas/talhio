/** Dados do site que mudam por ambiente. Vêm do `.env` (ver `.env.example`). */
const env = import.meta.env;

const semBarra = (url: string | undefined) => url?.trim().replace(/\/+$/, "") || null;
const soNumeros = (texto: string | undefined) => texto?.replace(/\D/g, "") || null;

export const site = {
  nome: "Talhio",
  titulo: "Talhio · Da telemetria das máquinas ao relatório pronto no WhatsApp",
  descricao:
    "Compatível com o John Deere Operations Center, o Talhio lê a telemetria das máquinas, cria os talhões e calcula hectares, horas e diesel. A escala e os relatórios chegam prontos no grupo da fazenda no WhatsApp, e o serviço vai para o monitor do trator.",
  /** Endereço público, sem barra no fim. Nulo enquanto o domínio não estiver definido. */
  url: semBarra(env.VITE_URL_DO_SITE),
  /** Endereço do painel no navegador (apps/web). Nulo = o site não mostra "Entrar" nem o botão do painel. */
  painel: semBarra(env.VITE_URL_DO_PAINEL),
  whatsapp: soNumeros(env.VITE_CONTATO_WHATSAPP),
  /** O e-mail de contato tem valor padrão: a seção de contato nunca vai ao ar vazia. */
  email: env.VITE_CONTATO_EMAIL?.trim() || "suporte@talhio.com.br",
};

/** O aplicativo publicado nas lojas (no ar desde 26/12/2026). */
export const lojas = [
  { id: "apple", nome: "App Store", chamada: "Baixar na", href: "https://apps.apple.com/br/app/id6835251450" },
  { id: "google", nome: "Google Play", chamada: "Baixar no", href: "https://play.google.com/store/apps/details?id=com.talhio.app" },
] as const;

const MENSAGEM = "Olá! Quero conhecer o Talhio.";

/** Para onde vai o botão de contato: o WhatsApp, se houver; senão, o e-mail. */
export const contato = site.whatsapp
  ? { href: `https://wa.me/${site.whatsapp}?text=${encodeURIComponent(MENSAGEM)}`, rotulo: "Falar no WhatsApp", externo: true }
  : { href: `mailto:${site.email}?subject=${encodeURIComponent("Quero conhecer o Talhio")}`, rotulo: "Enviar e-mail", externo: false };
