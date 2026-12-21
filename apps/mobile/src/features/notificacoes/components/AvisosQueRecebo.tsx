import type { CategoriaDeAviso } from '@talhio/shared';
import { StyleSheet, Switch, Text, View } from 'react-native';

import { cores, fontes } from '@/shared/theme/tokens';

import { usePreferenciasDeAviso } from '../hooks/usePreferenciasDeAviso';

const AVISOS: { categoria: CategoriaDeAviso; nome: string; quando: string }[] = [
  { categoria: 'maquina-parada', nome: 'Máquina parada', quando: 'Quando uma máquina que estava trabalhando fica parada.' },
  { categoria: 'sem-sinal', nome: 'Máquina sem sinal', quando: 'Quando uma máquina que estava trabalhando para de dar sinal.' },
  { categoria: 'combustivel-baixo', nome: 'Combustível baixo', quando: 'Quando o tanque de uma máquina está acabando.' },
  { categoria: 'falha-maquina', nome: 'Falha da máquina', quando: 'Os códigos de falha que a própria máquina registra.' },
  { categoria: 'manutencao', nome: 'Manutenção chegando', quando: 'Quando faltam poucas horas para a revisão de uma máquina.' },
  { categoria: 'insumo', nome: 'Insumo acabando', quando: 'Quando o estoque de um insumo não cobre o que os planos ainda vão usar, ou fica abaixo do mínimo.' },
];

/**
 * Cada pessoa escolhe quais avisos quer receber. Vale só para ela (os outros da fazenda continuam recebendo) e vale
 * para o push e para a lista de notificações. É o corpo da tela de filtros das notificações. Sem props.
 */
export function AvisosQueRecebo() {
  const preferencias = usePreferenciasDeAviso();
  if (!preferencias.disponivel) return null;

  return (
    <View style={styles.bloco}>
      <Text style={styles.apoio}>Vale só para você. Aviso desligado não chega no celular nem aparece na sua lista de notificações.</Text>
      {AVISOS.map((aviso) => (
        <View key={aviso.categoria} style={styles.linha}>
          <View style={styles.textos}>
            <Text style={styles.rotulo}>{aviso.nome}</Text>
            <Text style={styles.apoio}>{aviso.quando}</Text>
          </View>
          <Switch
            accessibilityLabel={aviso.nome}
            value={preferencias.recebe(aviso.categoria)}
            onValueChange={(valor) => preferencias.mudar(aviso.categoria, valor)}
            trackColor={{ true: cores.primario, false: cores.campoBorda }}
            thumbColor={cores.cartao}
          />
        </View>
      ))}
      {preferencias.erroAoSalvar ? <Text style={[styles.apoio, styles.erro]}>Não deu para salvar. Tente de novo.</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  bloco: { gap: 14 },
  linha: { flexDirection: 'row', alignItems: 'center', gap: 14, minHeight: 44 },
  textos: { flex: 1, gap: 3 },
  rotulo: { fontFamily: fontes.rotulo, fontSize: 16, lineHeight: 20, color: cores.texto },
  apoio: { fontFamily: fontes.regular, fontSize: 13, lineHeight: 18, color: cores.textoMedio },
  erro: { color: cores.perigoTexto },
});
