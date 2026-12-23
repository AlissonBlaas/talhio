import { Alert, KeyboardAvoidingView, Platform, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { CabecalhoTela } from '@/shared/components/CabecalhoTela';
import { Carregando, ErroComTentarDeNovo } from '@/shared/components/estado-tela';
import { cores, fontes, MARGEM_TELA } from '@/shared/theme/tokens';

import { CartaoDaPessoa } from '../components/CartaoDaPessoa';
import { ACESSO, NovoConvite } from '../components/NovoConvite';
import { useEquipe } from '../hooks/useEquipe';
import { equipeKeys } from '../equipe.keys';

const dia = (iso: string) => new Date(iso).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit', timeZone: 'America/Sao_Paulo' });

/**
 * Pessoas da fazenda: cada uma com o seu login. O dono convida, muda o acesso, remove e pode passar a fazenda para
 * outra pessoa; os outros administradores só veem quem está na fazenda.
 */
export function EquipeScreen() {
  const { bottom } = useSafeAreaInsets();
  const e = useEquipe();
  const equipe = e.equipe;

  return (
    <KeyboardAvoidingView style={styles.tela} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <CabecalhoTela consultas={[equipeKeys.lista()]} voltar titulo="Pessoas da fazenda" subtitulo={equipe?.fazenda || 'Cada pessoa com o seu login'} />
      {e.carregando ? (
        <View style={styles.espera}>
          <Carregando />
        </View>
      ) : e.erro || !equipe ? (
        <View style={styles.espera}>
          <ErroComTentarDeNovo mensagem={e.erro?.message ?? 'Não consegui carregar as pessoas.'} aoTentar={e.atualizar} />
        </View>
      ) : (
        <ScrollView
          contentContainerStyle={[styles.conteudo, { paddingBottom: Math.max(bottom, 16) + 20 }]}
          keyboardShouldPersistTaps="handled"
          refreshControl={<RefreshControl refreshing={e.atualizando} onRefresh={e.atualizar} tintColor={cores.primario} />}
          showsVerticalScrollIndicator={false}>
          {equipe.souDono ? (
            <NovoConvite convidar={e.convidar} convidando={e.convidando} erro={e.erroDoConvite} criado={e.conviteCriado} aoFechar={e.fecharConvite} />
          ) : (
            <Text style={styles.aviso}>Só o dono da fazenda convida, remove e muda o acesso das pessoas.</Text>
          )}

          <Text style={styles.secao}>Quem tem acesso</Text>
          {equipe.pessoas.map((pessoa) => (
            <CartaoDaPessoa key={pessoa.id} pessoa={pessoa} souDono={equipe.souDono} esperando={e.ocupado === pessoa.id} mudarPapel={e.mudarPapel} remover={e.remover} passarFazenda={e.passarFazenda} />
          ))}

          {equipe.convites.length > 0 ? (
            <>
              <Text style={styles.secao}>Convites esperando</Text>
              {equipe.convites.map((convite) => (
                <View key={convite.id} style={[styles.cartao, e.ocupado === convite.id && styles.esperando]}>
                  <Text style={styles.email}>{convite.email}</Text>
                  <Text style={styles.detalhe}>
                    {ACESSO[convite.papel].nome} · vale até {dia(convite.expiraEm)}
                  </Text>
                  <Text style={styles.detalhe}>Perdeu o código? Convide o mesmo e-mail de novo: vai outro e-mail, com um código novo.</Text>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={`Cancelar o convite de ${convite.email}`}
                    disabled={e.ocupado === convite.id}
                    onPress={() => e.cancelarConvite(convite.id, { onError: (falha) => Alert.alert('Não consegui cancelar', falha.message) })}
                    style={styles.cancelar}>
                    <Text style={styles.cancelarTexto}>Cancelar convite</Text>
                  </Pressable>
                </View>
              ))}
            </>
          ) : null}
        </ScrollView>
      )}
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  tela: { flex: 1, backgroundColor: cores.fundo },
  espera: { flex: 1, justifyContent: 'center' },
  conteudo: { paddingHorizontal: MARGEM_TELA, paddingTop: 16, gap: 12 },
  aviso: { fontFamily: fontes.regular, fontSize: 15, lineHeight: 21, color: cores.textoMedio },
  secao: { fontFamily: fontes.titulo, fontSize: 20, lineHeight: 24, color: cores.texto, marginTop: 8 },
  cartao: { backgroundColor: cores.cartao, borderWidth: 1, borderColor: cores.borda, borderRadius: 24, paddingVertical: 14, paddingHorizontal: 16, gap: 3 },
  esperando: { opacity: 0.5 },
  email: { fontFamily: fontes.titulo, fontSize: 17, lineHeight: 22, color: cores.texto },
  detalhe: { fontFamily: fontes.regular, fontSize: 14, lineHeight: 20, color: cores.textoMedio },
  cancelar: { minHeight: 46, borderRadius: 23, borderWidth: 1.5, borderColor: cores.borda, alignItems: 'center', justifyContent: 'center', marginTop: 10 },
  cancelarTexto: { fontFamily: fontes.rotulo, fontSize: 14, color: cores.perigoTexto },
});
