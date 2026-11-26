import { useState } from 'react';
import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Icone } from '@/shared/components/Icone';
import { cores, fontes, MARGEM_TELA } from '@/shared/theme/tokens';

import { diasEntre, hojeIso, MAXIMO_DE_DIAS } from '../datas';

type Props = {
  aberto: boolean;
  /** O período que está na tela, para o calendário abrir nele. */
  de: string;
  ate: string;
  aoFechar: () => void;
  aoEscolher: (de: string, ate: string) => void;
  /** Para usar o mesmo calendário fora do relatório (ex.: histórico do caminho da máquina). Sem isto, vale o do relatório. */
  textos?: { titulo: string; botao: string; maximoDeDias: number };
};

const DIAS_DA_SEMANA = ['D', 'S', 'T', 'Q', 'Q', 'S', 'S'];
const doisDigitos = (n: number) => String(n).padStart(2, '0');
const dataCurta = (dia: string) => new Date(`${dia}T12:00:00`).toLocaleDateString('pt-BR', { day: 'numeric', month: 'short', year: 'numeric' });

/** As semanas do mês (`AAAA-MM`): cada casa é um dia AAAA-MM-DD ou nulo (casa vazia antes do dia 1 e depois do último). */
function semanasDo(mes: string): (string | null)[][] {
  const [ano, m] = mes.split('-').map(Number) as [number, number];
  const vazias = new Date(ano, m - 1, 1).getDay();
  const ultimo = new Date(ano, m, 0).getDate();
  const casas: (string | null)[] = [...Array<null>(vazias).fill(null), ...Array.from({ length: ultimo }, (_, i) => `${mes}-${doisDigitos(i + 1)}`)];
  while (casas.length % 7 !== 0) casas.push(null);
  return Array.from({ length: casas.length / 7 }, (_, i) => casas.slice(i * 7, i * 7 + 7));
}

function mudarMes(mes: string, passo: -1 | 1): string {
  const [ano, m] = mes.split('-').map(Number) as [number, number];
  const d = new Date(ano, m - 1 + passo, 1);
  return `${d.getFullYear()}-${doisDigitos(d.getMonth() + 1)}`;
}

/**
 * Calendário para escolher o primeiro e o último dia do relatório: o primeiro toque marca o começo, o segundo o fim
 * (em qualquer ordem). Dia depois de hoje não entra, e o período só vale até o máximo que o servidor aceita. A
 * escolha só passa para a tela ao tocar em "Ver relatório".
 */
export function CalendarioDePeriodo({ aberto, de, ate, aoFechar, aoEscolher, textos }: Props) {
  return (
    <Modal visible={aberto} animationType="slide" presentationStyle="pageSheet" onRequestClose={aoFechar}>
      {/* Montado só enquanto aberto: cada abertura começa do período que está na tela. */}
      {aberto ? <Folha de={de} ate={ate} aoFechar={aoFechar} aoEscolher={aoEscolher} textos={textos} /> : null}
    </Modal>
  );
}

function Folha({ de, ate, aoFechar, aoEscolher, textos }: Omit<Props, 'aberto'>) {
  const { bottom } = useSafeAreaInsets();
  const maximo = textos?.maximoDeDias ?? MAXIMO_DE_DIAS;
  const hoje = hojeIso();
  const [inicio, setInicio] = useState<string | null>(de);
  const [fim, setFim] = useState<string | null>(ate);
  const [mes, setMes] = useState(ate.slice(0, 7));

  const tocar = (dia: string) => {
    // Com as duas pontas marcadas (ou nenhuma), o toque recomeça a escolha; com uma só, fecha o período.
    if (!inicio || fim) {
      setInicio(dia);
      setFim(null);
    } else if (dia < inicio) {
      setFim(inicio);
      setInicio(dia);
    } else {
      setFim(dia);
    }
  };

  const dias = inicio && fim ? diasEntre(inicio, fim) : null;
  const longo = dias !== null && dias > maximo;
  const titulo = new Date(`${mes}-01T12:00:00`).toLocaleDateString('pt-BR', { month: 'long', year: 'numeric' });
  const noMesAtual = mes >= hoje.slice(0, 7);

  return (
    <View style={[styles.folha, { paddingBottom: Math.max(bottom, 16) }]}>
      <View style={styles.topo}>
        <Text style={styles.titulo}>{textos?.titulo ?? 'Período do relatório'}</Text>
        <Pressable accessibilityRole="button" accessibilityLabel="Fechar" onPress={aoFechar} style={styles.redondo}>
          <Icone nome="fechar" cor={cores.texto} tamanho={18} espessura={2.2} />
        </Pressable>
      </View>

      <Text style={styles.escolha}>{inicio ? `${dataCurta(inicio)}  até  ${fim ? dataCurta(fim) : '…'}` : 'Toque no primeiro dia'}</Text>
      <Text style={[styles.apoio, longo && styles.aviso]}>
        {longo ? `O período pode ter até ${maximo} dias. Este tem ${dias}.` : dias ? (textos ? `${dias} ${dias === 1 ? 'dia' : 'dias'}.` : `${dias} ${dias === 1 ? 'dia' : 'dias'}, comparados com os ${dias === 1 ? 'do dia' : `${dias} dias`} logo antes.`) : 'Agora toque no último dia.'}
      </Text>

      <View style={styles.mes}>
        <Pressable accessibilityRole="button" accessibilityLabel="Mês anterior" onPress={() => setMes(mudarMes(mes, -1))} style={styles.redondo}>
          <Icone nome="voltar" cor={cores.texto} tamanho={18} espessura={2.2} />
        </Pressable>
        <Text style={styles.mesTexto}>{titulo.charAt(0).toUpperCase() + titulo.slice(1)}</Text>
        <Pressable accessibilityRole="button" accessibilityLabel="Próximo mês" accessibilityState={{ disabled: noMesAtual }} disabled={noMesAtual} onPress={() => setMes(mudarMes(mes, 1))} style={[styles.redondo, noMesAtual && styles.apagado]}>
          <View style={styles.espelho}>
            <Icone nome="voltar" cor={cores.texto} tamanho={18} espessura={2.2} />
          </View>
        </Pressable>
      </View>

      <View>
        <View style={styles.semana}>
          {DIAS_DA_SEMANA.map((letra, i) => (
            <Text key={i} style={styles.letra}>
              {letra}
            </Text>
          ))}
        </View>
        {semanasDo(mes).map((semana, i) => (
          <View key={i} style={styles.semana}>
            {semana.map((dia, j) => {
              if (!dia) return <View key={j} style={styles.casa} />;
              const futuro = dia > hoje;
              const ponta = dia === inicio || dia === fim;
              const dentro = !!inicio && !!fim && dia > inicio && dia < fim;
              return (
                <Pressable
                  key={j}
                  accessibilityRole="button"
                  accessibilityLabel={dataCurta(dia)}
                  accessibilityState={{ selected: ponta || dentro, disabled: futuro }}
                  disabled={futuro}
                  onPress={() => tocar(dia)}
                  style={[styles.casa, dentro && styles.casaDentro, ponta && styles.casaPonta]}>
                  <Text style={[styles.dia, futuro && styles.diaFuturo, ponta && styles.diaPonta]}>{Number(dia.slice(8))}</Text>
                </Pressable>
              );
            })}
          </View>
        ))}
      </View>

      <View style={styles.espaco} />
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ disabled: !inicio || !fim || longo }}
        disabled={!inicio || !fim || longo}
        onPress={() => inicio && fim && aoEscolher(inicio, fim)}
        style={[styles.botao, (!inicio || !fim || longo) && styles.apagado]}>
        <Text style={styles.botaoTexto}>{textos?.botao ?? 'Ver relatório'}</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  folha: { flex: 1, backgroundColor: cores.fundo, paddingHorizontal: MARGEM_TELA, paddingTop: 20, gap: 12 },
  topo: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  titulo: { flex: 1, fontFamily: fontes.titulo, fontSize: 24, lineHeight: 28, color: cores.texto },
  redondo: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', backgroundColor: cores.cartao, borderWidth: 1, borderColor: cores.borda },
  apagado: { opacity: 0.35 },
  espelho: { transform: [{ scaleX: -1 }] },
  escolha: { fontFamily: fontes.rotulo, fontSize: 18, color: cores.texto },
  apoio: { fontFamily: fontes.regular, fontSize: 14, lineHeight: 19, color: cores.textoSuave },
  aviso: { fontFamily: fontes.medio, color: cores.perigoTexto },
  mes: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 6 },
  mesTexto: { fontFamily: fontes.rotulo, fontSize: 17, color: cores.texto },
  semana: { flexDirection: 'row' },
  letra: { flex: 1, textAlign: 'center', paddingVertical: 6, fontFamily: fontes.medio, fontSize: 13, color: cores.textoSuave },
  casa: { flex: 1, height: 46, alignItems: 'center', justifyContent: 'center', borderRadius: 23 },
  casaDentro: { backgroundColor: cores.primarioSuave, borderRadius: 0 },
  casaPonta: { backgroundColor: cores.milho },
  dia: { fontFamily: fontes.medio, fontSize: 16, color: cores.texto },
  diaFuturo: { color: cores.bordaForte },
  diaPonta: { fontFamily: fontes.rotulo, color: cores.sobreMilho },
  espaco: { flex: 1 },
  botao: { minHeight: 54, borderRadius: 27, alignItems: 'center', justifyContent: 'center', backgroundColor: cores.milho },
  botaoTexto: { fontFamily: fontes.rotulo, fontSize: 17, color: cores.sobreMilho },
});
