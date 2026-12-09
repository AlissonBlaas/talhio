import { useLayoutEffect, useRef, useState } from "react";

/** A largura em pixels de um elemento, acompanhando a janela. O gráfico é desenhado nessa medida (sem esticar o texto). */
export function useLargura<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  const [largura, setLargura] = useState(0);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    setLargura(el.clientWidth);
    const observador = new ResizeObserver(([entrada]) => setLargura(Math.round(entrada?.contentRect.width ?? 0)));
    observador.observe(el);
    return () => observador.disconnect();
  }, []);
  return [ref, largura] as const;
}
