import { beforeAll, describe, expect, it } from "vitest";
import type { DB } from "@/db";
import { carregarFicha, encerrarFicha } from "@/server/fichas";
import { criarConversa, estadoConversa, processarMensagem } from "@/server/conversas";
import { criarBancoTeste, idApartamento, idCriterio, idServico, interp, InterpretadorRoteirizado } from "./helpers";

let db: DB;
const BANC = "FVS.13 V02";

beforeAll(async () => {
  db = await criarBancoTeste();
});

async function ultimaResposta(conversaId: string) {
  const e = (await estadoConversa(db, conversaId))!;
  return e.mensagens[e.mensagens.length - 1];
}

describe("fluxo conversacional (backend controla o estado)", () => {
  it("identifica serviço, apartamento e responsável antes de iniciar a ficha", async () => {
    const ia = new InterpretadorRoteirizado();
    const conversaId = await criarConversa(db, {});
    expect((await ultimaResposta(conversaId)).conteudo).toMatch(/responsável/);

    // Apartamento inexistente deve gerar pedido de esclarecimento
    ia.identificacoes.push({ servico_codigo: BANC, servico_ambiguo: false, apartamento: "1104", responsavel: null, resposta: "" });
    await processarMensagem(db, ia, conversaId, { texto: "Vou conferir as bancadas do 1104", origem: "texto" });
    expect((await ultimaResposta(conversaId)).conteudo).toMatch(/não existe/);

    ia.identificacoes.push({ servico_codigo: null, servico_ambiguo: false, apartamento: "402", responsavel: "Joana Lima", resposta: "" });
    ia.interpretacoes.push(
      interp({ proxima_pergunta: { criterios_ids: [await idCriterio(db, BANC, 1)], texto: "1. As condições para início estavam atendidas?" } }),
    );
    await processarMensagem(db, ia, conversaId, { texto: "Desculpe, é o 402. Sou a Joana Lima.", origem: "texto" });
    const e = (await estadoConversa(db, conversaId))!;
    expect(e.ficha).not.toBeNull();
    expect(e.ficha!.apartamento.numero).toBe("402");
    expect(e.ficha!.servico.codigo).toBe(BANC);
    expect(e.ficha!.responsavel.nome).toBe("Joana Lima");
    expect(e.conversa.ultimosCriteriosPerguntados).toEqual([await idCriterio(db, BANC, 1)]);
  });

  it("não aceita nome de responsável que não aparece na fala", async () => {
    const ia = new InterpretadorRoteirizado();
    const conversaId = await criarConversa(db, {});
    ia.identificacoes.push({ servico_codigo: BANC, servico_ambiguo: false, apartamento: "403", responsavel: "Carlos Souza", resposta: "" });
    await processarMensagem(db, ia, conversaId, { texto: "bancadas do 403", origem: "texto" });
    const e = (await estadoConversa(db, conversaId))!;
    expect(e.ficha).toBeNull();
    expect(e.conversa.responsavelNome).toBeNull();
    expect(e.mensagens.at(-1)!.conteudo).toMatch(/responsável/);
  });

  it("aplica somente critérios explicitamente confirmados e pergunta os demais", async () => {
    const ia = new InterpretadorRoteirizado();
    const conversaId = await criarConversa(db, {
      servicoId: await idServico(db, BANC),
      apartamentoId: await idApartamento(db, "502"),
      responsavelNome: "Paulo",
    });
    const [c1, c2, c3, c4, c5] = await Promise.all([1, 2, 3, 4, 5].map((o) => idCriterio(db, BANC, o)));
    const fala =
      "Estou fazendo a instalação das bancadas no apartamento 502. As dimensões estão de acordo com o projeto, o nivelamento está correto e os parafusos estão bem fixados.";
    ia.interpretacoes.push(
      interp({
        atualizacoes: [
          { criterio_id: c2, status: "APROVADO", observacao: "Dimensões conforme projeto.", evidencia: "As dimensões estão de acordo com o projeto", medicao: null, confianca: "alta" },
          { criterio_id: c3, status: "APROVADO", observacao: "", evidencia: "o nivelamento está correto e os parafusos estão bem fixados", medicao: null, confianca: "alta" },
          // Proposta indevida (limpeza não foi mencionada): o backend deve rejeitar
          { criterio_id: c5, status: "APROVADO", observacao: "", evidencia: "limpeza realizada", medicao: null, confianca: "alta" },
        ],
        proxima_pergunta: { criterios_ids: [c1, c4], texto: "1. Condições de início atendidas? 2. Aspecto final aprovado?" },
      }),
    );
    await processarMensagem(db, ia, conversaId, { texto: fala, origem: "texto" });
    let e = (await estadoConversa(db, conversaId))!;
    const st = (id: number) => e.ficha!.criterios.find((c) => c.criterioId === id)!.status;
    expect(st(c2)).toBe("APROVADO");
    expect(st(c3)).toBe("APROVADO");
    expect(st(c5)).toBeNull();
    expect(st(c1)).toBeNull();
    const resp = e.mensagens.at(-1)!.conteudo;
    expect(resp).toMatch(/Registrei/);
    expect(resp).toMatch(/Não registrei/);
    expect(resp).toMatch(/Progresso: 2\/5/);

    // "Está tudo certo" só vale para os critérios perguntados (c1, c4 e c5 rejeitado)
    ia.interpretacoes.push(
      interp({
        atualizacoes: [
          { criterio_id: c1, status: "APROVADO", observacao: "", evidencia: "Está tudo certo", medicao: null, confianca: "alta" },
          { criterio_id: c4, status: "APROVADO", observacao: "", evidencia: "Está tudo certo", medicao: null, confianca: "alta" },
        ],
      }),
    );
    await processarMensagem(db, ia, conversaId, { texto: "Está tudo certo.", origem: "texto" });
    e = (await estadoConversa(db, conversaId))!;
    expect(st(c1)).toBe("APROVADO");
    expect(st(c4)).toBe("APROVADO");
    expect(st(c5)).toBeNull();

    // Pedido de encerramento com pendência
    ia.interpretacoes.push(interp({ pedido_encerramento: true }));
    await processarMensagem(db, ia, conversaId, { texto: "Pode encerrar a ficha", origem: "texto" });
    expect((await ultimaResposta(conversaId)).conteudo).toMatch(/Ainda não é possível encerrar/);
    await expect(encerrarFicha(db, e.ficha!.ficha.id, { autor: "Paulo", confirmado: true })).rejects.toThrow();

    // Reprovação explícita
    ia.interpretacoes.push(
      interp({
        atualizacoes: [
          { criterio_id: c5, status: "REPROVADO", observacao: "Resíduos não separados.", evidencia: "a limpeza não foi feita, ficou entulho", medicao: null, confianca: "alta" },
        ],
      }),
    );
    await processarMensagem(db, ia, conversaId, { texto: "A limpeza não foi feita, ficou entulho no local.", origem: "audio" });
    const fim = (await ultimaResposta(conversaId));
    expect(fim.conteudo).toMatch(/Todos os 5 critérios/);
    expect((fim.metadados as { prontaParaRevisao: boolean }).prontaParaRevisao).toBe(true);

    await encerrarFicha(db, e.ficha!.ficha.id, { autor: "Paulo", confirmado: true });
    const f = (await carregarFicha(db, e.ficha!.ficha.id))!;
    expect(f.resultado).toBe("COM_REPROVACAO");

    // Após encerrada, a conversa não altera mais a ficha
    await processarMensagem(db, ia, conversaId, { texto: "na verdade a limpeza está ok", origem: "texto" });
    expect((await ultimaResposta(conversaId)).conteudo).toMatch(/já foi encerrada/);
    expect((await carregarFicha(db, f.ficha.id))!.resultado).toBe("COM_REPROVACAO");
  });

  it("retomar uma ficha em andamento não cria outra", async () => {
    const servicoId = await idServico(db, BANC);
    const apartamentoId = await idApartamento(db, "603");
    const a = await criarConversa(db, { servicoId, apartamentoId, responsavelNome: "Rita" });
    const b = await criarConversa(db, { servicoId, apartamentoId, responsavelNome: "Rita" });
    const ea = (await estadoConversa(db, a))!;
    const eb = (await estadoConversa(db, b))!;
    expect(ea.ficha!.ficha.id).toBe(eb.ficha!.ficha.id);
    expect(eb.mensagens[0].conteudo).toMatch(/Retomando/);
  });
});
