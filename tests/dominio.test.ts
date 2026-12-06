import { describe, expect, it } from "vitest";
import {
  ehRespostaGenerica,
  evidenciaRespaldada,
  medicaoNaFala,
  resultadoFicha,
  pendenciasParaEncerrar,
  tomDe,
  validarAtualizacoes,
  type AtualizacaoProposta,
  type CriterioRegra,
} from "@/lib/dominio";

const crit = (id: number, extra: Partial<CriterioRegra> = {}): CriterioRegra => ({
  id,
  ordem: id,
  nome: `Critério ${id}`,
  requerMedicao: false,
  toleranciaMaxMm: null,
  toleranciaComparavel: false,
  statusAtual: null,
  ...extra,
});

const prop = (p: Partial<AtualizacaoProposta> & { criterio_id: number }): AtualizacaoProposta => ({
  status: "APROVADO",
  observacao: "",
  evidencia: "",
  medicao: null,
  confianca: "alta",
  ...p,
});

describe("resultado da ficha finalizada", () => {
  it("classifica as quatro categorias", () => {
    expect(resultadoFicha(["APROVADO", "NAO_APLICAVEL"])).toBe("SEM_REPROVACAO");
    expect(resultadoFicha(["APROVADO", "REPROVADO"])).toBe("COM_REPROVACAO");
    expect(resultadoFicha(["APROVADO", "NAO_AVALIADO"])).toBe("COM_NAO_AVALIADOS");
    expect(resultadoFicha(["REPROVADO", "NAO_AVALIADO"])).toBe("COM_REPROVACAO_E_NAO_AVALIADOS");
  });
  it("reprovação prevalece no indicador visual (vermelho)", () => {
    expect(tomDe("FINALIZADO", "COM_REPROVACAO_E_NAO_AVALIADOS")).toBe("vermelho");
    expect(tomDe("FINALIZADO", "COM_NAO_AVALIADOS")).toBe("laranja");
    expect(tomDe("FINALIZADO", "SEM_REPROVACAO")).toBe("verde");
    expect(tomDe("EM_ANDAMENTO", null)).toBe("amarelo");
    expect(tomDe("NAO_INICIADO", null)).toBe("cinza");
  });
  it("conta pendências (sem classificação) para encerramento", () => {
    expect(pendenciasParaEncerrar(["APROVADO", null, "NAO_AVALIADO", null])).toBe(2);
    expect(pendenciasParaEncerrar(["NAO_AVALIADO", "NAO_AVALIADO"])).toBe(0);
  });
});

describe("texto", () => {
  it("detecta respostas genéricas", () => {
    expect(ehRespostaGenerica("Está tudo certo.")).toBe(true);
    expect(ehRespostaGenerica("sim")).toBe(true);
    expect(ehRespostaGenerica("Ok, tudo ok!")).toBe(true);
    expect(ehRespostaGenerica("As dimensões estão de acordo com o projeto")).toBe(false);
    expect(ehRespostaGenerica("tudo certo com a limpeza")).toBe(false);
  });
  it("verifica respaldo da evidência na fala", () => {
    const fala = "As dimensões estão de acordo com o projeto, o nivelamento está correto e os parafusos estão bem fixados.";
    expect(evidenciaRespaldada("o nivelamento está correto", fala)).toBe(true);
    expect(evidenciaRespaldada("limpeza do local realizada", fala)).toBe(false);
    expect(evidenciaRespaldada("sim", "sim, pode registrar")).toBe(true);
    expect(evidenciaRespaldada("sim", "não")).toBe(false);
  });
  it("encontra o valor medido na fala", () => {
    expect(medicaoNaFala({ valor: 2, unidade: "mm", descricao: "" }, "medi 2 mm de desnível")).toBe(true);
    expect(medicaoNaFala({ valor: 1.5, unidade: "mm", descricao: "" }, "deu 1,5 milímetro")).toBe(true);
    expect(medicaoNaFala({ valor: 2, unidade: "mm", descricao: "" }, "medi dois milímetros")).toBe(true);
    expect(medicaoNaFala({ valor: 4, unidade: "mm", descricao: "" }, "medi 2 mm")).toBe(false);
  });
});

describe("validação das propostas da IA", () => {
  const criterios = [
    crit(1),
    crit(2, { nome: "Dimensões", requerMedicao: true }),
    crit(3, { nome: "Planeza", requerMedicao: true, toleranciaMaxMm: 3, toleranciaComparavel: true }),
    crit(4, { nome: "Tardoz", toleranciaMaxMm: 1, toleranciaComparavel: false }),
    crit(5, { statusAtual: "APROVADO" }),
  ];

  it("aceita aprovação explícita com evidência literal", () => {
    const r = validarAtualizacoes({
      criterios,
      falaUsuario: "As dimensões estão de acordo com o projeto.",
      ultimosPerguntados: [],
      propostas: [prop({ criterio_id: 2, evidencia: "As dimensões estão de acordo com o projeto" })],
    });
    expect(r.aceitas).toHaveLength(1);
    expect(r.rejeitadas).toHaveLength(0);
  });

  it("rejeita critério de outro serviço / inexistente", () => {
    const r = validarAtualizacoes({
      criterios,
      falaUsuario: "tudo aprovado no critério 99",
      ultimosPerguntados: [],
      propostas: [prop({ criterio_id: 99, evidencia: "critério 99" })],
    });
    expect(r.aceitas).toHaveLength(0);
    expect(r.rejeitadas[0].motivo).toMatch(/inexistente/);
  });

  it("não transforma resposta genérica em aprovação de itens não perguntados", () => {
    const r = validarAtualizacoes({
      criterios,
      falaUsuario: "Está tudo certo.",
      ultimosPerguntados: [1],
      propostas: [
        prop({ criterio_id: 1, evidencia: "Está tudo certo" }),
        prop({ criterio_id: 2, evidencia: "Está tudo certo" }),
      ],
    });
    expect(r.aceitas.map((a) => a.criterio_id)).toEqual([1]);
    expect(r.rejeitadas[0].motivo).toMatch(/genérica/);
  });

  it("rejeita confiança média/baixa e evidência sem respaldo", () => {
    const r = validarAtualizacoes({
      criterios,
      falaUsuario: "A bancada parece boa.",
      ultimosPerguntados: [],
      propostas: [
        prop({ criterio_id: 1, evidencia: "A bancada parece boa", confianca: "media" }),
        prop({ criterio_id: 2, evidencia: "dimensões conferidas com trena" }),
      ],
    });
    expect(r.aceitas).toHaveLength(0);
    expect(r.rejeitadas).toHaveLength(2);
  });

  it("exige declaração explícita para NÃO APLICÁVEL e NÃO AVALIADO", () => {
    const semDeclaracao = validarAtualizacoes({
      criterios,
      falaUsuario: "O critério 1 está ok",
      ultimosPerguntados: [],
      propostas: [prop({ criterio_id: 1, status: "NAO_APLICAVEL", evidencia: "O critério 1 está ok" })],
    });
    expect(semDeclaracao.aceitas).toHaveLength(0);
    const comDeclaracao = validarAtualizacoes({
      criterios,
      falaUsuario: "Não fiz o teste, pode marcar como não avaliado",
      ultimosPerguntados: [1],
      propostas: [prop({ criterio_id: 1, status: "NAO_AVALIADO", evidencia: "pode marcar como não avaliado" })],
    });
    expect(comDeclaracao.aceitas).toHaveLength(1);
  });

  it("confere medição contra a tolerância cadastrada", () => {
    const incoerente = validarAtualizacoes({
      criterios,
      falaUsuario: "A planeza deu 4 mm na régua de 2 m",
      ultimosPerguntados: [],
      propostas: [
        prop({ criterio_id: 3, status: "APROVADO", evidencia: "A planeza deu 4 mm", medicao: { valor: 4, unidade: "mm", descricao: "planeza" } }),
      ],
    });
    expect(incoerente.aceitas).toHaveLength(0);
    expect(incoerente.rejeitadas[0].motivo).toMatch(/REPROVADO/);

    const coerente = validarAtualizacoes({
      criterios,
      falaUsuario: "A planeza deu 4 mm na régua de 2 m",
      ultimosPerguntados: [],
      propostas: [
        prop({ criterio_id: 3, status: "REPROVADO", evidencia: "A planeza deu 4 mm", medicao: { valor: 4, unidade: "mm", descricao: "planeza" } }),
      ],
    });
    expect(coerente.aceitas).toHaveLength(1);
  });

  it("rejeita medição que não aparece na fala (IA não pode inventar valores)", () => {
    const r = validarAtualizacoes({
      criterios,
      falaUsuario: "A planeza está boa",
      ultimosPerguntados: [],
      propostas: [prop({ criterio_id: 3, evidencia: "A planeza está boa", medicao: { valor: 2, unidade: "mm", descricao: "" } })],
    });
    expect(r.aceitas).toHaveLength(0);
  });

  it("não compara automaticamente critérios com tolerância pendente de validação", () => {
    const r = validarAtualizacoes({
      criterios,
      falaUsuario: "No tardoz medi 3 mm e considero aprovado",
      ultimosPerguntados: [],
      propostas: [
        prop({ criterio_id: 4, status: "APROVADO", evidencia: "considero aprovado", medicao: { valor: 3, unidade: "mm", descricao: "" } }),
      ],
    });
    expect(r.aceitas).toHaveLength(1);
  });

  it("descarta propostas conflitantes e identifica correções", () => {
    const conflito = validarAtualizacoes({
      criterios,
      falaUsuario: "critério 1 aprovado, ou melhor reprovado",
      ultimosPerguntados: [],
      propostas: [
        prop({ criterio_id: 1, status: "APROVADO", evidencia: "critério 1 aprovado" }),
        prop({ criterio_id: 1, status: "REPROVADO", evidencia: "reprovado" }),
      ],
    });
    expect(conflito.aceitas).toHaveLength(0);
    const correcao = validarAtualizacoes({
      criterios,
      falaUsuario: "Corrigindo: o critério 5 na verdade está reprovado",
      ultimosPerguntados: [],
      propostas: [prop({ criterio_id: 5, status: "REPROVADO", evidencia: "o critério 5 na verdade está reprovado" })],
    });
    expect(correcao.aceitas[0].alteracao).toBe(true);
  });
});
