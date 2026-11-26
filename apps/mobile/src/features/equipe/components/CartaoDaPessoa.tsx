import type { PapelNaFazenda, PessoaDaEquipe } from '@talhio/shared';
import { useState } from 'react';
import { ActivityIndicator, Alert, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

import { cores, fontes } from '@/shared/theme/tokens';

import { ACESSO } from './NovoConvite';

interface Props {
  pessoa: PessoaDaEquipe;
  /** Quem está olhando é o dono: aparecem as ações. */
  souDono: boolean;
  esperando: boolean;
  mudarPapel: (dados: { id: string; papel: PapelNaFazenda }, opcoes: { onError: (falha: Error) => void }) => void;
  remover: (id: string, opcoes: { onError: (falha: Error) => void }) => void;
  passarFazenda: (dados: { usuarioId: string; senha: string }, opcoes: { onError: (falha: Error) => void; onSuccess: () => void }) => void;
}

/** Uma pessoa da fazenda. Para o dono, o cartão dos outros traz mudar o acesso, remover e passar a fazenda. */
export function CartaoDaPessoa({ pessoa, souDono, esperando, mudarPapel, remover, passarFazenda }: Props) {
  const [passando, setPassando] = useState(false);
  const [senha, setSenha] = useState('');
  const [erroDaSenha, setErroDaSenha] = useState<string | null>(null);
  const outroPapel: PapelNaFazenda = pessoa.papel === 'admin' ? 'leitura' : 'admin';
  const comAcoes = souDono && !pessoa.voce && !pessoa.dono;
  const naoDeu = (titulo: string) => ({ onError: (falha: Error) => Alert.alert(titulo, falha.message) });

  const aoRemover = () =>
    Alert.alert(`Remover ${pessoa.nome}?`, 'A conta dela é apagada e o login para de funcionar na hora. O que ela fez na fazenda (planos, talhões) continua. Para voltar, só com um convite novo.', [
      { text: 'Cancelar', style: 'cancel' },
      { text: 'Remover', style: 'destructive', onPress: () => remover(pessoa.id, naoDeu('Não consegui remover')) },
    ]);

  const aoPassar = () =>
    passarFazenda(
      { usuarioId: pessoa.id, senha },
      {
        onError: (falha) => setErroDaSenha(falha.message),
        onSuccess: () => {
          setPassando(false);
          setSenha('');
        },
      },
    );

  return (
    <View style={[styles.cartao, esperando && styles.esperando]}>
      <Text style={styles.nome}>
        {pessoa.nome}
        {pessoa.voce ? ' (você)' : ''}
      </Text>
      <Text style={styles.detalhe}>{pessoa.email}</Text>
      <Text style={styles.acesso}>{pessoa.dono ? 'Dono da fazenda' : ACESSO[pessoa.papel].nome}</Text>
      {comAcoes && !passando ? (
        <>
          <View style={styles.botoes}>
            <Pressable accessibilityRole="button" disabled={esperando} onPress={() => mudarPapel({ id: pessoa.id, papel: outroPapel }, naoDeu('Não consegui mudar o acesso'))} style={[styles.botao, styles.neutro]}>
              <Text style={styles.neutroTexto}>{outroPapel === 'leitura' ? 'Deixar só consulta' : 'Tornar administrador'}</Text>
            </Pressable>
            <Pressable accessibilityRole="button" accessibilityLabel={`Remover ${pessoa.nome}`} disabled={esperando} onPress={aoRemover} style={[styles.botao, styles.neutro]}>
              <Text style={styles.perigoTexto}>Remover</Text>
            </Pressable>
          </View>
          <Pressable accessibilityRole="button" disabled={esperando} onPress={() => setPassando(true)} style={styles.elo}>
            <Text style={styles.eloTexto}>Passar a fazenda para esta pessoa</Text>
          </Pressable>
        </>
      ) : null}
      {comAcoes && passando ? (
        <View style={styles.passagem}>
          <Text style={styles.detalhe}>
            {pessoa.nome} vira o dono: só ela convida e remove pessoas, inclusive você. Você continua como administrador. Para confirmar, digite a sua senha.
          </Text>
          <TextInput
            accessibilityLabel="Sua senha"
            value={senha}
            onChangeText={(t) => {
              setSenha(t);
              setErroDaSenha(null);
            }}
            placeholder="Sua senha"
            placeholderTextColor={cores.textoSuave}
            secureTextEntry
            autoCapitalize="none"
            autoCorrect={false}
            editable={!esperando}
            style={styles.entrada}
          />
          {erroDaSenha ? (
            <Text accessibilityRole="alert" style={styles.erro}>
              {erroDaSenha}
            </Text>
          ) : null}
          <View style={styles.botoes}>
            <Pressable
              accessibilityRole="button"
              disabled={esperando}
              onPress={() => {
                setPassando(false);
                setSenha('');
                setErroDaSenha(null);
              }}
              style={[styles.botao, styles.neutro]}>
              <Text style={styles.neutroTexto}>Cancelar</Text>
            </Pressable>
            <Pressable accessibilityRole="button" disabled={esperando || senha.length === 0} onPress={aoPassar} style={[styles.botao, styles.confirmar, senha.length === 0 && styles.esperando]}>
              {esperando ? <ActivityIndicator color={cores.sobreMilho} /> : <Text style={styles.confirmarTexto}>Passar a fazenda</Text>}
            </Pressable>
          </View>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  cartao: { backgroundColor: cores.cartao, borderWidth: 1, borderColor: cores.borda, borderRadius: 24, paddingVertical: 14, paddingHorizontal: 16, gap: 3 },
  esperando: { opacity: 0.5 },
  nome: { fontFamily: fontes.titulo, fontSize: 18, lineHeight: 22, color: cores.texto },
  detalhe: { fontFamily: fontes.regular, fontSize: 14, lineHeight: 20, color: cores.textoMedio },
  acesso: { fontFamily: fontes.rotulo, fontSize: 14, lineHeight: 19, color: cores.mata },
  botoes: { flexDirection: 'row', gap: 10, marginTop: 10 },
  botao: { flex: 1, minHeight: 46, borderRadius: 23, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 10 },
  neutro: { borderWidth: 1.5, borderColor: cores.borda },
  neutroTexto: { fontFamily: fontes.rotulo, fontSize: 14, color: cores.texto, textAlign: 'center' },
  perigoTexto: { fontFamily: fontes.rotulo, fontSize: 14, color: cores.perigoTexto },
  confirmar: { backgroundColor: cores.milho },
  confirmarTexto: { fontFamily: fontes.rotulo, fontSize: 14, color: cores.sobreMilho },
  elo: { minHeight: 44, justifyContent: 'center' },
  eloTexto: { fontFamily: fontes.rotulo, fontSize: 14, color: cores.textoMedio, textDecorationLine: 'underline' },
  passagem: { gap: 10, marginTop: 10 },
  entrada: { height: 50, paddingHorizontal: 14, borderRadius: 22, borderWidth: 1, borderColor: cores.campoBorda, backgroundColor: cores.fundo, fontFamily: fontes.regular, fontSize: 16, color: cores.texto },
  erro: { fontFamily: fontes.medio, fontSize: 13, lineHeight: 18, color: cores.perigoTexto },
});
