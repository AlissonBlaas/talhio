import { useRouter, type Href } from 'expo-router';
import { memo } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { useEscala } from '@/features/escala';
import { rotaDoAviso, useAvisosAbertos } from '@/features/notificacoes';
import { Icone, type NomeIcone } from '@/shared/components/Icone';
import { useSouAdmin } from '@/shared/lib/sessao';
import { cores, fontes } from '@/shared/theme/tokens';

/** Quantos avisos cabem antes de o bloco empurrar o mapa para fora da tela; o resto fica na aba. */
const AVISOS_NO_INICIO = 2;

type Item = { chave: string; icone: NomeIcone; titulo: string; grave?: boolean; rota: Href };

/**
 * O que pede alguém agora, logo no topo do Início: escala do dia sem confirmar (só para quem pode confirmar) e os
 * avisos abertos mais graves. Sem nada pendente, não desenha.
 */
export const PrecisaDeAtencao = memo(function PrecisaDeAtencao() {
  const router = useRouter();
  const admin = useSouAdmin();
  const { escala } = useEscala();
  const avisos = useAvisosAbertos();
  const aConfirmar = admin ? (escala?.itens ?? []).filter((i) => i.operador && !i.definida).length : 0;
  const outros = avisos.length - AVISOS_NO_INICIO;

  const itens: Item[] = avisos.slice(0, AVISOS_NO_INICIO).map((n) => ({ chave: n.id, icone: 'atencao', titulo: n.titulo, grave: n.severidade === 'alta', rota: rotaDoAviso(n) ?? '/notificacoes' }));
  if (outros > 0) itens.push({ chave: 'outros', icone: 'sino', titulo: outros === 1 ? 'Mais 1 aviso' : `Mais ${outros} avisos`, rota: '/notificacoes' });
  if (aConfirmar > 0) itens.push({ chave: 'escala', icone: 'calendario', titulo: 'Confirmar a escala de hoje', rota: '/escala' });
  if (itens.length === 0) return null;

  return (
    <View style={styles.bloco}>
      <Text style={styles.titulo}>Precisa de atenção</Text>
      {itens.map((item) => (
        <Pressable key={item.chave} accessibilityRole="button" onPress={() => router.navigate(item.rota)} style={({ pressed }) => [styles.linha, pressed && styles.tocada]}>
          <Icone nome={item.icone} cor={item.grave ? cores.perigo : cores.alerta} tamanho={20} espessura={2.2} />
          <Text style={styles.texto} numberOfLines={2}>
            {item.titulo}
          </Text>
          <Text style={styles.seta}>›</Text>
        </Pressable>
      ))}
    </View>
  );
});

const styles = StyleSheet.create({
  bloco: { backgroundColor: cores.alertaFundo, borderRadius: 26, paddingTop: 16, paddingBottom: 8, paddingHorizontal: 18 },
  titulo: { fontFamily: fontes.titulo, fontSize: 18, lineHeight: 22, color: cores.texto, marginBottom: 4 },
  linha: { minHeight: 48, flexDirection: 'row', alignItems: 'center', gap: 12 },
  tocada: { opacity: 0.6 },
  texto: { flex: 1, fontFamily: fontes.semi, fontSize: 15, lineHeight: 20, color: cores.texto },
  seta: { fontFamily: fontes.regular, fontSize: 24, lineHeight: 26, color: cores.textoMedio },
});
