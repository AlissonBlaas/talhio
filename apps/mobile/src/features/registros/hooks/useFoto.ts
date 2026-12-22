import { FOTO_BYTES_MAXIMOS } from "@talhio/shared";
import { useQuery } from "@tanstack/react-query";
import { File, Paths } from "expo-file-system";
import { useState } from "react";

import { registrosApi } from "../api/registrosApi";
import { registrosKeys } from "../registros.keys";

/** A foto pronta para enviar: onde ela está no aparelho (para mostrar) e o JPEG em base64 (para o servidor). */
export type FotoEscolhida = { uri: string; base64: string };
type Recusa = "sem-permissao" | "sem-modulo" | "grande-demais" | "falhou";

/** O lado maior da foto enviada, em pontos: dá para ver a folha de perto sem pesar no envio com sinal fraco. */
const LADO_MAXIMO = 1600;

/**
 * Se dá para juntar foto ao registro: o servidor precisa ter onde guardar. Servidor antigo (sem a rota) = não.
 * O botão da foto só aparece com `true`.
 */
export function useFotosDisponiveis(): boolean {
  const consulta = useQuery({
    queryKey: registrosKeys.fotos(),
    queryFn: registrosApi.fotos,
    staleTime: 5 * 60_000,
    retry: false,
  });
  return consulta.data === true;
}

/**
 * Tirar a foto com a câmera ou escolher uma da galeria. A foto é reduzida no aparelho antes de ir. Os módulos de
 * câmera são carregados sob demanda: um aplicativo compilado sem eles continua abrindo e devolve `sem-modulo`.
 */
export function useEscolherFoto() {
  const [abrindo, setAbrindo] = useState(false);
  const escolher = async (
    origem: "camera" | "galeria",
  ): Promise<FotoEscolhida | Recusa | "cancelou"> => {
    setAbrindo(true);
    try {
      let seletor: typeof import("expo-image-picker");
      let redutor: typeof import("expo-image-manipulator");
      try {
        seletor = await import("expo-image-picker");
        redutor = await import("expo-image-manipulator");
      } catch {
        return "sem-modulo";
      }
      if (
        origem === "camera" &&
        !(await seletor.requestCameraPermissionsAsync()).granted
      )
        return "sem-permissao";
      const opcoes = {
        mediaTypes: ["images" as const],
        quality: 0.9,
        exif: false,
      };
      const resultado =
        origem === "camera"
          ? await seletor.launchCameraAsync(opcoes)
          : await seletor.launchImageLibraryAsync(opcoes);
      const escolhida = resultado.canceled ? null : resultado.assets[0];
      if (!escolhida) return "cancelou";
      const reduzir = Math.max(escolhida.width, escolhida.height) > LADO_MAXIMO;
      const pronta = await redutor.manipulateAsync(
        escolhida.uri,
        reduzir
          ? [
              {
                resize:
                  escolhida.width >= escolhida.height
                    ? { width: LADO_MAXIMO }
                    : { height: LADO_MAXIMO },
              },
            ]
          : [],
        {
          compress: 0.6,
          format: redutor.SaveFormat.JPEG,
          base64: true,
        },
      );
      if (!pronta.base64) return "falhou";
      // base64 ocupa 4 letras para cada 3 bytes.
      if ((pronta.base64.length * 3) / 4 > FOTO_BYTES_MAXIMOS)
        return "grande-demais";
      return { uri: pronta.uri, base64: pronta.base64 };
    } catch {
      return "falhou";
    } finally {
      setAbrindo(false);
    }
  };
  return { escolher, abrindo };
}

/** O que dizer quando a foto não veio. */
export const AVISO_DA_FOTO: Record<Recusa, { titulo: string; texto: string }> =
  {
    "sem-permissao": {
      titulo: "Câmera desligada",
      texto:
        "O Talhio não tem permissão para usar a câmera. Libere a câmera do Talhio nos ajustes do celular, ou escolha uma foto da galeria.",
    },
    "sem-modulo": {
      titulo: "Atualize o aplicativo",
      texto:
        "Esta versão do Talhio ainda não tira foto. Atualize o aplicativo e tente de novo.",
    },
    "grande-demais": {
      titulo: "Foto grande demais",
      texto: "Não consegui reduzir essa foto o bastante. Tire outra.",
    },
    falhou: { titulo: "Não consegui pegar a foto", texto: "Tente de novo." },
  };

/**
 * A foto de um registro, como arquivo no aparelho (`uri`). Baixa uma vez com o login e guarda no cache do aparelho:
 * a foto de um registro não muda, então da segunda vez abre sem internet.
 */
export function useFotoDoRegistro(id: string, n = 0) {
  const consulta = useQuery({
    queryKey: registrosKeys.foto(id, n),
    queryFn: async () => {
      // A primeira mantém o nome de arquivo de antes (quem já baixou não baixa de novo).
      const arquivo = new File(Paths.cache, n === 0 ? `registro-${id}.jpg` : `registro-${id}-${n}.jpg`);
      if (arquivo.exists && arquivo.size > 0) return arquivo.uri;
      const bytes = await registrosApi.foto(id, n);
      if (arquivo.exists) arquivo.delete();
      arquivo.create();
      await arquivo.write(bytes);
      return arquivo.uri;
    },
    staleTime: Infinity,
    retry: 1,
  });
  return {
    uri: consulta.data ?? null,
    carregando: consulta.isPending,
    erro: consulta.isError,
    tentarDeNovo: () => void consulta.refetch(),
  };
}
