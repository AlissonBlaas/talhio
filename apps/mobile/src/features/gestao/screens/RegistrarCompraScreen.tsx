import { NOME_DO_GRUPO, type InsumoDoEstoque, type Movimento } from '@talhio/shared';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Alert, KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { BarraDeStatus } from '@/shared/components/BarraDeStatus';
import { CabecalhoTela } from '@/shared/components/CabecalhoTela';
import { CampoDeData } from '@/shared/components/CampoDeData';
import { Carregando, ErroComTentarDeNovo } from '@/shared/components/estado-tela';
import { Opcoes } from '@/shared/components/Opcoes';
import { diaIso } from '@/shared/lib/calendario';
import { cores, fontes, MARGEM_TELA } from '@/shared/theme/tokens';

import { useFormularioDeCompra } from '../hooks/useFormularioDeCompra';
import { useApagarCompra, useEditarCompra, useEstoque, useRegistrarEntrada } from '../hooks/useGestao';
import { quantidade, reaisComCentavos } from '../textos';

const GRUPOS = (['semente', 'fertilizante', 'defensivo', 'outro'] as const).map((valor) => ({ valor, rotulo: NOME_DO_GRUPO[valor] }));

/**
 * Entrada de compra no estoque: de um insumo que já existe ou de um novo. O preço refaz o preço médio. Com
 * `?compraId=` (e o `insumoId` dela), corrige ou apaga uma compra já lançada.
 */
export function RegistrarCompraScreen() {
  const { insumoId, compraId } = useLocalSearchParams<{ insumoId?: string; compraId?: string }>();
  const { insumos, carregando, erro, atualizar } = useEstoque();
  const insumo = insumoId ? insumos.find((i) => i.id === insumoId) : undefined;
  const compra = compraId ? insumo?.movimentos.find((m) => m.id === compraId && m.tipo === 'entrada') : undefined;
  const titulo = compraId ? 'Corrigir compra' : 'Registrar compra';
  return (
    <KeyboardAvoidingView style={styles.tela} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      {insumoId && carregando ? (
        <View style={styles.corpo}>
          <CabecalhoTela voltar titulo={titulo} />
          <Carregando />
        </View>
      ) : insumoId && (erro || !insumo || (compraId && !compra)) ? (
        <View style={styles.corpo}>
          <CabecalhoTela voltar titulo={titulo} />
          <ErroComTentarDeNovo mensagem={compraId ? 'Esta compra não existe mais.' : 'Não encontrei este insumo.'} aoTentar={atualizar} />
        </View>
      ) : (
        // A chave refaz o formulário quando o insumo e a compra chegam: ele começa com os valores dela.
        <Formulario key={`${insumo?.id ?? 'novo'}/${compra?.id ?? ''}`} insumo={insumo} compra={compra} />
      )}
      <BarraDeStatus sobre="verde" />
    </KeyboardAvoidingView>
  );
}

function Formulario({ insumo, compra }: { insumo?: InsumoDoEstoque; compra?: Movimento }) {
  const router = useRouter();
  const { bottom } = useSafeAreaInsets();
  const { registrar, salvando: registrando } = useRegistrarEntrada();
  const editar = useEditarCompra();
  const apagar = useApagarCompra();
  const salvando = registrando || editar.salvando || apagar.salvando;
  const form = useFormularioDeCompra(insumo, compra);
  const desligado = !form.pronto || salvando;
  const depois = { onSuccess: () => router.back(), onError: (falha: Error) => Alert.alert(compra ? 'Não consegui corrigir' : 'Não consegui registrar', falha.message) };

  const salvar = () => {
    if (!form.pronto) return;
    if (compra) editar.fazer({ id: compra.id, compra: form.montarCorrecao() }, depois);
    else registrar(form.montar(), depois);
  };
  const perguntarSeApaga = () => {
    if (!compra) return;
    Alert.alert('Apagar esta compra?', `${quantidade(compra.quantidade, insumo?.unidade ?? '')} de ${insumo?.nome ?? ''}. Ela sai do saldo e do preço médio.`, [
      { text: 'Cancelar', style: 'cancel' },
      { text: 'Apagar', style: 'destructive', onPress: () => apagar.fazer(compra.id, depois) },
    ]);
  };

  return (
    <ScrollView contentContainerStyle={{ flexGrow: 1, paddingBottom: Math.max(bottom, 16) + 16 }} keyboardShouldPersistTaps="handled">
      <CabecalhoTela voltar titulo={compra ? 'Corrigir compra' : 'Registrar compra'} subtitulo={insumo?.nome ?? 'Insumo novo'} />
      <View style={styles.corpo}>
        {compra ? (
          <Text style={styles.saldo}>Corrija o que foi digitado errado. O saldo e o preço médio são refeitos com o número novo.</Text>
        ) : insumo ? (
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

        {compra ? null : form.semente ? (
          <>
            <Text style={styles.rotulo}>Sementes em cada {form.unidade}</Text>
            <TextInput value={form.sementes} onChangeText={form.setSementes} keyboardType="number-pad" placeholder={form.unidade === 'kg' ? 'Ex.: 6.000' : 'Ex.: 5.000.000'} placeholderTextColor={cores.textoSuave} style={styles.campo} />
            <Text style={styles.ajuda}>O plano diz sementes por hectare. Com isto o Talhio sabe quantos {form.unidade} saem do estoque.</Text>
          </>
        ) : form.baseDaDose ? (
          <>
            <Text style={styles.rotulo}>
              Quantos {form.baseDaDose} em cada {form.unidade}
            </Text>
            <TextInput value={form.porUnidade} onChangeText={form.setPorUnidade} keyboardType="decimal-pad" placeholder={form.baseDaDose === 'kg' ? 'Ex.: 50' : 'Ex.: 20'} placeholderTextColor={cores.textoSuave} style={styles.campo} />
            <Text style={styles.ajuda}>
              O plano dá a dose em {form.baseDaDose} por hectare. Com isto o Talhio sabe quantos {form.unidade} saem do estoque.
            </Text>
          </>
        ) : null}
        {compra ? null : (
          <>
            <Text style={styles.rotulo}>Avisar quando ficar abaixo de (opcional)</Text>
            <TextInput value={form.minimo} onChangeText={form.setMinimo} keyboardType="decimal-pad" placeholder={`Ex.: 100 ${form.unidade}`} placeholderTextColor={cores.textoSuave} style={styles.campo} />
          </>
        )}

        <Pressable accessibilityRole="button" disabled={desligado} onPress={salvar} style={[styles.principal, desligado && styles.desligado]}>
          <Text style={[styles.principalTexto, desligado && styles.desligadoTexto]}>{salvando ? 'Salvando…' : compra ? 'Salvar correção' : 'Somar ao estoque'}</Text>
        </Pressable>
        {compra ? (
          <Pressable accessibilityRole="button" disabled={salvando} onPress={perguntarSeApaga} style={styles.apagar}>
            <Text style={styles.apagarTexto}>Apagar esta compra</Text>
          </Pressable>
        ) : null}
      </View>
    </ScrollView>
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
  apagar: { minHeight: 48, alignItems: 'center', justifyContent: 'center' },
  apagarTexto: { fontFamily: fontes.semi, fontSize: 15, color: cores.perigo },
});
