import { NOME_DO_GRUPO, type InsumoDoEstoque } from '@talhio/shared';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Alert, KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { BarraDeStatus } from '@/shared/components/BarraDeStatus';
import { CabecalhoTela } from '@/shared/components/CabecalhoTela';
import { Carregando, ErroComTentarDeNovo } from '@/shared/components/estado-tela';
import { Opcoes } from '@/shared/components/Opcoes';
import { cores, fontes, MARGEM_TELA } from '@/shared/theme/tokens';

import { useFormularioDoInsumo } from '../hooks/useFormularioDoInsumo';
import { useApagarInsumo, useEditarInsumo, useEstoque } from '../hooks/useGestao';

const GRUPOS = (['semente', 'fertilizante', 'defensivo', 'outro'] as const).map((valor) => ({ valor, rotulo: NOME_DO_GRUPO[valor] }));

/** Corrigir um insumo do estoque (nome, grupo, unidade, mínimo, conversões) ou apagá-lo com as compras. */
export function EditarInsumoScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { insumos, carregando, erro, atualizar } = useEstoque();
  const insumo = insumos.find((i) => i.id === id);
  return (
    <KeyboardAvoidingView style={styles.tela} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      {carregando ? (
        <View style={styles.corpo}>
          <CabecalhoTela voltar titulo="Editar insumo" />
          <Carregando />
        </View>
      ) : erro || !insumo ? (
        <View style={styles.corpo}>
          <CabecalhoTela voltar titulo="Editar insumo" />
          <ErroComTentarDeNovo mensagem="Não encontrei este insumo." aoTentar={atualizar} />
        </View>
      ) : (
        <Formulario key={insumo.id} insumo={insumo} />
      )}
      <BarraDeStatus sobre="verde" />
    </KeyboardAvoidingView>
  );
}

function Formulario({ insumo }: { insumo: InsumoDoEstoque }) {
  const router = useRouter();
  const { bottom } = useSafeAreaInsets();
  const form = useFormularioDoInsumo(insumo);
  const editar = useEditarInsumo();
  const apagar = useApagarInsumo();
  const salvando = editar.salvando || apagar.salvando;
  const desligado = !form.pronto || salvando;

  const salvar = () =>
    editar.fazer(
      { id: insumo.id, edicao: form.montar() },
      {
        onSuccess: () => router.back(),
        onError: (falha) => Alert.alert('Não consegui salvar', falha.message),
      },
    );
  const perguntarSeApaga = () =>
    Alert.alert(`Apagar ${insumo.nome}?`, 'As compras dele saem do estoque e o custo dele sai dos lançamentos. Se algum plano da safra usa este nome, ele volta à lista sem compras.', [
      { text: 'Cancelar', style: 'cancel' },
      {
        text: 'Apagar',
        style: 'destructive',
        onPress: () =>
          apagar.fazer(insumo.id, {
            onSuccess: () => router.back(),
            onError: (falha) => Alert.alert('Não consegui apagar', falha.message),
          }),
      },
    ]);

  return (
    <ScrollView
      contentContainerStyle={{
        flexGrow: 1,
        paddingBottom: Math.max(bottom, 16) + 16,
      }}
      keyboardShouldPersistTaps="handled"
    >
      <CabecalhoTela voltar titulo="Editar insumo" subtitulo={insumo.nome} />
      <View style={styles.corpo}>
        <Text style={styles.rotulo}>Nome</Text>
        <TextInput value={form.nome} onChangeText={form.setNome} style={styles.campo} />
        <Text style={styles.ajuda}>Os planos escritos com o nome antigo continuam achando este insumo.</Text>

        <Text style={styles.rotulo}>Grupo</Text>
        <Opcoes opcoes={GRUPOS} valor={form.grupo} aoEscolher={form.setGrupo} />

        <Text style={styles.rotulo}>Unidade do estoque</Text>
        <Opcoes opcoes={form.unidades.map((u) => ({ valor: u, rotulo: u }))} valor={form.unidade} aoEscolher={form.setUnidade} />
        {form.pedeFator ? (
          <>
            <Text style={styles.rotulo}>
              Quantos {form.unidade} há em 1 {form.unidadeAntiga}
            </Text>
            <TextInput
              value={form.fator}
              onChangeText={form.setFator}
              keyboardType="decimal-pad"
              placeholder={form.unidade === 'kg' && form.unidadeAntiga === 't' ? '1.000' : 'Ex.: 40'}
              placeholderTextColor={cores.textoSuave}
              style={styles.campo}
            />
            <Text style={styles.ajuda}>
              As compras e os lançamentos estão em {form.unidadeAntiga}. Com isto eles são convertidos para {form.unidade}, junto com o preço e o mínimo.
            </Text>
          </>
        ) : null}

        {form.semente ? (
          <>
            <Text style={styles.rotulo}>Sementes em cada {form.unidade}</Text>
            <TextInput value={form.sementes} onChangeText={form.setSementes} keyboardType="number-pad" placeholder="Ex.: 5.000.000" placeholderTextColor={cores.textoSuave} style={styles.campo} />
            <Text style={styles.ajuda}>O plano diz sementes por hectare. Sem isto o Talhio não dá baixa da semente.</Text>
          </>
        ) : form.baseDaDose ? (
          <>
            <Text style={styles.rotulo}>
              Quantos {form.baseDaDose} em cada {form.unidade}
            </Text>
            <TextInput
              value={form.porUnidade}
              onChangeText={form.setPorUnidade}
              keyboardType="decimal-pad"
              placeholder={form.baseDaDose === 'kg' ? 'Ex.: 50' : 'Ex.: 20'}
              placeholderTextColor={cores.textoSuave}
              style={styles.campo}
            />
            <Text style={styles.ajuda}>O plano dá a dose em {form.baseDaDose} por hectare. Sem isto o plano não dá baixa deste insumo.</Text>
          </>
        ) : null}

        <Text style={styles.rotulo}>Avisar quando ficar abaixo de (opcional)</Text>
        <TextInput value={form.minimo} onChangeText={form.setMinimo} keyboardType="decimal-pad" placeholder={`Ex.: 100 ${form.unidade}`} placeholderTextColor={cores.textoSuave} style={styles.campo} />

        <Pressable accessibilityRole="button" disabled={desligado} onPress={salvar} style={[styles.principal, desligado && styles.desligado]}>
          <Text style={[styles.principalTexto, desligado && styles.desligadoTexto]}>{editar.salvando ? 'Salvando…' : 'Salvar'}</Text>
        </Pressable>
        <Pressable accessibilityRole="button" disabled={salvando} onPress={perguntarSeApaga} style={styles.apagar}>
          <Text style={styles.apagarTexto}>Apagar este insumo</Text>
        </Pressable>
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  tela: { flex: 1, backgroundColor: cores.fundo },
  corpo: { paddingHorizontal: MARGEM_TELA, paddingTop: 16, gap: 10 },
  rotulo: {
    fontFamily: fontes.rotulo,
    fontSize: 15,
    color: cores.texto,
    marginTop: 8,
  },
  ajuda: {
    fontFamily: fontes.regular,
    fontSize: 13,
    lineHeight: 18,
    color: cores.textoSuave,
    marginTop: -4,
  },
  campo: {
    minHeight: 48,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: cores.campoBorda,
    backgroundColor: cores.campoFundo,
    paddingHorizontal: 14,
    fontFamily: fontes.regular,
    fontSize: 16,
    color: cores.texto,
  },
  principal: {
    height: 52,
    borderRadius: 26,
    backgroundColor: cores.milho,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 12,
  },
  principalTexto: {
    fontFamily: fontes.semi,
    fontSize: 16,
    color: cores.sobreMilho,
  },
  desligado: { backgroundColor: cores.desabilitado },
  desligadoTexto: { color: cores.desabilitadoTexto },
  apagar: { minHeight: 48, alignItems: 'center', justifyContent: 'center' },
  apagarTexto: { fontFamily: fontes.semi, fontSize: 15, color: cores.perigo },
});
