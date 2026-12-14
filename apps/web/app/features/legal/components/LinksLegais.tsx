/** As duas páginas ficam no site (apps/site): o mesmo texto para o app, o painel e a loja. */
const PAGINAS = [
  { rotulo: "Política de privacidade", url: "https://www.talhio.com.br/privacidade" },
  { rotulo: "Termos de uso", url: "https://www.talhio.com.br/termos" },
] as const;

/** Links para a política de privacidade e os termos de uso, numa aba nova. */
export function LinksLegais() {
  return (
    <p className="apoio links-legais">
      {PAGINAS.map((p) => (
        <a key={p.url} href={p.url} target="_blank" rel="noreferrer">
          {p.rotulo}
        </a>
      ))}
    </p>
  );
}
