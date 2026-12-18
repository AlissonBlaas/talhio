import { useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { Alert, KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { CabecalhoTela } from '@/shared/components/CabecalhoTela';
import { Carregando, ErroComTentarDeNovo } from '@/shared/components/estado-tela';
import { cores, fontes, MARGEM_TELA } from '@/shared/theme/tokens';

import { lerNumero } from '../hooks/useFormularioDoManejo';
import { useEstoque, useRegistrarEntrada } from '../hooks/useGestao';
import { quantidade, reaisComCentavos } from '../textos';

/** Entrada de compra no estoque: quantidade, preço por unidade (refaz o preço médio) e de quem foi comprado. */
export function RegistrarCompraScreen() {
  const { insumoId } = useLocalSearchParams<{ insumoId: string }>();
  const router = useRouter();
  const { bottom } = useSafeAreaInsets();
  const { insumos, carregando, erro, atualizar } = useEstoque();
  const { registrar, salvando } = useRegistrarEntrada();
  const [qtd, setQtd] = useState('');
  const [preco, setPreco] = useState('');
  const [descricao, setDescricao] = useState('');
  const insumo = insumos.find((i) => i.id === insumoId);
  const quantidadeLida = lerNumero(qtd);

  const salvar = () => {
    if (!insumo || quantidadeLida === null) return;
    registrar(
      { insumoId: insumo.id, quantidade: quantidadeLida, precoUnitario: lerNumero(preco), descricao: descricao.trim() || null },
      { onSuccess: () => router.back(), onError: (falha) => Alert.alert('Não consegui registrar', falha.message) },
    );
  };

  return (
    <KeyboardAvoidingView style={styles.tela} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView contentContainerStyle={{ flexGrow: 1, paddingBottom: Math.max(bottom, 16) + 16 }} keyboardShouldPersistTaps="handled">
        <CabecalhoTela voltar titulo="Registrar compra" subtitulo={insumo?.nome} />
        <View style={styles.corpo}>
          {carregando ? (
            <Carregando />
          ) : erro || !insumo ? (
            <ErroComTentarDeNovo mensagem="Não encontrei este insumo." aoTentar={atualizar} />
          ) : (
            <>
              <Text style={styles.saldo}>
                {insumo.saldo === null ? 'Nenhuma compra lançada ainda. A partir desta, o Talhio calcula o saldo e avisa quando for faltar.' : `Em estoque agora: ${quantidade(insumo.saldo, insumo.unidade)}`}
                {insumo.precoMedio !== null ? ` · preço médio ${reaisComCentavos(insumo.precoMedio)}/${insumo.unidade}` : ''}
              </Text>
              <Text style={styles.rotulo}>Quantidade ({insumo.unidade})</Text>
              <TextInput value={qtd} onChangeText={setQtd} keyboardType="decimal-pad" placeholder={`Ex.: 1.000 ${insumo.unidade}`} placeholderTextColor={cores.textoSuave} style={styles.campo} autoFocus />
              <Text style={styles.rotulo}>Preço por {insumo.unidade} (opcional)</Text>
              <TextInput value={preco} onChangeText={setPreco} keyboardType="decimal-pad" placeholder="Ex.: 28,50" placeholderTextColor={cores.textoSuave} style={styles.campo} />
              <Text style={styles.rotulo}>De onde veio (opcional)</Text>
              <TextInput value={descricao} onChangeText={setDescricao} placeholder="Ex.: Coop. Tritícola, nota 1502" placeholderTextColor={cores.textoSuave} style={styles.campo} />
              <Pressable accessibilityRole="button" disabled={quantidadeLida === null || salvando} onPress={salvar} style={[styles.principal, (quantidadeLida === null || salvando) && styles.desligado]}>
                <Text style={[styles.principalTexto, (quantidadeLida === null || salvando) && styles.desligadoTexto]}>{salvando ? 'Salvando…' : 'Somar ao estoque'}</Text>
              </Pressable>
            </>
          )}
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  tela: { flex: 1, backgroundColor: cores.fundo },
  corpo: { paddingHorizontal: MARGEM_TELA, paddingTop: 16, gap: 10 },
  saldo: { fontFamily: fontes.regular, fontSize: 14, lineHeight: 20, color: cores.textoMedio },
  rotulo: { fontFamily: fontes.rotulo, fontSize: 15, color: cores.texto, marginTop: 8 },
  campo: { minHeight: 48, borderRadius: 16, borderWidth: 1, borderColor: cores.campoBorda, backgroundColor: cores.campoFundo, paddingHorizontal: 14, fontFamily: fontes.regular, fontSize: 16, color: cores.texto },
  principal: { height: 52, borderRadius: 26, backgroundColor: cores.milho, alignItems: 'center', justifyContent: 'center', marginTop: 12 },
  principalTexto: { fontFamily: fontes.semi, fontSize: 16, color: cores.sobreMilho },
  desligado: { backgroundColor: cores.desabilitado },
  desligadoTexto: { color: cores.desabilitadoTexto },
});
