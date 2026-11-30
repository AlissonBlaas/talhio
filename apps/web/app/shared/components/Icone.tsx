import type { ReactNode } from "react";

// Os mesmos ícones de traço do aplicativo (grade de 24 px). Mudou lá, mude aqui.
const DESENHOS = {
  inicio: (
    <>
      <path d="M3 10.5 12 3l9 7.5" />
      <path d="M5 9.5V21h14V9.5" />
    </>
  ),
  trator: (
    <>
      <circle cx={7} cy={17} r={3} />
      <circle cx={18} cy={18} r={2} />
      <path d="M4 14V7h7l2 5h6v6h-2" />
      <path d="M10 17h6" />
    </>
  ),
  colheitadeira: (
    <>
      <circle cx={9.5} cy={17} r={3} />
      <circle cx={19} cy={18.5} r={1.5} />
      <path d="M6.5 15V8h5l1.5 3.5H21V17h-.5" />
      <path d="M12.5 17h5" />
      <path d="M6.5 12.5 2.5 15v3h4" />
      <path d="M14.5 11.5V6.5H20" />
    </>
  ),
  pulverizador: (
    <>
      <circle cx={8} cy={18} r={2} />
      <circle cx={16.5} cy={18} r={2} />
      <path d="M6.5 16v-4.5h4L12 7.5h4.5V16" />
      <path d="M10 18h4.5" />
      <path d="M1.5 12.5h5M16.5 12.5h6" />
      <path d="M3 12.5v2.2M20.8 12.5v2.2" />
    </>
  ),
  mapa: (
    <>
      <path d="m3 6 6-3 6 3 6-3v15l-6 3-6-3-6 3z" />
      <path d="M9 3v15" />
      <path d="M15 6v15" />
    </>
  ),
  sair: (
    <>
      <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" />
      <path d="m16 17 5-5-5-5" />
      <path d="M21 12H9" />
    </>
  ),
  microfone: (
    <>
      <rect x={9} y={3} width={6} height={11} rx={3} />
      <path d="M5 11a7 7 0 0 0 14 0" />
      <path d="M12 18v3" />
    </>
  ),
  parar: <rect x={7} y={7} width={10} height={10} rx={2} />,
  historico: (
    <>
      <circle cx={12} cy={12} r={9} />
      <path d="M12 7v5l3 2" />
    </>
  ),
  ia: <path d="M12 3l1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9z" />,
  grafico: (
    <>
      <path d="M3 3v18h18" />
      <path d="M7 15l4-4 3 3 5-6" />
    </>
  ),
  calendario: (
    <>
      <rect x={3} y={4} width={18} height={17} rx={2} />
      <path d="M8 2v4" />
      <path d="M16 2v4" />
      <path d="M3 10h18" />
    </>
  ),
  sino: (
    <>
      <path d="M6 8a6 6 0 1 1 12 0c0 7 3 9 3 9H3s3-2 3-9" />
      <path d="M10.3 21a1.94 1.94 0 0 0 3.4 0" />
    </>
  ),
  enviar: (
    <>
      <path d="M22 2 11 13" />
      <path d="M22 2 15 22l-4-9-9-4z" />
    </>
  ),
  mais: (
    <>
      <path d="M12 5v14" />
      <path d="M5 12h14" />
    </>
  ),
  menu: (
    <>
      <path d="M4 7h16" />
      <path d="M4 12h16" />
      <path d="M4 17h10" />
    </>
  ),
  expandir: (
    <>
      <path d="M15 3h6v6" />
      <path d="M9 21H3v-6" />
      <path d="M21 3l-7 7" />
      <path d="M3 21l7-7" />
    </>
  ),
  baixar: (
    <>
      <path d="M12 3v12" />
      <path d="m7 10 5 5 5-5" />
      <path d="M5 21h14" />
    </>
  ),
  ajustes: (
    <>
      <path d="M4 21v-7" />
      <path d="M4 10V3" />
      <path d="M12 21v-9" />
      <path d="M12 8V3" />
      <path d="M20 21v-5" />
      <path d="M20 12V3" />
      <path d="M1 14h6" />
      <path d="M9 8h6" />
      <path d="M17 16h6" />
    </>
  ),
  pessoas: (
    <>
      <circle cx={9} cy={8} r={3.5} />
      <path d="M2.5 20a6.5 6.5 0 0 1 13 0" />
      <path d="M16 4.6a3.5 3.5 0 0 1 0 6.8" />
      <path d="M18.5 14.2A6.5 6.5 0 0 1 21.5 20" />
    </>
  ),
  voltar: <path d="m15 18-6-6 6-6" />,
  confere: <path d="M20 6 9 17l-5-5" />,
  fechar: (
    <>
      <path d="M18 6 6 18" />
      <path d="m6 6 12 12" />
    </>
  ),
  atencao: (
    <>
      <path d="M12 9v4" />
      <path d="M12 17h.01" />
      <path d="M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z" />
    </>
  ),
} satisfies Record<string, ReactNode>;

export type NomeIcone = keyof typeof DESENHOS;

/** Ícone decorativo: quem dá o nome ao botão é o texto ou o `aria-label` dele. A cor segue a do texto em volta. */
export function Icone({ nome, tamanho = 22, espessura = 1.8 }: { nome: NomeIcone; tamanho?: number; espessura?: number }) {
  return (
    <svg className="icone" width={tamanho} height={tamanho} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={espessura} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      {DESENHOS[nome]}
    </svg>
  );
}
