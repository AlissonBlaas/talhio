import type { ReactNode } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";

import { Icone } from "@/shared/components/Icone";
import { cores, fontes } from "@/shared/theme/tokens";

/** Um grupo da Config: título e um cartão com as linhas, separadas por um fio. */
export function GrupoDeAjustes({
  titulo,
  children,
}: {
  titulo: string;
  children: ReactNode;
}) {
  return (
    <View style={styles.grupo}>
      <Text style={styles.titulo}>{titulo}</Text>
      <View style={styles.cartao}>{children}</View>
    </View>
  );
}

type Selo = { texto: string; variant: "ok" | "falta" };

type LinhaProps = {
  rotulo: string;
  apoio?: string;
  selo?: Selo | null;
  aoTocar: () => void;
  ultima?: boolean;
};

/** Uma entrada da Config: tocar abre a tela daquele assunto. O selo mostra, de longe, se a conexão está pronta. */
export function LinhaDeAjuste({
  rotulo,
  apoio,
  selo,
  aoTocar,
  ultima,
}: LinhaProps) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={[rotulo, apoio, selo?.texto]
        .filter(Boolean)
        .join(", ")}
      onPress={aoTocar}
      style={({ pressed }) => [
        styles.linha,
        !ultima && styles.linhaBorda,
        pressed && styles.tocada,
      ]}
    >
      <View style={styles.textos}>
        <Text style={styles.rotulo}>{rotulo}</Text>
        {apoio ? (
          <Text style={styles.apoio} numberOfLines={2}>
            {apoio}
          </Text>
        ) : null}
      </View>
      {selo ? (
        <View
          style={[styles.selo, selo.variant === "falta" && styles.seloFalta]}
        >
          <Text
            style={[
              styles.seloTexto,
              selo.variant === "falta" && styles.seloTextoFalta,
            ]}
          >
            {selo.texto}
          </Text>
        </View>
      ) : null}
      <View style={styles.seta}>
        <Icone
          nome="voltar"
          cor={cores.textoSuave}
          tamanho={18}
          espessura={2.2}
        />
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  grupo: { gap: 8 },
  titulo: {
    fontFamily: fontes.titulo,
    fontSize: 20,
    lineHeight: 24,
    color: cores.texto,
  },
  cartao: {
    backgroundColor: cores.cartao,
    borderWidth: 1,
    borderColor: cores.borda,
    borderRadius: 26,
    paddingHorizontal: 18,
  },
  linha: {
    minHeight: 64,
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    paddingVertical: 12,
  },
  linhaBorda: { borderBottomWidth: 1, borderBottomColor: cores.divisor },
  tocada: { opacity: 0.6 },
  textos: { flex: 1, gap: 2 },
  rotulo: {
    fontFamily: fontes.rotulo,
    fontSize: 16,
    lineHeight: 20,
    color: cores.texto,
  },
  apoio: {
    fontFamily: fontes.regular,
    fontSize: 13,
    lineHeight: 18,
    color: cores.textoSuave,
  },
  selo: {
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 3,
    backgroundColor: cores.sucessoFundo,
  },
  seloFalta: { backgroundColor: cores.alertaFundo },
  seloTexto: {
    fontFamily: fontes.rotulo,
    fontSize: 12,
    color: cores.textoSobreSuave,
  },
  seloTextoFalta: { color: cores.alerta },
  seta: { transform: [{ rotate: "180deg" }] },
});
