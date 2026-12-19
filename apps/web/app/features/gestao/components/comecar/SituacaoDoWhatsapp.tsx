import { useEnviarAoGrupo } from "~/features/whatsapp";
import { Icone } from "~/shared/components/Icone";

/** Diz, com o estado de verdade, se o estoque já vai chegar no grupo ou o que falta para isso. */
export function SituacaoDoWhatsapp() {
  const { falta, grupoNome } = useEnviarAoGrupo();
  if (falta === "Conferindo o WhatsApp…") return <p className="apoio">{falta}</p>;
  if (!falta && grupoNome)
    return (
      <p className="situacao situacao--pronta">
        <Icone nome="confere" tamanho={18} espessura={2.4} /> Vai para o grupo <strong>{grupoNome}</strong>.
      </p>
    );
  return (
    <p className="situacao">
      <Icone nome="atencao" tamanho={18} /> {falta === "Só o administrador envia" ? "Quem envia ao grupo é o administrador da fazenda." : `${falta}: em Config > WhatsApp, no aplicativo do celular.`}
    </p>
  );
}
