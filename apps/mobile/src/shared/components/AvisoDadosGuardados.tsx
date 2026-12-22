import { useQueryClient, type QueryKey } from '@tanstack/react-query';
import { useSyncExternalStore } from 'react';
import { StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';

import { ApiErro } from '@/shared/lib/apiClient';
import { cores, fontes } from '@/shared/theme/tokens';

import { Icone } from './Icone';

type Props = {
  /** As consultas que a tela mostra (chaves da fábrica da feature). Vale a mais antiga das que não atualizaram. */
  consultas: readonly QueryKey[];
  style?: StyleProp<ViewStyle>;
};

/** Dado mais velho que isto, enquanto a atualização não chega, já é mostrado com a hora dele. */
const VELHO_MS = 10 * 60_000;

/** "14:32" ou, de outro dia, "21/12 às 14:32", no horário da fazenda. */
function horaDosDados(em: number): string {
  const fuso = { timeZone: 'America/Sao_Paulo' } as const;
  const dia = (t: number) => new Date(t).toLocaleDateString('pt-BR', { ...fuso, day: '2-digit', month: '2-digit' });
  const hora = new Date(em).toLocaleTimeString('pt-BR', { ...fuso, hour: '2-digit', minute: '2-digit' });
  return dia(em) === dia(Date.now()) ? hora : `${dia(em)} às ${hora}`;
}

/**
 * Faixa que aparece quando a tela está mostrando dados que não puderam ser atualizados, com a hora deles. Some sozinha
 * quando a atualização chega. Só lê o estado das consultas: não faz pedido nenhum.
 */
export function AvisoDadosGuardados({ consultas, style }: Props) {
  const queryClient = useQueryClient();
  const cache = queryClient.getQueryCache();
  const texto = useSyncExternalStore(
    (ouvinte) => cache.subscribe(ouvinte),
    () => {
      let pior: { em: number; motivo: string } | null = null;
      for (const chave of consultas) {
        const estado = queryClient.getQueryState(chave);
        if (!estado || estado.data === undefined) continue;
        const falhou = estado.status === 'error';
        const atualizando = estado.fetchStatus === 'fetching' && Date.now() - estado.dataUpdatedAt > VELHO_MS;
        if ((!falhou && !atualizando) || (pior && pior.em <= estado.dataUpdatedAt)) continue;
        const semSinal = estado.error instanceof ApiErro && estado.error.codigo === 'SEM_CONEXAO';
        pior = { em: estado.dataUpdatedAt, motivo: !falhou ? 'Atualizando…' : semSinal ? 'Sem sinal.' : 'Não consegui atualizar.' };
      }
      return pior ? `${pior.motivo} Dados de ${horaDosDados(pior.em)}` : null;
    },
  );
  if (!texto) return null;
  return (
    <View accessibilityLiveRegion="polite" style={[styles.faixa, style]}>
      <Icone nome="atencao" cor={cores.alerta} tamanho={16} espessura={2.2} />
      <Text style={styles.texto}>{texto}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  faixa: { alignSelf: 'flex-start', flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 8, paddingHorizontal: 14, borderRadius: 20, backgroundColor: cores.alertaFundo },
  texto: { flexShrink: 1, fontFamily: fontes.semi, fontSize: 14, lineHeight: 18, color: cores.alerta },
});
