import { useFocusEffect } from 'expo-router';
import { setStatusBarStyle } from 'expo-status-bar';
import { useCallback, useEffect } from 'react';
import { StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { cores } from '@/shared/theme/tokens';

/** Quantos componentes em foco pedem hora e bateria claras: só volta ao escuro quando o último sai. */
let pedidos = 0;

/**
 * Hora e bateria claras enquanto a tela está em foco (topo verde ou mapa). Conta os pedidos em vez de só ligar e
 * desligar: ao trocar de tela, a que entra pode avisar antes da que sai, e a que sai deixaria tudo escuro.
 */
export function useBarraDeStatusClara() {
  useFocusEffect(
    useCallback(() => {
      pedidos += 1;
      setStatusBarStyle('light');
      return () => {
        pedidos -= 1;
        if (pedidos === 0) setStatusBarStyle('dark');
      };
    }, []),
  );
}

/**
 * Hora e bateria escuras em toda tela que não pede as claras. Só o layout raiz chama. Não pode ser `<StatusBar>` lá: o
 * componente aplica a cor dele um instante DEPOIS de montar e, ao abrir o app no Android, apagava o claro do Início.
 */
export function useBarraDeStatusEscuraPorPadrao(pronto: boolean) {
  useEffect(() => {
    if (pronto && pedidos === 0) setStatusBarStyle('dark');
  }, [pronto]);
}

/**
 * Faixa parada atrás da hora e da bateria, por cima do conteúdo: sem ela, a tela que rola leva o topo verde embora e
 * as letras claras somem no fundo claro. `verde` = telas com o topo verde dentro da rolagem; `mapa` = véu escuro sobre
 * a foto de satélite. Vai DEPOIS do ScrollView ou do mapa, fora dele.
 */
export function BarraDeStatus({ sobre }: { sobre: 'verde' | 'mapa' }) {
  const { top } = useSafeAreaInsets();
  useBarraDeStatusClara();
  return <View pointerEvents="none" style={[styles.faixa, { height: top, backgroundColor: sobre === 'verde' ? cores.mata : cores.veuDaBarraDeStatus }]} />;
}

const styles = StyleSheet.create({
  faixa: { position: 'absolute', top: 0, left: 0, right: 0 },
});
