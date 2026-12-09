import { NOME_DA_OPERACAO_DO_IMPLEMENTO, OPERACOES_DO_IMPLEMENTO, type Implemento, type NovoImplemento, type OperacaoDoImplemento } from '@talhio/shared';
import { useState } from 'react';
import { ActivityIndicator, Alert, KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Icone } from '@/shared/components/Icone';
import { Opcoes } from '@/shared/components/Opcoes';
import { cores, fontes, MARGEM_TELA } from '@/shared/theme/tokens';

const OPERACOES = OPERACOES_DO_IMPLEMENTO.map((valor) => ({ valor, rotulo: NOME_DA_OPERACAO_DO_IMPLEMENTO[valor] }));
const comVirgula = (v: number) => String(v).replace('.', ',');

type Props = {
  /** Nulo = implemento novo. */
  implemento: Implemento | null;
  ocupado: boolean;
  erro: string | null;
  aoSalvar: (dados: NovoImplemento) => void;
  aoApagar: () => void;
  aoFechar: () => void;
};

/**
 * Folha de cadastro do implemento: nome, o que ele faz e a largura de trabalho. A largura é opcional e é informada
 * UMA vez aqui; depois, na máquina, é só escolher o implemento.
 */
export function FormularioDeImplemento({ implemento, ocupado, erro, aoSalvar, aoApagar, aoFechar }: Props) {
  const { bottom } = useSafeAreaInsets();
  const [nome, setNome] = useState(implemento?.nome ?? '');
  const [operacao, setOperacao] = useState<OperacaoDoImplemento | null>(implemento?.operacao ?? null);
  const [largura, setLargura] = useState(implemento?.larguraM ? comVirgula(implemento.larguraM) : '');
  const [tentou, setTentou] = useState(false);

  const larguraM = largura.trim() === '' ? null : Number(largura.replace(',', '.'));
  const larguraValida = larguraM === null || (Number.isFinite(larguraM) && larguraM >= 0.5 && larguraM <= 60);
  // Qual botão espera: o círculo aparece no que foi tocado, e a folha toda fica travada até o servidor responder.
  const [apagando, setApagando] = useState(false);
  const salvar = () => {
    setApagando(false);
    setTentou(true);
    if (nome.trim() && operacao && larguraValida) aoSalvar({ nome: nome.trim(), operacao, larguraM });
  };
  const apagar = () =>
    Alert.alert('Apagar este implemento?', 'Ele sai do cadastro. A máquina que está com ele fica sem implemento; o que já foi feito continua como está.', [
      { text: 'Cancelar', style: 'cancel' },
      { text: 'Apagar', style: 'destructive', onPress: () => { setApagando(true); aoApagar(); } },
    ]);

  return (
    <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={styles.folha}>
      <View style={styles.topo}>
        <Text style={styles.titulo}>{implemento ? 'Implemento' : 'Novo implemento'}</Text>
        <Pressable accessibilityRole="button" accessibilityLabel="Fechar" disabled={ocupado} hitSlop={10} onPress={aoFechar} style={styles.fechar}>
          <Icone nome="fechar" cor={cores.texto} tamanho={20} espessura={2.2} />
        </Pressable>
      </View>
      <ScrollView contentContainerStyle={[styles.conteudo, { paddingBottom: Math.max(bottom, 16) + 12 }]} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
        <View style={styles.campo}>
          <Text style={styles.rotulo}>Nome *</Text>
          <TextInput accessibilityLabel="Nome do implemento" value={nome} onChangeText={setNome} placeholder="Ex.: Plantadeira 24 linhas" placeholderTextColor={cores.desabilitadoTexto} maxLength={60} returnKeyType="done" style={[styles.entrada, tentou && !nome.trim() ? styles.entradaErro : null]} />
          {tentou && !nome.trim() ? <Text style={styles.erro}>Dê um nome ao implemento</Text> : null}
        </View>
        <View style={styles.campo}>
          <Text style={styles.rotulo}>O que ele faz *</Text>
          <Opcoes opcoes={OPERACOES} valor={operacao ?? undefined} aoEscolher={setOperacao} />
          {tentou && !operacao ? <Text style={styles.erro}>Escolha o tipo de operação</Text> : null}
          <Text style={styles.apoio}>É o que diz de qual operação é a passada da máquina: com a plantadeira o trator planta, com a grade prepara o solo.</Text>
        </View>
        <View style={styles.campo}>
          <Text style={styles.rotulo}>Largura de trabalho (opcional)</Text>
          <View>
            <TextInput accessibilityLabel="Largura de trabalho em metros" value={largura} onChangeText={setLargura} placeholder="Ex.: 12" placeholderTextColor={cores.desabilitadoTexto} keyboardType="decimal-pad" maxLength={5} returnKeyType="done" style={[styles.entrada, styles.comSufixo, !larguraValida ? styles.entradaErro : null]} />
            <Text style={styles.sufixo} pointerEvents="none">m</Text>
          </View>
          {!larguraValida ? <Text style={styles.erro}>Use um valor entre 0,5 e 60 metros</Text> : <Text style={styles.apoio}>Informada uma vez aqui, vale em toda máquina que receber o implemento. Sem ela, os hectares usam a largura das linhas do talhão.</Text>}
        </View>
        {erro ? <Text accessibilityRole="alert" style={styles.falha}>{erro}</Text> : null}
        <Pressable accessibilityRole="button" disabled={ocupado} onPress={salvar} style={[styles.botao, ocupado && styles.esperando]}>
          {ocupado && !apagando ? <ActivityIndicator color={cores.sobreMilho} /> : <Text style={styles.botaoTexto}>{ocupado ? 'Aguarde…' : 'Salvar implemento'}</Text>}
        </Pressable>
        {implemento ? (
          <Pressable accessibilityRole="button" disabled={ocupado} onPress={apagar} style={styles.apagar}>
            {ocupado && apagando ? <ActivityIndicator color={cores.perigo} /> : <Text style={styles.apagarTexto}>Apagar implemento</Text>}
          </Pressable>
        ) : null}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  folha: { flex: 1, backgroundColor: cores.fundo, paddingTop: 18 },
  topo: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: MARGEM_TELA, paddingBottom: 8 },
  titulo: { fontFamily: fontes.rotulo, fontSize: 20, lineHeight: 26, color: cores.texto },
  fechar: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  conteudo: { paddingHorizontal: MARGEM_TELA, gap: 18 },
  campo: { gap: 6 },
  rotulo: { fontFamily: fontes.medio, fontSize: 13, lineHeight: 16, color: cores.textoMedio },
  entrada: { height: 48, borderRadius: 22, borderWidth: 1, borderColor: cores.campoBorda, backgroundColor: cores.campoFundo, paddingHorizontal: 14, fontFamily: fontes.medio, fontSize: 15, color: cores.texto },
  comSufixo: { paddingRight: 40 },
  sufixo: { position: 'absolute', right: 14, top: 15, fontFamily: fontes.regular, fontSize: 13, lineHeight: 18, color: cores.textoSuave },
  entradaErro: { borderColor: cores.erroBorda },
  apoio: { fontFamily: fontes.regular, fontSize: 12, lineHeight: 17, color: cores.textoSuave },
  erro: { fontFamily: fontes.regular, fontSize: 12, lineHeight: 15, color: cores.perigo },
  falha: { fontFamily: fontes.regular, fontSize: 13, lineHeight: 18, color: cores.perigoTexto, backgroundColor: cores.perigoFundo, borderWidth: 1, borderColor: cores.perigoBorda, borderRadius: 22, paddingVertical: 12, paddingHorizontal: 14, overflow: 'hidden' },
  botao: { height: 52, borderRadius: 999, backgroundColor: cores.milho, alignItems: 'center', justifyContent: 'center' },
  esperando: { opacity: 0.6 },
  botaoTexto: { fontFamily: fontes.rotulo, fontSize: 16, color: cores.sobreMilho },
  apagar: { height: 48, alignItems: 'center', justifyContent: 'center' },
  apagarTexto: { fontFamily: fontes.semi, fontSize: 14, color: cores.perigo },
});
