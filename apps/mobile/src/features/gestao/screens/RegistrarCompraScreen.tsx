import { NOME_DO_GRUPO } from '@talhio/shared';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Alert, KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { CabecalhoTela } from '@/shared/components/CabecalhoTela';
import { CampoDeData } from '@/shared/components/CampoDeData';
import { Carregando, ErroComTentarDeNovo } from '@/shared/components/estado-tela';
import { Opcoes } from '@/shared/components/Opcoes';
import { diaIso } from '@/shared/lib/calendario';
import { cores, fontes, MARGEM_TELA } from '@/shared/theme/tokens';

import { useFormularioDeCompra } from '../hooks/useFormularioDeCompra';
import { useEstoque, useRegistrarEntrada } from '../hooks/useGestao';
import { quantidade, reaisComCentavos } from '../textos';

const GRUPOS = (['semente', 'fertilizante', 'defensivo', 'outro'] as const).map((valor) => ({ valor, rotulo: NOME_DO_GRUPO[valor] }));

/** Entrada de compra no estoque: de um insumo que já existe ou de um novo. O preço refaz o preço médio. */
export function RegistrarCompraScreen() {
  const { insumoId } = useLocalSearchParams<{ insumoId?: string }>();
  const router = useRouter();
  const { bottom } = useSafeAreaInsets();
  const { insumos, carregando, erro, atualizar } = useEstoque();
  const { registrar, salvando } = useRegistrarEntrada();
  const insumo = insumoId ? insumos.find((i) => i.id === insumoId) : undefined;
  const form = useFormularioDeCompra(insumo);
  const desligado = !form.pronto || salvando;

  const salvar = () => {
    if (!form.pronto) return;
    registrar(form.montar(), { onSuccess: () => router.back(), onError: (falha) => Alert.alert('Não consegui registrar', falha.message) });
  };

  return (
    <KeyboardAvoidingView style={styles.tela} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView contentContainerStyle={{ flexGrow: 1, paddingBottom: Math.max(bottom, 16) + 16 }} keyboardShouldPersistTaps="handled">
        <CabecalhoTela voltar titulo="Registrar compra" subtitulo={insumo?.nome ?? (insumoId ? undefined : 'Insumo novo')} />
        <View style={styles.corpo}>
          {insumoId && carregando ? (
            <Carregando />
          ) : insumoId && (erro || !insumo) ? (
            <ErroComTentarDeNovo mensagem="Não encontrei este insumo." aoTentar={atualizar} />
          ) : (
            <>
              {insumo ? (
                <Text style={styles.saldo}>
                  {insumo.saldo === null ? 'Nenhuma compra lançada ainda. A partir desta, o Talhio calcula o saldo e avisa quando for faltar.' : `Em estoque agora: ${quantidade(insumo.saldo, insumo.unidade)}`}
                  {insumo.precoMedio !== null ? ` · preço médio ${reaisComCentavos(insumo.precoMedio)}/${insumo.unidade}` : ''}
                </Text>
              ) : (
                <>
                  <Text style={styles.rotulo}>Nome do insumo</Text>
                  <TextInput value={form.nome} onChangeText={form.setNome} placeholder="Ex.: Ureia 45%" placeholderTextColor={cores.textoSuave} style={styles.campo} autoFocus />
                  <Text style={styles.ajuda}>Use o mesmo nome do plano: é por ele que o plano encontra o insumo.</Text>
                  <Text style={styles.rotulo}>Grupo</Text>
                  <Opcoes opcoes={GRUPOS} valor={form.grupo} aoEscolher={form.setGrupo} />
                  <Text style={styles.rotulo}>Unidade do estoque</Text>
                  <Opcoes opcoes={form.unidades.map((u) => ({ valor: u, rotulo: u }))} valor={form.unidade} aoEscolher={form.setUnidade} />
                </>
              )}

              <CampoDeData rotulo="Dia da compra" valor={form.dia} aoEscolher={form.setDia} maximo={diaIso(new Date())} titulo="Dia da compra" />
              <Text style={styles.rotulo}>Quantidade ({form.unidade})</Text>
              <TextInput value={form.qtd} onChangeText={form.setQtd} keyboardType="decimal-pad" placeholder={`Ex.: 1.000 ${form.unidade}`} placeholderTextColor={cores.textoSuave} style={styles.campo} autoFocus={!!insumo} />
              <Text style={styles.rotulo}>Preço por {form.unidade} (opcional)</Text>
              <TextInput value={form.preco} onChangeText={form.setPreco} keyboardType="decimal-pad" placeholder="Ex.: 28,50" placeholderTextColor={cores.textoSuave} style={styles.campo} />
              <Text style={styles.rotulo}>De onde veio (opcional)</Text>
              <TextInput value={form.descricao} onChangeText={form.setDescricao} placeholder="Ex.: Coop. Tritícola, nota 1502" placeholderTextColor={cores.textoSuave} style={styles.campo} />

              {form.semente ? (
                <>
                  <Text style={styles.rotulo}>Sementes em cada {form.unidade}</Text>
                  <TextInput value={form.sementes} onChangeText={form.setSementes} keyboardType="number-pad" placeholder={form.unidade === 'kg' ? 'Ex.: 6.000' : 'Ex.: 5.000.000'} placeholderTextColor={cores.textoSuave} style={styles.campo} />
                  <Text style={styles.ajuda}>O plano diz sementes por hectare. Com isto o Talhio sabe quantos {form.unidade} saem do estoque.</Text>
                </>
              ) : null}
              <Text style={styles.rotulo}>Avisar quando ficar abaixo de (opcional)</Text>
              <TextInput value={form.minimo} onChangeText={form.setMinimo} keyboardType="decimal-pad" placeholder={`Ex.: 100 ${form.unidade}`} placeholderTextColor={cores.textoSuave} style={styles.campo} />

              <Pressable accessibilityRole="button" disabled={desligado} onPress={salvar} style={[styles.principal, desligado && styles.desligado]}>
                <Text style={[styles.principalTexto, desligado && styles.desligadoTexto]}>{salvando ? 'Salvando…' : 'Somar ao estoque'}</Text>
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
  ajuda: { fontFamily: fontes.regular, fontSize: 13, lineHeight: 18, color: cores.textoSuave, marginTop: -4 },
  campo: { minHeight: 48, borderRadius: 16, borderWidth: 1, borderColor: cores.campoBorda, backgroundColor: cores.campoFundo, paddingHorizontal: 14, fontFamily: fontes.regular, fontSize: 16, color: cores.texto },
  principal: { height: 52, borderRadius: 26, backgroundColor: cores.milho, alignItems: 'center', justifyContent: 'center', marginTop: 12 },
  principalTexto: { fontFamily: fontes.semi, fontSize: 16, color: cores.sobreMilho },
  desligado: { backgroundColor: cores.desabilitado },
  desligadoTexto: { color: cores.desabilitadoTexto },
});
