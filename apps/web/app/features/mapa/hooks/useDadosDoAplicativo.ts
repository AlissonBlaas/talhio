import { DadosDoMapa3DSchema, type AvisoDoMapa3D, type DadosDoMapa3D } from "@talhio/shared";
import { useEffect, useState } from "react";

declare global {
  interface Window {
    /** Existe só dentro do aplicativo: manda um texto para ele. */
    ReactNativeWebView?: { postMessage: (texto: string) => void };
    /** O aplicativo chama com a parte dos dados que mudou. */
    receberDoApp?: (dados: unknown) => void;
  }
}

export const avisarAoAplicativo = (aviso: AvisoDoMapa3D) => window.ReactNativeWebView?.postMessage(JSON.stringify(aviso));

/**
 * A conversa com o aplicativo: a página avisa que abriu e guarda o que ele entrega. Só o próprio aplicativo consegue
 * chamar `receberDoApp`; mensagens de outras páginas não são ouvidas. Dado que não confere com o contrato é ignorado.
 */
export function useDadosDoAplicativo() {
  const [dados, setDados] = useState<DadosDoMapa3D>({});
  useEffect(() => {
    window.receberDoApp = (recebido) => {
      const lido = DadosDoMapa3DSchema.safeParse(recebido);
      if (lido.success) setDados((antes) => ({ ...antes, ...lido.data }));
    };
    avisarAoAplicativo({ tipo: "pronto" });
    return () => void delete window.receberDoApp;
  }, []);
  return dados;
}

/** Entrega um arquivo ao aplicativo, que abre o compartilhar do aparelho. */
export async function entregarAoAplicativo(arquivo: Blob) {
  const endereco = await new Promise<string>((certo, falha) => {
    const leitor = new FileReader();
    leitor.onload = () => certo(String(leitor.result));
    leitor.onerror = () => falha(leitor.error ?? new Error("imagem não lida"));
    leitor.readAsDataURL(arquivo);
  });
  avisarAoAplicativo({ tipo: "imagem", base64: endereco.slice(endereco.indexOf(",") + 1) });
}
