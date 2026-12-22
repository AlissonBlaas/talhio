import { avisoDoMonitor, type Plano } from '@talhio/shared';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { Icone } from '@/shared/components/Icone';
import { cores, fontes } from '@/shared/theme/tokens';

import { useEnviarPlano } from '../hooks/useEnviarPlano';

type Talhao = NonNullable<Plano['envioDeere']>['talhoes'][number];

const ROTULO = { PLANNED: 'No Work Planner', IN_PROGRESS: 'Em execução na máquina', COMPLETED: 'Concluído' } as const;
const estadoDe = (t: Talhao) => (t.estado === 'enviado' ? (t.situacao ? ROTULO[t.situacao] : 'Apagado na John Deere') : t.estado === 'recusado' ? 'Não enviado' : 'Só no Talhio');

/**
 * O envio do plano à John Deere, dentro do cartão do plano (fundo escuro): o que aconteceu com cada talhão e o botão
 * de enviar (ou tentar de novo o que ficou para trás). Pergunta antes de enviar: é escrita na conta do cliente.
 */
export function EnvioAoMonitor({ plano }: { plano: Plano }) {
  const envio = useEnviarPlano(plano.id);
  const atual = envio.enviado ?? plano;
  const talhoes = atual.envioDeere?.talhoes ?? [];
  const falta = talhoes.length === 0 || talhoes.some((t) => t.estado !== 'enviado');
  return (
    <View style={styles.bloco}>
      <Text style={styles.titulo}>Monitor da máquina (John Deere)</Text>
      {talhoes.map((t) => (
        <View key={t.talhaoId} style={styles.talhao}>
          <View style={styles.linha}>
            <Text style={styles.nome} numberOfLines={1}>
              {t.nome}
            </Text>
            <Text style={[styles.estado, t.estado === 'enviado' && t.situacao ? styles.estadoBom : styles.estadoAtencao]}>{estadoDe(t)}</Text>
          </View>
          {t.aviso ? <Text style={styles.aviso}>{t.aviso}</Text> : null}
        </View>
      ))}
      {talhoes.length === 0 ? (
        <Text style={styles.nota}>O plano ainda não foi enviado. Ao enviar, ele aparece no Work Planner do Operations Center e segue para monitores Geração 4 e G5; o operador confirma ao chegar no talhão.</Text>
      ) : (
        <Text style={styles.nota}>Variedade, produto e operador vão como dado do plano quando o nome escrito aqui é igual ao do cadastro da fazenda na John Deere; o que não tiver par lá vai escrito nas instruções, e o aviso diz qual foi.</Text>
      )}
      <View accessible accessibilityRole="alert" style={styles.alerta}>
        <Icone nome="atencao" cor={cores.alerta} tamanho={20} espessura={2.2} />
        <Text style={styles.alertaTexto}>{avisoDoMonitor()}</Text>
      </View>
      {envio.erro ? (
        <Text accessibilityRole="alert" style={styles.aviso}>
          {envio.erro.message}
        </Text>
      ) : null}
      {envio.falta ? <Text style={styles.nota}>{envio.falta}</Text> : null}
      {falta && envio.mostraBotao ? (
        <Pressable accessibilityRole="button" accessibilityState={{ disabled: !envio.pode || envio.enviando }} disabled={!envio.pode || envio.enviando} onPress={envio.enviar} style={[styles.botao, (!envio.pode || envio.enviando) && styles.desligado]}>
          <Text style={styles.botaoTexto}>{envio.enviando ? 'Enviando…' : talhoes.length === 0 ? 'Enviar ao monitor' : 'Tentar de novo o que faltou'}</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  bloco: { gap: 8, marginTop: 10, paddingTop: 12, borderTopWidth: 1, borderTopColor: 'rgba(255,255,255,0.16)' },
  titulo: { fontFamily: fontes.semi, fontSize: 13, lineHeight: 17, color: cores.destaqueSobreEscuro },
  talhao: { gap: 4 },
  linha: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 },
  nome: { flex: 1, fontFamily: fontes.medio, fontSize: 14, lineHeight: 18, color: cores.textoSobreEscuro },
  estado: { fontFamily: fontes.semi, fontSize: 12, lineHeight: 15, paddingVertical: 4, paddingHorizontal: 10, borderRadius: 11, overflow: 'hidden' },
  estadoBom: { color: cores.sucesso, backgroundColor: cores.sucessoFundo },
  estadoAtencao: { color: cores.alerta, backgroundColor: cores.alertaFundo },
  aviso: { fontFamily: fontes.regular, fontSize: 12, lineHeight: 17, color: cores.textoSobreEscuro },
  nota: { fontFamily: fontes.regular, fontSize: 12, lineHeight: 17, color: cores.textoSobreEscuro, opacity: 0.8 },
  alerta: { flexDirection: 'row', alignItems: 'flex-start', gap: 10, padding: 12, borderRadius: 16, backgroundColor: cores.alertaFundo },
  alertaTexto: { flex: 1, fontFamily: fontes.medio, fontSize: 13, lineHeight: 18, color: cores.alerta },
  botao: { minHeight: 48, borderRadius: 24, backgroundColor: cores.milho, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 18, marginTop: 4 },
  desligado: { opacity: 0.5 },
  botaoTexto: { fontFamily: fontes.rotulo, fontSize: 16, color: cores.sobreMilho },
});
