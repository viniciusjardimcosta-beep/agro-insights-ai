import { createFileRoute, Link } from "@tanstack/react-router";
import { LEGAL_DISCLAIMER, LEGAL_UPDATED, PRIVACY_CONTACT, PRIVACY_VERSION } from "@/lib/privacy";
import { LegalCompany } from "@/components/legal-company";

export const Route = createFileRoute("/privacidade")({
  head: () => ({
    meta: [
      { title: "Política de Privacidade — Da Porteira" },
      {
        name: "description",
        content: "Como o Da Porteira coleta, usa, compartilha, retém, exporta e exclui os dados da sua propriedade rural (LGPD).",
      },
      { property: "og:title", content: "Política de Privacidade — Da Porteira" },
      { property: "og:description", content: "Coleta, uso de IA, compartilhamento, retenção, exportação e exclusão de dados." },
      { property: "og:type", content: "article" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: PrivacyPage,
});

function Sec({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="space-y-2">
      <h2 className="text-xl font-semibold">{title}</h2>
      <div className="space-y-2 text-muted-foreground">{children}</div>
    </section>
  );
}

function PrivacyPage() {
  return (
    <main className="mx-auto max-w-3xl space-y-6 px-6 py-16">
      <p className="text-sm text-muted-foreground">
        <Link to="/" className="underline">Voltar ao início</Link>
      </p>
      <h1 className="text-3xl font-bold">Política de Privacidade</h1>
      <p className="text-sm text-muted-foreground">Versão {PRIVACY_VERSION} · atualizada em {LEGAL_UPDATED}</p>

      <section className="space-y-2 rounded-lg border border-primary/30 bg-primary/5 p-4">
        <h2 className="text-lg font-semibold">Em resumo</h2>
        <ul className="list-disc space-y-1 pl-6 text-sm text-muted-foreground">
          <li>Usamos seus dados para fazer o app funcionar: calcular custos e resultados, gerar relatórios e proteger a conta.</li>
          <li>Não vendemos seus dados e não os usamos para publicidade de terceiros. Se você aceitar, usamos um cookie de medição de anúncios (Meta) só para saber se nossa divulgação funciona.</li>
          <li>Cartão de crédito: quem recebe é o Stripe, não nós.</li>
          <li>Parte do conteúdo vai para provedores de inteligência artificial quando você usa o Consultor IA, o Diagnóstico ou a leitura de foto/voz.</li>
          <li>Você pode ver, corrigir, exportar e apagar seus dados quando quiser.</li>
        </ul>
      </section>

      <Sec title="1. Quem é o responsável">
        <p>
          O responsável (controlador) pelos seus dados pessoais é o Da Porteira, operado por Sistemas Inteligentes. O
          canal para exercer seus direitos e tirar dúvidas é {PRIVACY_CONTACT}.
        </p>
      </Sec>

      <Sec title="2. Quais dados tratamos">
        <ul className="list-disc space-y-1 pl-6">
          <li><b>Cadastro:</b> nome e e-mail (e a senha, guardada de forma protegida pelo provedor de login; nós não a vemos).</li>
          <li><b>Dados da sua operação:</b> fazendas, talhões, culturas, áreas, custos, preços, produtividade, lotes de gado, compras, vendas, baixas e planilhas ou fotos de caderno que você importa.</li>
          <li><b>Resultados gerados:</b> diagnósticos, cenários simulados, relatórios e alertas.</li>
          <li><b>Conversas</b> com o Consultor IA e o que você fala por voz para lançar custos.</li>
          <li><b>Assinatura:</b> plano, datas de teste e de cobrança e identificadores do cliente no Stripe. Não temos número de cartão.</li>
          <li><b>Questionário de avaliação</b> (opcional): suas respostas e, se você quiser, um contato.</li>
          <li><b>Equipe:</b> se você é convidado para a equipe de outra conta, tratamos seu nome, e-mail, perfil e permissões definidos pelo titular e a identificação dos lançamentos que você fez (“lançado por”). Esses lançamentos pertencem à conta do titular, que pode vê-los e vê-lo como autor. Se o titular remover você, seu acesso termina e os lançamentos continuam na conta dele. Para pedir cópia, correção ou exclusão dos seus dados de acesso, escreva para o contato abaixo.</li>
          <li><b>Indique e ganhe:</b> guardamos o seu código de indicação e, para quem indica, a situação de cada indicação (entrou, assinou, desconto aplicado). Quem indica não vê nome, e-mail nem dados de quem foi indicado; só a contagem. Quem foi indicado tem registrado qual código o indicou, para a conta de quem indicou receber o desconto.</li>
          <li><b>Antiabuso:</b> uma marca irreversível (hash) do e-mail, para que o teste grátis não seja renovado apagando e recriando a conta.</li>
          <li><b>Registros técnicos:</b> dados de acesso e auditoria (como data, tipo de ação e identificadores técnicos), sem o conteúdo financeiro nem as mensagens.</li>
        </ul>
      </Sec>

      <Sec title="3. Para que usamos e em que base legal">
        <ul className="list-disc space-y-1 pl-6">
          <li><b>Prestar o serviço</b> (calcular, mostrar, exportar, cobrar): execução do contrato.</li>
          <li><b>Segurança, prevenção a fraude e abuso</b> e melhoria do serviço: legítimo interesse.</li>
          <li><b>Obrigações legais</b>, como guarda de registros de acesso e de documentos de cobrança: cumprimento de obrigação legal.</li>
          <li><b>Questionário e contato opcional:</b> seu consentimento, que você pode retirar a qualquer momento.</li>
        </ul>
      </Sec>

      <Sec title="4. Inteligência artificial">
        <p>
          O Consultor IA, o Diagnóstico e a leitura de fotos e voz enviam a pergunta, a imagem ou o áudio e um resumo
          dos dados necessários a provedores de modelos de linguagem para gerar a resposta. Não enviamos sua senha nem
          dados de outros usuários. As respostas são automáticas e podem conter erros: confira antes de decidir.
        </p>
      </Sec>

      <Sec title="5. Com quem compartilhamos">
        <p>Compartilhamos apenas o necessário, com empresas que nos ajudam a operar o serviço (operadores):</p>
        <ul className="list-disc space-y-1 pl-6">
          <li>hospedagem, banco de dados e login (infraestrutura em nuvem);</li>
          <li>processamento de pagamentos (Stripe);</li>
          <li>provedores de inteligência artificial (item 4);</li>
          <li>autoridades, quando houver ordem legal ou para proteger direitos nossos e de terceiros.</li>
        </ul>
        <p>
          Alguns desses provedores ficam fora do Brasil. Nesses casos, a transferência internacional ocorre com as
          garantias exigidas pela LGPD (art. 33), como cláusulas contratuais e medidas de segurança.
        </p>
      </Sec>

      <Sec title="6. Por quanto tempo guardamos">
        <ul className="list-disc space-y-1 pl-6">
          <li>Dados da conta e da operação: enquanto a conta estiver ativa.</li>
          <li>Apagou a conta? Removemos seus dados pessoais e da fazenda. Podem permanecer, pelo prazo que a lei exigir ou for necessário para segurança e defesa em processos: registros de cobrança e de acesso, e registros de auditoria anonimizados.</li>
          <li>A marca (hash) do e-mail usada contra abuso do teste grátis é mantida para esse fim; ela não permite recuperar o seu e-mail.</li>
        </ul>
      </Sec>

      <Sec title="7. Seus direitos (LGPD, art. 18)">
        <p>
          Você pode pedir: confirmação de que tratamos seus dados; acesso; correção; anonimização, bloqueio ou
          eliminação de dados desnecessários; portabilidade; informação sobre com quem compartilhamos; retirada do
          consentimento; e revisão de decisões automatizadas. Muita coisa você faz sozinho em <b>Configurações</b>:
          exportar tudo em arquivo e excluir a conta. Para o resto, escreva para {PRIVACY_CONTACT}; respondemos em até
          15 dias. Você também pode reclamar à Autoridade Nacional de Proteção de Dados (ANPD).
        </p>
      </Sec>

      <Sec title="8. Segurança">
        <p>
          Usamos conexão criptografada, controle de acesso para que cada conta veja só os próprios dados, e limites de
          uso contra abuso. Nenhum sistema é 100% seguro: se houver um incidente que possa causar risco relevante a
          você, avisaremos você e a ANPD nos termos da lei.
        </p>
      </Sec>

      <Sec title="9. Armazenamento no aparelho e crianças">
        <p>
          Guardamos no seu aparelho apenas o necessário para manter você conectado e lembrar preferências, como a
          fazenda escolhida. O serviço é destinado a maiores de 18 anos.
        </p>
        <p>
          <strong>Medição de anúncios.</strong> Se você clicar em “Aceitar” no aviso de cookies, carregamos o Pixel do
          Meta (Facebook/Instagram). Ele registra que uma página foi vista e quando alguém cria conta ou assina, para
          medirmos o resultado dos nossos anúncios. Não enviamos seu e-mail, seu nome nem dados da sua fazenda. Se você
          clicar em “Recusar”, nada disso é carregado, e o app funciona igual. Para mudar de ideia, limpe os dados do
          site no seu navegador e o aviso volta a aparecer.
        </p>
      </Sec>

      <Sec title="10. Mudanças desta política">
        <p>
          Podemos atualizar esta política. Quando a mudança for relevante, avisaremos pelo app ou por e-mail. A data
          de atualização fica no topo desta página.
        </p>
      </Sec>

      <LegalCompany />

      <p className="rounded-lg border bg-muted/40 p-4 text-sm text-muted-foreground">{LEGAL_DISCLAIMER}</p>
    </main>
  );
}
