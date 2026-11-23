import type { Talhao } from '@talhio/shared';
import { Alert, Pressable, StyleSheet, Text } from 'react-native';

import { useSessao } from '@/shared/lib/sessao';
import { cores, fontes } from '@/shared/theme/tokens';

import { useArquivarTalhao } from '../hooks/useTalhoesArquivados';

/** O que a confirmação diz antes de arquivar: de onde o talhão some e onde ele fica guardado. */
export function avisoDeArquivar(talhao: Pick<Talhao, 'nome' | 'doApp' | 'deArquivo' | 'naDeere'>): string {
  const naDeere = talhao.naDeere === true || (!talhao.doApp && !talhao.deArquivo);
  return `"${talhao.nome}" some do mapa e das listas${naDeere ? ' e fica arquivado também na John Deere' : ''}. Ele vai para Config > Talhões arquivados, de onde pode voltar ou ser apagado de vez.`;
}

/**
 * "Arquivar este talhão", para qualquer talhão (desenhado no app, de arquivo ou da John Deere). No mapa só se
 * arquiva, que tem volta; apagar de vez fica na tela de arquivados. Só para o administrador.
 */
export function ArquivarTalhao({ talhao, aoArquivar }: { talhao: Talhao; aoArquivar?: () => void }) {
  const sessao = useSessao();
  const { arquivar, arquivando } = useArquivarTalhao();
  if (!(sessao.status === 'logado' && sessao.usuario.papel === 'admin')) return null;

  const perguntar = () =>
    Alert.alert('Arquivar este talhão?', avisoDeArquivar(talhao), [
      { text: 'Cancelar', style: 'cancel' },
      {
        text: 'Arquivar',
        onPress: () =>
          arquivar(talhao.id, {
            onSuccess: (resultado) => {
              aoArquivar?.();
              if (resultado.naDeere === 'recusado') {
                Alert.alert('Arquivado só no Talhio', 'A John Deere não aceitou arquivar o talhão dela. No Operations Center ele continua como estava.');
              }
            },
            onError: (falha) => Alert.alert('Não consegui arquivar', falha.message),
          }),
      },
    ]);

  return (
    <Pressable accessibilityRole="button" disabled={arquivando} onPress={perguntar} style={[styles.botao, arquivando && styles.esperando]}>
      <Text style={styles.texto}>{arquivando ? 'Arquivando…' : 'Arquivar este talhão'}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  botao: { minHeight: 44, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 16 },
  esperando: { opacity: 0.5 },
  texto: { fontFamily: fontes.semi, fontSize: 14, color: cores.textoMedio, textDecorationLine: 'underline' },
});
