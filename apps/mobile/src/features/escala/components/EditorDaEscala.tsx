import type { DefinirEscala, EscalaItem, Talhao, Turno } from '@talhio/shared';
import { useMemo } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { MapaDoTalhao } from '@/features/talhoes';
import { Autocompletar, type OpcaoDeBusca } from '@/shared/components/Autocompletar';
import { Icone } from '@/shared/components/Icone';
import { Opcoes } from '@/shared/components/Opcoes';
import { hectares } from '@/shared/lib/format';
import { cores, fontes, MARGEM_TELA } from '@/shared/theme/tokens';

import { useFormularioDaEscala } from '../hooks/useFormularioDaEscala';
import { TAREFAS, TURNOS } from '../textos';

type Props = {
  item: EscalaItem;
  /** Nomes já usados na escala de hoje, como atalho. */
  operadores: string[];
  talhoes: Talhao[];
  /** Os turnos que esta máquina já tem gravados, fora o que está sendo editado: para avisar o que o novo vai tirar. */
  outrosTurnos: Turno[];
  salvando: boolean;
  erro: string | null;
  aoSalvar: (dados: DefinirEscala) => void;
  aoTirar: () => void;
  aoFechar: () => void;
};

/** Até quantos talhões a escolha é um botão por talhão; acima disso vira uma linha que abre a lista com busca. */
const TALHOES_EM_BOTOES = 6;
const TEXTOS_DO_TALHAO = { titulo: 'Talhão', buscar: 'Buscar talhão', escolher: 'Sem talhão' };

/** Folha para escolher quem vai em uma máquina, o que faz, onde e em que turno. */
export function EditorDaEscala({ item, operadores, talhoes, outrosTurnos, salvando, erro, aoSalvar, aoTirar, aoFechar }: Props) {
  const { bottom } = useSafeAreaInsets();
  const form = useFormularioDaEscala(item);
  const talhao = talhoes.find((t) => t.id === form.talhaoId) ?? null;
  // O MESMO objeto enquanto a lista não muda: a folha de busca não refaz o filtro à toa.
  const opcoesDeTalhao = useMemo<OpcaoDeBusca[]>(() => talhoes.map((t) => ({ chave: t.id, rotulo: t.nome, outrosNomes: t.grupo ? [t.grupo] : undefined, detalhe: hectares(t.areaHa) })), [talhoes]);
  // "Dia todo" e turno separado não convivem na mesma máquina: quem salva precisa saber o que sai.
  const avisoDoTurno =
    form.turno === 'dia-todo' && outrosTurnos.some((t) => t !== 'dia-todo')
      ? 'Dia todo substitui os outros turnos desta máquina.'
      : form.turno !== 'dia-todo' && outrosTurnos.includes('dia-todo')
        ? 'Ao salvar, o "dia todo" desta máquina sai e ela passa a ter turnos separados.'
        : form.turno !== 'dia-todo' && outrosTurnos.includes(form.turno)
          ? 'Esta máquina já tem alguém nesse turno: salvar troca o operador.'
          : null;
  const salvar = () => {
    const dados = form.conferir();
    if (dados) aoSalvar(dados);
  };

  return (
    <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={styles.tela}>
      <View style={styles.cabecalho}>
        <View style={styles.titulos}>
          <Text style={styles.titulo} numberOfLines={1}>
            {item.maquinaNome}
          </Text>
          {item.implemento ? <Text style={styles.subtitulo}>{item.implemento}</Text> : null}
        </View>
        <Pressable accessibilityRole="button" accessibilityLabel="Fechar" onPress={aoFechar} style={styles.fechar}>
          <Icone nome="fechar" cor={cores.texto} tamanho={20} espessura={2} />
        </Pressable>
      </View>

      <ScrollView contentContainerStyle={[styles.conteudo, { paddingBottom: Math.max(bottom, 16) + 16 }]} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
        <View style={styles.campo}>
          <Text style={styles.rotulo}>Operador</Text>
          <TextInput
            value={form.operador}
            onChangeText={form.setOperador}
            placeholder="Nome de quem vai operar"
            placeholderTextColor={cores.desabilitadoTexto}
            autoCapitalize="words"
            autoCorrect={false}
            maxLength={40}
            returnKeyType="done"
            style={[styles.entrada, form.faltaOperador && styles.entradaErro]}
          />
          {form.faltaOperador ? <Text style={styles.erroCampo}>Escolha quem vai operar</Text> : null}
          {operadores.length > 0 ? (
            <Opcoes opcoes={operadores.map((nome) => ({ valor: nome, rotulo: nome }))} valor={operadores.find((nome) => nome === form.operador.trim())} aoEscolher={form.setOperador} />
          ) : null}
        </View>

        <View style={styles.campo}>
          <Text style={styles.rotulo}>O que vai fazer</Text>
          <TextInput
            value={form.tarefa}
            onChangeText={form.setTarefa}
            placeholder="Ex.: Plantio de soja"
            placeholderTextColor={cores.desabilitadoTexto}
            maxLength={40}
            returnKeyType="done"
            style={styles.entrada}
          />
          <Opcoes opcoes={TAREFAS.map((t) => ({ valor: t, rotulo: t }))} valor={TAREFAS.find((t) => t === form.tarefa.trim())} aoEscolher={form.setTarefa} />
        </View>

        <View style={styles.campo}>
          {talhoes.length > TALHOES_EM_BOTOES ? (
            // Fazenda com muitos talhões: uma linha que abre a lista com busca, em vez de um botão por talhão.
            <Autocompletar rotulo="Talhão" valor={talhao?.nome ?? null} escolhida={form.talhaoId} opcoes={opcoesDeTalhao} aoEscolher={(opcao) => form.setTalhaoId(opcao?.chave ?? null)} textos={TEXTOS_DO_TALHAO} />
          ) : (
            <>
              <Text style={styles.rotulo}>Talhão</Text>
              <Opcoes<string | null>
                opcoes={[{ valor: null, rotulo: 'Sem talhão' }, ...talhoes.map((t) => ({ valor: t.id, rotulo: t.nome }))]}
                valor={form.talhaoId}
                aoEscolher={form.setTalhaoId}
              />
            </>
          )}
          {/* O mapa mostra o talhão escolhido logo acima e troca junto com a escolha. */}
          {talhao ? <MapaDoTalhao talhao={talhao} /> : null}
        </View>

        <View style={styles.campo}>
          <Text style={styles.rotulo}>Turno</Text>
          <Opcoes opcoes={TURNOS} valor={form.turno} aoEscolher={form.setTurno} />
          {avisoDoTurno ? <Text style={styles.avisoDoTurno}>{avisoDoTurno}</Text> : null}
        </View>

        {erro ? (
          <Text accessibilityRole="alert" style={styles.erro}>
            {erro}
          </Text>
        ) : null}

        <Pressable accessibilityRole="button" disabled={salvando} onPress={salvar} style={[styles.botao, salvando && styles.botaoEsperando]}>
          <Text style={styles.botaoTexto}>{salvando ? 'Salvando...' : 'Salvar'}</Text>
        </Pressable>
        {/* Vale também para a sugestão: recusar deixa a máquina sem operador no dia, e a sugestão não volta. */}
        {item.definida || item.operador ? (
          <Pressable accessibilityRole="button" disabled={salvando} onPress={aoTirar} style={styles.tirar}>
            <Text style={styles.tirarTexto}>{!item.definida ? 'Deixar esta máquina sem operador' : outrosTurnos.length > 0 ? 'Tirar este turno' : 'Tirar o operador desta máquina'}</Text>
          </Pressable>
        ) : null}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  tela: { flex: 1, backgroundColor: cores.fundo },
  cabecalho: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: MARGEM_TELA, paddingTop: 20, paddingBottom: 12 },
  titulos: { flex: 1, gap: 2 },
  titulo: { fontFamily: fontes.titulo, fontSize: 22, lineHeight: 25, color: cores.texto },
  subtitulo: { fontFamily: fontes.regular, fontSize: 13, lineHeight: 16, color: cores.textoSuave },
  fechar: { width: 44, height: 44, borderRadius: 22, backgroundColor: cores.cartao, borderWidth: 1, borderColor: cores.bordaForte, alignItems: 'center', justifyContent: 'center' },
  conteudo: { paddingHorizontal: MARGEM_TELA, paddingTop: 4, gap: 18 },
  campo: { gap: 8 },
  rotulo: { fontFamily: fontes.medio, fontSize: 13, lineHeight: 16, color: cores.textoMedio },
  entrada: { height: 48, borderRadius: 12, borderWidth: 1, borderColor: cores.campoBorda, backgroundColor: cores.campoFundo, paddingHorizontal: 12, fontFamily: fontes.medio, fontSize: 15, color: cores.texto },
  entradaErro: { borderColor: cores.erroBorda },
  avisoDoTurno: { fontFamily: fontes.regular, fontSize: 13, lineHeight: 18, color: cores.alerta },
  erroCampo: { fontFamily: fontes.regular, fontSize: 12, lineHeight: 15, color: cores.perigo },
  erro: { fontFamily: fontes.regular, fontSize: 13, lineHeight: 18, color: cores.perigoTexto, backgroundColor: cores.perigoFundo, borderWidth: 1, borderColor: cores.perigoBorda, borderRadius: 14, paddingVertical: 12, paddingHorizontal: 14, overflow: 'hidden' },
  botao: { height: 52, borderRadius: 16, backgroundColor: cores.primario, alignItems: 'center', justifyContent: 'center' },
  botaoEsperando: { opacity: 0.6 },
  botaoTexto: { fontFamily: fontes.semi, fontSize: 15, color: cores.sobreEscuro },
  tirar: { height: 44, alignItems: 'center', justifyContent: 'center' },
  tirarTexto: { fontFamily: fontes.semi, fontSize: 14, color: cores.perigo },
});
