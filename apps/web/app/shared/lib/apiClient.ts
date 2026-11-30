import { SessaoSchema } from "@talhio/shared";

import { sessao } from "./sessao";

/**
 * Em desenvolvimento, `/v1` do próprio endereço (o Vite repassa à API; ver `vite.config.ts`). No build publicado, o
 * endereço completo da API: ela precisa ter o endereço deste app em `CORS_ORIGENS`.
 */
const BASE_URL = (import.meta.env.VITE_API_URL as string | undefined) ?? (import.meta.env.DEV ? "/v1" : "https://api.talhio.com.br/v1");

// Publicado, só HTTPS: token e dados da fazenda nunca trafegam em texto aberto.
if (!import.meta.env.DEV && !BASE_URL.startsWith("https://")) throw new Error("VITE_API_URL precisa ser um endereço https:// no app publicado.");

/** Erro da API já traduzido: `codigo` estável para lógica, `mensagem` para a tela. */
export class ApiErro extends Error {
  constructor(
    readonly status: number,
    readonly codigo: string,
    mensagem: string,
  ) {
    super(mensagem);
    this.name = "ApiErro";
  }
}

type Metodo = "GET" | "POST" | "PUT" | "DELETE";
type Opcoes = { /** Rotas de login: não mandam token nem tentam renovar a sessão. */ semLogin?: boolean };

const semConexao = () => new ApiErro(0, "SEM_CONEXAO", "Não foi possível falar com o servidor. Confira a internet.");

async function chamar(metodo: Metodo, caminho: string, corpo: unknown, token: string | null): Promise<{ resposta: Response; dados: unknown }> {
  const headers: Record<string, string> = {};
  if (corpo !== undefined) headers["Content-Type"] = "application/json";
  if (token) headers.Authorization = `Bearer ${token}`;
  try {
    const resposta = await fetch(`${BASE_URL}${caminho}`, { method: metodo, headers, body: corpo !== undefined ? JSON.stringify(corpo) : undefined });
    return { resposta, dados: await resposta.json().catch(() => null) };
  } catch {
    throw semConexao();
  }
}

let renovando: Promise<boolean> | null = null;

/**
 * Troca o token de renovação por uma sessão nova. Várias chamadas que falham ao mesmo tempo esperam a MESMA
 * renovação: o token de renovação é de uso único.
 */
function renovarSessao(): Promise<boolean> {
  renovando ??= emFila(async () => {
    sessao.sincronizar();
    const tokenRenovacao = sessao.tokenRenovacao();
    if (!tokenRenovacao) return false;
    const { resposta, dados } = await chamar("POST", "/auth/renovar", { tokenRenovacao }, null);
    const nova = resposta.ok ? SessaoSchema.safeParse(dados) : null;
    if (!nova?.success) {
      // Sessão vencida, revogada ou pessoa removida da fazenda: volta para a tela de entrar.
      if (resposta.status === 401) sessao.limpar();
      return false;
    }
    sessao.definir(nova.data);
    return true;
  }).finally(() => {
    renovando = null;
  });
  return renovando;
}

/** Uma renovação por vez no navegador inteiro (todas as abas), onde o navegador oferece a trava. */
function emFila(renovar: () => Promise<boolean>): Promise<boolean> {
  return typeof navigator !== "undefined" && navigator.locks ? navigator.locks.request("talhio.renovar", renovar) : renovar();
}

/** Depois de recarregar a página só existe o token de renovação: a primeira chamada já renova antes de ir. */
async function tokenParaChamar(): Promise<string | null> {
  if (!sessao.tokenAcesso() && sessao.tokenRenovacao()) {
    // Não renovou e a sessão continua de pé (servidor ocupado ou sem internet): diz isso, em vez de chamar sem token.
    if (!(await renovarSessao()) && sessao.tokenRenovacao()) throw new ApiErro(503, "SESSAO_NAO_RENOVADA", "Não deu para confirmar a sua sessão agora. Espere um instante e tente de novo.");
  }
  return sessao.tokenAcesso();
}

async function erroDa(resposta: Response, dados: unknown, padrao: string): Promise<ApiErro> {
  const erro = (dados ?? {}) as { codigo?: string; mensagem?: string; message?: string };
  const codigo = erro.codigo ?? (resposta.status === 429 ? "MUITAS_TENTATIVAS" : "ERRO_DESCONHECIDO");
  const texto = erro.mensagem ?? (typeof erro.message === "string" ? erro.message.replace(/^ThrottlerException:\s*/, "") : null);
  return new ApiErro(resposta.status, codigo, texto ?? padrao);
}

async function requisitar(metodo: Metodo, caminho: string, corpo?: unknown, opcoes: Opcoes = {}): Promise<unknown> {
  let { resposta, dados } = await chamar(metodo, caminho, corpo, opcoes.semLogin ? null : await tokenParaChamar());
  // Token de acesso vencido: renova uma vez e repete a chamada.
  if (resposta.status === 401 && !opcoes.semLogin && (await renovarSessao())) {
    ({ resposta, dados } = await chamar(metodo, caminho, corpo, sessao.tokenAcesso()));
  }
  if (!resposta.ok) throw await erroDa(resposta, dados, "Algo deu errado. Tente de novo.");
  return dados;
}

/** Baixa um arquivo (PDF, planilha) com o token da sessão. Devolve o conteúdo e o nome que o servidor sugeriu. */
async function baixarArquivo(caminho: string): Promise<{ arquivo: Blob; nome: string | null }> {
  const buscar = async (token: string | null) => {
    try {
      return await fetch(`${BASE_URL}${caminho}`, { headers: token ? { Authorization: `Bearer ${token}` } : {} });
    } catch {
      throw semConexao();
    }
  };
  let resposta = await buscar(await tokenParaChamar());
  if (resposta.status === 401 && (await renovarSessao())) resposta = await buscar(sessao.tokenAcesso());
  if (!resposta.ok) throw await erroDa(resposta, await resposta.json().catch(() => null), "Não foi possível gerar o arquivo. Tente de novo.");
  const nome = /filename="?([^";]+)"?/.exec(resposta.headers.get("Content-Disposition") ?? "")?.[1] ?? null;
  return { arquivo: await resposta.blob(), nome };
}

/** Único ponto de saída para o backend. As features usam isto dentro de `api/`. */
export const apiClient = {
  get: (caminho: string) => requisitar("GET", caminho),
  post: (caminho: string, corpo: unknown, opcoes?: Opcoes) => requisitar("POST", caminho, corpo, opcoes),
  put: (caminho: string, corpo: unknown) => requisitar("PUT", caminho, corpo),
  apagar: (caminho: string) => requisitar("DELETE", caminho),
  baixar: baixarArquivo,
};
