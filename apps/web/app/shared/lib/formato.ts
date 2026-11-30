/** Números e datas como se escreve no Brasil. Dado ausente vira "—", nunca zero. */
const numero = (valor: number, casas: number) => valor.toLocaleString("pt-BR", { minimumFractionDigits: casas, maximumFractionDigits: casas });

export const hectares = (ha: number) => `${numero(ha, ha < 10 ? 2 : 1)} ha`;
export const litros = (l: number | null) => (l === null ? "—" : `${numero(l, 0)} L`);
export const horas = (h: number) => `${numero(h, 1)} h`;
export const decimal = (valor: number | null, casas = 1) => (valor === null ? "—" : numero(valor, casas));
export const reais = (valor: number | null) => (valor === null ? "—" : valor.toLocaleString("pt-BR", { style: "currency", currency: "BRL", maximumFractionDigits: 0 }));
export const quantos = (n: number, um: string, varios: string) => `${n} ${n === 1 ? um : varios}`;
export const semAcento = (texto: string) => texto.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

/** "AAAA-MM-DD" -> "30 de novembro". */
export const diaPorExtenso = (dia: string) => new Date(`${dia}T12:00:00-03:00`).toLocaleDateString("pt-BR", { day: "numeric", month: "long", timeZone: "America/Sao_Paulo" });
/** Hoje em Brasília, como AAAA-MM-DD. */
export const hoje = () => new Date(Date.now() - 3 * 3_600_000).toISOString().slice(0, 10);
export const somarDias = (dia: string, n: number) => new Date(Date.parse(`${dia}T12:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);

/** Entrega um arquivo baixado da API ao navegador, com o nome dado. */
export function salvarArquivo(arquivo: Blob, nome: string) {
  const endereco = URL.createObjectURL(arquivo);
  const elo = document.createElement("a");
  elo.href = endereco;
  elo.download = nome;
  document.body.append(elo);
  elo.click();
  elo.remove();
  setTimeout(() => URL.revokeObjectURL(endereco), 10_000);
}
