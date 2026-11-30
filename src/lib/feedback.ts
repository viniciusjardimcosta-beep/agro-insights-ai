// Questionário do teste grátis: perguntas e validação (puras; a mesma regra vale na tela e no servidor).
export const BONUS_DAYS = 30;

export type Question = {
  id: string;
  label: string;
  kind: "single" | "multi" | "scale" | "text";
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
};

export const QUESTIONS: Question[] = [
  { id: "perfil", label: "O que você produz?", kind: "single", required: true, options: ["Só lavoura", "Só gado", "Lavoura e gado"] },
  {
    id: "tamanho", label: "Qual o tamanho da sua operação?", kind: "single", required: true,
    options: ["Pequena (até 100 ha ou 100 cabeças)", "Média (100 a 1.000 ha ou 100 a 1.000 cabeças)", "Grande (mais de 1.000 ha ou 1.000 cabeças)"],
  },
  {
    id: "controle_hoje", label: "Como você controla seus gastos hoje?", kind: "multi", required: true,
    options: ["Caderno", "Planilha", "Outro aplicativo", "Contador ou escritório", "De cabeça", "Não controlo"],
  },
  {
    id: "mais_usou", label: "O que você mais usou no AgroIntel?", kind: "multi", required: true,
    options: ["Lançar custo falando", "Foto do caderno", "Importar planilha", "Lucro e resultado", "Relatório em PDF", "Simulador", "Consultor IA", "Controle do gado (lotes)", "Ainda não usei nada"],
  },
  { id: "facilidade", label: "Foi fácil começar a usar?", kind: "scale", required: true, min: 1, max: 5, minLabel: "Muito difícil", maxLabel: "Muito fácil" },
  { id: "atrapalhou", label: "O que mais atrapalhou ou confundiu? (se nada, escreva \"nada\")", kind: "text", required: true, minChars: 4, placeholder: "Conte do seu jeito" },
  { id: "faltou", label: "Qual a primeira coisa que você gostaria que o app fizesse e ainda não faz?", kind: "text", required: true, minChars: 8, placeholder: "Conte do seu jeito" },
  { id: "indicaria", label: "De 0 a 10, o quanto você indicaria o AgroIntel para outro produtor?", kind: "scale", required: true, min: 0, max: 10, minLabel: "Nada", maxLabel: "Com certeza" },
  {
    id: "preco", label: "Quanto você acharia justo pagar por mês?", kind: "single", required: true,
    options: ["Até R$ 29", "R$ 30 a R$ 59", "R$ 60 a R$ 99", "R$ 100 a R$ 199", "Mais de R$ 200", "Não pagaria"],
  },
  { id: "contato", label: "Quer que a gente fale com você? Deixe seu WhatsApp (opcional)", kind: "text", required: false, placeholder: "(00) 00000-0000" },
];

export type Answers = Record<string, string | string[] | number>;

/** Erros por pergunta; vazio = pode enviar. Só conta o que está nas perguntas (qualquer outra chave é ignorada pelo servidor). */
export function validateAnswers(answers: Answers): Record<string, string> {
  const errors: Record<string, string> = {};
  for (const q of QUESTIONS) {
    const v = answers[q.id];
    const empty = v === undefined || v === "" || (Array.isArray(v) && v.length === 0);
    if (empty) { if (q.required) errors[q.id] = "Responda esta pergunta."; continue; }
    if (q.kind === "single") {
      if (typeof v !== "string" || !q.options?.includes(v)) errors[q.id] = "Escolha uma das opções.";
    } else if (q.kind === "multi") {
      if (!Array.isArray(v) || v.some((x) => !q.options?.includes(x))) errors[q.id] = "Escolha entre as opções.";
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
  for (const q of QUESTIONS) {
    const v = answers[q.id];
    if (v === undefined || v === "" || (Array.isArray(v) && v.length === 0)) continue;
    out[q.id] = typeof v === "string" ? v.trim() : v;
  }
  return out;
}
