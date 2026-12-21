import { StyleSheet, Switch, Text, View } from 'react-native';

import { useSessao } from '@/shared/lib/sessao';
import { cores, fontes } from '@/shared/theme/tokens';

import { useAjustes } from '../hooks/useAjustes';

/**
 * Liga e desliga o aviso no grupo do WhatsApp quando um insumo com compra lançada vai faltar. Só o administrador muda;
 * os demais veem como está. O push do mesmo aviso é escolha de cada pessoa (aba Ajustes das notificações). Com API antiga
 * (sem o ajuste) não aparece. Sem props.
 */
export function AvisoDeInsumo() {
  const sessao = useSessao();
  const admin = sessao.status === 'logado' && sessao.usuario.papel === 'admin';
  const { ajustes, mudar, salvando, erroAoSalvar } = useAjustes();
  if (ajustes?.avisoDeInsumoNoGrupo === undefined) return null;
  const ligado = ajustes.avisoDeInsumoNoGrupo;

  return (
    <View style={styles.bloco}>
      <View style={styles.linha}>
        <View style={styles.textos}>
          <Text style={styles.rotulo}>Insumo acabando no WhatsApp</Text>
          <Text style={styles.apoio}>
            {ligado
              ? 'Quando o estoque de um insumo com compra lançada não cobre o que os planos ainda vão usar, ou fica abaixo do mínimo, o aviso vai para o grupo da fazenda.'
              : 'Desligado. O aviso continua chegando no celular de quem não o desligou nos ajustes das notificações.'}
          </Text>
        </View>
        <Switch
          accessibilityLabel="Insumo acabando no WhatsApp"
          value={ligado}
          disabled={!admin || salvando}
          onValueChange={(valor) => mudar({ avisoDeInsumoNoGrupo: valor })}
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
