import type { ReactNode } from "react";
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

import { PrecoDoDiesel } from "@/features/ajustes";
import { PermissaoDaIa } from "@/features/assistente";
import {
  PassoConexao,
  useConexaoDeere,
  useMudarConexao,
} from "@/features/conexao";
import { ExcluirConta } from "@/features/conta";
import { LinksLegais } from "@/features/legal";
import { PassoWhatsapp } from "@/features/whatsapp";
import { BarraDeStatus } from "@/shared/components/BarraDeStatus";
import { CabecalhoTela } from "@/shared/components/CabecalhoTela";
import { useSessao } from "@/shared/lib/sessao";
import { cores, fontes, MARGEM_TELA } from "@/shared/theme/tokens";

const PAPEL = { admin: "Administrador", leitura: "Só consulta" } as const;

/** Moldura de cada tela aberta pela lista da Config: topo verde com voltar e o conteúdo num cartão. */
function TelaDeAjuste({
  titulo,
  subtitulo,
  aoAtualizar,
  children,
  depois,
}: {
  titulo: string;
  subtitulo: string;
  aoAtualizar?: () => void;
  children: ReactNode;
  depois?: ReactNode;
}) {
  const { top, bottom } = useSafeAreaInsets();
  return (
    <View style={styles.tela}>
      <ScrollView
        contentContainerStyle={[
          styles.conteudo,
          { paddingBottom: Math.max(bottom, 16) + 16 },
        ]}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        automaticallyAdjustKeyboardInsets
        refreshControl={
          aoAtualizar ? (
            <RefreshControl
              progressViewOffset={top}
              refreshing={false}
              onRefresh={aoAtualizar}
              tintColor={cores.milho}
            />
          ) : undefined
        }
      >
        <CabecalhoTela voltar titulo={titulo} subtitulo={subtitulo} />
        <View style={styles.corpo}>
          <View style={styles.cartao}>{children}</View>
          {depois}
        </View>
      </ScrollView>
      <BarraDeStatus sobre="verde" />
    </View>
  );
}

/** Config > John Deere: conectar, escolher organizações, liberar acesso e desconectar. */
export function ConfigJohnDeereScreen() {
  const sessao = useSessao();
  const { conexao, atualizar } = useConexaoDeere();
  const { desconectar, desconectando } = useMudarConexao();
  const admin = sessao.status === "logado" && sessao.usuario.papel === "admin";
  const podeDesconectar =
    admin && conexao?.modo === "deere" && conexao.estado !== "desconectado";
  const confirmarDesconexao = () =>
    Alert.alert(
      "Desconectar a John Deere?",
      "O Talhio deixa de ler as máquinas e os talhões desta fazenda até você conectar de novo.",
      [
        { text: "Cancelar", style: "cancel" },
        { text: "Desconectar", style: "destructive", onPress: desconectar },
      ],
    );
  return (
    <TelaDeAjuste
      titulo="John Deere"
      subtitulo="De onde vêm máquinas, talhões e horas"
      aoAtualizar={atualizar}
      depois={
        <>
          {podeDesconectar ? (
            <Pressable
              accessibilityRole="button"
              disabled={desconectando}
              onPress={confirmarDesconexao}
              style={styles.perigo}
            >
              <Text style={styles.perigoTexto}>
                {desconectando ? "Desconectando…" : "Desconectar a John Deere"}
              </Text>
            </Pressable>
          ) : null}
          <Text style={styles.nota}>
            O Talhio é compatível com o John Deere Operations Center. É um
            produto independente, sem patrocínio nem endosso da Deere & Company.
          </Text>
        </>
      }
    >
      <PassoConexao />
    </TelaDeAjuste>
  );
}

/** Config > WhatsApp: número da fazenda, código, grupo, teste e desconectar. */
export function ConfigWhatsappScreen() {
  return (
    <TelaDeAjuste
      titulo="WhatsApp"
      subtitulo="O grupo que recebe relatórios, escala e avisos"
    >
      <PassoWhatsapp />
    </TelaDeAjuste>
  );
}

/** Config > Preço do diesel: transforma os litros dos relatórios em reais. */
export function ConfigDieselScreen() {
  return (
    <TelaDeAjuste
      titulo="Preço do diesel"
      subtitulo="Usado no custo dos relatórios"
    >
      <PrecoDoDiesel />
    </TelaDeAjuste>
  );
}

/** Config > Minha conta: quem está logado, privacidade e termos. Sair fica no menu da conta. */
export function ConfigContaScreen() {
  const sessao = useSessao();
  const usuario = sessao.status === "logado" ? sessao.usuario : null;
  return (
    <TelaDeAjuste
      titulo="Minha conta"
      subtitulo="Quem está usando o Talhio neste celular"
      depois={
        <>
          <ExcluirConta />
          <LinksLegais aviso="Para pedir uma cópia dos seus dados, escreva para suporte@talhio.com.br." />
        </>
      }
    >
      <Linha rotulo="Nome" valor={usuario?.nome ?? "—"} />
      <Linha rotulo="E-mail" valor={usuario?.email ?? "—"} />
      <Linha
        rotulo="Acesso"
        valor={
          usuario
            ? usuario.dono
              ? "Dono da fazenda"
              : PAPEL[usuario.papel]
            : "—"
        }
      />
      <PermissaoDaIa />
    </TelaDeAjuste>
  );
}

function Linha({
  rotulo,
  valor,
  ultima,
}: {
  rotulo: string;
  valor: string;
  ultima?: boolean;
}) {
  return (
    <View style={[styles.linha, !ultima && styles.linhaBorda]}>
      <Text style={styles.linhaRotulo}>{rotulo}</Text>
      <Text style={styles.linhaValor} numberOfLines={1}>
        {valor}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  tela: { flex: 1, backgroundColor: cores.fundo },
  conteudo: { gap: 18, flexGrow: 1 },
  corpo: { paddingHorizontal: MARGEM_TELA, gap: 16 },
  cartao: {
    backgroundColor: cores.cartao,
    borderWidth: 1,
    borderColor: cores.borda,
    borderRadius: 26,
    padding: 18,
    gap: 14,
  },
  linha: {
    flexDirection: "row",
    justifyContent: "space-between",
    gap: 16,
    paddingBottom: 12,
  },
  linhaBorda: { borderBottomWidth: 1, borderBottomColor: cores.borda },
  linhaRotulo: {
    fontFamily: fontes.regular,
    fontSize: 15,
    color: cores.textoSuave,
  },
  linhaValor: {
    flex: 1,
    textAlign: "right",
    fontFamily: fontes.rotuloLeve,
    fontSize: 15,
    color: cores.texto,
  },
  perigo: {
    minHeight: 48,
    borderRadius: 24,
    borderWidth: 2,
    borderColor: cores.perigo,
    alignItems: "center",
    justifyContent: "center",
  },
  perigoTexto: {
    fontFamily: fontes.rotulo,
    fontSize: 16,
    color: cores.perigoTexto,
  },
  nota: {
    fontFamily: fontes.regular,
    fontSize: 13,
    lineHeight: 18,
    color: cores.textoSuave,
    textAlign: "center",
  },
});
