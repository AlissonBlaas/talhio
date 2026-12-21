import { useRouter } from "expo-router";
import { Pressable, StyleSheet, Text, View } from "react-native";

import { AvisoDeInsumo, ResumoSemanal } from "@/features/ajustes";
import { useWhatsapp } from "@/features/whatsapp";
import { useSessao } from "@/shared/lib/sessao";
import { cores, fontes } from "@/shared/theme/tokens";

import { usePreferenciasDeAviso } from "../hooks/usePreferenciasDeAviso";
import { AvisosQueRecebo } from "./AvisosQueRecebo";

/**
 * Aba "Ajustes" da tela de notificações: tudo o que decide quais avisos chegam, num lugar só. "No meu celular" é a
 * escolha de cada pessoa; "No grupo do WhatsApp" vale para a fazenda e só aparece para o administrador. Sem props.
 */
export function AjustesDosAvisos() {
  const sessao = useSessao();
  const admin = sessao.status === "logado" && sessao.usuario.papel === "admin";
  // Com API antiga não há escolha por pessoa: a seção some em vez de mostrar um cartão vazio.
  const { disponivel } = usePreferenciasDeAviso();
  return (
    <View style={styles.bloco}>
      {disponivel ? (
        <View style={styles.secao}>
          <Text style={styles.titulo}>No meu celular</Text>
          <View style={styles.cartao}>
            <AvisosQueRecebo />
          </View>
        </View>
      ) : null}
      {admin ? (
        <View style={styles.secao}>
          <Text style={styles.titulo}>No grupo do WhatsApp</Text>
          <View style={styles.cartao}>
            <GrupoDoWhatsapp />
            <ResumoSemanal />
            <AvisoDeInsumo />
          </View>
        </View>
      ) : null}
    </View>
  );
}

/** Para qual grupo vão os avisos, com o caminho para conectar ou trocar na Config. */
function GrupoDoWhatsapp() {
  const router = useRouter();
  const { whatsapp } = useWhatsapp();
  if (!whatsapp || whatsapp.estado === "indisponivel") return null;
  const grupo = whatsapp.estado === "conectado" ? whatsapp.grupo : null;
  const texto = grupo
    ? `Grupo ${grupo.nome}`
    : whatsapp.estado === "conectado"
      ? "Nenhum grupo escolhido: nada é enviado."
      : "WhatsApp não conectado: nada é enviado.";
  return (
    <View style={[styles.grupo, !grupo && styles.grupoFalta]}>
      <View
        style={[
          styles.ponto,
          { backgroundColor: grupo ? cores.online : cores.alertaForte },
        ]}
      />
      <Text
        style={[styles.grupoTexto, !grupo && styles.grupoTextoFalta]}
        numberOfLines={2}
      >
        {texto}
      </Text>
      <Pressable
        accessibilityRole="link"
        onPress={() => router.push("/config/whatsapp")}
        hitSlop={8}
        style={styles.trocar}
      >
        <Text style={[styles.trocarTexto, !grupo && styles.grupoTextoFalta]}>
          {grupo ? "Trocar" : "Resolver"}
        </Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  bloco: { gap: 20 },
  secao: { gap: 8 },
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
    borderRadius: 24,
    padding: 18,
    gap: 14,
  },
  grupo: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    backgroundColor: cores.sucessoFundo,
    borderRadius: 18,
    paddingLeft: 14,
    paddingRight: 6,
    minHeight: 44,
  },
  grupoFalta: { backgroundColor: cores.alertaFundo },
  ponto: { width: 8, height: 8, borderRadius: 4 },
  grupoTexto: {
    flex: 1,
    fontFamily: fontes.medio,
    fontSize: 14,
    lineHeight: 19,
    color: cores.textoSobreSuave,
  },
  grupoTextoFalta: { color: cores.alerta },
  trocar: { minHeight: 44, paddingHorizontal: 10, justifyContent: "center" },
  trocarTexto: {
    fontFamily: fontes.rotulo,
    fontSize: 14,
    color: cores.textoSobreSuave,
    textDecorationLine: "underline",
  },
});
