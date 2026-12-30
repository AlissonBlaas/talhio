import { NOME_DO_MANEJO, TipoDeManejoSchema, type Manejo, type TalhaoDaSafra } from '@talhio/shared';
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

import { useCadernoDoTalhao, useEditarManejo, useEstoque, useLancarManejo } from '../hooks/useGestao';
import { useFormularioDoManejo } from '../hooks/useFormularioDoManejo';
import { AjudaDaArea } from '../components/AjudaDaArea';
import { quantidade } from '../textos';

const TIPOS = TipoDeManejoSchema.options.map((valor) => ({ valor, rotulo: NOME_DO_MANEJO[valor] }));

/**
 * Lançar à mão o que nenhum plano trouxe (distribuidor sem monitor, serviço terceirizado, anotação), CONFIRMAR um
 * plano no talhão (`?planoId=`: os números lançados passam a valer no lugar da estimativa) ou CORRIGIR um lançamento
 * ou uma confirmação (`?manejoId=`).
 */
export function LancarManejoScreen() {
  const { talhaoId, planoId, manejoId } = useLocalSearchParams<{ talhaoId: string; planoId?: string; manejoId?: string }>();
  const { caderno, carregando, erro, atualizar } = useCadernoDoTalhao(talhaoId ?? '');
  const talhao = caderno?.talhao;
  const plano = manejoId
    ? caderno?.manejos.find((m) => m.origem === 'manual' && m.id === manejoId)
    : planoId
      ? caderno?.manejos.find((m) => m.origem === 'plano' && m.planoId === planoId)
      : undefined;
  const procurado = !!(planoId || manejoId);
  return (
    <KeyboardAvoidingView style={styles.tela} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      {carregando ? (
        <View style={styles.corpo}>
          <CabecalhoTela voltar titulo="Lançar manejo" />
          <Carregando />
        </View>
      ) : erro || !talhao || (procurado && !plano) ? (
        <View style={styles.corpo}>
          <CabecalhoTela voltar titulo="Lançar manejo" />
          <ErroComTentarDeNovo mensagem={manejoId && talhao ? 'Este lançamento não existe mais.' : planoId && talhao ? 'Este plano já foi confirmado ou não é deste talhão.' : 'Não consegui abrir este talhão.'} aoTentar={atualizar} />
        </View>
      ) : (
        <Formulario key={plano?.id ?? 'novo'} talhao={talhao} plano={plano} />
      )}
      <BarraDeStatus sobre="verde" />
    </KeyboardAvoidingView>
  );
}

function Formulario({ talhao, plano: inicial }: { talhao: TalhaoDaSafra; plano?: Manejo }) {
  const router = useRouter();
  const { bottom } = useSafeAreaInsets();
  const { insumos } = useEstoque();
  const form = useFormularioDoManejo(talhao.id, inicial);
  const { lancar, salvando: lancando } = useLancarManejo();
  const editar = useEditarManejo();
  const salvando = lancando || editar.salvando;
  // Só na confirmação: o manejo do plano (na correção, `inicial` é o lançamento).
  const plano = form.confirmando ? inicial : undefined;
  const disponiveis = insumos.filter((i) => form.grupos.includes(i.grupo) || i.id in form.doses);
  // Dose do plano que não converte para a unidade do estoque (ex.: adubo em sacos sem o peso do saco).
  const semConversao = plano?.insumos.filter((i) => i.insumoId && i.doseNoEstoque === null && i.dose !== null) ?? [];

  const salvar = () => {
    const opcoes = { onSuccess: () => router.back(), onError: (falha: Error) => Alert.alert(form.corrigindo ? 'Não consegui corrigir' : 'Não consegui lançar', falha.message) };
    if (form.corrigindo && inicial) editar.fazer({ id: inicial.id, novo: form.montar() }, opcoes);
    else lancar(form.montar(), opcoes);
  };

  return (
    <ScrollView contentContainerStyle={{ flexGrow: 1, paddingBottom: Math.max(bottom, 16) + 16 }} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
      <CabecalhoTela voltar titulo={plano ? 'Confirmar o que foi feito' : form.corrigindo ? 'Corrigir lançamento' : 'Lançar manejo'} subtitulo={`${talhao.nome} · ${talhao.areaHa.toLocaleString('pt-BR')} ha`} />
      <View style={styles.corpo}>
        {plano ? (
          <Text style={styles.ajuda}>
            {plano.titulo}: confira a área e a dose de verdade. Ao salvar, estes números entram no estoque e no custo no lugar da estimativa do plano.
            {semConversao.length ? ` A dose do plano de ${semConversao.map((i) => i.nome).join(', ')} está em ${semConversao[0]!.unidadeDose} e o estoque em ${semConversao[0]!.unidade}: digite a dose em ${semConversao[0]!.unidade} por hectare.` : ''}
          </Text>
        ) : (
          <>
            <Text style={styles.rotulo}>O que foi feito</Text>
            <Opcoes opcoes={TIPOS} valor={form.tipo} aoEscolher={form.setTipo} />
          </>
        )}

        <CampoDeData rotulo="Quando" valor={form.dia} aoEscolher={form.setDia} maximo={diaIso(new Date())} titulo="Dia do manejo" />

        {form.tipo !== 'observacao' ? (
          <>
            <Text style={styles.rotulo}>Área feita</Text>
            <View style={styles.campoComUnidade}>
              <TextInput value={form.area} onChangeText={form.setArea} keyboardType="decimal-pad" placeholder={form.medindo ? 'Medindo…' : `${talhao.areaHa.toLocaleString('pt-BR')} (o talhão inteiro)`} placeholderTextColor={cores.textoSuave} style={[styles.campo, styles.campoNumero]} />
              <Text style={styles.unidade}>ha</Text>
            </View>
            {plano?.areaFeitaHa ? (
              <Text style={styles.ajuda}>As máquinas do plano cobriram {plano.areaFeitaHa.toLocaleString('pt-BR')} ha deste talhão, pelo caminho delas.</Text>
            ) : (
              <AjudaDaArea medida={form.medida} medindo={form.medindo} daMedida={form.areaDaMedida} aoUsarMedida={form.usarMedida} />
            )}
          </>
        ) : null}

        {form.tipo === 'colheita' ? (
          <>
            <Text style={styles.rotulo}>Produtividade (opcional)</Text>
            <View style={styles.campoComUnidade}>
              <TextInput value={form.produtividade} onChangeText={form.setProdutividade} keyboardType="decimal-pad" placeholder="Ex.: 62" placeholderTextColor={cores.textoSuave} style={[styles.campo, styles.campoNumero]} />
              <Text style={styles.unidade}>sc/ha</Text>
            </View>
            <Text style={styles.rotulo}>Umidade média (opcional)</Text>
            <View style={styles.campoComUnidade}>
              <TextInput value={form.umidade} onChangeText={form.setUmidade} keyboardType="decimal-pad" placeholder="Ex.: 14" placeholderTextColor={cores.textoSuave} style={[styles.campo, styles.campoNumero]} />
              <Text style={styles.unidade}>%</Text>
            </View>
          </>
        ) : null}

        {disponiveis.length ? (
          <>
            <Text style={styles.rotulo}>Insumos usados</Text>
            <Text style={styles.ajuda}>Marque o que entrou e diga a dose por hectare. O total sai do estoque.</Text>
            {disponiveis.map((i) => {
              const marcado = i.id in form.doses;
              return (
                <View key={i.id} style={[styles.insumo, marcado && styles.insumoMarcado]}>
                  <Pressable accessibilityRole="checkbox" accessibilityState={{ checked: marcado }} onPress={() => form.alternarInsumo(i.id)} style={styles.insumoTopo}>
                    <View style={[styles.caixinha, marcado && styles.caixinhaMarcada]}>{marcado ? <Text style={styles.visto}>✓</Text> : null}</View>
                    <Text style={styles.insumoNome}>{i.nome}</Text>
                    <Text style={styles.insumoSaldo}>{i.saldo === null ? 'sem compra' : quantidade(i.saldo, i.unidade)}</Text>
                  </Pressable>
                  {marcado ? (
                    <TextInput
                      value={form.doses[i.id]}
                      onChangeText={(t) => form.mudarDose(i.id, t)}
                      keyboardType="decimal-pad"
                      placeholder={i.grupo === 'semente' ? 'Sementes por hectare' : `Dose em ${i.unidade}/ha`}
                      placeholderTextColor={cores.textoSuave}
                      style={styles.campo}
                      autoFocus={!plano}
                    />
                  ) : null}
                </View>
              );
            })}
          </>
        ) : form.grupos.length && !plano ? (
          <Text style={styles.ajuda}>Nenhum insumo deste tipo no estoque. Cadastre na tela Estoque, com a compra.</Text>
        ) : null}

        <Text style={styles.rotulo}>{form.tipo === 'observacao' ? 'Anotação' : 'Observação (opcional)'}</Text>
        <TextInput
          value={form.observacao}
          onChangeText={form.setObservacao}
          multiline
          placeholder={form.tipo === 'observacao' ? 'Ex.: 2 percevejos por pano de batida na borda leste' : 'Ex.: aplicação terceirizada, vento forte à tarde'}
          placeholderTextColor={cores.textoSuave}
          style={[styles.campo, styles.campoAlto]}
        />

        <Pressable accessibilityRole="button" disabled={!form.pronto || salvando} onPress={salvar} style={[styles.principal, (!form.pronto || salvando) && styles.desligado]}>
          <Text style={[styles.principalTexto, (!form.pronto || salvando) && styles.desligadoTexto]}>{salvando ? 'Salvando…' : plano ? 'Confirmar no caderno' : form.corrigindo ? 'Salvar correção' : 'Salvar no caderno'}</Text>
        </Pressable>
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  tela: { flex: 1, backgroundColor: cores.fundo },
  corpo: { paddingHorizontal: MARGEM_TELA, paddingTop: 16, gap: 10 },
  rotulo: { fontFamily: fontes.rotulo, fontSize: 15, color: cores.texto, marginTop: 8 },
  ajuda: { fontFamily: fontes.regular, fontSize: 13, lineHeight: 18, color: cores.textoSuave, marginTop: -4 },
  campo: { minHeight: 48, borderRadius: 16, borderWidth: 1, borderColor: cores.campoBorda, backgroundColor: cores.campoFundo, paddingHorizontal: 14, fontFamily: fontes.regular, fontSize: 16, color: cores.texto },
  campoComUnidade: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  campoNumero: { flex: 1 },
  unidade: { fontFamily: fontes.medio, fontSize: 16, color: cores.textoSuave },
  campoAlto: { minHeight: 96, paddingTop: 12, textAlignVertical: 'top' },
  insumo: { borderRadius: 18, borderWidth: 1, borderColor: cores.borda, backgroundColor: cores.cartao, padding: 12, gap: 10 },
  insumoMarcado: { borderColor: cores.primario },
  insumoTopo: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 44 },
  caixinha: { width: 26, height: 26, borderRadius: 9, borderWidth: 2, borderColor: cores.bordaForte, alignItems: 'center', justifyContent: 'center' },
  caixinhaMarcada: { backgroundColor: cores.primario, borderColor: cores.primario },
  visto: { color: cores.sobreEscuro, fontFamily: fontes.rotulo, fontSize: 15 },
  insumoNome: { flex: 1, fontFamily: fontes.medio, fontSize: 15, color: cores.texto },
  insumoSaldo: { fontFamily: fontes.regular, fontSize: 13, color: cores.textoSuave },
  principal: { height: 52, borderRadius: 26, backgroundColor: cores.milho, alignItems: 'center', justifyContent: 'center', marginTop: 12 },
  principalTexto: { fontFamily: fontes.semi, fontSize: 16, color: cores.sobreMilho },
  desligado: { backgroundColor: cores.desabilitado },
  desligadoTexto: { color: cores.desabilitadoTexto },
});
