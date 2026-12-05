/** Dados do site que mudam por ambiente. Vêm do `.env` (ver `.env.example`). */
const env = import.meta.env;

const semBarra = (url: string | undefined) => url?.trim().replace(/\/+$/, "") || null;
const soNumeros = (texto: string | undefined) => texto?.replace(/\D/g, "") || null;

export const site = {
  nome: "Talhio",
  titulo: "Talhio · Da telemetria das máquinas ao relatório pronto no WhatsApp",
  descricao:
    "O Talhio lê a telemetria das máquinas John Deere, cria os talhões e calcula hectares, horas e diesel. A escala e os relatórios chegam prontos no grupo da fazenda no WhatsApp, e o serviço vai para o monitor do trator.",
  /** Endereço público, sem barra no fim. Nulo enquanto o domínio não estiver definido. */
  url: semBarra(env.VITE_URL_DO_SITE),
  /** Endereço do painel no navegador (apps/web). Nulo = o site não mostra "Entrar" nem o botão do painel. */
  painel: semBarra(env.VITE_URL_DO_PAINEL),
  whatsapp: soNumeros(env.VITE_CONTATO_WHATSAPP),
  email: env.VITE_CONTATO_EMAIL?.trim() || null,
};

const MENSAGEM = "Olá! Quero conhecer o Talhio.";

/** Para onde vai o botão de contato: WhatsApp, e-mail ou, sem nenhum dos dois, a seção de contato. */
export const contato = site.whatsapp
  ? { href: `https://wa.me/${site.whatsapp}?text=${encodeURIComponent(MENSAGEM)}`, rotulo: "Falar no WhatsApp", externo: true }
  : site.email
    ? { href: `mailto:${site.email}?subject=${encodeURIComponent("Quero conhecer o Talhio")}`, rotulo: "Enviar e-mail", externo: false }
    : { href: "#contato", rotulo: "Quero testar", externo: false };
