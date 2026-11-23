import { useEffect } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';

import { cores, fontes } from '@/shared/theme/tokens';

import { useEnvioDosTalhoes } from '../hooks/useEnvioDosTalhoes';

/** Gatilhos que já dispararam o envio. Fora do componente: a tela pode ser desmontada e montada de novo sem repetir. */
const JA_ENVIOU = new WeakSet<object>();

const talhoes = (n: number) => `${n} ${n === 1 ? 'talhão' : 'talhões'}`;

/**
 * Os talhões que só existem no Talhio (os de arquivo, principalmente) indo para a John Deere de uma vez: sem a cópia
 * lá, a linha AB e o plano deles não chegam ao monitor. `aoImportar` é o gatilho do envio automático (o resultado da
 * importação que acabou de acontecer, ou a marca de abertura do app no Início): a cada gatilho novo o envio começa
 * sozinho, uma vez; sem ele, é um botão. `discreto` (Início) esconde o bloco quando terminou sem sobrar nenhum. Não desenha nada quando não
 * falta nenhum, para quem não é administrador ou sem a John Deere conectada.
 */
export function EnviarTalhoesParaDeere({ aoImportar = null, discreto = false }: { aoImportar?: object | null; discreto?: boolean }) {
  const envio = useEnvioDosTalhoes();
  const { situacao } = envio;
  const faltam = situacao?.faltam ?? 0;

  // Uma vez por gatilho: se a John Deere recusou algum, não fica tentando sozinho de novo.
  const { enviar, enviando, cabe } = envio;
  useEffect(() => {
    if (!aoImportar || JA_ENVIOU.has(aoImportar) || !cabe || enviando || faltam === 0) return;
    JA_ENVIOU.add(aoImportar);
    enviar();
  }, [aoImportar, cabe, enviando, faltam, enviar]);

  if (!cabe || !situacao) return null;
  const feitos = situacao.criados + situacao.recusados;
  if (faltam === 0 && feitos === 0) return null;
  // No Início o bloco some quando não há mais nada a fazer: o "criados" fica para a tela de importação.
  if (discreto && !enviando && faltam === 0) return null;

  return (
    <View style={styles.bloco}>
      {enviando ? (
        <View style={styles.linha}>
          <ActivityIndicator color={cores.folha} size="small" />
          <Text style={styles.texto}>
            Criando os talhões na John Deere: {feitos} de {feitos + faltam}. Pode sair desta tela, o envio continua.
          </Text>
        </View>
      ) : (
        <>
          {situacao.criados > 0 ? <Text style={styles.texto}>{talhoes(situacao.criados)} {situacao.criados === 1 ? 'criado' : 'criados'} na John Deere.</Text> : null}
          {faltam > 0 ? (
            <>
              <Text style={styles.texto}>
                {situacao.recusados > 0
                  ? `A John Deere não aceitou ${talhoes(situacao.recusados)}. `
                  : ''}
                {talhoes(faltam)} {faltam === 1 ? 'só existe' : 'só existem'} no Talhio: sem a cópia na John Deere, a linha AB e o plano {faltam === 1 ? 'dele' : 'deles'} não vão ao monitor.
              </Text>
              <Pressable accessibilityRole="button" onPress={envio.enviar} style={styles.botao}>
                <Text style={styles.botaoTexto}>{situacao.recusados > 0 ? 'Tentar de novo' : `Enviar ${talhoes(faltam)} para a John Deere`}</Text>
              </Pressable>
            </>
          ) : null}
        </>
      )}
      {envio.erro ? (
        <Text accessibilityRole="alert" style={styles.erro}>
          {envio.erro.message}
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  bloco: { backgroundColor: cores.cartao, borderRadius: 22, borderWidth: 1, borderColor: cores.borda, padding: 14, gap: 10 },
  linha: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  texto: { flex: 1, fontFamily: fontes.regular, fontSize: 14, lineHeight: 20, color: cores.texto },
  botao: { minHeight: 46, borderRadius: 23, borderWidth: 1.5, borderColor: cores.borda, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 16 },
  botaoTexto: { fontFamily: fontes.rotulo, fontSize: 15, color: cores.texto },
  erro: { fontFamily: fontes.regular, fontSize: 13, lineHeight: 18, color: cores.perigoTexto },
});
