import { useQueryClient } from '@tanstack/react-query';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Surgir } from '@/shared/components/animacoes';
import { Icone } from '@/shared/components/Icone';
import { cores, fontes, MARGEM_TELA } from '@/shared/theme/tokens';

import { TratorAndando } from '../components/TratorAndando';
import { useImportacaoDaFazenda, type EtapaDaImportacao } from '../hooks/useImportacaoDaFazenda';

/** Depois de tudo chegar, o "Tudo pronto" fica na tela esse tempo antes de seguir. */
const PAUSA_NO_FIM_MS = 1400;

/**
 * Aberta logo depois de a fazenda conectar a John Deere (ou trocar de organização): o tratorzinho andando e, embaixo,
 * cada coisa que está sendo importada, marcada quando chega. Sai sozinha quando tudo chegou e volta para onde a pessoa
 * estava (o onboarding segue para o passo dos talhões; a Config mostra a conta conectada).
 */
export function ImportandoScreen() {
  const router = useRouter();
  const { top, bottom } = useSafeAreaInsets();
  // `?previa=1` (atalho de desenvolvimento na Config): busca tudo de novo ao abrir e não fecha sozinha.
  const previa = useLocalSearchParams<{ previa?: string }>().previa === '1';
  const queryClient = useQueryClient();
  // Uma vez, antes de as consultas da tela montarem: assim elas abrem já buscando de novo.
  useState(() => previa && void queryClient.invalidateQueries());
  const { etapas, terminou, prontas, podeSeguirAntes } = useImportacaoDaFazenda();

  const sair = () => (router.canGoBack() ? router.back() : router.replace('/'));
  useEffect(() => {
    if (!terminou || previa) return;
    const t = setTimeout(sair, PAUSA_NO_FIM_MS);
    return () => clearTimeout(t);
    // `sair` muda a cada render; o que importa é só quando termina.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [terminou]);

  return (
    <View style={[styles.tela, { paddingTop: top + 48, paddingBottom: Math.max(bottom, 16) + 16 }]}>
      <View style={styles.centro}>
        <TratorAndando />
        <Text accessibilityRole="header" accessibilityLiveRegion="polite" style={styles.titulo}>
          {terminou ? 'Tudo pronto' : 'Trazendo a sua fazenda'}
        </Text>
        <Text style={styles.apoio}>
          {terminou ? 'Abrindo o Talhio com os dados da John Deere.' : `Isso leva alguns instantes na primeira vez. ${prontas} de ${etapas.length} já chegaram.`}
        </Text>
      </View>

      <View style={styles.lista}>
        {etapas.map((etapa, i) => (
          <Surgir key={etapa.id} ordem={i} modo="leve">
            <Linha etapa={etapa} />
          </Surgir>
        ))}
        <Text style={styles.nota}>Os meses anteriores (horas, combustível e área de cada máquina) continuam chegando por trás e aparecem nos relatórios aos poucos.</Text>
      </View>

      {previa && terminou ? (
        <Pressable accessibilityRole="button" onPress={sair} style={({ pressed }) => [styles.seguir, pressed && { opacity: 0.7 }]}>
          <Text style={styles.seguirTexto}>Fechar a prévia</Text>
        </Pressable>
      ) : null}
      {podeSeguirAntes ? (
        <Pressable accessibilityRole="button" onPress={sair} style={({ pressed }) => [styles.seguir, pressed && { opacity: 0.7 }]}>
          <Text style={styles.seguirTexto}>Entrar enquanto termina</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

function Linha({ etapa }: { etapa: EtapaDaImportacao }) {
  const pronta = etapa.estado === 'pronto';
  const falhou = etapa.estado === 'falhou';
  return (
    <View style={styles.linha} accessible accessibilityLabel={pronta ? etapa.pronto : falhou ? `${etapa.buscando}: não veio agora` : `${etapa.buscando}, aguarde`}>
      <View style={[styles.marca, pronta && styles.marcaPronta]}>
        {pronta ? (
          <Icone nome="confere" cor={cores.sobreMilho} tamanho={14} espessura={3} />
        ) : falhou ? (
          <Icone nome="atencao" cor={cores.milho} tamanho={16} espessura={2.2} />
        ) : (
          <ActivityIndicator size="small" color={cores.milho} />
        )}
      </View>
      <Text style={[styles.linhaTexto, pronta && styles.linhaPronta]} numberOfLines={2}>
        {pronta ? etapa.pronto : falhou ? `${etapa.buscando}: não veio agora, tentamos de novo por trás` : `${etapa.buscando}…`}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  tela: { flex: 1, backgroundColor: cores.mata, paddingHorizontal: MARGEM_TELA },
  centro: { alignItems: 'center', gap: 14 },
  titulo: { marginTop: 18, fontFamily: fontes.titulo, fontSize: 28, lineHeight: 32, color: cores.textoSobreEscuro, textAlign: 'center' },
  apoio: { fontFamily: fontes.regular, fontSize: 15, lineHeight: 22, color: cores.suaveSobreEscuro, textAlign: 'center' },
  lista: { marginTop: 36, gap: 14 },
  linha: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 32 },
  marca: { width: 28, height: 28, borderRadius: 14, alignItems: 'center', justifyContent: 'center', borderWidth: 1.5, borderColor: 'rgba(231,179,31,0.45)' },
  marcaPronta: { backgroundColor: cores.milho, borderColor: cores.milho },
  linhaTexto: { flex: 1, fontFamily: fontes.medio, fontSize: 16, lineHeight: 21, color: cores.suaveSobreEscuro },
  linhaPronta: { color: cores.textoSobreEscuro },
  nota: { marginTop: 6, fontFamily: fontes.italico, fontSize: 13, lineHeight: 19, color: cores.suaveSobreEscuro, opacity: 0.8 },
  seguir: { marginTop: 'auto', minHeight: 52, borderRadius: 26, borderWidth: 2, borderColor: cores.milho, alignItems: 'center', justifyContent: 'center' },
  seguirTexto: { fontFamily: fontes.rotulo, fontSize: 17, color: cores.milho },
});
