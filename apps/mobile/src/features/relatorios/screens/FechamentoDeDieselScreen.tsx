import { DIAS_MAXIMOS_DO_FECHAMENTO, type FechamentoDeDiesel, type NumerosDoDiesel } from '@talhio/shared';
import { useState } from 'react';
import { Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { CabecalhoTela } from '@/shared/components/CabecalhoTela';
import { Carregando, ErroComTentarDeNovo, Vazio } from '@/shared/components/estado-tela';
import { Icone } from '@/shared/components/Icone';
import { horasMinutos } from '@/shared/lib/format';
import { cores, fontes, MARGEM_TELA } from '@/shared/theme/tokens';

import { CalendarioDePeriodo } from '../components/CalendarioDePeriodo';
import { periodoInicialDoDiesel, useBaixarPlanilhaDeDiesel, useFechamentoDeDiesel } from '../hooks/useFechamentoDeDiesel';
import { relatoriosKeys } from '../relatorios.keys';

const TEXTOS_DO_CALENDARIO = { titulo: 'Período do diesel', botao: 'Ver diesel', maximoDeDias: DIAS_MAXIMOS_DO_FECHAMENTO };
const SEM = '—';

const num = (valor: number | null, casas = 1) => (valor === null ? SEM : valor.toLocaleString('pt-BR', { minimumFractionDigits: casas, maximumFractionDigits: casas }));
const litros = (valor: number | null) => (valor === null ? SEM : `${Math.round(valor).toLocaleString('pt-BR')} L`);
const reais = (valor: number | null) => (valor === null ? null : valor.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL', maximumFractionDigits: 0 }));
const diaCurto = (dia: string) => `${dia.slice(8, 10)}/${dia.slice(5, 7)}`;
const diaLongo = (dia: string) => new Date(`${dia}T12:00:00`).toLocaleDateString('pt-BR', { day: 'numeric', month: 'short' });

/** A linha de apoio de um total: só o que tem dado entra, para não encher de traços. */
function apoio(n: NumerosDoDiesel): string {
  return [`${horasMinutos(n.horas)} de motor`, n.lPorHora === null ? null : `${num(n.lPorHora)} L/h`, n.lPorHa === null ? null : `${num(n.lPorHa)} L/ha`, n.litrosParada === null ? null : `${litros(n.litrosParada)} com a máquina parada`]
    .filter(Boolean)
    .join(' · ');
}

/**
 * Diesel de cada máquina, dia a dia: a conta que o agrônomo fazia na mão. Abre no mês até hoje; o período troca no
 * topo. Cada máquina é um cartão com o total; tocar abre os dias. "Baixar planilha" entrega o mesmo em arquivo que o
 * Excel abre, para conferir e guardar.
 */
export function FechamentoDeDieselScreen() {
  const { bottom } = useSafeAreaInsets();
  const [periodo, setPeriodo] = useState(periodoInicialDoDiesel);
  const [calendarioAberto, setCalendarioAberto] = useState(false);
  const [aberta, setAberta] = useState<string | null>(null);
  const { fechamento, carregando, atualizando, erro, atualizar } = useFechamentoDeDiesel(periodo.de, periodo.ate);
  const planilha = useBaixarPlanilhaDeDiesel();

  return (
    <View style={styles.tela}>
      <CabecalhoTela consultas={[relatoriosKeys.diesel(periodo.de, periodo.ate)]} voltar titulo="Diesel por máquina" subtitulo="Dia a dia, com o que o motor informou">
        <Pressable accessibilityRole="button" accessibilityLabel={`Período: ${diaLongo(periodo.de)} a ${diaLongo(periodo.ate)}. Trocar`} onPress={() => setCalendarioAberto(true)} style={styles.periodo}>
          <Icone nome="calendario" cor={cores.texto} tamanho={18} espessura={2.2} />
          <Text style={styles.periodoTexto}>
            {diaLongo(periodo.de)} – {diaLongo(periodo.ate)}
          </Text>
        </Pressable>
      </CabecalhoTela>

      {carregando ? (
        <View style={styles.espera}>
          <Carregando />
        </View>
      ) : erro || !fechamento ? (
        <View style={styles.espera}>
          <ErroComTentarDeNovo mensagem={erro?.message ?? 'Não deu para buscar o diesel.'} aoTentar={atualizar} />
        </View>
      ) : fechamento.maquinas.length === 0 ? (
        <View style={styles.espera}>
          <Vazio>Nenhuma máquina ligou o motor neste período.</Vazio>
        </View>
      ) : (
        <ScrollView contentContainerStyle={[styles.conteudo, { paddingBottom: Math.max(bottom, 16) + 20 }]} refreshControl={<RefreshControl refreshing={atualizando} onRefresh={atualizar} tintColor={cores.primario} />} showsVerticalScrollIndicator={false}>
          <Total fechamento={fechamento} />
          {fechamento.maquinas.map((m) => (
            <Maquina key={m.id} maquina={m} aberta={aberta === m.id} aoTocar={() => setAberta((atual) => (atual === m.id ? null : m.id))} />
          ))}
          <Pressable accessibilityRole="button" disabled={planilha.baixando} onPress={() => planilha.baixar(periodo)} style={[styles.botao, planilha.baixando && styles.esmaecido]}>
            <Icone nome="baixar" cor={cores.sobreMilho} tamanho={20} espessura={2.2} />
            <Text style={styles.botaoTexto}>{planilha.baixando ? 'Gerando a planilha…' : 'Baixar planilha'}</Text>
          </Pressable>
          {planilha.erro ? <Text style={styles.erro}>{planilha.erro.message}</Text> : null}
          <Text style={styles.nota}>
            Litros e horas são os que o motor informa à John Deere. Dia com traço não teve leitura de litros: ele não entra no total nem no L/h.
            {fechamento.precoDoDiesel === null ? ' Para ver o custo em reais, informe o preço do diesel em Config.' : ''}
          </Text>
        </ScrollView>
      )}

      <CalendarioDePeriodo
        aberto={calendarioAberto}
        de={periodo.de}
        ate={periodo.ate}
        aoFechar={() => setCalendarioAberto(false)}
        aoEscolher={(de, ate) => {
          setPeriodo({ de, ate });
          setAberta(null);
          setCalendarioAberto(false);
        }}
        textos={TEXTOS_DO_CALENDARIO}
      />
    </View>
  );
}

function Total({ fechamento }: { fechamento: FechamentoDeDiesel }) {
  const custo = reais(fechamento.total.custo);
  return (
    <View style={[styles.cartao, styles.cartaoTotal]}>
      <Text style={styles.rotulo}>Todas as máquinas</Text>
      <Text style={styles.grande}>{custo ?? litros(fechamento.total.litros)}</Text>
      {custo ? <Text style={styles.medida}>{litros(fechamento.total.litros)} de diesel</Text> : null}
      <Text style={styles.apoio}>{apoio(fechamento.total)}</Text>
    </View>
  );
}

function Maquina({ maquina, aberta, aoTocar }: { maquina: FechamentoDeDiesel['maquinas'][number]; aberta: boolean; aoTocar: () => void }) {
  const custo = reais(maquina.total.custo);
  return (
    <View style={styles.cartao}>
      <Pressable accessibilityRole="button" accessibilityState={{ expanded: aberta }} accessibilityLabel={`${maquina.nome}, ${litros(maquina.total.litros)}. ${aberta ? 'Fechar os dias' : 'Ver os dias'}`} onPress={aoTocar} style={styles.topo}>
        <View style={styles.cresce}>
          <Text style={styles.nome} numberOfLines={1}>
            {maquina.nome}
          </Text>
          <Text style={styles.apoio}>{apoio(maquina.total)}</Text>
          {maquina.diasSemLeitura > 0 ? (
            <Text style={styles.aviso}>
              {maquina.diasSemLeitura === 1 ? '1 dia com motor ligado e sem leitura de litros.' : `${maquina.diasSemLeitura} dias com motor ligado e sem leitura de litros.`}
            </Text>
          ) : null}
        </View>
        <View style={styles.direita}>
          <Text style={styles.valor}>{litros(maquina.total.litros)}</Text>
          {custo ? <Text style={styles.medida}>{custo}</Text> : null}
        </View>
      </Pressable>
      {aberta ? (
        <View style={styles.dias}>
          <View style={styles.linha}>
            <Text style={[styles.cabeca, styles.colDia]}>Dia</Text>
            <Text style={[styles.cabeca, styles.col]}>Motor</Text>
            <Text style={[styles.cabeca, styles.col]}>Litros</Text>
            <Text style={[styles.cabeca, styles.col]}>L/h</Text>
            <Text style={[styles.cabeca, styles.col]}>L/ha</Text>
          </View>
          {maquina.dias.map((d) => (
            <View key={d.dia} style={styles.linha}>
              <Text style={[styles.celula, styles.colDia]}>{diaCurto(d.dia)}</Text>
              <Text style={[styles.celula, styles.col]}>{horasMinutos(d.horas)}</Text>
              <Text style={[styles.celula, styles.col, styles.forte]}>{d.litros === null ? SEM : Math.round(d.litros).toLocaleString('pt-BR')}</Text>
              <Text style={[styles.celula, styles.col]}>{num(d.lPorHora)}</Text>
              <Text style={[styles.celula, styles.col]}>{num(d.lPorHa)}</Text>
            </View>
          ))}
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  tela: { flex: 1, backgroundColor: cores.fundo },
  espera: { flex: 1, justifyContent: 'center' },
  periodo: { alignSelf: 'flex-start', height: 44, flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 16, borderRadius: 22, backgroundColor: cores.cartao },
  periodoTexto: { fontFamily: fontes.rotulo, fontSize: 15, color: cores.texto },
  conteudo: { paddingHorizontal: MARGEM_TELA, paddingTop: 16, gap: 12 },
  cartao: { backgroundColor: cores.cartao, borderWidth: 1, borderColor: cores.borda, borderRadius: 24, paddingVertical: 14, paddingHorizontal: 16, gap: 4 },
  cartaoTotal: { paddingVertical: 18 },
  rotulo: { fontFamily: fontes.regular, fontSize: 14, lineHeight: 18, color: cores.textoMedio },
  grande: { fontFamily: fontes.titulo, fontSize: 30, lineHeight: 36, color: cores.texto },
  medida: { fontFamily: fontes.regular, fontSize: 14, lineHeight: 18, color: cores.textoMedio },
  apoio: { fontFamily: fontes.regular, fontSize: 13, lineHeight: 18, color: cores.textoSuave },
  aviso: { fontFamily: fontes.regular, fontSize: 13, lineHeight: 18, color: cores.aviso },
  topo: { flexDirection: 'row', alignItems: 'flex-start', gap: 12, minHeight: 44 },
  cresce: { flex: 1, gap: 2 },
  direita: { alignItems: 'flex-end', gap: 2 },
  nome: { fontFamily: fontes.titulo, fontSize: 17, lineHeight: 21, color: cores.texto },
  valor: { fontFamily: fontes.titulo, fontSize: 18, lineHeight: 22, color: cores.texto },
  dias: { marginTop: 8, paddingTop: 8, borderTopWidth: 1, borderTopColor: cores.divisor, gap: 6 },
  linha: { flexDirection: 'row', alignItems: 'center' },
  colDia: { width: 52 },
  col: { flex: 1, textAlign: 'right' },
  cabeca: { fontFamily: fontes.regular, fontSize: 12, lineHeight: 16, color: cores.textoSuave },
  celula: { fontFamily: fontes.regular, fontSize: 14, lineHeight: 20, color: cores.texto },
  forte: { fontFamily: fontes.semi },
  botao: { minHeight: 52, borderRadius: 26, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, backgroundColor: cores.milho },
  botaoTexto: { fontFamily: fontes.rotulo, fontSize: 15, color: cores.sobreMilho },
  esmaecido: { opacity: 0.6 },
  erro: { fontFamily: fontes.regular, fontSize: 13, color: cores.aviso },
  nota: { fontFamily: fontes.regular, fontSize: 12, lineHeight: 17, color: cores.textoSuave },
});
