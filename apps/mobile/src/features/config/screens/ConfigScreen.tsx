import type { ConexaoDeere, EstadoWhatsapp } from "@talhio/shared";
import { useRouter } from "expo-router";
import {
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { useAjustes } from "@/features/ajustes";
import { useConexaoDeere } from "@/features/conexao";
import { useWhatsapp } from "@/features/whatsapp";
import { BarraDeStatus } from "@/shared/components/BarraDeStatus";
import { CabecalhoTela } from "@/shared/components/CabecalhoTela";
import { useSessao } from "@/shared/lib/sessao";
import { cores, fontes, MARGEM_TELA } from "@/shared/theme/tokens";

import { GrupoDeAjustes, LinhaDeAjuste } from "../components/ListaDeAjustes";

const PAPEL = { admin: "Administrador", leitura: "Só consulta" } as const;

/** Selo da John Deere na lista: pronto ou o que falta, numa palavra. */
function seloDaDeere(c: ConexaoDeere | null) {
  if (!c) return null;
  if (c.modo === "demonstracao")
    return { texto: "Demonstração", variant: "ok" as const };
  return c.estado === "pronto"
    ? { texto: "Conectada", variant: "ok" as const }
    : {
        texto: c.estado === "desconectado" ? "Desconectada" : "Falta concluir",
        variant: "falta" as const,
      };
}

function seloDoWhatsapp(w: EstadoWhatsapp | null) {
  if (!w || w.estado === "indisponivel") return null;
  if (w.estado === "conectado")
    return w.grupo
      ? { texto: "Conectado", variant: "ok" as const }
      : { texto: "Sem grupo", variant: "falta" as const };
  return {
    texto: w.estado === "desconectado" ? "Desconectado" : "Falta concluir",
    variant: "falta" as const,
  };
}

/**
 * Configurações em lista, por assunto: cada linha abre a tela daquele ajuste. Os avisos (celular e grupo do WhatsApp)
 * ficam na aba Ajustes das notificações; daqui há um atalho para lá. "Sair da conta" fica só no menu da conta.
 */
export function ConfigScreen() {
  // Tela empilhada por cima das abas (aberta pelo menu da conta): sem barra de baixo para reservar espaço.
  const { top, bottom } = useSafeAreaInsets();
  const sessao = useSessao();
  const router = useRouter();
  const { conexao, atualizar } = useConexaoDeere();
  const { whatsapp } = useWhatsapp();
  const { ajustes } = useAjustes();
  const usuario = sessao.status === "logado" ? sessao.usuario : null;
  const admin = usuario?.papel === "admin";
  const preco = ajustes?.precoDoDiesel;
  const grupo = whatsapp?.estado === "conectado" ? whatsapp.grupo : null;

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
            refreshing={false}
            onRefresh={atualizar}
            tintColor={cores.milho}
          />
        }
      >
        <CabecalhoTela
          voltar
          titulo="Configurações"
          subtitulo={
            usuario
              ? `${usuario.nome} · ${usuario.dono ? "Dono da fazenda" : PAPEL[usuario.papel]}`
              : "Conta e conexões da fazenda"
          }
        />
        <View style={styles.corpo}>
          <GrupoDeAjustes titulo="Conexões">
            <LinhaDeAjuste
              rotulo="John Deere"
              apoio="Máquinas, talhões e envio do plano"
              selo={seloDaDeere(conexao)}
              aoTocar={() => router.push("/config/john-deere")}
            />
            <LinhaDeAjuste
              rotulo="WhatsApp"
              apoio={
                grupo
                  ? `Grupo ${grupo.nome}`
                  : "Relatórios e escala no grupo da fazenda"
              }
              selo={seloDoWhatsapp(whatsapp)}
              aoTocar={() => router.push("/config/whatsapp")}
              ultima
            />
          </GrupoDeAjustes>

          <GrupoDeAjustes titulo="Avisos">
            <LinhaDeAjuste
              rotulo="Avisos e notificações"
              apoio="O que chega no seu celular e no grupo do WhatsApp"
              aoTocar={() =>
                router.push({
                  pathname: "/notificacoes",
                  params: { aba: "ajustes" },
                })
              }
              ultima
            />
          </GrupoDeAjustes>

          <GrupoDeAjustes titulo="Fazenda">
            <LinhaDeAjuste
              rotulo="Preço do diesel"
              apoio={
                typeof preco === "number"
                  ? `R$ ${preco.toFixed(2).replace(".", ",")} por litro`
                  : "Para os relatórios mostrarem o custo"
              }
              selo={
                preco === null ? { texto: "Falta", variant: "falta" } : null
              }
              aoTocar={() => router.push("/config/diesel")}
              ultima={!admin}
            />
            {admin ? (
              <LinhaDeAjuste
                rotulo="Pessoas da fazenda"
                apoio="Convidar, mudar o acesso, remover"
                aoTocar={() => router.push("/equipe")}
                ultima
              />
            ) : null}
          </GrupoDeAjustes>

          <GrupoDeAjustes titulo="Cadastros">
            <LinhaDeAjuste
              rotulo="Implementos"
              apoio="O que cada um faz, a largura e em qual máquina está"
              aoTocar={() =>
                router.navigate({
                  pathname: "/maquinas",
                  params: { aba: "implementos" },
                })
              }
            />
            <LinhaDeAjuste
              rotulo="Talhões arquivados"
              apoio="Restaurar um talhão ou apagar de vez"
              aoTocar={() => router.push("/talhoes-arquivados")}
              ultima
            />
          </GrupoDeAjustes>

          <GrupoDeAjustes titulo="Ajuda e conta">
            {admin ? (
              <LinhaDeAjuste
                rotulo="Rever os primeiros passos"
                apoio="John Deere, talhões, WhatsApp, diesel e implementos"
                aoTocar={() => router.push("/onboarding")}
              />
            ) : null}
            {__DEV__ ? (
              // Só em desenvolvimento: ver a tela de importação sem refazer o login da John Deere.
              <LinhaDeAjuste
                rotulo="Ver a tela de importação (dev)"
                apoio="Busca tudo de novo e fecha sozinha"
                aoTocar={() => router.push("/importando?previa=1")}
              />
            ) : null}
            <LinhaDeAjuste
              rotulo="Minha conta"
              apoio="Nome, e-mail, privacidade e termos"
              aoTocar={() => router.push("/config/conta")}
              ultima
            />
          </GrupoDeAjustes>

          <Text style={styles.nota}>
            O Talhio é compatível com o John Deere Operations Center. É um
            produto independente, sem patrocínio nem endosso da Deere & Company.
          </Text>
        </View>
      </ScrollView>
      <BarraDeStatus sobre="verde" />
    </View>
  );
}

const styles = StyleSheet.create({
  tela: { flex: 1, backgroundColor: cores.fundo },
  conteudo: { gap: 18, flexGrow: 1 },
  corpo: { paddingHorizontal: MARGEM_TELA, gap: 20 },
  nota: {
    fontFamily: fontes.regular,
    fontSize: 13,
    lineHeight: 18,
    color: cores.textoSuave,
    textAlign: "center",
  },
});
