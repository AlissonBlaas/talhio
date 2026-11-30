import { useRef, useState, type DragEvent } from "react";

import { hectares, quantos } from "~/shared/lib/formato";

import { useImportar } from "../hooks/useImportar";

const ACEITOS = ".kml,.kmz,.dxf,.zip,.shp,.dbf,.prj,.shx";
/** O limite do servidor é de 30 MB por pedido (em base64 o arquivo cresce um terço). */
const LIMITE_BYTES = 20 * 1024 * 1024;

/**
 * Importar talhões arrastando o arquivo para cá (ou escolhendo). Aceita o que o aplicativo aceita: KML/KMZ, DXF do
 * CAD, Shapefile e a pasta do monitor em .zip. O que entra fica só no Talhio; mandar para a John Deere é depois,
 * pela lista. Sem props: o resultado aparece aqui e a lista de talhões se atualiza sozinha.
 */
export function ImportarTalhoes({ aoTerminar }: { aoTerminar: () => void }) {
  const { importar, importando, resultado, erro, recomecar } = useImportar();
  const [sobre, setSobre] = useState(false);
  const [grande, setGrande] = useState<string | null>(null);
  const campo = useRef<HTMLInputElement>(null);

  const receber = (lista: FileList | null) => {
    const arquivos = [...(lista ?? [])];
    if (arquivos.length === 0) return;
    recomecar();
    const total = arquivos.reduce((soma, a) => soma + a.size, 0);
    if (total > LIMITE_BYTES) return setGrande(`Os arquivos somam ${Math.round(total / 1024 / 1024)} MB. O limite é 20 MB por envio: mande em partes.`);
    setGrande(null);
    importar(arquivos);
  };
  const aoSoltar = (evento: DragEvent) => {
    evento.preventDefault();
    setSobre(false);
    if (!importando) receber(evento.dataTransfer.files);
  };

  if (resultado) {
    return (
      <div className="pilha">
        <p className="aviso aviso--bom" role="status">
          {quantos(resultado.talhoes.length, "talhão importado", "talhões importados")}, somando {hectares(resultado.talhoes.reduce((s, t) => s + t.areaHa, 0))}. Eles ficam só no Talhio até você enviar para a John Deere, pela lista.
        </p>
        {resultado.recusados?.length ? (
          <div className="aviso aviso--atencao">
            <strong>{quantos(resultado.recusados.length, "talhão ficou de fora", "talhões ficaram de fora")}:</strong>
            <ul>
              {resultado.recusados.map((r) => (
                <li key={r.nome}>
                  {r.nome}: {r.motivo}
                </li>
              ))}
            </ul>
          </div>
        ) : null}
        <div className="acoes">
          <button type="button" className="botao botao--neutro" onClick={recomecar}>
            Importar mais
          </button>
          <button type="button" className="botao botao--principal" onClick={aoTerminar}>
            Ver os talhões
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="pilha">
      <div
        className={`soltar${sobre ? " soltar--sobre" : ""}`}
        onDragOver={(e) => {
          e.preventDefault();
          setSobre(true);
        }}
        onDragLeave={() => setSobre(false)}
        onDrop={aoSoltar}>
        {importando ? (
          <p role="status">
            <span className="girando" aria-hidden /> Lendo os arquivos…
          </p>
        ) : (
          <>
            <p>
              <strong>Arraste os arquivos para cá</strong>
            </p>
            <p className="apoio">KML ou KMZ, DXF do CAD, Shapefile (.zip ou os arquivos soltos) ou a pasta do monitor Geração 4 em .zip</p>
            <button type="button" className="botao botao--neutro" onClick={() => campo.current?.click()}>
              Escolher arquivos
            </button>
            <input ref={campo} type="file" multiple accept={ACEITOS} hidden onChange={(e) => receber(e.target.files)} />
          </>
        )}
      </div>
      {grande ?? erro?.message ? (
        <p className="erro" role="alert">
          {grande ?? erro?.message}
        </p>
      ) : null}
      <p className="apoio">O que entra soma aos talhões que já existem (a pasta do monitor substitui a importação anterior). DXF precisa estar nas coordenadas do levantamento; o .dwg do CAD precisa ser salvo como DXF.</p>
    </div>
  );
}
