import { Image } from "expo-image";
import { useState } from "react";
import {
  ActivityIndicator,
  FlatList,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { cores, fontes } from "@/shared/theme/tokens";

import { useFotoDoRegistro } from "../hooks/useFoto";

/**
 * As fotos de um registro. No cartão cheio: uma fileira de miniaturas (rola para o lado quando são várias). No cartão
 * compacto do mapa: só a primeira, com "+N" quando há mais. Tocar abre a galeria em tela cheia, passando de foto em foto.
 * Recebe só o id e a quantidade; cada foto busca a si mesma.
 */
export function FotoDoRegistro({ registroId, qtd = 1, compacta = false }: { registroId: string; qtd?: number; compacta?: boolean }) {
  const [aberta, setAberta] = useState<number | null>(null);
  const total = Math.max(1, qtd);

  return (
    <>
      {compacta ? (
        <Miniatura registroId={registroId} n={0} compacta mais={total - 1} aoTocar={() => setAberta(0)} />
      ) : total === 1 ? (
        <Miniatura registroId={registroId} n={0} aoTocar={() => setAberta(0)} />
      ) : (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.fileira}>
          {Array.from({ length: total }, (_, n) => (
            <Miniatura key={n} registroId={registroId} n={n} estreita aoTocar={() => setAberta(n)} />
          ))}
        </ScrollView>
      )}
      <Galeria registroId={registroId} total={total} inicio={aberta} aoFechar={() => setAberta(null)} />
    </>
  );
}

function Miniatura({ registroId, n, compacta = false, estreita = false, mais = 0, aoTocar }: { registroId: string; n: number; compacta?: boolean; estreita?: boolean; mais?: number; aoTocar: () => void }) {
  const foto = useFotoDoRegistro(registroId, n);
  const estilo = [styles.miniatura, compacta && styles.compacta, estreita && styles.estreita];

  if (foto.carregando) {
    return (
      <View style={[...estilo, styles.centro]}>
        <ActivityIndicator color={cores.textoMedio} />
      </View>
    );
  }
  if (!foto.uri) {
    return (
      <Pressable accessibilityRole="button" onPress={foto.tentarDeNovo} style={[...estilo, styles.centro]}>
        <Text style={styles.aviso}>{compacta || estreita ? "Foto" : "Não consegui abrir a foto. Toque para tentar de novo."}</Text>
      </Pressable>
    );
  }
  return (
    <Pressable accessibilityRole="imagebutton" accessibilityLabel={`Foto ${n + 1} do registro. Toque para ampliar`} onPress={aoTocar}>
      <Image source={{ uri: foto.uri }} style={estilo} contentFit="cover" />
      {mais > 0 ? (
        <View style={styles.mais}>
          <Text style={styles.maisTexto}>+{mais}</Text>
        </View>
      ) : null}
    </Pressable>
  );
}

function Galeria({ registroId, total, inicio, aoFechar }: { registroId: string; total: number; inicio: number | null; aoFechar: () => void }) {
  const { top } = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const [atual, setAtual] = useState(0);

  return (
    <Modal visible={inicio !== null} animationType="fade" onRequestClose={aoFechar} statusBarTranslucent onShow={() => setAtual(inicio ?? 0)}>
      <View style={styles.cheia}>
        {inicio !== null ? (
          <FlatList
            data={Array.from({ length: total }, (_, n) => n)}
            keyExtractor={(n) => String(n)}
            horizontal
            pagingEnabled
            showsHorizontalScrollIndicator={false}
            initialScrollIndex={inicio}
            getItemLayout={(_, i) => ({ length: width, offset: width * i, index: i })}
            onMomentumScrollEnd={(e) => setAtual(Math.round(e.nativeEvent.contentOffset.x / width))}
            renderItem={({ item }) => <PaginaDaGaleria registroId={registroId} n={item} largura={width} />}
          />
        ) : null}
        {total > 1 ? (
          <View style={[styles.contador, { top: top + 10 }]}>
            <Text style={styles.fecharTexto}>{atual + 1} de {total}</Text>
          </View>
        ) : null}
        <Pressable accessibilityRole="button" onPress={aoFechar} style={[styles.fechar, { top: top + 10 }]}>
          <Text style={styles.fecharTexto}>Fechar</Text>
        </Pressable>
      </View>
    </Modal>
  );
}

function PaginaDaGaleria({ registroId, n, largura }: { registroId: string; n: number; largura: number }) {
  const foto = useFotoDoRegistro(registroId, n);
  return (
    <View style={[styles.pagina, { width: largura }]}>
      {foto.uri ? (
        <Image source={{ uri: foto.uri }} style={styles.inteira} contentFit="contain" />
      ) : foto.carregando ? (
        <ActivityIndicator color="#ffffff" />
      ) : (
        <Pressable accessibilityRole="button" onPress={foto.tentarDeNovo} style={styles.fechar2}>
          <Text style={styles.fecharTexto}>Não abriu. Toque para tentar de novo</Text>
        </Pressable>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  fileira: { gap: 8 },
  miniatura: {
    height: 170,
    borderRadius: 16,
    backgroundColor: cores.campoFundo,
    overflow: "hidden",
  },
  /** Várias fotos: cada uma mais estreita, para ver que há outras ao lado. */
  estreita: { width: 150 },
  /** Quadrada e pequena: a foto no cartão do mapa não toma a tela. Tocar ainda abre em tela cheia. */
  compacta: { height: 84, width: 84, borderRadius: 14, padding: 4 },
  centro: { alignItems: "center", justifyContent: "center", padding: 8 },
  aviso: {
    fontFamily: fontes.regular,
    fontSize: 13,
    lineHeight: 18,
    color: cores.textoMedio,
    textAlign: "center",
  },
  mais: { position: "absolute", right: 6, bottom: 6, minWidth: 28, height: 24, paddingHorizontal: 6, borderRadius: 12, backgroundColor: "rgba(0,0,0,0.65)", alignItems: "center", justifyContent: "center" },
  maisTexto: { fontFamily: fontes.semi, fontSize: 12, color: "#ffffff" },
  cheia: { flex: 1, backgroundColor: "#000000" },
  pagina: { flex: 1, alignItems: "center", justifyContent: "center" },
  inteira: { width: "100%", height: "100%" },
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
  fechar2: { minHeight: 44, paddingHorizontal: 18, borderRadius: 22, backgroundColor: cores.cartao, alignItems: "center", justifyContent: "center" },
  contador: { position: "absolute", left: 16, minHeight: 44, paddingHorizontal: 16, borderRadius: 22, backgroundColor: cores.cartao, alignItems: "center", justifyContent: "center" },
  fecharTexto: { fontFamily: fontes.semi, fontSize: 14, color: cores.texto },
});
