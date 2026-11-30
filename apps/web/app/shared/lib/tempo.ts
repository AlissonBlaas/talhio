/** Horas e durações como o aplicativo escreve ("14h20", "5h12", "45 min"). */
const doisDigitos = (n: number) => String(n).padStart(2, "0");

/** Horário de Brasília: "14h20". */
export function horaDoDia(iso: string): string {
  const [h, m] = new Date(iso).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit", hour12: false, timeZone: "America/Sao_Paulo" }).split(":");
  return `${Number(h)}h${m}`;
}

/** Horas decimais -> "5h12". */
export function horasMinutos(horas: number): string {
  const total = Math.round(horas * 60);
  return `${Math.floor(total / 60)}h${doisDigitos(total % 60)}`;
}

/** Tempo decorrido desde um instante: "45 min", "1h20" ou "3 dias". */
export function duracaoDesde(iso: string, agora: Date = new Date()): string {
  const minutos = Math.max(0, Math.round((agora.getTime() - new Date(iso).getTime()) / 60_000));
  if (minutos < 60) return `${minutos} min`;
  if (minutos < 48 * 60) return `${Math.floor(minutos / 60)}h${doisDigitos(minutos % 60)}`;
  return `${Math.floor(minutos / 1440)} dias`;
}

/** Minutos -> "2 h 17" ou "45 min". */
export function duracao(minutos: number): string {
  const total = Math.round(minutos);
  return total < 60 ? `${total} min` : `${Math.floor(total / 60)} h ${doisDigitos(total % 60)}`;
}

/** "30/11 às 14h20", para listas de avisos. */
export function diaEHora(iso: string): string {
  const dia = new Date(iso).toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit", timeZone: "America/Sao_Paulo" });
  return `${dia} às ${horaDoDia(iso)}`;
}
