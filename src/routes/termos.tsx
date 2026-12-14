import { createFileRoute, Link } from "@tanstack/react-router";
import { LEGAL_DISCLAIMER, LEGAL_UPDATED, PRIVACY_CONTACT, TERMS_VERSION } from "@/lib/privacy";
import { LegalCompany } from "@/components/legal-company";

export const Route = createFileRoute("/termos")({
  head: () => ({
    meta: [
      { title: "Termos de Uso — Da Porteira" },
      {
        name: "description",
        content: "Regras de uso do Da Porteira: teste grátis, assinatura, cancelamento, responsabilidades e seus dados.",
      },
      { property: "og:title", content: "Termos de Uso — Da Porteira" },
      { property: "og:description", content: "Condições de uso da plataforma Da Porteira." },
      { property: "og:type", content: "article" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: TermsPage,
});

function Sec({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="space-y-2">
      <h2 className="text-xl font-semibold">{title}</h2>
      <div className="space-y-2 text-muted-foreground">{children}</div>
    </section>
  );
}

function TermsPage() {
  return (
    <main className="mx-auto max-w-3xl space-y-6 px-6 py-16">
      <p className="text-sm text-muted-foreground">
        <Link to="/" className="underline">Voltar ao início</Link>
      </p>
      <h1 className="text-3xl font-bold">Termos de Uso</h1>
      <p className="text-sm text-muted-foreground">Versão {TERMS_VERSION} · atualizada em {LEGAL_UPDATED}</p>

      <section className="space-y-2 rounded-lg border border-primary/30 bg-primary/5 p-4">
        <h2 className="text-lg font-semibold">Resumo do que você precisa saber</h2>
        <ul className="list-disc space-y-1 pl-6 text-sm text-muted-foreground">
          <li>O Da Porteira organiza seus custos, lotes e resultados. É uma ferramenta de apoio: <b>não substitui</b> agrônomo, veterinário, contador ou advogado, e as respostas da inteligência artificial podem errar.</li>
          <li>Os resultados dependem dos dados que <b>você</b> lança. Você decide o que fazer com eles.</li>
          <li>Teste grátis de 7 dias. Depois, a assinatura é cobrada de forma recorrente até você cancelar.</li>
          <li>Você pode cancelar quando quiser, e tem <b>7 dias para desistir</b> de uma contratação feita pela internet, com devolução do valor pago.</li>
          <li>Nossa responsabilidade tem limites (item 9), sempre dentro do que a lei permite e sem tirar os direitos que a lei do consumidor garante a você.</li>
          <li>Seus dados são seus. Você pode exportá-los ou apagar a conta quando quiser.</li>
        </ul>
      </section>

      <Sec title="1. O serviço">
        <p>
          O {`Da Porteira`} é uma plataforma de gestão e análise financeira rural (lavoura e pecuária), acessada pelo
          navegador ou pelo ícone instalado no celular. Ele calcula custos, resultados e simulações a partir dos dados
          que você cadastra e pode gerar textos e análises com apoio de inteligência artificial.
        </p>
        <p>
          O serviço é uma <b>ferramenta de apoio à decisão</b>. Não prestamos serviço de consultoria agronômica,
          veterinária, contábil, financeira ou jurídica, e nada no app deve ser entendido como recomendação de compra,
          venda, investimento ou tratamento.
        </p>
      </Sec>

      <Sec title="2. Quem pode usar e sua conta">
        <ul className="list-disc space-y-1 pl-6">
          <li>Você precisa ter 18 anos ou mais e capacidade para contratar.</li>
          <li>Você responde pela veracidade dos dados cadastrados e pelo sigilo da sua senha. Avise-nos se desconfiar de acesso indevido.</li>
          <li>Cada conta acessa apenas os próprios dados. Uma pessoa, um cadastro: não é permitido criar várias contas para renovar o teste grátis.</li>
          <li><b>Equipe.</b> O titular da conta pode convidar até 2 pessoas (funcionário, gerente, contador ou sócio) para entrar com login próprio e escolhe o que cada uma pode fazer. O titular responde por quem convida e pelas permissões que dá, e deve avisar essas pessoas de que os lançamentos delas ficam na conta dele, identificados com o nome de quem lançou. Assinatura, equipe e exclusão da conta são sempre só do titular. Quem entra na equipe usa o serviço pela assinatura do titular e precisa aceitar estes Termos e a Política de Privacidade.</li>
          <li><b>Indique e ganhe.</b> Cada titular tem um link de indicação. Quando uma pessoa nova criar conta pelo seu link e pagar a primeira mensalidade do plano pago, você recebe 50% de desconto em uma mensalidade, aplicado como crédito na sua próxima cobrança, até 6 descontos por titular. O amigo indicado não recebe desconto. Não vale indicar a si mesmo, contas duplicadas ou criadas só para obter desconto; podemos cancelar descontos obtidos assim. O desconto não tem valor em dinheiro e a regra pode mudar, sem afetar descontos já concedidos.</li>
        </ul>
      </Sec>

      <Sec title="3. Teste grátis">
        <ul className="list-disc space-y-1 pl-6">
          <li>Novos usuários têm 7 dias de teste com os recursos liberados. O teste vale uma vez por pessoa: para evitar abuso, guardamos uma marca irreversível (hash) do e-mail e, se a conta for apagada e recriada com o mesmo e-mail, o teste continua do ponto em que estava.</li>
          <li>Ao responder o questionário de avaliação, o teste pode ser estendido por mais 30 dias, uma única vez. Essa extensão é uma cortesia e pode ser alterada ou encerrada para novos usuários.</li>
          <li>Ao fim do teste, os recursos pagos ficam bloqueados até a contratação. Seus dados continuam disponíveis para você ver e exportar.</li>
        </ul>
      </Sec>

      <Sec title="4. Assinatura, preço e pagamento">
        <ul className="list-disc space-y-1 pl-6">
          <li>O plano, o preço total (com todos os custos) e a periodicidade da cobrança são mostrados na tela de assinatura antes da contratação.</li>
          <li>O pagamento é feito em ambiente seguro do Stripe, nosso processador de pagamentos. <b>Não recebemos nem guardamos os dados do seu cartão.</b></li>
          <li>A assinatura renova automaticamente a cada período, até ser cancelada.</li>
          <li>Podemos reajustar preços, avisando você com pelo menos 30 dias de antecedência. Se não concordar, é só cancelar antes da data do reajuste.</li>
          <li>Em caso de falha de pagamento, o acesso aos recursos pagos pode ser suspenso até a regularização.</li>
        </ul>
      </Sec>

      <Sec title="5. Cancelamento e devolução">
        <ul className="list-disc space-y-1 pl-6">
          <li><b>Cancelar:</b> você cancela quando quiser, em Configurações &gt; Assinatura, ou pelo e-mail {PRIVACY_CONTACT}. Não há multa. O acesso continua até o fim do período já pago e não haverá nova cobrança.</li>
          <li><b>Direito de arrependimento:</b> contratou pela internet como consumidor? Você pode desistir em até 7 dias corridos, contados da contratação, e recebemos o pedido pelos mesmos meios (app ou e-mail). Devolvemos o valor pago e avisamos a operadora do cartão para estornar a cobrança.</li>
          <li>Passado o prazo de arrependimento, não devolvemos valores de períodos já iniciados, salvo se a lei exigir.</li>
          <li>Confirmamos o recebimento do seu pedido de cancelamento ou desistência e respondemos em até 5 dias.</li>
        </ul>
      </Sec>

      <Sec title="6. Uso aceitável">
        <p>
          Não é permitido tentar acessar dados de outras pessoas, contornar limites de uso, copiar o sistema,
          automatizar chamadas em volume abusivo, enviar conteúdo ilícito ou usar a plataforma para fins ilegais. Há
          limites de uso do Consultor IA e do Diagnóstico para proteger o serviço. Podemos suspender ou encerrar contas
          que violem estas regras, avisando você sempre que possível.
        </p>
      </Sec>

      <Sec title="7. Inteligência artificial">
        <p>
          O Consultor IA, o Diagnóstico e a leitura de fotos e voz usam modelos de inteligência artificial de
          terceiros. Eles são probabilísticos: podem interpretar errado um valor, uma data ou um nome, e produzir
          respostas incompletas ou imprecisas. <b>Confira os dados lidos e as respostas antes de decidir ou lançar.</b>
          Para enviar sua pergunta ou arquivo a esses modelos, compartilhamos apenas o necessário, como explicado na
          Política de Privacidade.
        </p>
      </Sec>

      <Sec title="8. Seus dados e o nosso conteúdo">
        <ul className="list-disc space-y-1 pl-6">
          <li>Os dados que você cadastra continuam sendo seus. Você nos autoriza a tratá-los apenas para prestar o serviço, como descrito na Política de Privacidade.</li>
          <li>Você pode exportar tudo em arquivo (Configurações) e apagar a conta a qualquer momento. A exclusão é definitiva.</li>
          <li>O software, a marca, os textos e o design do Da Porteira pertencem a nós. Você recebe uma licença de uso pessoal, não exclusiva e intransferível, enquanto a conta estiver ativa.</li>
          <li>Preços de mercado, clima e outras informações de terceiros são exibidos como referência, conforme a disponibilidade da fonte, sem garantia de exatidão.</li>
        </ul>
      </Sec>

      <Sec title="9. Disponibilidade e limites de responsabilidade">
        <ul className="list-disc space-y-1 pl-6">
          <li>Trabalhamos para manter o serviço no ar, mas não prometemos funcionamento ininterrupto nem livre de erros. Pode haver manutenção, falhas de terceiros (internet, hospedagem, pagamento, IA) e eventos fora do nosso controle.</li>
          <li>Faça exportações periódicas dos dados que são importantes para você.</li>
          <li>Na medida permitida pela lei, não respondemos por decisões tomadas com base nas informações do app, por prejuízos decorrentes de dados incorretos ou incompletos lançados pelo usuário, nem por lucros cessantes e danos indiretos.</li>
          <li>Quando houver responsabilidade nossa reconhecida em lei ou decisão judicial, ela se limita, na medida permitida, ao valor que você pagou ao Da Porteira nos 12 meses anteriores ao fato.</li>
          <li><b>Nada nestes Termos exclui ou reduz direitos que o Código de Defesa do Consumidor ou outra lei imperativa garantem a você.</b></li>
        </ul>
      </Sec>

      <Sec title="10. Alterações destes Termos e do serviço">
        <p>
          Podemos atualizar o serviço e estes Termos. Mudanças relevantes serão avisadas pelo app ou por e-mail com
          antecedência razoável. Se você continuar usando depois da data indicada, entendemos que aceitou; se não
          concordar, pode cancelar e exportar seus dados.
        </p>
      </Sec>

      <Sec title="11. Lei aplicável, solução de conflitos e contato">
        <p>
          Valem as leis do Brasil. Antes de qualquer ação, procure-nos em {PRIVACY_CONTACT}: tentaremos resolver de
          forma amigável em até 30 dias. Persistindo o conflito, fica eleito o foro do domicílio do consumidor; nas
          demais hipóteses, o foro do domicílio do responsável pelo serviço.
        </p>
      </Sec>

      <LegalCompany />

      <p className="rounded-lg border bg-muted/40 p-4 text-sm text-muted-foreground">{LEGAL_DISCLAIMER}</p>
    </main>
  );
}
