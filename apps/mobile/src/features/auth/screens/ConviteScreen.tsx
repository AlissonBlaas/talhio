import { AceitarConviteSchema, limparCodigoDeConvite, TAMANHO_DO_CODIGO_DE_CONVITE } from '@talhio/shared';
import { useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { ActivityIndicator, KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { LinksLegais } from '@/features/legal';
import { CabecalhoTela } from '@/shared/components/CabecalhoTela';
import { Icone } from '@/shared/components/Icone';
import { cores, fontes, MARGEM_TELA } from '@/shared/theme/tokens';

import { useConvite } from '../hooks/useConvite';

const ACESSO = { admin: 'Administrador: você pode mudar planos, talhões e ajustes da fazenda.', leitura: 'Só consulta: você vê o mapa, as máquinas e os relatórios.' } as const;

/** Como a pessoa vê o que digitou: ABCD-EFGH. */
const mostrar = (codigo: string) => (codigo.length > 4 ? `${codigo.slice(0, 4)}-${codigo.slice(4)}` : codigo);

/**
 * Entrar numa fazenda que já existe, com o código que o dono mandou. A pessoa confere a fazenda e o e-mail, cria a
 * própria senha e já entra. (Quem cria a fazenda usa "Criar conta".)
 */
export function ConviteScreen() {
  const { bottom } = useSafeAreaInsets();
  const parametros = useLocalSearchParams<{ codigo?: string }>();
  const c = useConvite();
  const [codigo, setCodigo] = useState(() => limparCodigoDeConvite(parametros.codigo ?? '').slice(0, TAMANHO_DO_CODIGO_DE_CONVITE));
  const [nome, setNome] = useState('');
  const [senha, setSenha] = useState('');
  const [tentou, setTentou] = useState(false);
  const codigoCompleto = codigo.length === TAMANHO_DO_CODIGO_DE_CONVITE;
  const validacao = AceitarConviteSchema.safeParse({ codigo, nome, senha });
  const comErro = (campo: 'nome' | 'senha') => tentou && !validacao.success && validacao.error.issues.some((i) => i.path[0] === campo);

  const mudarCodigo = (texto: string) => {
    setCodigo(limparCodigoDeConvite(texto).slice(0, TAMANHO_DO_CODIGO_DE_CONVITE));
    if (c.erro) c.limparErro();
  };
  const aceitar = () => {
    setTentou(true);
    if (validacao.success) c.aceitar({ codigo, nome: nome.trim(), senha });
  };

  const erro = c.erro ? (
    <View accessibilityRole="alert" style={styles.erro}>
      <Icone nome="atencao" cor={cores.perigoTexto} tamanho={18} />
      <Text style={styles.erroTexto}>{c.erro.message}</Text>
    </View>
  ) : null;

  return (
    <KeyboardAvoidingView style={styles.tela} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <CabecalhoTela titulo="Tenho um convite" subtitulo="Para entrar numa fazenda que já usa o Talhio." voltar />
      <ScrollView contentContainerStyle={[styles.conteudo, { paddingBottom: Math.max(bottom, 16) + 24 }]} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
        {!c.convite ? (
          <>
            <View style={styles.campo}>
              <Text style={styles.rotulo}>Código do convite</Text>
              <TextInput
                value={mostrar(codigo)}
                onChangeText={mudarCodigo}
                editable={!c.consultando}
                placeholder="ABCD-EFGH"
                placeholderTextColor={cores.textoSuave}
                autoCapitalize="characters"
                autoCorrect={false}
                autoFocus
                returnKeyType="go"
                onSubmitEditing={() => codigoCompleto && c.consultar(codigo)}
                style={[styles.entrada, styles.entradaCodigo]}
              />
              <Text style={styles.apoio}>Quem manda o código é o dono da fazenda. São 8 letras e números.</Text>
            </View>
            {erro}
            <Pressable accessibilityRole="button" accessibilityState={{ busy: c.consultando, disabled: !codigoCompleto }} disabled={!codigoCompleto || c.consultando} onPress={() => c.consultar(codigo)} style={[styles.botao, !codigoCompleto && styles.apagado]}>
              {c.consultando ? <ActivityIndicator color={cores.sobreMilho} /> : <Text style={styles.botaoTexto}>Continuar</Text>}
            </Pressable>
          </>
        ) : (
          <>
            <View style={styles.convite}>
              <Text style={styles.conviteTitulo}>{c.convite.fazenda}</Text>
              <Text style={styles.conviteTexto}>Você vai entrar com o e-mail {c.convite.email}.</Text>
              <Text style={styles.conviteTexto}>{ACESSO[c.convite.papel]}</Text>
            </View>
            <View style={styles.campo}>
              <Text style={styles.rotulo}>Seu nome</Text>
              <TextInput value={nome} onChangeText={setNome} editable={!c.aceitando} placeholder="Maria Souza" placeholderTextColor={cores.textoSuave} autoComplete="name" textContentType="name" autoCapitalize="words" style={[styles.entrada, comErro('nome') && styles.entradaErro]} />
              {comErro('nome') ? <Text style={styles.erroCampo}>Digite seu nome</Text> : null}
            </View>
            <View style={styles.campo}>
              <Text style={styles.rotulo}>Crie a sua senha</Text>
              <TextInput
                value={senha}
                onChangeText={setSenha}
                editable={!c.aceitando}
                placeholder="Mínimo 8 caracteres"
                placeholderTextColor={cores.textoSuave}
                secureTextEntry
                autoComplete="new-password"
                textContentType="newPassword"
                autoCapitalize="none"
                autoCorrect={false}
                returnKeyType="go"
                onSubmitEditing={aceitar}
                style={[styles.entrada, comErro('senha') && styles.entradaErro]}
              />
              {comErro('senha') ? <Text style={styles.erroCampo}>A senha precisa de pelo menos 8 caracteres</Text> : null}
            </View>
            {erro}
            <Pressable accessibilityRole="button" accessibilityState={{ busy: c.aceitando }} disabled={c.aceitando} onPress={aceitar} style={styles.botao}>
              {c.aceitando ? <ActivityIndicator color={cores.sobreMilho} /> : <Text style={styles.botaoTexto}>Entrar na fazenda</Text>}
            </Pressable>
            <Pressable accessibilityRole="button" disabled={c.aceitando} onPress={c.trocarCodigo} style={styles.outro}>
              <Text style={styles.outroTexto}>Usar outro código</Text>
            </Pressable>
            <LinksLegais aviso="Ao entrar na fazenda, você concorda com:" />
          </>
        )}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  tela: { flex: 1, backgroundColor: cores.fundo },
  conteudo: { paddingHorizontal: MARGEM_TELA, paddingTop: 22, gap: 16 },
  campo: { gap: 6 },
  rotulo: { fontFamily: fontes.medio, fontSize: 13, lineHeight: 16, color: cores.textoMedio },
  apoio: { fontFamily: fontes.regular, fontSize: 13, lineHeight: 18, color: cores.textoSuave },
  entrada: { height: 52, paddingHorizontal: 14, borderRadius: 22, borderWidth: 1, borderColor: cores.campoBorda, backgroundColor: cores.cartao, fontFamily: fontes.regular, fontSize: 16, color: cores.texto },
  entradaCodigo: { height: 64, fontFamily: fontes.titulo, fontSize: 26, letterSpacing: 3, textAlign: 'center' },
  entradaErro: { borderColor: cores.erroBorda },
  erroCampo: { fontFamily: fontes.regular, fontSize: 12, lineHeight: 15, color: cores.perigo },
  erro: { flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: cores.perigoFundo, borderWidth: 1, borderColor: cores.perigoBorda, borderRadius: 22, paddingVertical: 12, paddingHorizontal: 14 },
  erroTexto: { flex: 1, fontFamily: fontes.medio, fontSize: 13, lineHeight: 18, color: cores.perigoTexto },
  convite: { backgroundColor: cores.primarioSuave, borderRadius: 24, padding: 18, gap: 6 },
  conviteTitulo: { fontFamily: fontes.titulo, fontSize: 22, lineHeight: 27, color: cores.textoSobreSuave },
  conviteTexto: { fontFamily: fontes.regular, fontSize: 15, lineHeight: 21, color: cores.textoSobreSuave },
  botao: { height: 54, borderRadius: 999, backgroundColor: cores.milho, alignItems: 'center', justifyContent: 'center' },
  apagado: { opacity: 0.5 },
  botaoTexto: { fontFamily: fontes.rotulo, fontSize: 17, color: cores.sobreMilho },
  outro: { minHeight: 48, alignItems: 'center', justifyContent: 'center' },
  outroTexto: { fontFamily: fontes.rotulo, fontSize: 15, color: cores.mata },
});
