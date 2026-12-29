import { File, Paths } from 'expo-file-system';
import { Share } from 'react-native';

const TIPOS = {
  pdf: { mimeType: 'application/pdf', UTI: 'com.adobe.pdf' },
  jpg: { mimeType: 'image/jpeg', UTI: 'public.jpeg' },
  png: { mimeType: 'image/png', UTI: 'public.png' },
} as const;

/** Grava o arquivo no cache e abre o compartilhar do aparelho (salvar, WhatsApp, e-mail). `conteudo` em texto é base64. */
export async function compartilharArquivo(conteudo: Uint8Array | string, nome: string, tipo: keyof typeof TIPOS, titulo: string) {
  const arquivo = new File(Paths.cache, nome);
  if (arquivo.exists) arquivo.delete();
  arquivo.create();
  if (typeof conteudo === 'string') await arquivo.write(conteudo, { encoding: 'base64' });
  else await arquivo.write(conteudo);
  const { isAvailableAsync, shareAsync } = await import('expo-sharing');
  if (await isAvailableAsync()) await shareAsync(arquivo.uri, { ...TIPOS[tipo], dialogTitle: titulo });
  else await Share.share({ url: arquivo.uri });
}
