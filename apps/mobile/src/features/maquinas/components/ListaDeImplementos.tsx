import { NOME_DA_OPERACAO_DO_IMPLEMENTO, type Implemento, type ImplementosTrazidos, type Maquina } from '@talhio/shared';
import { useState } from 'react';
import { FlatList, Modal, Pressable, RefreshControl, StyleSheet, Text, View } from 'react-native';

import { useAlturaDaBarra } from '@/shared/components/BarraDeAbas';
import { Carregando, ErroComTentarDeNovo } from '@/shared/components/estado-tela';
import { Icone } from '@/shared/components/Icone';
import { useSessao } from '@/shared/lib/sessao';
import { cores, fontes, MARGEM_TELA } from '@/shared/theme/tokens';

import { useImplementos, useMudarImplementos } from '../hooks/useImplementos';
import { FormularioDeImplemento } from './FormularioDeImplemento';

const comVirgula = (v: number) => String(v).replace('.', ',');

/** "Plantio · 12 m" / "Preparo do solo · sem largura". */
export const resumoDoImplemento = (i: Pick<Implemento, 'operacao' | 'larguraM'>) => `${NOME_DA_OPERACAO_DO_IMPLEMENTO[i.operacao]} · ${i.larguraM === null ? 'sem largura' : `${comVirgula(i.larguraM)} m`}`;

/** O que dizer depois de trazer da John Deere. */
export function resumoDoQueVeio(r: ImplementosTrazidos): string {
  const partes: string[] = [];
  if (r.trazidos > 0) partes.push(`${r.trazidos === 1 ? '1 implemento trazido' : `${r.trazidos} implementos trazidos`}. Confira a operação e a largura de cada um.`);
  else if (r.jaExistiam > 0) partes.push('Tudo o que está na John Deere já estava no cadastro.');
  else if (r.semOperacao.length === 0) partes.push('A fazenda não tem implementos cadastrados na John Deere.');
  if (r.semOperacao.length > 0) partes.push(`Ficou de fora, porque não deu para saber o que faz: ${r.semOperacao.join(', ')}. Cadastre por "Novo implemento".`);
  return partes.join(' ');
}

/**
 * A aba Implementos: o cadastro da fazenda (plantadeira, grade, barra, plataforma...) e em qual máquina cada um está.
 * Só o administrador cria e muda; os demais só veem. Pôr o implemento na máquina é na tela da máquina.
 */
export function ListaDeImplementos({ maquinas }: { maquinas: Maquina[] }) {
  const sessao = useSessao();
  const admin = sessao.status === 'logado' && sessao.usuario.papel === 'admin';
  const alturaBarra = useAlturaDaBarra();
  const { implementos, carregando, erro, atualizando, atualizar } = useImplementos();
  const mudar = useMudarImplementos();
  // undefined = folha fechada; null = implemento novo.
  const [aberto, setAberto] = useState<Implemento | null | undefined>(undefined);
  const fechar = () => {
    mudar.limparErro();
    setAberto(undefined);
  };
  const nomeDaMaquina = (id: string) => maquinas.find((m) => m.id === id)?.nome ?? null;

  if (carregando) return <Carregando />;
  if (erro) return <ErroComTentarDeNovo mensagem={erro.message} aoTentar={atualizar} />;

  return (
    <>
      <FlatList
        data={implementos}
        keyExtractor={(i) => i.id}
        style={styles.lista}
        contentContainerStyle={[styles.conteudo, { paddingBottom: alturaBarra + 16 }]}
        showsVerticalScrollIndicator={false}
        refreshControl={<RefreshControl refreshing={atualizando} onRefresh={atualizar} tintColor={cores.milho} />}
        ListHeaderComponent={
          admin ? (
            <View style={styles.acoes}>
              <Pressable accessibilityRole="button" onPress={() => setAberto(null)} style={styles.novo}>
                <Icone nome="mais" cor={cores.sobreMilho} tamanho={16} espessura={2.4} />
                <Text style={styles.novoTexto}>Novo implemento</Text>
              </Pressable>
              <Pressable accessibilityRole="button" accessibilityState={{ busy: mudar.trazendo }} disabled={mudar.trazendo} onPress={() => mudar.trazer()} style={[styles.trazer, mudar.trazendo ? styles.trazendo : null]}>
                <Text style={styles.trazerTexto}>{mudar.trazendo ? 'Sincronizando com a John Deere...' : 'Sincronizar com a John Deere'}</Text>
              </Pressable>
              {mudar.erroAoTrazer ? <Text style={styles.aviso}>Não deu para ler os implementos da John Deere agora. Tente de novo em instantes.</Text> : mudar.trazidos ? <Text style={styles.aviso}>{resumoDoQueVeio(mudar.trazidos)}</Text> : null}
            </View>
          ) : undefined
        }
        ListEmptyComponent={
          <View style={styles.vazio}>
            <Text style={styles.vazioTitulo}>Nenhum implemento cadastrado</Text>
            <Text style={styles.vazioTexto}>
              Cadastre a plantadeira, a grade, a barra do pulverizador, a plataforma, ou traga os que a fazenda já tem na John Deere. Depois, na tela de cada máquina, é só escolher qual está nela: a largura e o tipo de operação vêm do cadastro, sem digitar de novo.
            </Text>
          </View>
        }
        renderItem={({ item }) => {
          const naMaquina = item.maquinaIds.map(nomeDaMaquina).filter(Boolean).join(', ');
          return (
            <Pressable accessibilityRole="button" accessibilityLabel={`${item.nome}, ${resumoDoImplemento(item)}`} disabled={!admin} onPress={() => setAberto(item)} style={styles.cartao}>
              <View style={styles.textos}>
                <Text style={styles.nome} numberOfLines={1}>{item.nome}</Text>
                <Text style={styles.detalhe} numberOfLines={1}>{resumoDoImplemento(item)}</Text>
                <Text style={[styles.onde, naMaquina ? styles.emUso : null]} numberOfLines={1}>{naMaquina ? `Em ${naMaquina}` : 'Fora de uso'}</Text>
                {item.larguraM === null ? <Text style={styles.semLargura}>Sem largura: o hectare feito sai por 12 m. Toque para informar.</Text> : null}
              </View>
              {admin ? <Text style={styles.editar}>Editar</Text> : null}
            </Pressable>
          );
        }}
      />
      <Modal visible={aberto !== undefined} animationType="slide" presentationStyle="pageSheet" onRequestClose={fechar}>
        {aberto !== undefined ? (
          <FormularioDeImplemento
            implemento={aberto}
            ocupado={mudar.ocupado}
            erro={mudar.erro ? 'Não deu para salvar. Confira a internet e tente de novo.' : null}
            aoFechar={fechar}
            aoSalvar={(dados) => mudar.salvar({ id: aberto?.id ?? null, dados }, { onSuccess: fechar })}
            aoApagar={() => (aberto ? mudar.apagar(aberto.id, { onSuccess: fechar }) : undefined)}
          />
        ) : null}
      </Modal>
    </>
  );
}

const styles = StyleSheet.create({
  lista: { flex: 1 },
  conteudo: { paddingHorizontal: MARGEM_TELA, paddingTop: 16, gap: 12, flexGrow: 1 },
  novo: { height: 48, borderRadius: 999, backgroundColor: cores.milho, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 },
  acoes: { gap: 10 },
  trazer: { height: 48, borderRadius: 999, borderWidth: 1, borderColor: cores.borda, backgroundColor: cores.cartao, alignItems: 'center', justifyContent: 'center' },
  trazendo: { opacity: 0.6 },
  trazerTexto: { fontFamily: fontes.rotulo, fontSize: 15, color: cores.texto },
  aviso: { fontFamily: fontes.regular, fontSize: 13, lineHeight: 19, color: cores.textoMedio },
  novoTexto: { fontFamily: fontes.rotulo, fontSize: 15, color: cores.sobreMilho },
  cartao: { flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: cores.cartao, borderWidth: 1, borderColor: cores.borda, borderRadius: 22, paddingVertical: 14, paddingHorizontal: 16, minHeight: 64 },
  textos: { flex: 1, gap: 2 },
  nome: { fontFamily: fontes.rotulo, fontSize: 16, lineHeight: 20, color: cores.texto },
  detalhe: { fontFamily: fontes.regular, fontSize: 13, lineHeight: 17, color: cores.textoMedio },
  onde: { fontFamily: fontes.regular, fontSize: 12, lineHeight: 16, color: cores.textoSuave },
  semLargura: { alignSelf: 'flex-start', marginTop: 4, paddingVertical: 3, paddingHorizontal: 8, borderRadius: 8, backgroundColor: cores.alertaFundo, fontFamily: fontes.semi, fontSize: 12, lineHeight: 16, color: cores.alerta },
  emUso: { fontFamily: fontes.semi, color: cores.primario },
  editar: { fontFamily: fontes.semi, fontSize: 13, color: cores.primario },
  vazio: { backgroundColor: cores.cartao, borderWidth: 1, borderColor: cores.borda, borderRadius: 22, padding: 18, gap: 6 },
  vazioTitulo: { fontFamily: fontes.rotulo, fontSize: 16, lineHeight: 20, color: cores.texto },
  vazioTexto: { fontFamily: fontes.regular, fontSize: 13, lineHeight: 19, color: cores.textoMedio },
});
