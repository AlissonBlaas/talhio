import { Link } from "react-router";

import { AvisoDeInsumo, PrecoDoDiesel, ResumoSemanal } from "~/features/ajustes";
import { ConexaoDeere } from "~/features/conexao";
import { AvisosQueRecebo } from "~/features/notificacoes";
import { useSair } from "~/features/auth";
import { LinksLegais } from "~/features/legal";
import { Cabecalho } from "~/shared/components/Cabecalho";
import { Icone } from "~/shared/components/Icone";
import { useSessao } from "~/shared/lib/sessao";

const PAPEL = { admin: "Administrador", leitura: "Só consulta" } as const;

export function ConfigScreen() {
  const sessao = useSessao();
  const sair = useSair();
  if (sessao.status !== "logado") return null;
  const { usuario } = sessao;
  return (
    <section className="tela tela--estreita">
      <Cabecalho titulo="Config" subtitulo="Conta e ajustes da fazenda" />
      <div className="cartao">
        <h2>Conta</h2>
        <dl className="dados">
          <dt>Nome</dt>
          <dd>{usuario.nome}</dd>
          <dt>E-mail</dt>
          <dd>{usuario.email}</dd>
          <dt>Acesso</dt>
          <dd>{usuario.dono ? "Dono da fazenda" : PAPEL[usuario.papel]}</dd>
        </dl>
        <div className="acoes acoes--inicio">
          <button type="button" className="botao botao--neutro" onClick={sair}>
            <Icone nome="sair" tamanho={18} /> Sair
          </button>
        </div>
      </div>
      <h2 className="secao">John Deere</h2>
      <ConexaoDeere />
      <h2 className="secao">Relatórios</h2>
      <PrecoDoDiesel />
      <ResumoSemanal />
      <AvisoDeInsumo />
      <AvisosQueRecebo />
      <h2 className="secao">Talhões</h2>
      <Link to="/talhoes/arquivados" className="cartao cartao--elo cartao--linha">
        <span>
          <strong>Talhões arquivados</strong>
          <span className="apoio">Restaurar ou apagar de vez</span>
        </span>
        <Icone nome="voltar" tamanho={18} />
      </Link>
      <p className="nota">Conectar o WhatsApp da fazenda é feito pelo aplicativo no celular.</p>
      <p className="nota">
        O Talhio é compatível com o John Deere Operations Center. É um produto independente, sem patrocínio nem endosso
        da Deere &amp; Company.
      </p>
      <h2 className="secao">Privacidade</h2>
      <p className="nota">Para pedir uma cópia ou a exclusão dos seus dados, escreva para suporte@talhio.com.br.</p>
      <LinksLegais />
    </section>
  );
}
