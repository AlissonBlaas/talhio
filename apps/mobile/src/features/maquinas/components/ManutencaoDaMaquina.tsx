import type { Maquina } from '@talhio/shared';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

import { useSessao } from '@/shared/lib/sessao';
import { cores, fontes } from '@/shared/theme/tokens';

import { useDefinirManutencao } from '../hooks/useDefinirManutencao';

const horas = (h: number) => `${Math.round(Math.abs(h)).toLocaleString('pt-BR')} h`;

/**
 * Manutenção por horas de motor: o administrador diz de quantas em quantas horas, e o Talhio avisa (aba de
 * notificações e push) quando está chegando e quando vence, pelo horímetro que a máquina informa. "Marcar como feita"
 * recomeça a contagem do horímetro de agora. Os demais usuários só veem.
 */
export function ManutencaoDaMaquina({ maquina }: { maquina: Maquina }) {
  const sessao = useSessao();
  const admin = sessao.status === 'logado' && sessao.usuario.papel === 'admin';
  const { definir, salvando, erro } = useDefinirManutencao(maquina.id);
  const plano = maquina.manutencao;
  const [texto, setTexto] = useState(plano ? String(Math.round(plano.intervaloH)) : '');

  const digitado = texto.trim() === '' ? null : Number(texto.replace(',', '.'));
  const valido = digitado === null || (Number.isFinite(digitado) && digitado >= 10 && digitado <= 5000);
  const mudou = valido && digitado !== (plano ? Math.round(plano.intervaloH) : null);
  const semHorimetro = maquina.horimetro === null;

  const situacao = !plano
    ? 'Sem manutenção cadastrada. Informe de quantas em quantas horas de motor para receber o aviso.'
    : plano.faltamH === null
      ? `Próxima com ${horas(plano.proximaComH)} de motor. A máquina não informa o horímetro agora.`
      : plano.faltamH <= 0
        ? `Vencida há ${horas(plano.faltamH)}: era com ${horas(plano.proximaComH)} de motor.`
        : `Faltam ${horas(plano.faltamH)}: a próxima é com ${horas(plano.proximaComH)} de motor.`;
  const vencida = !!plano && plano.faltamH !== null && plano.faltamH <= 0;

  return (
    <View style={styles.linha}>
      <View style={styles.topo}>
        <Text style={styles.rotulo}>Manutenção</Text>
        {admin ? (
          <View style={styles.campo}>
            <Text style={styles.unidade}>a cada</Text>
            <TextInput accessibilityLabel="Intervalo da manutenção em horas de motor" value={texto} onChangeText={setTexto} placeholder="—" placeholderTextColor={cores.textoSuave} keyboardType="number-pad" maxLength={4} style={styles.entrada} />
            <Text style={styles.unidade}>h</Text>
          </View>
        ) : (
          <Text style={styles.valor}>{plano ? `a cada ${horas(plano.intervaloH)}` : '—'}</Text>
        )}
      </View>
      <Text style={[styles.apoio, (!valido || vencida) && styles.erro]}>{!valido ? 'Use um intervalo entre 10 e 5.000 horas.' : situacao}</Text>
      {semHorimetro && admin && !plano ? <Text style={styles.apoio}>Esta máquina não informa o horímetro: a contagem só começa quando ele voltar.</Text> : null}
      {erro ? <Text style={[styles.apoio, styles.erro]}>{erro.message || 'Não deu para salvar. Tente de novo.'}</Text> : null}
      {admin ? (
        <View style={styles.botoes}>
          {plano && !mudou ? (
            <Pressable accessibilityRole="button" disabled={salvando || semHorimetro} onPress={() => definir({ intervaloH: plano.intervaloH })} style={[styles.salvar, (salvando || semHorimetro) && styles.apagado]}>
              <Text style={styles.salvarTexto}>{salvando ? 'Salvando…' : 'Marcar como feita'}</Text>
            </Pressable>
          ) : null}
          {mudou ? (
            <Pressable
              accessibilityRole="button"
              disabled={salvando}
              // Mudar só o intervalo mantém de onde a contagem começou; cadastrar pela primeira vez começa do horímetro de agora.
              onPress={() => definir(digitado === null ? { intervaloH: null } : plano ? { intervaloH: digitado, feitaComH: plano.feitaComH } : { intervaloH: digitado })}
              style={[styles.salvar, salvando && styles.apagado]}>
              <Text style={styles.salvarTexto}>{salvando ? 'Salvando…' : digitado === null ? 'Remover manutenção' : plano ? 'Salvar intervalo' : 'Começar a contar de agora'}</Text>
            </Pressable>
          ) : null}
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  linha: { paddingVertical: 13, gap: 6, borderBottomWidth: 1, borderBottomColor: cores.divisor, marginBottom: -1 },
  topo: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 16 },
  rotulo: { fontFamily: fontes.regular, fontSize: 14, lineHeight: 18, color: cores.textoMedio },
  valor: { fontFamily: fontes.semi, fontSize: 14, lineHeight: 18, color: cores.texto },
  campo: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  entrada: { minWidth: 64, minHeight: 44, borderRadius: 22, borderWidth: 1, borderColor: cores.borda, paddingHorizontal: 14, textAlign: 'right', fontFamily: fontes.semi, fontSize: 15, color: cores.texto, backgroundColor: cores.fundo },
  unidade: { fontFamily: fontes.semi, fontSize: 14, color: cores.textoMedio },
  apoio: { fontFamily: fontes.regular, fontSize: 12, lineHeight: 16, color: cores.textoSuave },
  erro: { color: cores.aviso },
  botoes: { flexDirection: 'row', justifyContent: 'flex-end', gap: 8 },
  salvar: { minHeight: 44, borderRadius: 22, paddingHorizontal: 18, backgroundColor: cores.milho, alignItems: 'center', justifyContent: 'center' },
  salvarTexto: { fontFamily: fontes.rotulo, fontSize: 14, color: cores.sobreMilho },
  apagado: { opacity: 0.5 },
});
