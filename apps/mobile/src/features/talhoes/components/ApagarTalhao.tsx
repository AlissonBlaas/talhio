import type { Talhao } from '@talhio/shared';
import { Alert, Pressable, StyleSheet, Text } from 'react-native';

import { useConexaoDeere } from '@/features/conexao';
import { useSessao } from '@/shared/lib/sessao';
import { cores, fontes } from '@/shared/theme/tokens';

import { useMudarTalhao } from '../hooks/useMudarTalhao';

/**
 * "Apagar este talhão", para o talhão que NÃO foi desenhado no app (o desenhado apaga pela tela de edição): o que
 * veio de arquivo sai do Talhio e, se o Talhio o criou na John Deere, de lá também; o que veio da própria John Deere é
 * apagado DA CONTA DA FAZENDA. Não tem volta, então a confirmação diz com todas as letras de onde ele sai. Só para o
 * administrador; talhão da John Deere só aparece com ela conectada.
 */
export function ApagarTalhao({ talhao, aoApagar }: { talhao: Talhao; aoApagar?: () => void }) {
  const sessao = useSessao();
  const { conexao } = useConexaoDeere();
  const mudanca = useMudarTalhao();
  const admin = sessao.status === 'logado' && sessao.usuario.papel === 'admin';
  const conectada = conexao?.modo === 'deere' && conexao.estado === 'pronto';
  const daDeere = !talhao.doApp && !talhao.deArquivo;
  if (talhao.doApp || !admin || (daDeere && !conectada)) return null;

  const mensagem = daDeere
    ? `"${talhao.nome}" está na conta John Deere da fazenda e será APAGADO DE LÁ, com o contorno dele. Não dá para desfazer, nem pelo Operations Center.`
    : `"${talhao.nome}" e as linhas dele saem do Talhio${talhao.naDeere ? ' e da conta John Deere da fazenda' : ''}. Não dá para desfazer.`;
  const perguntar = () =>
    Alert.alert('Apagar este talhão?', mensagem, [
      { text: 'Cancelar', style: 'cancel' },
      {
        text: 'Apagar',
        style: 'destructive',
        onPress: () =>
          mudanca.apagar(
            { id: talhao.id, naDeere: true },
            {
              onSuccess: (resultado) => {
                aoApagar?.();
                if (resultado.naDeere === 'recusado') {
                  Alert.alert('Apagado só do Talhio', 'A John Deere não aceitou apagar a cópia dela. Ela continua no Operations Center e volta a aparecer no mapa como talhão da John Deere.');
                }
              },
              onError: (falha) => Alert.alert('Não consegui apagar', falha.message),
            },
          ),
      },
    ]);

  return (
    <Pressable accessibilityRole="button" disabled={mudanca.apagando} onPress={perguntar} style={[styles.botao, mudanca.apagando && styles.esperando]}>
      <Text style={styles.texto}>{mudanca.apagando ? 'Apagando…' : 'Apagar este talhão'}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  botao: { minHeight: 44, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 16 },
  esperando: { opacity: 0.5 },
  texto: { fontFamily: fontes.rotulo, fontSize: 15, color: cores.perigoTexto },
});
