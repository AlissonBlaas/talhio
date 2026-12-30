import type { Notificacao } from "@talhio/shared";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useEffect, useRef, useState } from "react";
import {
  Alert,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { BarraDeStatus } from "@/shared/components/BarraDeStatus";
import { CabecalhoTela } from "@/shared/components/CabecalhoTela";
import {
  Carregando,
  ErroComTentarDeNovo,
} from "@/shared/components/estado-tela";
import { cores, fontes, MARGEM_TELA } from "@/shared/theme/tokens";

import { AjustesDosAvisos } from "../components/AjustesDosAvisos";
import { CartaoNotificacao } from "../components/CartaoNotificacao";
import { rotaDoAviso } from "../hooks/useAvisosAbertos";
import {
  useLimparNotificacoes,
  useMarcarLidas,
  useNotificacoes,
} from "../hooks/useNotificacoes";
import { usePreferenciasDeAviso } from "../hooks/usePreferenciasDeAviso";
import { notificacoesKeys } from '../notificacoes.keys';

type Aba = "avisos" | "ajustes";

/**
 * As notificações em duas abas: "Avisos" (os alertas, do mais novo para o mais antigo; abrir a tela marca tudo como
 * visto) e "Ajustes" (quais avisos chegam no celular e no grupo do WhatsApp). `?aba=ajustes` abre direto nos ajustes.
 */
export function NotificacoesScreen() {
  const { top, bottom } = useSafeAreaInsets();
  const router = useRouter();
  const params = useLocalSearchParams<{ aba?: string }>();
  const [aba, setAba] = useState<Aba>(
    params.aba === "ajustes" ? "ajustes" : "avisos",
  );
  const { itens, naoLidas, carregando, erro, atualizando, atualizar } =
    useNotificacoes();
  const marcar = useMarcarLidas();
  // Os tipos de aviso que a pessoa desligou para si (escolhidos na aba Ajustes).
  const filtros = usePreferenciasDeAviso();
  // Quais eram novas quando a tela abriu: ficam destacadas mesmo depois de marcadas como vistas.
  const novasAoAbrir = useRef<number | null>(null);
  if (novasAoAbrir.current === null && !carregando && !erro)
    novasAoAbrir.current = naoLidas;

  useEffect(() => {
    if (!carregando && !erro && naoLidas > 0) marcar.mutate();
    // Marca uma vez quando a lista chega; chegadas depois (com a tela aberta) entram na próxima abertura.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [carregando, erro]);

  const { limpar, limpando, erro: erroAoLimpar } = useLimparNotificacoes();
  const confirmarLimpeza = () =>
    Alert.alert(
      "Limpar as notificações?",
      "A lista fica vazia só para você. Quando chegar um alerta novo, ele aparece aqui de novo.",
      [
        { text: "Cancelar", style: "cancel" },
        { text: "Limpar", style: "destructive", onPress: limpar },
      ],
    );

  const abrir = (n: Notificacao) => {
    const rota = rotaDoAviso(n);
    if (rota) router.push(rota);
  };

  return (
    <View style={styles.tela}>
      <ScrollView
        contentContainerStyle={[
          styles.conteudo,
          { paddingBottom: Math.max(bottom, 16) + 16 },
        ]}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            progressViewOffset={top}
            refreshing={atualizando}
            onRefresh={atualizar}
            tintColor={cores.milho}
          />
        }
      >
        <CabecalhoTela consultas={[notificacoesKeys.lista()]}
          voltar
          titulo="Notificações"
          subtitulo="Alertas das máquinas e do estoque"
          direita={
            aba === "avisos" && itens.length > 0 ? (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Limpar as notificações"
                accessibilityState={{ busy: limpando }}
                disabled={limpando}
                onPress={confirmarLimpeza}
                style={[styles.limpar, limpando && styles.limpando]}
              >
                <Text style={styles.limparTexto}>
                  {limpando ? "Limpando…" : "Limpar"}
                </Text>
              </Pressable>
            ) : null
          }
        >
          <View style={styles.abas} accessibilityRole="tablist">
            {ABAS.map((opcao) => {
              const ativa = opcao.valor === aba;
              return (
                <Pressable
                  key={opcao.valor}
                  accessibilityRole="tab"
                  accessibilityState={{ selected: ativa }}
                  onPress={() => setAba(opcao.valor)}
                  style={[styles.aba, ativa && styles.abaAtiva]}
                >
                  <Text
                    style={[styles.abaTexto, ativa && styles.abaTextoAtivo]}
                  >
                    {opcao.rotulo}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        </CabecalhoTela>
        <View style={styles.corpo}>
          {aba === "ajustes" ? (
            <AjustesDosAvisos />
          ) : (
            <>
              {erroAoLimpar ? (
                <Text style={styles.erro}>
                  Não deu para limpar agora. Tente de novo.
                </Text>
              ) : null}
              {carregando ? (
                <Carregando />
              ) : erro ? (
                <ErroComTentarDeNovo
                  mensagem="Não consegui ver as notificações agora."
                  aoTentar={atualizar}
                />
              ) : itens.length === 0 ? (
                <View style={styles.vazio}>
                  <Text style={styles.vazioTitulo}>
                    Nenhum alerta por enquanto
                  </Text>
                  <Text style={styles.vazioTexto}>
                    {filtros.desligados > 0
                      ? "Você desligou alguns tipos de aviso em Ajustes: eles não aparecem aqui. "
                      : ""}
                    Quando uma máquina parar no meio do trabalho, ficar sem
                    sinal, estiver com o tanque baixo ou registrar uma falha, ou
                    quando um insumo estiver acabando, o aviso aparece aqui e no
                    seu celular.
                  </Text>
                </View>
              ) : (
                itens.map((n, indice) => (
                  <CartaoNotificacao
                    key={n.id}
                    notificacao={n}
                    nova={indice < (novasAoAbrir.current ?? 0)}
                    aoAbrir={abrir}
                  />
                ))
              )}
            </>
          )}
          {aba === "avisos" && filtros.desligados > 0 && itens.length > 0 ? (
            <Pressable
              accessibilityRole="button"
              onPress={() => setAba("ajustes")}
              style={styles.desligados}
            >
              <Text style={styles.desligadosTexto}>
                {filtros.desligados === 1
                  ? "Você desligou 1 tipo de aviso em Ajustes."
                  : `Você desligou ${filtros.desligados} tipos de aviso em Ajustes.`}
              </Text>
            </Pressable>
          ) : null}
        </View>
      </ScrollView>
      <BarraDeStatus sobre="verde" />
    </View>
  );
}

const ABAS: { valor: Aba; rotulo: string }[] = [
  { valor: "avisos", rotulo: "Avisos" },
  { valor: "ajustes", rotulo: "Ajustes" },
];

const styles = StyleSheet.create({
  tela: { flex: 1, backgroundColor: cores.fundo },
  conteudo: { flexGrow: 1 },
  corpo: { paddingHorizontal: MARGEM_TELA, paddingTop: 16, gap: 10 },
  abas: {
    flexDirection: "row",
    backgroundColor: "rgba(241,242,236,0.14)",
    borderRadius: 999,
    padding: 4,
    gap: 4,
  },
  aba: {
    flex: 1,
    height: 40,
    borderRadius: 999,
    alignItems: "center",
    justifyContent: "center",
  },
  abaAtiva: { backgroundColor: cores.textoSobreEscuro },
  abaTexto: {
    fontFamily: fontes.rotulo,
    fontSize: 15,
    color: cores.textoSobreEscuro,
  },
  abaTextoAtivo: { color: cores.sobreMilho },
  desligados: { minHeight: 44, alignItems: "center", justifyContent: "center" },
  desligadosTexto: {
    fontFamily: fontes.regular,
    fontSize: 13,
    lineHeight: 18,
    color: cores.textoSuave,
    textAlign: "center",
  },
  limpar: {
    minHeight: 44,
    paddingHorizontal: 16,
    borderRadius: 22,
    borderWidth: 1,
    borderColor: "rgba(241,242,236,0.35)",
    alignItems: "center",
    justifyContent: "center",
  },
  limpando: { opacity: 0.5 },
  limparTexto: {
    fontFamily: fontes.rotuloLeve,
    fontSize: 15,
    color: cores.textoSobreEscuro,
  },
  erro: { fontFamily: fontes.medio, fontSize: 14, color: cores.perigoTexto },
  vazio: {
    backgroundColor: cores.cartao,
    borderWidth: 1,
    borderColor: cores.borda,
    borderRadius: 24,
    padding: 22,
    gap: 8,
  },
  vazioTitulo: {
    fontFamily: fontes.titulo,
    fontSize: 19,
    lineHeight: 23,
    color: cores.texto,
  },
  vazioTexto: {
    fontFamily: fontes.regular,
    fontSize: 14,
    lineHeight: 20,
    color: cores.textoMedio,
  },
});
