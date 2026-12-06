/**
 * Regras de negócio puras do FVSBot (sem acesso a banco ou rede).
 * Estas regras prevalecem sobre qualquer interpretação da IA.
 */

export const STATUS = ["APROVADO", "REPROVADO", "NAO_AVALIADO", "NAO_APLICAVEL"] as const;
export type StatusCriterio = (typeof STATUS)[number];

export const STATUS_LABEL: Record<StatusCriterio, string> = {
  APROVADO: "Aprovado",
  REPROVADO: "Reprovado",
  NAO_AVALIADO: "Não avaliado",
  NAO_APLICAVEL: "Não aplicável",
};

export function isStatus(v: unknown): v is StatusCriterio {
  return typeof v === "string" && (STATUS as readonly string[]).includes(v);
}

// ---------------------------------------------------------------------------
// Situação de execução e resultado da ficha (seção 9)
// ---------------------------------------------------------------------------

export type Situacao = "NAO_INICIADO" | "EM_ANDAMENTO" | "FINALIZADO";
export const SITUACAO_LABEL: Record<Situacao, string> = {
  NAO_INICIADO: "Não iniciado",
  EM_ANDAMENTO: "Em andamento",
  FINALIZADO: "Finalizado",
};

export type Resultado =
  | "SEM_REPROVACAO"
  | "COM_REPROVACAO"
  | "COM_NAO_AVALIADOS"
  | "COM_REPROVACAO_E_NAO_AVALIADOS";

export const RESULTADO_LABEL: Record<Resultado, string> = {
  SEM_REPROVACAO: "Finalizado sem reprovação",
  COM_REPROVACAO: "Finalizado com reprovação",
  COM_NAO_AVALIADOS: "Finalizado com itens não avaliados",
  COM_REPROVACAO_E_NAO_AVALIADOS: "Finalizado com reprovação e itens não avaliados",
};

export type Contagem = {
  total: number;
  aprovados: number;
  reprovados: number;
  naoAvaliados: number;
  naoAplicaveis: number;
  pendentes: number;
};

export function contarStatus(statuses: (string | null)[]): Contagem {
  const c: Contagem = { total: statuses.length, aprovados: 0, reprovados: 0, naoAvaliados: 0, naoAplicaveis: 0, pendentes: 0 };
  for (const s of statuses) {
    if (s === "APROVADO") c.aprovados++;
    else if (s === "REPROVADO") c.reprovados++;
    else if (s === "NAO_AVALIADO") c.naoAvaliados++;
    else if (s === "NAO_APLICAVEL") c.naoAplicaveis++;
    else c.pendentes++;
  }
  return c;
}

/**
 * Resultado de uma ficha FINALIZADA. Uma ficha finalizada nunca é considerada
 * aprovada automaticamente: o resultado é derivado das classificações.
 */
export function resultadoFicha(statuses: (string | null)[]): Resultado {
  const c = contarStatus(statuses);
  if (c.reprovados > 0 && c.naoAvaliados > 0) return "COM_REPROVACAO_E_NAO_AVALIADOS";
  if (c.reprovados > 0) return "COM_REPROVACAO";
  if (c.naoAvaliados > 0) return "COM_NAO_AVALIADOS";
  return "SEM_REPROVACAO";
}

/** Indicador principal: a reprovação prevalece sempre que houver ao menos um critério reprovado. */
export function temReprovacao(r: Resultado): boolean {
  return r === "COM_REPROVACAO" || r === "COM_REPROVACAO_E_NAO_AVALIADOS";
}
export function temNaoAvaliado(r: Resultado): boolean {
  return r === "COM_NAO_AVALIADOS" || r === "COM_REPROVACAO_E_NAO_AVALIADOS";
}

export function situacaoDe(statusFicha: string | null | undefined): Situacao {
  if (!statusFicha) return "NAO_INICIADO";
  return statusFicha === "FINALIZADA" ? "FINALIZADO" : "EM_ANDAMENTO";
}

/** Cor do indicador visual (seção 10): cinza, amarelo, verde, vermelho, laranja. */
export type Tom = "cinza" | "amarelo" | "verde" | "vermelho" | "laranja";
export function tomDe(situacao: Situacao, resultado: Resultado | null): Tom {
  if (situacao === "NAO_INICIADO") return "cinza";
  if (situacao === "EM_ANDAMENTO") return "amarelo";
  if (resultado && temReprovacao(resultado)) return "vermelho";
  if (resultado === "COM_NAO_AVALIADOS") return "laranja";
  return "verde";
}

export function rotuloSituacao(situacao: Situacao, resultado: Resultado | null): string {
  if (situacao !== "FINALIZADO" || !resultado) return SITUACAO_LABEL[situacao];
  return RESULTADO_LABEL[resultado];
}

/** Uma ficha só pode ser encerrada quando todos os critérios possuem classificação. */
export function pendenciasParaEncerrar(statuses: (string | null)[]): number {
  return statuses.filter((s) => !isStatus(s)).length;
}

// ---------------------------------------------------------------------------
// Texto
// ---------------------------------------------------------------------------

export function normalizar(texto: string): string {
  return texto
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9,.\s/]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function normalizarNome(nome: string): string {
  return normalizar(nome).replace(/[^a-z0-9 ]/g, "").replace(/\s+/g, " ").trim();
}

const STOPWORDS = new Set(
  (
    "a o as os um uma uns umas de da do das dos e em no na nos nas que com por para pra pro ao aos " +
    "se ja la ai foi foram esta estao estava estavam ta tava tem tinha ficou ficaram sao ser era " +
    "eu voce ele ela isso esse essa este esta aqui tambem mais muito bem tudo todo toda todos todas " +
    "me meu minha seu sua nao sim ok mas ou como quando entao"
  ).split(" "),
);

function tokens(texto: string): string[] {
  return normalizar(texto)
    .split(/[\s,./]+/)
    .filter((t) => t.length >= 3 && !STOPWORDS.has(t));
}

const FRASES_GENERICAS = [
  "esta tudo certo", "ta tudo certo", "tudo certo", "tudo ok", "tudo okay", "esta tudo ok", "ta tudo ok",
  "tudo conforme", "tudo aprovado", "todos aprovados", "todos ok", "tudo em ordem", "tudo bem",
  "nenhum problema", "sem problemas", "sem problema", "pode aprovar", "pode marcar", "positivo",
  "correto", "certo", "isso", "aprovado", "aprovados", "conforme", "confirmo", "confirmado", "beleza",
  "tudo", "sim", "ok", "okay", "esta", "estao", "ta", "todos", "todas", "os", "as", "e", "itens", "item",
];

/**
 * Detecta resposta genérica ("está tudo certo", "sim", "ok"): após remover as
 * expressões genéricas, não sobra nenhum termo específico.
 */
export function ehRespostaGenerica(mensagem: string): boolean {
  let t = ` ${normalizar(mensagem).replace(/[,.!?;:]/g, " ").replace(/\s+/g, " ")} `;
  for (const f of [...FRASES_GENERICAS].sort((a, b) => b.length - a.length)) {
    while (t.includes(` ${f} `)) t = t.replace(` ${f} `, " ");
  }
  return tokens(t).length === 0;
}

/** Verifica se o trecho citado como evidência tem respaldo na fala do usuário. */
export function evidenciaRespaldada(evidencia: string, falaUsuario: string): boolean {
  const ev = normalizar(evidencia);
  const fala = normalizar(falaUsuario);
  if (!ev) return false;
  if (fala.includes(ev)) return true;
  const tk = tokens(evidencia);
  if (tk.length === 0) {
    // Evidência curta ("sim", "ok"): precisa aparecer literalmente na fala.
    return ev.split(" ").every((w) => fala.split(/[\s,.]+/).includes(w));
  }
  const falaTk = new Set(tokens(falaUsuario));
  const presentes = tk.filter((t) => falaTk.has(t)).length;
  return presentes / tk.length >= 0.6;
}

const SINAIS_NAO_APLICAVEL = [
  "nao se aplica", "nao aplicavel", "nao aplica", "n/a", "nao tem", "nao existe", "nao ha", "nao possui",
  "nao e o caso", "inexistente", "nao precisa", "nao cabe", "nao entra",
];
const SINAIS_NAO_AVALIADO = [
  "nao avaliad", "nao verific", "nao conferi", "nao foi conferid", "nao foi avaliad", "nao foi verific",
  "nao chequei", "nao checad", "nao vi", "nao olhei", "nao medi", "nao testei", "nao fiz", "sem avaliar",
  "sem verificar", "nao deu", "nao consegui", "nao foi possivel", "nao foi feito", "nao avaliei",
];

export function contemSinal(texto: string, sinais: string[]): boolean {
  const n = ` ${normalizar(texto)} `;
  return sinais.some((s) => n.includes(s));
}

// ---------------------------------------------------------------------------
// Medições e tolerâncias
// ---------------------------------------------------------------------------

export type Medicao = { valor: number; unidade: "mm" | "cm" | "m"; descricao: string };

export function paraMm(m: Medicao): number {
  if (m.unidade === "cm") return m.valor * 10;
  if (m.unidade === "m") return m.valor * 1000;
  return m.valor;
}

export function formatarMedicao(m: Medicao): string {
  const v = String(m.valor).replace(".", ",");
  return `${v} ${m.unidade}${m.descricao ? ` (${m.descricao})` : ""}`;
}

/** O número informado precisa constar da fala do usuário (aceita vírgula ou ponto decimal). */
export function medicaoNaFala(m: Medicao, fala: string): boolean {
  const n = normalizar(fala);
  const v = String(m.valor);
  const variantes = new Set([v, v.replace(".", ","), Number(m.valor).toFixed(1), Number(m.valor).toFixed(1).replace(".", ",")]);
  if ([...variantes].some((x) => new RegExp(`(^|[^0-9])${x.replace(/[.]/g, "\\.")}([^0-9]|$)`).test(n))) return true;
  const extenso: Record<number, string[]> = {
    0: ["zero"], 1: ["um", "uma", "um milimetro"], 2: ["dois", "duas"], 3: ["tres"], 4: ["quatro"], 5: ["cinco"],
    6: ["seis"], 7: ["sete"], 8: ["oito"], 9: ["nove"], 10: ["dez"],
  };
  const palavras = extenso[m.valor];
  if (palavras) return palavras.some((p) => new RegExp(`(^|\\s)${p}(\\s|$)`).test(n));
  if (m.valor === 0.5) return /meio/.test(n);
  return false;
}

export type CriterioRegra = {
  id: number;
  ordem: number;
  nome: string;
  requerMedicao: boolean;
  toleranciaMaxMm: number | null;
  toleranciaComparavel: boolean;
  statusAtual: StatusCriterio | null;
  observacaoAtual?: string | null;
};

/** Compara uma medição com a tolerância cadastrada. Retorna null quando a comparação não é permitida. */
export function statusPorMedicao(c: CriterioRegra, m: Medicao): StatusCriterio | null {
  if (!c.toleranciaComparavel || c.toleranciaMaxMm == null) return null;
  return Math.abs(paraMm(m)) <= c.toleranciaMaxMm ? "APROVADO" : "REPROVADO";
}

// ---------------------------------------------------------------------------
// Validação das atualizações propostas pela IA (seção 16)
// ---------------------------------------------------------------------------

export type Confianca = "alta" | "media" | "baixa";

export type AtualizacaoProposta = {
  criterio_id: number;
  status: StatusCriterio;
  observacao: string;
  evidencia: string;
  medicao: Medicao | null;
  confianca: Confianca;
};

export type AtualizacaoAceita = AtualizacaoProposta & {
  criterio: CriterioRegra;
  alteracao: boolean; // true quando o critério já possuía outra classificação
};

export type AtualizacaoRejeitada = {
  proposta: AtualizacaoProposta;
  criterio: CriterioRegra | null;
  motivo: string;
};

export type ResultadoValidacao = {
  aceitas: AtualizacaoAceita[];
  rejeitadas: AtualizacaoRejeitada[];
  inalteradas: AtualizacaoProposta[];
};

/**
 * O backend decide o que é gravado. A IA apenas propõe.
 * Regras aplicadas a cada proposta:
 *  1. O critério deve existir e pertencer ao serviço da ficha (e estar ativo).
 *  2. Confiança precisa ser "alta"; caso contrário vira pergunta de esclarecimento.
 *  3. A evidência deve ter respaldo na fala atual do usuário.
 *  4. Resposta genérica só vale para os critérios perguntados explicitamente na mensagem anterior.
 *  5. NÃO APLICÁVEL / NÃO AVALIADO exigem declaração explícita.
 *  6. Medição informada deve constar da fala e ser coerente com a tolerância cadastrada.
 *  7. Propostas duplicadas/conflitantes para o mesmo critério são descartadas.
 */
export function validarAtualizacoes(args: {
  propostas: AtualizacaoProposta[];
  criterios: CriterioRegra[];
  falaUsuario: string;
  ultimosPerguntados: number[];
}): ResultadoValidacao {
  const { propostas, criterios, falaUsuario, ultimosPerguntados } = args;
  const porId = new Map(criterios.map((c) => [c.id, c]));
  const generica = ehRespostaGenerica(falaUsuario);
  const res: ResultadoValidacao = { aceitas: [], rejeitadas: [], inalteradas: [] };

  const contagem = new Map<number, number>();
  for (const p of propostas) contagem.set(p.criterio_id, (contagem.get(p.criterio_id) ?? 0) + 1);

  for (const p of propostas) {
    const c = porId.get(p.criterio_id) ?? null;
    const rejeitar = (motivo: string) => res.rejeitadas.push({ proposta: p, criterio: c, motivo });

    if (!c) {
      rejeitar("critério inexistente ou não pertencente ao serviço desta ficha");
      continue;
    }
    if (!isStatus(p.status)) {
      rejeitar("status não permitido");
      continue;
    }
    if ((contagem.get(p.criterio_id) ?? 0) > 1) {
      rejeitar("houve interpretações conflitantes para este critério na mesma resposta");
      continue;
    }
    if (p.confianca !== "alta") {
      rejeitar("a resposta não permite identificar o resultado com segurança");
      continue;
    }
    if (!p.evidencia?.trim() || !evidenciaRespaldada(p.evidencia, falaUsuario)) {
      rejeitar("não encontrei na sua resposta uma confirmação explícita para este critério");
      continue;
    }
    if (generica && !ultimosPerguntados.includes(c.id)) {
      rejeitar("resposta genérica: preciso que confirme especificamente este item");
      continue;
    }
    if (p.status === "NAO_APLICAVEL" && !contemSinal(falaUsuario, SINAIS_NAO_APLICAVEL)) {
      rejeitar("para marcar como NÃO APLICÁVEL é preciso declarar explicitamente que o critério não se aplica");
      continue;
    }
    if (p.status === "NAO_AVALIADO" && !contemSinal(falaUsuario, SINAIS_NAO_AVALIADO)) {
      rejeitar("para marcar como NÃO AVALIADO é preciso declarar explicitamente que o critério não foi conferido");
      continue;
    }
    if (p.medicao) {
      if (!medicaoNaFala(p.medicao, falaUsuario)) {
        rejeitar("o valor de medição não aparece na sua resposta");
        continue;
      }
      if (p.status === "APROVADO" || p.status === "REPROVADO") {
        const esperado = statusPorMedicao(c, p.medicao);
        if (esperado && esperado !== p.status) {
          rejeitar(
            `a medição informada (${formatarMedicao(p.medicao)}) indica ${STATUS_LABEL[esperado].toUpperCase()} pela tolerância cadastrada, ` +
              `mas a interpretação foi ${STATUS_LABEL[p.status].toUpperCase()}`,
          );
          continue;
        }
      }
    }
    if (c.statusAtual === p.status && !p.medicao && (!p.observacao || p.observacao === c.observacaoAtual)) {
      res.inalteradas.push(p);
      continue;
    }
    res.aceitas.push({ ...p, criterio: c, alteracao: c.statusAtual != null && c.statusAtual !== p.status });
  }
  return res;
}
