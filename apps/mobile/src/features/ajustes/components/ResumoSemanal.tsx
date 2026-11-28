import { StyleSheet, Switch, Text, View } from 'react-native';

import { useSessao } from '@/shared/lib/sessao';
import { cores, fontes } from '@/shared/theme/tokens';

import { useAjustes } from '../hooks/useAjustes';

/**
 * Liga e desliga o resumo da semana que o Talhio manda sozinho ao grupo do WhatsApp, toda segunda de manhã.
 * Só o administrador muda; os demais veem como está. Com API antiga (sem o ajuste) não aparece. Sem props.
 */
export function ResumoSemanal() {
  const sessao = useSessao();
  const admin = sessao.status === 'logado' && sessao.usuario.papel === 'admin';
  const { ajustes, mudar, salvando, erroAoSalvar } = useAjustes();
  if (ajustes?.resumoSemanal === undefined) return null;
  const ligado = ajustes.resumoSemanal;

  return (
    <View style={styles.bloco}>
      <View style={styles.linha}>
        <View style={styles.textos}>
          <Text style={styles.rotulo}>Resumo da semana no WhatsApp</Text>
          <Text style={styles.apoio}>
            {ligado
              ? 'Toda segunda de manhã o relatório da semana (segunda a domingo) vai sozinho para o grupo da fazenda. Semana sem máquina trabalhando não manda nada.'
              : 'Desligado. O relatório da semana só vai ao grupo quando alguém enviar.'}
          </Text>
        </View>
        <Switch
          accessibilityLabel="Resumo da semana no WhatsApp"
          value={ligado}
          disabled={!admin || salvando}
          onValueChange={(valor) => mudar({ resumoSemanal: valor })}
          trackColor={{ true: cores.primario, false: cores.campoBorda }}
          thumbColor={cores.cartao}
        />
      </View>
      {erroAoSalvar ? <Text style={[styles.apoio, styles.erro]}>Não deu para salvar. Tente de novo.</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  bloco: { gap: 6 },
  linha: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  textos: { flex: 1, gap: 3 },
  rotulo: { fontFamily: fontes.rotulo, fontSize: 16, lineHeight: 20, color: cores.texto },
  apoio: { fontFamily: fontes.regular, fontSize: 13, lineHeight: 18, color: cores.textoMedio },
  erro: { color: cores.perigoTexto },
});
