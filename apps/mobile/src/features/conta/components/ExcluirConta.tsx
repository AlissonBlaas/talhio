import { useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

import { useSessao } from '@/shared/lib/sessao';
import { cores, fontes } from '@/shared/theme/tokens';

import { useExcluirConta } from '../hooks/useExcluirConta';

/** "Excluir minha conta": diz o que some, pede a senha e exclui na hora. Para o dono, a fazenda inteira vai junto. */
export function ExcluirConta() {
  const sessao = useSessao();
  const [aberto, setAberto] = useState(false);
  const [senha, setSenha] = useState('');
  const [descobriuDono, setDescobriuDono] = useState(false);
  const { excluir, excluindo, erro, limparErro, donoLevaAFazenda } = useExcluirConta();
  if (sessao.status !== 'logado') return null;
  const dono = sessao.usuario.dono === true || descobriuDono || donoLevaAFazenda;

  const fechar = () => {
    setAberto(false);
    setSenha('');
    limparErro();
  };

  if (!aberto) {
    return (
      <Pressable accessibilityRole="button" onPress={() => setAberto(true)} style={styles.abrir}>
        <Text style={styles.perigoTexto}>Excluir minha conta</Text>
      </Pressable>
    );
  }

  return (
    <View style={styles.cartao}>
      <Text accessibilityRole="header" style={styles.titulo}>
        {dono ? 'Excluir a conta e a fazenda?' : 'Excluir a sua conta?'}
      </Text>
      {dono ? (
        <>
          <Text style={styles.texto}>
            Você é o dono da fazenda. Excluir a sua conta apaga a fazenda inteira do Talhio: talhões, planos, escalas, relatórios, estoque, registros de campo e fotos. O login de todas as pessoas
            da fazenda para de funcionar, e a John Deere e o WhatsApp são desconectados.
          </Text>
          <Text style={styles.texto}>Para manter a fazenda, passe-a antes para outra pessoa em Configurações {'>'} Pessoas da fazenda.</Text>
        </>
      ) : (
        <Text style={styles.texto}>
          O seu login e as suas conversas com a IA são apagados. Os dados da fazenda continuam, e os registros de campo que você já enviou ficam com o seu nome.
        </Text>
      )}
      <Text style={styles.texto}>O que ainda não foi enviado deste celular também se perde. Não dá para desfazer.</Text>
      <TextInput
        accessibilityLabel="Sua senha"
        value={senha}
        onChangeText={(t) => {
          setSenha(t);
          // A recusa some da tela, mas o que ela ensinou (a pessoa é a dona) continua valendo.
          if (donoLevaAFazenda) setDescobriuDono(true);
          if (erro) limparErro();
        }}
        placeholder="Digite a sua senha para confirmar"
        placeholderTextColor={cores.textoSuave}
        secureTextEntry
        autoCapitalize="none"
        autoCorrect={false}
        editable={!excluindo}
        style={styles.entrada}
      />
      {erro ? (
        <Text accessibilityRole="alert" style={styles.erro}>
          {erro.message}
        </Text>
      ) : null}
      <Pressable
        accessibilityRole="button"
        disabled={senha.length === 0 || excluindo}
        onPress={() => excluir({ senha, ...(dono ? { apagarFazenda: true } : {}) })}
        style={[styles.excluir, (senha.length === 0 || excluindo) && styles.desligado]}>
        <Text style={styles.excluirTexto}>{excluindo ? 'Excluindo…' : dono ? 'Excluir conta e fazenda' : 'Excluir minha conta'}</Text>
      </Pressable>
      <Pressable accessibilityRole="button" disabled={excluindo} onPress={fechar} style={styles.cancelar}>
        <Text style={styles.cancelarTexto}>Cancelar</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  abrir: { minHeight: 48, alignItems: 'center', justifyContent: 'center' },
  perigoTexto: { fontFamily: fontes.rotulo, fontSize: 15, color: cores.perigoTexto },
  cartao: { backgroundColor: cores.cartao, borderWidth: 1, borderColor: cores.perigoBorda, borderRadius: 26, padding: 18, gap: 12 },
  titulo: { fontFamily: fontes.titulo, fontSize: 20, lineHeight: 25, color: cores.texto },
  texto: { fontFamily: fontes.regular, fontSize: 15, lineHeight: 21, color: cores.textoMedio },
  entrada: { height: 50, paddingHorizontal: 16, borderRadius: 25, borderWidth: 1, borderColor: cores.campoBorda, backgroundColor: cores.fundo, fontFamily: fontes.regular, fontSize: 16, color: cores.texto },
  erro: { fontFamily: fontes.medio, fontSize: 14, lineHeight: 19, color: cores.perigoTexto },
  excluir: { minHeight: 50, borderRadius: 25, backgroundColor: cores.perigo, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 16 },
  desligado: { opacity: 0.45 },
  excluirTexto: { fontFamily: fontes.rotulo, fontSize: 16, color: cores.sobreEscuro },
  cancelar: { minHeight: 44, alignItems: 'center', justifyContent: 'center' },
  cancelarTexto: { fontFamily: fontes.rotulo, fontSize: 15, color: cores.textoMedio },
});
