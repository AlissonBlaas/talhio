import { Animacoes } from "../componentes/Animacoes";
import { Celular } from "../componentes/Celular";
import { Navegador } from "../componentes/Navegador";
import { FundoDoCampo } from "../componentes/FundoDoCampo";
import { Marca } from "../componentes/Icone";
import { Lojas } from "../componentes/Lojas";
import { conversa, escala, integracao, noComputador, noMonitor, paraQuem, perguntas, recursos, registro, relatorio, sobreORelatorio } from "../conteudo";
import { contato, lojas, site } from "../site";
import type { CSSProperties } from "react";
import type { Route } from "./+types/home";

export function meta({}: Route.MetaArgs) {
  const imagem = site.url ? `${site.url}/og.png` : null;
  return [
    { title: site.titulo },
    { name: "description", content: site.descricao },
    { property: "og:type", content: "website" },
    { property: "og:locale", content: "pt_BR" },
    { property: "og:site_name", content: site.nome },
    { property: "og:title", content: site.titulo },
    { property: "og:description", content: site.descricao },
    { name: "twitter:card", content: "summary_large_image" },
    // Endereço e imagem só entram quando o domínio definitivo está configurado.
    ...(site.url ? [{ tagName: "link", rel: "canonical", href: `${site.url}/` }, { property: "og:url", content: `${site.url}/` }] : []),
    ...(imagem ? [{ property: "og:image", content: imagem }, { name: "twitter:image", content: imagem }] : []),
    // Dados estruturados: o que é o produto e as perguntas frequentes, para os buscadores.
    {
      "script:ld+json": {
        "@context": "https://schema.org",
        "@type": "SoftwareApplication",
        name: site.nome,
        description: site.descricao,
        applicationCategory: "BusinessApplication",
        operatingSystem: "iOS, Android, Web",
        inLanguage: "pt-BR",
        installUrl: lojas.map((loja) => loja.href),
        ...(site.url ? { url: `${site.url}/` } : {}),
      },
    },
    {
      "script:ld+json": {
        "@context": "https://schema.org",
        "@type": "FAQPage",
        mainEntity: perguntas.map((p) => ({ "@type": "Question", name: p.pergunta, acceptedAnswer: { "@type": "Answer", text: p.resposta } })),
      },
    },
  ];
}

const destino = contato.externo ? { target: "_blank", rel: "noopener" } : {};

/** Variável de CSS inline (atraso da animação, tamanho da barra), sem repetir o cast em todo lugar. */
const v = (valores: Record<string, string | number>) => valores as CSSProperties;

function Relatorio() {
  return (
    <figure className="relatorio" aria-label="Exemplo de relatório do dia no Talhio, com dados de demonstração">
      <figcaption>
        <strong>Relatório do dia</strong>
        <span>{relatorio.periodo}</span>
      </figcaption>
      <div className="relatorio-numeros">
        {relatorio.numeros.map((numero) => (
          <div key={numero.rotulo}>
            <strong>{numero.valor}</strong>
            <span>{numero.rotulo}</span>
            <small>{numero.variacao}</small>
          </div>
        ))}
      </div>
      <div className="relatorio-maquinas">
        {relatorio.maquinas.map((maquina) => (
          <div key={maquina.nome}>
            <span>{maquina.nome}</span>
            <i>
              <b style={v({ "--parte": maquina.parte })} />
            </i>
            <strong>{maquina.area}</strong>
          </div>
        ))}
      </div>
      <p className="relatorio-resumo">{relatorio.resumo}</p>
    </figure>
  );
}

function Lista({ itens }: { itens: readonly string[] }) {
  return (
    <ul className="linhas">
      {itens.map((item) => (
        <li key={item}>
          {item}
        </li>
      ))}
    </ul>
  );
}

export default function Home() {
  return (
    <>
      <header className="topo">
        <div className="largura topo-linha">
          <a className="marca" href="/" aria-label="Talhio, início">
            <Marca tamanho={26} sobre="auto" />
            Talhio
          </a>
          <nav aria-label="Seções da página">
            <a href="#recursos">Como funciona</a>
            <a href="#relatorios">Relatórios</a>
            <a href="#monitor">No monitor</a>
            <a href="#computador">No computador</a>
            <a href="#john-deere">Compatibilidade</a>
            <a href="#perguntas">Perguntas</a>
          </nav>
          <div className="topo-acoes">
            {site.painel ? (
              <a className="topo-entrar" href={site.painel}>
                Entrar
              </a>
            ) : null}
            <a className="botao botao-pequeno" href={contato.href} {...destino}>
              {contato.rotulo}
            </a>
          </div>
        </div>
      </header>

      <Animacoes />
      <main>
        <section className="heroi">
          <FundoDoCampo />
          <div className="largura heroi-centro">
            <h1>
              <span className="heroi-logo">
                <Marca tamanho={104} sobre="claro" />
                Talhio
              </span>
              <span className="heroi-lema">
                <span className="pal">
                  <b style={v({ "--i": 0 })}>Planeje</b>
                </span>
                <i aria-hidden="true">/</i>
                <span className="pal">
                  <b style={v({ "--i": 1 })}>Opere</b>
                </span>
                <i aria-hidden="true">/</i>
                <span className="pal">
                  <b style={v({ "--i": 2 })}>Relatórios</b>
                </span>
              </span>
              <span className="heroi-passada" aria-hidden="true">
                <i style={v({ "--i": 0 })} />
                <i style={v({ "--i": 1 })} />
                <i style={v({ "--i": 2 })} />
              </span>
            </h1>
            <Lojas />
          </div>
        </section>

        <section id="produto" className="produto">
          <div className="largura produto-grade">
            <h2 className="gigante produto-titulo">Suas máquinas trabalham. O Talhio lê, calcula e entrega pronto no WhatsApp.</h2>
            <div className="produto-texto">
              <p>O Talhio é compatível com o John Deere Operations Center: lemos a telemetria das máquinas da fazenda e criamos os talhões. Com esses dados, hectares, relatórios e escala chegam no grupo da fazenda, e o plano vai para o trator: o operador não precisa fazer curso, só trabalhar.</p>
            </div>
            <div className="produto-cena">
              <svg className="produto-arcos" viewBox="0 0 1600 640" preserveAspectRatio="xMidYMax slice" fill="none" strokeLinecap="round" aria-hidden="true">
                <path d="M-60 600 Q 520 90 1700 130" stroke="#E7B31F" strokeWidth="40" />
                <path d="M-60 680 Q 600 190 1700 230" stroke="#3F7A2C" strokeWidth="40" />
                <path d="M-60 760 Q 680 290 1700 330" stroke="#15321F" strokeWidth="40" />
              </svg>
              <div className="produto-telas">
                <Navegador />
                <Celular />
              </div>
            </div>
          </div>
        </section>

        <section id="recursos" className="recursos-faixa">
          <div className="largura recursos-grade">
            <div className="recursos-titulo">
              <h2 className="gigante">Da máquina ao grupo da fazenda, sem ninguém digitar.</h2>
            </div>
            <ol className="recursos">
              {recursos.map((recurso) => (
                <li key={recurso.titulo}>
                  <h3>{recurso.titulo}</h3>
                  <p>{recurso.texto}</p>
                </li>
              ))}
            </ol>
          </div>
        </section>

        <section id="relatorios" className="relatorios">
          <div className="largura relatorios-grade">
            <div>
              <h2 className="grande">O relatório do dia já chega pronto.</h2>
              <p className="apoio">
                Ninguém preenche nada. Os números saem do que as máquinas registraram e chegam com um resumo escrito.
              </p>
              <Lista itens={sobreORelatorio} />
            </div>
            <div className="relatorios-papel">
              <Relatorio />
              <p className="legenda">Exemplo com dados de demonstração.</p>
            </div>
          </div>
        </section>

        <section className="equipe">
          <div className="largura">
            <div className="linha-demo">
              <div className="texto">
                <h3 className="medio">Escala por turno, no WhatsApp.</h3>
                <p className="apoio">
                  Escolha quem opera cada máquina em cada turno. A escala e as trocas chegam no grupo da equipe.
                </p>
              </div>
              <div className="demo">
                <div className="mensagem" role="img" aria-label="Exemplo de mensagem de escala no grupo da equipe, com dados de demonstração">
                  <strong>{escala.titulo}</strong>
                  {escala.linhas.map((linha) => (
                    <span key={linha}>
                      {linha}
                    </span>
                  ))}
                  <small>{escala.hora}</small>
                </div>
              </div>
            </div>

            <div className="linha-demo inversa">
              <div className="texto">
                <h3 className="medio">Pergunte à IA, por texto ou por voz.</h3>
                <p className="apoio">
                  Ela responde com os dados da sua fazenda e ensina a usar o aplicativo. Os números vêm do sistema: a IA não faz conta de cabeça.
                </p>
              </div>
              <div className="demo">
                <div className="chat" role="img" aria-label="Exemplo de conversa com a IA do Talhio, com dados de demonstração">
                  {conversa.map((fala) => (
                    <p key={fala.texto} className={`fala fala-${fala.de}`}>
                      {fala.texto}
                    </p>
                  ))}
                </div>
              </div>
            </div>

            <div className="linha-demo">
              <div className="texto">
                <h3 className="medio">O que você viu na lavoura, com foto e lugar.</h3>
                <p className="apoio">
                  Planta daninha, praga, doença ou fitotoxidade: anote no lugar onde você está e junte a foto. A equipe vê o ponto no mapa, e a IA lembra quando alguém perguntar.
                </p>
              </div>
              <div className="demo">
                <div className="registro" role="img" aria-label="Exemplo de registro de campo no Talhio, com dados de demonstração">
                  <strong>
                    <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                      <path d="M12 21s7-6.2 7-11.5A7 7 0 0 0 5 9.5c0 5.3 7 11.5 7 11.5z" />
                      <path d="M12 12a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5z" />
                    </svg>
                    {registro.tipo}
                  </strong>
                  <p>{registro.texto}</p>
                  <small>
                    {registro.onde}, registrado por {registro.quem}, {registro.quando}
                  </small>
                </div>
              </div>
            </div>
          </div>
        </section>

        <section id="monitor" className="monitor">
          <div className="largura monitor-grade">
            <div className="monitor-mapa">
              <img src="/mapa-app.jpg" width={1358} height={672} alt="Mapa do aplicativo Talhio: imagem de satélite da fazenda com as máquinas marcadas como trabalhando, paradas ou sem sinal" loading="lazy" decoding="async" />
            </div>
            <div className="monitor-texto">
              <h2 className="grande">O que você planeja chega ao monitor da máquina.</h2>
              <p className="apoio">
                O operador liga o trator e o serviço do dia já está lá. Tudo sai do nosso aplicativo, sem pendrive, sem papel e sem treinamento.
              </p>
              <Lista itens={noMonitor} />
            </div>
          </div>
        </section>

        <section id="computador" className="computador">
          <div className="largura computador-grade">
            <div className="computador-texto">
              <h2 className="grande">No computador, a fazenda inteira na tela grande.</h2>
              <p className="apoio">
                O painel abre no navegador com o mesmo e-mail e a mesma senha do aplicativo. A IA, a conexão do WhatsApp e o envio do plano ficam no aplicativo.
              </p>
              <Lista itens={noComputador} />
              {site.painel ? (
                <a className="botao" href={site.painel}>
                  Abrir o painel
                </a>
              ) : null}
            </div>
            <div className="computador-tela">
              <img src="/painel-relatorios.webp" width={1600} height={1000} alt="Painel do Talhio no navegador, na tela Relatórios: área trabalhada, horas de máquina, diesel, custo e rendimento dos últimos 7 dias, com dados de demonstração" loading="lazy" decoding="async" />
            </div>
          </div>
        </section>

        <section className="publico">
          <div className="largura publico-grade">
            <h2 className="grande publico-titulo">Para quem decide no campo e para quem acompanha de longe.</h2>
            <ul>
              {paraQuem.map((item) => (
                <li key={item.titulo}>
                  <h3>{item.titulo}</h3>
                  <p>{item.texto}</p>
                </li>
              ))}
            </ul>
          </div>
        </section>

        <section id="john-deere" className="integracao">
          <div className="largura integracao-grade">
            <div className="integracao-texto">
              <h2 className="grande">Os dados vêm da conta da própria fazenda.</h2>
              <p className="apoio">
                O Talhio é compatível com o John Deere Operations Center e só lê a conta da fazenda com a autorização dela, dada na página de login da John Deere. Nenhuma senha passa pelo Talhio, e a fazenda cancela o acesso quando quiser.
              </p>
            </div>
            <ul className="etapas">
              {integracao.map((item) => (
                <li key={item.titulo}>
                  <span className={`situacao situacao-${item.estado === "Pronto" ? "pronto" : "andamento"}`}>{item.estado}</span>
                  <div>
                    <h3>{item.titulo}</h3>
                    <p>{item.texto}</p>
                  </div>
                </li>
              ))}
            </ul>
          </div>
        </section>

        <section id="perguntas" className="perguntas">
          <div className="largura perguntas-grade">
            <h2 className="grande perguntas-titulo">O que costumam perguntar.</h2>
            <div className="lista-perguntas">
              {perguntas.map((item) => (
                <details key={item.pergunta}>
                  <summary>{item.pergunta}</summary>
                  <p>{item.resposta}</p>
                </details>
              ))}
            </div>
          </div>
        </section>

        <section id="contato" className="contato">
          <div className="largura">
            <div className="contato-caixa">
              <h2 className="gigante">Pronto para evoluir a gestão da sua fazenda?</h2>
              <p>Veja na prática como o Talhio funciona na sua operação. Conte quantas máquinas você tem e a gente combina uma demonstração.</p>
              <a className="botao botao-escuro botao-grande" href={contato.href} {...destino}>
                {contato.rotulo}
              </a>
              {/* O endereço fica escrito: quem não tem programa de e-mail no aparelho copia daqui. */}
              <p className="contato-email">
                <a href={`mailto:${site.email}`}>{site.email}</a>
              </p>
            </div>
          </div>
        </section>
      </main>

      <footer className="rodape">
        <div className="largura rodape-linha">
          <a className="marca" href="#" aria-label="Talhio, voltar ao topo">
            <Marca tamanho={30} sobre="escuro" />
            Talhio
          </a>
          <nav aria-label="Seções da página">
            <a href="#recursos">Como funciona</a>
            <a href="#relatorios">Relatórios</a>
            <a href="#computador">No computador</a>
            <a href="#john-deere">Compatibilidade</a>
            <a href="#perguntas">Perguntas</a>
            <a href="#contato">Contato</a>
            {site.painel ? <a href={site.painel}>Entrar no painel</a> : null}
          </nav>
          <Lojas />
        </div>
        <div className="largura rodape-legal">
          <p className="rodape-email">
            <a href={`mailto:${site.email}`}>{site.email}</a>
            <a href="/privacidade">Privacidade</a>
            <a href="/termos">Termos de uso</a>
            <a href="/excluir-conta">Excluir conta</a>
          </p>
          <p>
            © {new Date().getFullYear()} Talhio. O Talhio é compatível com o John Deere Operations Center. É um produto independente: não é feito, patrocinado nem endossado pela Deere &amp; Company. John Deere e Operations Center são marcas da Deere &amp; Company.
          </p>
        </div>
      </footer>
    </>
  );
}
