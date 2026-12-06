import { memo, useState } from 'react';
import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Icone } from '@/shared/components/Icone';
import { DIAS_DA_SEMANA, diaIso, mudarMes, semanasDo, somarDias } from '@/shared/lib/calendario';
import { cores, fontes, MARGEM_TELA } from '@/shared/theme/tokens';

type Props = {
  rotulo: string;
  /** O dia escolhido, `AAAA-MM-DD`. */
  valor: string;
  aoEscolher: (dia: string) => void;
  /** Primeiro e último dia que podem ser escolhidos (`AAAA-MM-DD`). Sem eles, qualquer dia vale. */
  minimo?: string;
  maximo?: string;
  /** Título da folha do calendário. */
  titulo?: string;
};

const porExtenso = (dia: string, opcoes: Intl.DateTimeFormatOptions) => new Date(`${dia}T12:00:00`).toLocaleDateString('pt-BR', opcoes);

/** "Hoje, 5 de dez.", "Amanhã, 6 de dez.", "Ontem, 4 de dez." ou "qui., 12 de dez. de 2026". */
export function dataDoCampo(dia: string, hoje = diaIso(new Date())): string {
  const curta = porExtenso(dia, { day: 'numeric', month: 'short' });
  if (dia === hoje) return `Hoje, ${curta}`;
  if (dia === somarDias(hoje, 1)) return `Amanhã, ${curta}`;
  if (dia === somarDias(hoje, -1)) return `Ontem, ${curta}`;
  return porExtenso(dia, { weekday: 'short', day: 'numeric', month: 'short', ...(dia.slice(0, 4) === hoje.slice(0, 4) ? {} : { year: 'numeric' }) });
}

/**
 * Campo de um dia só: na tela é uma linha com a data escolhida; tocar abre uma folha com o calendário do mês, os
 * atalhos "Hoje" e "Amanhã" e as setas de mês. Um toque no dia escolhe e fecha. Dia fora de `minimo`/`maximo` fica
 * apagado. Feito à mão, sem biblioteca nativa (como o calendário de período dos relatórios).
 */
export const CampoDeData = memo(function CampoDeData({ rotulo, valor, aoEscolher, minimo, maximo, titulo }: Props) {
  const [aberto, setAberto] = useState(false);
  return (
    <View style={styles.campo}>
      <Text style={styles.rotulo}>{rotulo}</Text>
      <Pressable accessibilityRole="button" accessibilityLabel={`${rotulo}: ${dataDoCampo(valor)}. Toque para trocar`} onPress={() => setAberto(true)} style={styles.entrada}>
        <Icone nome="calendario" cor={cores.textoMedio} tamanho={20} espessura={2} />
        <Text style={styles.valor} numberOfLines={1}>
          {dataDoCampo(valor)}
        </Text>
        <Text style={styles.trocar}>Trocar</Text>
      </Pressable>
      <Modal visible={aberto} animationType="slide" presentationStyle="pageSheet" onRequestClose={() => setAberto(false)}>
        {/* Montada só enquanto aberta: cada abertura começa no mês do dia escolhido. */}
        {aberto ? (
          <Folha
            titulo={titulo ?? rotulo}
            valor={valor}
            minimo={minimo}
            maximo={maximo}
            aoFechar={() => setAberto(false)}
            aoEscolher={(dia) => {
              aoEscolher(dia);
              setAberto(false);
            }}
          />
        ) : null}
      </Modal>
    </View>
  );
});

type DaFolha = { titulo: string; valor: string; minimo?: string; maximo?: string; aoFechar: () => void; aoEscolher: (dia: string) => void };

function Folha({ titulo, valor, minimo, maximo, aoFechar, aoEscolher }: DaFolha) {
  const { bottom } = useSafeAreaInsets();
  const hoje = diaIso(new Date());
  const [mes, setMes] = useState(valor.slice(0, 7));
  const vale = (dia: string) => (!minimo || dia >= minimo) && (!maximo || dia <= maximo);
  const temAntes = !minimo || mes > minimo.slice(0, 7);
  const temDepois = !maximo || mes < maximo.slice(0, 7);
  const nomeDoMes = porExtenso(`${mes}-01`, { month: 'long', year: 'numeric' });
  const atalhos = [
    { dia: hoje, texto: 'Hoje' },
    { dia: somarDias(hoje, 1), texto: 'Amanhã' },
  ].filter((a) => vale(a.dia));

  return (
    <View style={[styles.folha, { paddingBottom: Math.max(bottom, 16) }]}>
      <View style={styles.topo}>
        <Text style={styles.titulo}>{titulo}</Text>
        <Pressable accessibilityRole="button" accessibilityLabel="Fechar" onPress={aoFechar} style={styles.redondo}>
          <Icone nome="fechar" cor={cores.texto} tamanho={18} espessura={2.2} />
        </Pressable>
      </View>

      {atalhos.length > 0 ? (
        <View style={styles.atalhos}>
          {atalhos.map((a) => (
            <Pressable key={a.dia} accessibilityRole="button" accessibilityState={{ selected: a.dia === valor }} onPress={() => aoEscolher(a.dia)} style={[styles.atalho, a.dia === valor && styles.atalhoMarcado]}>
              <Text style={[styles.atalhoTexto, a.dia === valor && styles.atalhoTextoMarcado]}>{a.texto}</Text>
            </Pressable>
          ))}
        </View>
      ) : null}

      <View style={styles.mes}>
        <Pressable accessibilityRole="button" accessibilityLabel="Mês anterior" accessibilityState={{ disabled: !temAntes }} disabled={!temAntes} onPress={() => setMes(mudarMes(mes, -1))} style={[styles.redondo, !temAntes && styles.apagado]}>
          <Icone nome="voltar" cor={cores.texto} tamanho={18} espessura={2.2} />
        </Pressable>
        <Text style={styles.mesTexto}>{nomeDoMes.charAt(0).toUpperCase() + nomeDoMes.slice(1)}</Text>
        <Pressable accessibilityRole="button" accessibilityLabel="Próximo mês" accessibilityState={{ disabled: !temDepois }} disabled={!temDepois} onPress={() => setMes(mudarMes(mes, 1))} style={[styles.redondo, !temDepois && styles.apagado]}>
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
              const fora = !vale(dia);
              const escolhido = dia === valor;
              return (
                <Pressable
                  key={j}
                  accessibilityRole="button"
                  accessibilityLabel={porExtenso(dia, { weekday: 'long', day: 'numeric', month: 'long' })}
                  accessibilityState={{ selected: escolhido, disabled: fora }}
                  disabled={fora}
                  onPress={() => aoEscolher(dia)}
                  style={[styles.casa, dia === hoje && !escolhido && styles.casaHoje, escolhido && styles.casaEscolhida]}>
                  <Text style={[styles.dia, fora && styles.diaFora, escolhido && styles.diaEscolhido]}>{Number(dia.slice(8))}</Text>
                </Pressable>
              );
            })}
          </View>
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  campo: { gap: 6 },
  rotulo: { fontFamily: fontes.medio, fontSize: 13, lineHeight: 16, color: cores.textoMedio },
  entrada: { height: 48, borderRadius: 22, borderWidth: 1, borderColor: cores.campoBorda, backgroundColor: cores.campoFundo, paddingHorizontal: 14, flexDirection: 'row', alignItems: 'center', gap: 10 },
  valor: { flex: 1, fontFamily: fontes.medio, fontSize: 15, color: cores.texto },
  trocar: { fontFamily: fontes.rotuloLeve, fontSize: 13, color: cores.textoSuave },
  folha: { flex: 1, backgroundColor: cores.fundo, paddingHorizontal: MARGEM_TELA, paddingTop: 20, gap: 14 },
  topo: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  titulo: { flex: 1, fontFamily: fontes.titulo, fontSize: 24, lineHeight: 28, color: cores.texto },
  redondo: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', backgroundColor: cores.cartao, borderWidth: 1, borderColor: cores.borda },
  apagado: { opacity: 0.35 },
  espelho: { transform: [{ scaleX: -1 }] },
  atalhos: { flexDirection: 'row', gap: 8 },
  atalho: { minHeight: 44, paddingHorizontal: 18, borderRadius: 22, borderWidth: 1, borderColor: cores.borda, backgroundColor: cores.cartao, alignItems: 'center', justifyContent: 'center' },
  atalhoMarcado: { backgroundColor: cores.milho, borderColor: cores.milho },
  atalhoTexto: { fontFamily: fontes.medio, fontSize: 15, color: cores.texto },
  atalhoTextoMarcado: { fontFamily: fontes.rotulo, color: cores.sobreMilho },
  mes: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  mesTexto: { fontFamily: fontes.rotulo, fontSize: 17, color: cores.texto },
  semana: { flexDirection: 'row' },
  letra: { flex: 1, textAlign: 'center', paddingVertical: 6, fontFamily: fontes.medio, fontSize: 13, color: cores.textoSuave },
  casa: { flex: 1, height: 46, alignItems: 'center', justifyContent: 'center', borderRadius: 23 },
  casaHoje: { borderWidth: 1, borderColor: cores.bordaForte },
  casaEscolhida: { backgroundColor: cores.milho },
  dia: { fontFamily: fontes.medio, fontSize: 16, color: cores.texto },
  diaFora: { color: cores.bordaForte },
  diaEscolhido: { fontFamily: fontes.rotulo, color: cores.sobreMilho },
});
