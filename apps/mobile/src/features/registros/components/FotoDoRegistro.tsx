import { Image } from "expo-image";
import { useState } from "react";
import {
  ActivityIndicator,
  Modal,
  Pressable,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { cores, fontes } from "@/shared/theme/tokens";

import { useFotoDoRegistro } from "../hooks/useFoto";

/** A foto de um registro: miniatura no cartão; tocar abre em tela cheia. Recebe só o id e busca sozinha. */
export function FotoDoRegistro({ registroId }: { registroId: string }) {
  const { top } = useSafeAreaInsets();
  const foto = useFotoDoRegistro(registroId);
  const [aberta, setAberta] = useState(false);

  if (foto.carregando) {
    return (
      <View style={[styles.miniatura, styles.centro]}>
        <ActivityIndicator color={cores.textoMedio} />
      </View>
    );
  }
  if (!foto.uri) {
    return (
      <Pressable
        accessibilityRole="button"
        onPress={foto.tentarDeNovo}
        style={[styles.miniatura, styles.centro]}
      >
        <Text style={styles.aviso}>
          Não consegui abrir a foto. Toque para tentar de novo.
        </Text>
      </Pressable>
    );
  }
  return (
    <>
      <Pressable
        accessibilityRole="imagebutton"
        accessibilityLabel="Foto do registro. Toque para ampliar"
        onPress={() => setAberta(true)}
      >
        <Image
          source={{ uri: foto.uri }}
          style={styles.miniatura}
          contentFit="cover"
        />
      </Pressable>
      <Modal
        visible={aberta}
        animationType="fade"
        onRequestClose={() => setAberta(false)}
        statusBarTranslucent
      >
        <View style={styles.cheia}>
          <Image
            source={{ uri: foto.uri }}
            style={styles.inteira}
            contentFit="contain"
          />
          <Pressable
            accessibilityRole="button"
            onPress={() => setAberta(false)}
            style={[styles.fechar, { top: top + 10 }]}
          >
            <Text style={styles.fecharTexto}>Fechar</Text>
          </Pressable>
        </View>
      </Modal>
    </>
  );
}

const styles = StyleSheet.create({
  miniatura: {
    height: 170,
    borderRadius: 16,
    backgroundColor: cores.campoFundo,
    overflow: "hidden",
  },
  centro: { alignItems: "center", justifyContent: "center", padding: 16 },
  aviso: {
    fontFamily: fontes.regular,
    fontSize: 13,
    lineHeight: 18,
    color: cores.textoMedio,
    textAlign: "center",
  },
  cheia: { flex: 1, backgroundColor: "#000000" },
  inteira: { flex: 1 },
  fechar: {
    position: "absolute",
    right: 16,
    minHeight: 44,
    paddingHorizontal: 18,
    borderRadius: 22,
    backgroundColor: cores.cartao,
    alignItems: "center",
    justifyContent: "center",
  },
  fecharTexto: { fontFamily: fontes.semi, fontSize: 14, color: cores.texto },
});
