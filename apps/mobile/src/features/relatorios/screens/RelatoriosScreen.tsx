import { pontasDoIntervalo, type Periodo } from '@talhio/shared';
import { useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { BarraDeStatus } from '@/shared/components/BarraDeStatus';
import { Surgir } from '@/shared/components/animacoes';
import { useAlturaDaBarra } from '@/shared/components/BarraDeAbas';
import { CabecalhoTela } from '@/shared/components/CabecalhoTela';
import { ErroComTentarDeNovo } from '@/shared/components/estado-tela';
import { Icone } from '@/shared/components/Icone';
import { ConectarWhatsapp, useEnviarAoGrupo } from '@/features/whatsapp';
import { useSouAdmin } from '@/shared/lib/sessao';
import { cores, fontes, MARGEM_TELA } from '@/shared/theme/tokens';

import { BarrasPorMaquina } from '../components/BarrasPorMaquina';
import { CalendarioDePeriodo } from '../components/CalendarioDePeriodo';
import { CartaoDiesel } from '../components/CartaoDiesel';
import { Destaques } from '../components/Destaques';
import { CartaoResumo } from '../components/CartaoResumo';
import { CartaoTalhoes } from '../components/CartaoTalhoes';
import { GradeIndicadores } from '../components/GradeIndicadores';
import { MaisDetalhes } from '../components/MaisDetalhes';
import { RelatorioEsqueleto } from '../components/RelatorioEsqueleto';
import { SeletorData } from '../components/SeletorData';
import { SeletorMaquinas } from '../components/SeletorMaquinas';
import { SeletorPeriodo } from '../components/SeletorPeriodo';
import { useBaixarPdf } from '../hooks/useBaixarPdf';
import { useRelatorio } from '../hooks/useRelatorio';
import { hojeIso, intervalo, intervaloPadrao, mover } from '../datas';
import { indicadoresDe, rotuloDoPeriodo, textoParaCompartilhar } from '../textos';
import { relatoriosKeys } from '../relatorios.keys';

export function RelatoriosScreen() {
  const router = useRouter();
  const { top } = useSafeAreaInsets();
  const alturaBarra = useAlturaDaBarra();
  const [periodo, setPeriodo] = useState<Periodo>('dia');
  // null = o período corrente (hoje, últimos 7 dias, mês atual); senão AAAA-MM-DD.
  const [data, setData] = useState<string | null>(null);
  // Vazio = todas as máquinas da fazenda. Vale para a tela, o PDF e o envio ao grupo.
  const [maquinaIds, setMaquinaIds] = useState<string[]>([]);
  const { relatorio, carregando, trocando, buscando, erro, atualizando, atualizar, refazerPara } = useRelatorio(periodo, data, maquinaIds);
  // Toda escolha de máquinas refaz o relatório do zero: esqueleto, busca nova e a tela remontada.
  const escolherMaquinas = (ids: string[]) => {
    refazerPara(ids);
    setMaquinaIds(ids);
  };
  const { baixar, baixando, erro: erroPdf } = useBaixarPdf();
  const envio = useEnviarAoGrupo();
  const admin = useSouAdmin();
  // Outro dia, período ou máquinas: o "Enviado ao grupo" era do relatório anterior.
  const { esquecerEnvio } = envio;
  useEffect(() => {
    esquecerEnvio();
    // Só quando o relatório muda; `esquecerEnvio` é recriado a cada desenho.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [periodo, data, maquinaIds]);
  // Aberto uma vez, continua aberto ao trocar de dia ou de período.
  const [detalhes, setDetalhes] = useState(false);
  // Período livre: `data` leva as duas pontas ("de~até") e o calendário abre para a pessoa escolher.
  const [calendario, setCalendario] = useState(false);
  const pontas = periodo === 'intervalo' ? pontasDoIntervalo(data) : null;
  const trocarPeriodo = (novo: Periodo) => {
    setPeriodo(novo);
    setData(novo === 'intervalo' ? intervaloPadrao() : null);
    if (novo === 'intervalo') setCalendario(true);
  };

  return (
    <View style={styles.tela}>
      <ScrollView
        contentContainerStyle={[styles.conteudo, { paddingBottom: relatorio && !carregando ? 16 : alturaBarra + 16 }]}
        showsVerticalScrollIndicator={false}
        refreshControl={<RefreshControl progressViewOffset={top} refreshing={atualizando} onRefresh={atualizar} tintColor={cores.milho} />}>
        <CabecalhoTela consultas={[relatoriosKeys.periodo(periodo, data, maquinaIds)]} titulo="Relatório">
          <SeletorPeriodo valor={periodo} aoMudar={trocarPeriodo} />
          <SeletorData
            rotulo={relatorio && !trocando ? rotuloDoPeriodo(relatorio) : ' '}
            noAtual={pontas ? pontas.ate >= hojeIso() : data === null}
            aoEscolher={pontas ? () => setCalendario(true) : undefined}
            aoVoltar={() => setData(mover(data, periodo, -1))}
            aoAvancar={() => setData(mover(data, periodo, 1))}
            aoIrParaHoje={() => setData(null)}
          />
        </CabecalhoTela>
        {pontas ? (
          <CalendarioDePeriodo
            aberto={calendario}
            de={pontas.de}
            ate={pontas.ate}
            aoFechar={() => setCalendario(false)}
            aoEscolher={(de, ate) => {
              setData(intervalo(de, ate));
              setCalendario(false);
            }}
          />
        ) : null}

        <SeletorMaquinas escolhidas={maquinaIds} aoMudar={escolherMaquinas} />

        {carregando ? (
          <RelatorioEsqueleto />
        ) : erro || !relatorio ? (
          <View style={styles.espera}>
            <ErroComTentarDeNovo mensagem={erro?.message ?? 'Sem dados para o relatório.'} aoTentar={atualizar} />
          </View>
        ) : (
          // Enquanto o período novo carrega, o anterior fica visível, esmaecido.
          <View style={[styles.corpo, trocando && styles.esmaecido]}>
            {/* A chave troca com o período: o conteúdo novo entra animado, em sequência. */}
            <Surgir key={`resumo-${relatorio.periodo}-${maquinaIds.join(',')}`}>
              <CartaoResumo titulo={relatorio.periodo === 'dia' ? 'Resumo do dia' : relatorio.periodo === 'mes' ? 'Resumo do mês' : relatorio.periodo === 'intervalo' ? 'Resumo do período' : 'Resumo da semana'} texto={relatorio.resumo} />
            </Surgir>
            <Destaques key={`destaques-${relatorio.periodo}-${maquinaIds.join(',')}`} relatorio={relatorio} />
            <GradeIndicadores key={`indicadores-${relatorio.periodo}-${maquinaIds.join(',')}`} indicadores={indicadoresDe(relatorio)} />
            <Surgir key={`barras-${relatorio.periodo}-${maquinaIds.join(',')}`} ordem={5}>
              <BarrasPorMaquina maquinas={relatorio.porMaquina} />
            </Surgir>
            <CartaoTalhoes key={`talhoes-${relatorio.periodo}-${maquinaIds.join(',')}`} relatorio={relatorio} />
            <CartaoDiesel key={`diesel-${relatorio.periodo}-${maquinaIds.join(',')}`} relatorio={relatorio} />
            {/* A conta que se fazia na mão: cada máquina, dia a dia, com planilha para conferir e guardar. */}
            <Pressable accessibilityRole="button" onPress={() => router.navigate('/fechamento-diesel')} style={[styles.botao, styles.botaoContorno]}>
              <Text style={styles.botaoContornoTexto}>Diesel por máquina, dia a dia</Text>
            </Pressable>
            <MaisDetalhes key={`detalhes-${relatorio.periodo}-${maquinaIds.join(',')}`} relatorio={relatorio} aberto={detalhes} aoAlternar={() => setDetalhes((antes) => !antes)} />
          </View>
        )}
      </ScrollView>
      <BarraDeStatus sobre="verde" />

      {/* Sempre à mão, sem rolar até o fim: é o que se faz com o relatório todo dia. */}
      {relatorio && !carregando ? (
        <View style={[styles.rodape, { marginBottom: alturaBarra }]}>
          {erroPdf ? <Text style={styles.erro}>{erroPdf.message}</Text> : null}
          <View style={styles.acoes}>
            {admin ? (
              <Pressable
                accessibilityRole="button"
                accessibilityState={{ disabled: buscando || !envio.paraOGrupo }}
                disabled={buscando || envio.enviando || !envio.paraOGrupo}
                onPress={() => void envio.enviar({ texto: textoParaCompartilhar(relatorio), relatorio: { periodo, data, maquinaIds } })}
                style={[styles.botao, styles.enviar, (buscando || !envio.paraOGrupo) && styles.esmaecido]}>
                <Icone nome="enviar" cor={cores.sobreMilho} tamanho={20} espessura={2.2} />
                {/* Só envia o que está na tela depois de o dado chegar: enquanto busca, o botão espera. */}
                <Text style={styles.botaoTexto} numberOfLines={1} adjustsFontSizeToFit>
                  {buscando && envio.paraOGrupo ? 'Atualizando…' : envio.rotulo('Enviar ao grupo')}
                </Text>
              </Pressable>
            ) : null}
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={baixando ? 'Gerando o PDF' : 'Baixar o PDF com gráficos'}
              disabled={buscando || baixando}
              onPress={() => baixar({ periodo, data, relatorio, maquinaIds })}
              style={[styles.botao, styles.botaoContorno, admin ? styles.pdf : styles.enviar, (buscando || baixando) && styles.esmaecido]}>
              <Icone nome="baixar" cor={cores.escuro} tamanho={20} espessura={2.2} />
              <Text style={styles.botaoContornoTexto}>{baixando ? 'Gerando…' : admin ? 'PDF' : 'Baixar PDF'}</Text>
            </Pressable>
          </View>
          <ConectarWhatsapp />
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  tela: { flex: 1, backgroundColor: cores.fundo },
  conteudo: { gap: 16, flexGrow: 1 },
  espera: { flex: 1, minHeight: 320 },
  corpo: { gap: 14, paddingHorizontal: MARGEM_TELA },
  esmaecido: { opacity: 0.5 },
  botao: { height: 54, borderRadius: 27, backgroundColor: cores.milho, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 },
  botaoContorno: { backgroundColor: 'transparent', borderWidth: 2, borderColor: cores.escuro },
  botaoContornoTexto: { fontFamily: fontes.rotulo, fontSize: 17, color: cores.escuro },
  rodape: { paddingHorizontal: MARGEM_TELA, paddingVertical: 10, gap: 6, backgroundColor: cores.fundo, borderTopWidth: 1, borderTopColor: cores.borda },
  acoes: { flexDirection: 'row', gap: 10 },
  enviar: { flex: 1, paddingHorizontal: 16 },
  pdf: { paddingHorizontal: 20 },
  erro: { fontFamily: fontes.medio, fontSize: 14, color: cores.perigoTexto, textAlign: 'center' },
  botaoTexto: { fontFamily: fontes.rotulo, fontSize: 17, color: cores.sobreMilho },
});
