// Questionário do teste grátis: perguntas e validação (puras; a mesma regra vale na tela e no servidor).
export const BONUS_DAYS = 30;

export type Question = {
  id: string;
  label: string;
  kind: "single" | "multi" | "scale" | "text" | "number";
  options?: string[];
  /** escala: de min até max */
  min?: number;
  max?: number;
  minLabel?: string;
  maxLabel?: string;
  required: boolean;
  /** texto: mínimo de letras para valer (evita "." só para ganhar os dias) */
  minChars?: number;
  placeholder?: string;
  /** pergunta que só aparece conforme respostas anteriores (ex.: só para quem tem gado) */
  when?: (a: Answers) => boolean;
};

export const QUESTIONS: Question[] = [
  { id: "perfil", label: "O que você produz?", kind: "single", required: true, options: ["Só lavoura", "Só gado", "Lavoura e gado"] },
  {
    id: "tam_lavoura", label: "Quantos hectares você trabalha com lavoura?", kind: "single", required: true, when: (a) => a.perfil !== "Só gado",
    options: ["Até 100 ha", "100 a 500 ha", "500 a 2.000 ha", "Mais de 2.000 ha"],
  },
  {
    id: "tam_gado", label: "Quantas cabeças de gado você tem?", kind: "single", required: true, when: (a) => a.perfil !== "Só lavoura",
    options: ["Até 100 cabeças", "100 a 500 cabeças", "500 a 2.000 cabeças", "Mais de 2.000 cabeças"],
  },
  {
    id: "controle_hoje", label: "Como você controla seus gastos hoje?", kind: "multi", required: true,
    options: ["Caderno", "Planilha", "Outro aplicativo", "Contador ou escritório", "De cabeça", "Não controlo"],
  },
  {
    id: "usou_lavoura", label: "Na lavoura, o que você mais usou no Da Porteira?", kind: "multi", required: true, when: (a) => a.perfil !== "Só gado",
    options: ["Lançar custo falando", "Foto do caderno", "Importar planilha", "Custos por talhão", "Lucro por hectare", "Preços das culturas", "Simulador", "Relatório em PDF", "Consultor IA", "Ainda não usei nada"],
  },
  {
    id: "usou_gado", label: "No gado, o que você mais usou no Da Porteira?", kind: "multi", required: true, when: (a) => a.perfil !== "Só lavoura",
    options: ["Cadastrar lotes", "Lançar custo falando", "Foto do caderno", "Importar planilha", "Registrar vendas", "Lucro por lote e simulação de venda", "Relatório e extrato", "Consultor IA", "Ainda não usei nada"],
  },
  { id: "contribui", label: "Quanto o uso do app contribui na administração da sua propriedade?", kind: "scale", required: true, min: 1, max: 5, minLabel: "Nada", maxLabel: "Muito" },
  { id: "relevancia", label: "Para você, quão relevante é ter o controle de gastos e receitas de forma simples para a operação da sua propriedade?", kind: "scale", required: true, min: 1, max: 5, minLabel: "Pouco relevante", maxLabel: "Muito relevante" },
  { id: "facilidade", label: "É fácil utilizar o app?", kind: "scale", required: true, min: 1, max: 5, minLabel: "Muito difícil", maxLabel: "Muito fácil" },
  { id: "habito", label: "O uso do app no dia a dia se tornou natural, ou você tem dificuldade em lembrar de usar?", kind: "scale", required: true, min: 1, max: 5, minLabel: "Tenho dificuldade em lembrar", maxLabel: "Já é natural" },
  { id: "atrapalhou", label: "O que mais atrapalhou ou confundiu? (se nada, escreva \"nada\")", kind: "text", required: true, minChars: 4, placeholder: "Conte do seu jeito" },
  { id: "faltou", label: "Qual a primeira coisa que você gostaria que o app fizesse e ainda não faz?", kind: "text", required: true, minChars: 8, placeholder: "Conte do seu jeito" },
  { id: "indicaria", label: "De 0 a 10, o quanto você indicaria o Da Porteira para outro produtor?", kind: "scale", required: true, min: 0, max: 10, minLabel: "Nada", maxLabel: "Com certeza" },
  { id: "preco", label: "Quanto você acharia justo pagar por mês pelo Da Porteira? (em reais; se não pagaria, escreva 0)", kind: "number", required: true, min: 0, max: 100000, placeholder: "Ex.: 150" },
  { id: "contato", label: "Quer que a gente fale com você? Deixe seu WhatsApp (opcional)", kind: "text", required: false, placeholder: "(00) 00000-0000" },
];

export type Answers = Record<string, string | string[] | number>;

/** Erros por pergunta; vazio = pode enviar. Só conta o que está nas perguntas (qualquer outra chave é ignorada pelo servidor). */
/** Perguntas que valem para estas respostas (as de lavoura ou de gado só aparecem para quem tem aquilo). */
export function visibleQuestions(answers: Answers): Question[] {
  return QUESTIONS.filter((q) => !q.when || q.when(answers));
}

export function validateAnswers(answers: Answers): Record<string, string> {
  const errors: Record<string, string> = {};
  for (const q of visibleQuestions(answers)) {
    const v = answers[q.id];
    const empty = v === undefined || v === "" || (Array.isArray(v) && v.length === 0);
    if (empty) { if (q.required) errors[q.id] = "Responda esta pergunta."; continue; }
    if (q.kind === "single") {
      if (typeof v !== "string" || !q.options?.includes(v)) errors[q.id] = "Escolha uma das opções.";
    } else if (q.kind === "multi") {
      if (!Array.isArray(v) || v.some((x) => !q.options?.includes(x))) errors[q.id] = "Escolha entre as opções.";
    } else if (q.kind === "number") {
      if (typeof v !== "number" || !Number.isFinite(v) || v < (q.min ?? 0) || v > (q.max ?? 100000)) errors[q.id] = "Escreva um valor em reais (0 se não pagaria).";
    } else if (q.kind === "scale") {
      if (typeof v !== "number" || !Number.isInteger(v) || v < (q.min ?? 0) || v > (q.max ?? 10)) errors[q.id] = "Escolha uma nota.";
    } else {
      const t = typeof v === "string" ? v.trim() : "";
      const letters = t.replace(/[^\p{L}\p{N}]/gu, "");
      if (typeof v !== "string" || t.length > 600) errors[q.id] = "Texto muito longo.";
      else if (q.required && (letters.length < (q.minChars ?? 1) || /^(.)\1*$/u.test(letters))) errors[q.id] = "Escreva um pouco mais, com suas palavras.";
    }
  }
  return errors;
}

/** Só as respostas das perguntas conhecidas, já limpas. */
export function cleanAnswers(answers: Answers): Answers {
  const out: Answers = {};
  for (const q of visibleQuestions(answers)) {
    const v = answers[q.id];
    if (v === undefined || v === "" || (Array.isArray(v) && v.length === 0)) continue;
    out[q.id] = typeof v === "string" ? v.trim() : v;
  }
  return out;
}
