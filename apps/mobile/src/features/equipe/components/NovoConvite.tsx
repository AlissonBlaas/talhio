import { ConvidarSchema, type ConviteCriado, type PapelNaFazenda } from '@talhio/shared';
import { useState } from 'react';
import { ActivityIndicator, Pressable, Share, StyleSheet, Text, TextInput, View } from 'react-native';

import { cores, fontes } from '@/shared/theme/tokens';

export const ACESSO: Record<PapelNaFazenda, { nome: string; explica: string }> = {
  admin: { nome: 'Administrador', explica: 'Faz tudo na fazenda: planos, talhões, larguras, relatórios. É o acesso do agrônomo.' },
  leitura: { nome: 'Só consulta', explica: 'Vê o mapa, as máquinas e os relatórios. Não muda nada.' },
};

const dia = (iso: string) => new Date(iso).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit', timeZone: 'America/Sao_Paulo' });

const mensagemDoConvite = (c: ConviteCriado) =>
  `Convite para a ${c.fazenda} no Talhio.\n\n1. Abra o app Talhio\n2. Na tela de entrar, toque em "Tenho um convite"\n3. Digite o código: ${c.codigo}\n\nVocê cria a sua própria senha. O código vale até ${dia(c.expiraEm)}.`;

interface Props {
  convidar: (dados: { email: string; papel: PapelNaFazenda }) => void;
  convidando: boolean;
  erro: Error | null;
  criado: ConviteCriado | undefined;
  aoFechar: () => void;
}

/** O dono convida uma pessoa: e-mail e acesso. O código vai por e-mail e aparece uma vez aqui, para ele também poder mandar. */
export function NovoConvite({ convidar, convidando, erro, criado, aoFechar }: Props) {
  const [email, setEmail] = useState('');
  const [papel, setPapel] = useState<PapelNaFazenda>('admin');
  const [tentou, setTentou] = useState(false);
  const validacao = ConvidarSchema.safeParse({ email, papel });

  if (criado) {
    return (
      <View style={styles.cartao}>
        <Text style={styles.titulo}>{criado.emailEnviado ? 'Convite enviado' : 'Convite criado'}</Text>
        <Text style={styles.texto}>
          {criado.emailEnviado
            ? `Mandamos o código por e-mail para ${criado.email}. Se não chegar, peça para olhar o spam ou mande você mesmo. Vale até ${dia(criado.expiraEm)}.`
            : `O e-mail não saiu. Mande este código para ${criado.email}. Ele aparece só agora e vale até ${dia(criado.expiraEm)}.`}
        </Text>
        <Text accessibilityLabel={`Código ${criado.codigo.split('').join(' ')}`} selectable style={styles.codigo}>
          {criado.codigo}
        </Text>
        <Pressable accessibilityRole="button" onPress={() => void Share.share({ message: mensagemDoConvite(criado) })} style={styles.botao}>
          <Text style={styles.botaoTexto}>{criado.emailEnviado ? 'Mandar também pelo WhatsApp' : 'Mandar o convite'}</Text>
        </Pressable>
        <Pressable
          accessibilityRole="button"
          onPress={() => {
            setEmail('');
            setTentou(false);
            aoFechar();
          }}
          style={styles.secundario}>
          <Text style={styles.secundarioTexto}>Pronto</Text>
        </Pressable>
      </View>
    );
  }

  const enviar = () => {
    setTentou(true);
    if (validacao.success) convidar(validacao.data);
  };

  return (
    <View style={styles.cartao}>
      <Text style={styles.titulo}>Convidar uma pessoa</Text>
      <Text style={styles.texto}>A pessoa recebe o convite por e-mail e cria a própria senha.</Text>
      <TextInput
        accessibilityLabel="E-mail da pessoa"
        value={email}
        onChangeText={setEmail}
        editable={!convidando}
        placeholder="e-mail da pessoa"
        placeholderTextColor={cores.textoSuave}
        keyboardType="email-address"
        autoCapitalize="none"
        autoCorrect={false}
        style={[styles.entrada, tentou && !validacao.success && styles.entradaErro]}
      />
      {tentou && !validacao.success ? <Text style={styles.erro}>Digite um e-mail válido</Text> : null}
      <View accessibilityRole="radiogroup" style={styles.opcoes}>
        {(['admin', 'leitura'] as const).map((opcao) => (
          <Pressable key={opcao} accessibilityRole="radio" accessibilityState={{ selected: papel === opcao }} onPress={() => setPapel(opcao)} style={[styles.opcao, papel === opcao && styles.opcaoEscolhida]}>
            <View style={[styles.bolinha, papel === opcao && styles.bolinhaCheia]} />
            <View style={styles.opcaoTextos}>
              <Text style={styles.opcaoNome}>{ACESSO[opcao].nome}</Text>
              <Text style={styles.opcaoExplica}>{ACESSO[opcao].explica}</Text>
            </View>
          </Pressable>
        ))}
      </View>
      {erro ? (
        <Text accessibilityRole="alert" style={styles.erro}>
          {erro.message}
        </Text>
      ) : null}
      <Pressable accessibilityRole="button" accessibilityState={{ busy: convidando }} disabled={convidando} onPress={enviar} style={styles.botao}>
        {convidando ? <ActivityIndicator color={cores.sobreMilho} /> : <Text style={styles.botaoTexto}>Convidar</Text>}
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  cartao: { backgroundColor: cores.cartao, borderWidth: 1, borderColor: cores.borda, borderRadius: 26, padding: 18, gap: 12 },
  titulo: { fontFamily: fontes.titulo, fontSize: 20, lineHeight: 24, color: cores.texto },
  texto: { fontFamily: fontes.regular, fontSize: 15, lineHeight: 21, color: cores.textoMedio },
  entrada: { height: 52, paddingHorizontal: 14, borderRadius: 22, borderWidth: 1, borderColor: cores.campoBorda, backgroundColor: cores.fundo, fontFamily: fontes.regular, fontSize: 16, color: cores.texto },
  entradaErro: { borderColor: cores.erroBorda },
  erro: { fontFamily: fontes.medio, fontSize: 13, lineHeight: 18, color: cores.perigoTexto },
  opcoes: { gap: 8 },
  opcao: { flexDirection: 'row', alignItems: 'flex-start', gap: 12, padding: 14, borderRadius: 22, borderWidth: 1, borderColor: cores.borda },
  opcaoEscolhida: { borderColor: cores.mata, borderWidth: 2, padding: 13, backgroundColor: cores.primarioSuave },
  bolinha: { width: 20, height: 20, borderRadius: 10, borderWidth: 2, borderColor: cores.campoBorda, marginTop: 1 },
  bolinhaCheia: { borderColor: cores.mata, borderWidth: 6 },
  opcaoTextos: { flex: 1, gap: 2 },
  opcaoNome: { fontFamily: fontes.rotulo, fontSize: 16, color: cores.texto },
  opcaoExplica: { fontFamily: fontes.regular, fontSize: 13, lineHeight: 18, color: cores.textoMedio },
  codigo: { fontFamily: fontes.titulo, fontSize: 34, lineHeight: 42, letterSpacing: 3, textAlign: 'center', color: cores.mata, backgroundColor: cores.primarioSuave, borderRadius: 22, paddingVertical: 14, overflow: 'hidden' },
  botao: { height: 52, borderRadius: 26, backgroundColor: cores.milho, alignItems: 'center', justifyContent: 'center' },
  botaoTexto: { fontFamily: fontes.rotulo, fontSize: 16, color: cores.sobreMilho },
  secundario: { height: 46, borderRadius: 23, borderWidth: 1.5, borderColor: cores.borda, alignItems: 'center', justifyContent: 'center' },
  secundarioTexto: { fontFamily: fontes.rotulo, fontSize: 15, color: cores.texto },
});
