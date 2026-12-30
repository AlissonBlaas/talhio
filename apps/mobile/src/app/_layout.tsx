import { Outfit_600SemiBold, Outfit_700Bold, Outfit_800ExtraBold } from '@expo-google-fonts/outfit';
import { NunitoSans_400Regular, NunitoSans_400Regular_Italic, NunitoSans_500Medium, NunitoSans_600SemiBold } from '@expo-google-fonts/nunito-sans';
import { QueryClientProvider } from '@tanstack/react-query';
import { useFonts } from 'expo-font';
import { Stack } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { useEffect } from 'react';

import { useMaquinasAoVivo } from '@/features/maquinas';
import { usePushDoApp } from '@/features/notificacoes';
import { ligarFilaDeRegistros } from '@/features/registros';
import { useBarraDeStatusEscuraPorPadrao } from '@/shared/components/BarraDeStatus';
import { ligarCacheGuardado } from '@/shared/lib/cacheGuardado';
import { canalAoVivo } from '@/shared/lib/canalAoVivo';
import { ligarRefetchAutomatico, queryClient } from '@/shared/lib/queryClient';
import { sessao, useSessao } from '@/shared/lib/sessao';

SplashScreen.preventAutoHideAsync();

/** Mantém o canal ao vivo aberto enquanto houver login e joga as máquinas que chegam por ele no cache. */
function CanalAoVivo() {
  useMaquinasAoVivo();
  usePushDoApp();
  useEffect(() => canalAoVivo.ligar(), []);
  return null;
}

export default function RootLayout() {
  const [fontesProntas, erroFontes] = useFonts({
    Outfit_600SemiBold,
    Outfit_700Bold,
    Outfit_800ExtraBold,
    NunitoSans_400Regular,
    NunitoSans_400Regular_Italic,
    NunitoSans_500Medium,
    NunitoSans_600SemiBold,
  });
  const { status } = useSessao();
  const pronto = (fontesProntas || !!erroFontes) && status !== 'carregando';
  const logado = status === 'logado';
  useBarraDeStatusEscuraPorPadrao(pronto);

  useEffect(() => ligarRefetchAutomatico(), []);
  // Antes de ler a sessão: ao entrar, os dados guardados voltam antes de a primeira tela desenhar.
  useEffect(() => ligarCacheGuardado(), []);
  useEffect(() => ligarFilaDeRegistros(), []);
  useEffect(() => void sessao.carregar(), []);
  // Saiu (ou a sessão venceu): nenhum dado da fazenda fica na memória do app.
  useEffect(() => {
    if (status === 'deslogado') queryClient.clear();
  }, [status]);
  useEffect(() => {
    if (pronto) void SplashScreen.hideAsync();
  }, [pronto]);

  if (!pronto) return null;

  // As abas ficam num grupo; telas em tela cheia (mapa, fluxos) empilham por cima delas.
  return (
    <QueryClientProvider client={queryClient}>
      <CanalAoVivo />
      <Stack screenOptions={{ headerShown: false }}>
        {/* Sem login, só existe a tela de entrar; com login, ela some e o app aparece. */}
        <Stack.Protected guard={logado}>
          <Stack.Screen name="(abas)" />
          <Stack.Screen name="mapa" />
          {/* Girar o mapa com o dedo não pode fechar a tela. */}
          <Stack.Screen name="mapa-3d" options={{ gestureEnabled: false }} />
          <Stack.Screen name="filtros-do-mapa" />
          <Stack.Screen name="novo-talhao" />
          <Stack.Screen name="linha-ab" />
          <Stack.Screen name="novo-plano" />
          <Stack.Screen name="planejar" />
          <Stack.Screen name="escala-do-plano" />
          <Stack.Screen name="planos" />
          <Stack.Screen name="fechamento-diesel" />
          <Stack.Screen name="talhoes-arquivados" />
          <Stack.Screen name="ao-vivo" />
          <Stack.Screen name="maquina/[id]" />
          <Stack.Screen name="caminho-da-maquina" />
          <Stack.Screen name="importar" />
          <Stack.Screen name="onboarding" />
          {/* Depois de conectar a John Deere: sem voltar por gesto, sai sozinha quando os dados chegam. */}
          <Stack.Screen name="importando" options={{ gestureEnabled: false, animation: 'fade' }} />
          <Stack.Screen name="config/index" />
          <Stack.Screen name="config/john-deere" />
          <Stack.Screen name="config/whatsapp" />
          <Stack.Screen name="config/diesel" />
          <Stack.Screen name="config/conta" />
          <Stack.Screen name="equipe" />
          <Stack.Screen name="talhoes" />
          <Stack.Screen name="notificacoes" />
          <Stack.Screen name="registros" />
          <Stack.Screen name="registro/[id]" />
          <Stack.Screen name="novo-registro" />
          <Stack.Screen name="gestao/index" />
          <Stack.Screen name="gestao/[id]" />
          <Stack.Screen name="gestao/estoque" />
          <Stack.Screen name="gestao/lancar" />
          <Stack.Screen name="gestao/compra" />
          <Stack.Screen name="gestao/insumo" />
          <Stack.Screen name="gestao/passo-a-passo" />
        </Stack.Protected>
        <Stack.Protected guard={!logado}>
          <Stack.Screen name="login" />
          <Stack.Screen name="cadastro" />
          <Stack.Screen name="convite" />
        </Stack.Protected>
      </Stack>
    </QueryClientProvider>
  );
}
