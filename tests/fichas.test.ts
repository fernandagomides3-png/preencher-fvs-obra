import { beforeAll, describe, expect, it } from "vitest";
import { count, eq } from "drizzle-orm";
import * as s from "@/db/schema";
import { seedDatabase } from "@/db/seed";
import type { DB } from "@/db";
import {
  RegraNegocioError,
  carregarFicha,
  classificarManual,
  editarFichaFinalizada,
  encerrarFicha,
  historicoFicha,
  iniciarFicha,
} from "@/server/fichas";
import { criarBancoTeste, idApartamento, idCriterio, idServico } from "./helpers";

let db: DB;
const BANC = "FVS.13 V02";
const REV = "FVS.09E V02";

beforeAll(async () => {
  db = await criarBancoTeste();
});

describe("carga inicial", () => {
  it("cadastra 30 apartamentos, 2 serviços e 16 critérios (idempotente)", async () => {
    await seedDatabase(db); // segunda execução não duplica
    const [{ n: apts }] = await db.select({ n: count() }).from(s.apartamentos);
    const [{ n: servs }] = await db.select({ n: count() }).from(s.servicos);
    const [{ n: crits }] = await db.select({ n: count() }).from(s.criterios);
    const [{ n: pavs }] = await db.select({ n: count() }).from(s.pavimentos);
    expect(apts).toBe(30);
    expect(servs).toBe(2);
    expect(crits).toBe(16);
    expect(pavs).toBe(10);
    const nums = (await db.select({ n: s.apartamentos.numero }).from(s.apartamentos)).map((x) => x.n);
    expect(nums).toContain("101");
    expect(nums).toContain("1003");
    const [tardoz] = await db.select().from(s.criterios).where(eq(s.criterios.nome, "Cobertura do Tardoz (Aderência)"));
    expect(tardoz.tolerancia).toBe("1 mm a cada 2 m.");
    expect(tardoz.toleranciaComparavel).toBe(false);
  });
});

async function classificarTodos(fichaId: string, status: "APROVADO" | "REPROVADO" | "NAO_AVALIADO" = "APROVADO") {
  const f = (await carregarFicha(db, fichaId))!;
  for (const c of f.criterios) await classificarManual(db, fichaId, { criterioId: c.criterioId, status, autor: "Teste" });
}

describe("ciclo de vida da ficha", () => {
  it("não duplica ficha para o mesmo serviço/apartamento (inclusive em paralelo)", async () => {
    const apt = await idApartamento(db, "101");
    const serv = await idServico(db, BANC);
    const [a, b] = await Promise.all([
      iniciarFicha(db, { apartamentoId: apt, servicoId: serv, responsavelNome: "Ana" }),
      iniciarFicha(db, { apartamentoId: apt, servicoId: serv, responsavelNome: "Ana" }),
    ]);
    expect(a.fichaId).toBe(b.fichaId);
    const c = await iniciarFicha(db, { apartamentoId: apt, servicoId: serv, responsavelNome: "Bruno" });
    expect(c.tipo).toBe("em_andamento");
    expect(c.fichaId).toBe(a.fichaId);
    const f = (await carregarFicha(db, a.fichaId))!;
    expect(f.criterios).toHaveLength(5);
    expect(f.criterios.every((x) => x.status === null)).toBe(true);
    expect(f.pavimento.numero).toBe(1);
  });

  it("bloqueia encerramento com critérios sem classificação e exige confirmação", async () => {
    const apt = await idApartamento(db, "102");
    const { fichaId } = await iniciarFicha(db, { apartamentoId: apt, servicoId: await idServico(db, BANC), responsavelNome: "Ana" });
    await classificarManual(db, fichaId, { criterioId: await idCriterio(db, BANC, 1), status: "APROVADO", autor: "Ana" });
    await expect(encerrarFicha(db, fichaId, { autor: "Ana", confirmado: true })).rejects.toThrow(/sem classificação/);
    await classificarTodos(fichaId, "APROVADO");
    await expect(encerrarFicha(db, fichaId, { autor: "Ana", confirmado: false })).rejects.toBeInstanceOf(RegraNegocioError);
    await encerrarFicha(db, fichaId, { autor: "Ana", confirmado: true });
    const f = (await carregarFicha(db, fichaId))!;
    expect(f.situacao).toBe("FINALIZADO");
    expect(f.resultado).toBe("SEM_REPROVACAO");
  });

  it("permite encerrar com itens explicitamente NÃO AVALIADOS e com reprovação", async () => {
    const serv = await idServico(db, REV);
    const { fichaId } = await iniciarFicha(db, { apartamentoId: await idApartamento(db, "201"), servicoId: serv, responsavelNome: "Carla" });
    await classificarTodos(fichaId, "APROVADO");
    await classificarManual(db, fichaId, { criterioId: await idCriterio(db, REV, 9), status: "NAO_AVALIADO", autor: "Carla" });
    await classificarManual(db, fichaId, { criterioId: await idCriterio(db, REV, 8), status: "REPROVADO", observacao: "Ressalto de 2 mm", autor: "Carla" });
    await encerrarFicha(db, fichaId, { autor: "Carla", confirmado: true });
    const f = (await carregarFicha(db, fichaId))!;
    expect(f.resultado).toBe("COM_REPROVACAO_E_NAO_AVALIADOS");
    expect(f.contagem.reprovados).toBe(1);
    expect(f.contagem.naoAvaliados).toBe(1);
  });

  it("edita ficha encerrada na própria ficha, com versão e trilha de auditoria", async () => {
    const apt = await idApartamento(db, "301");
    const serv = await idServico(db, BANC);
    const { fichaId } = await iniciarFicha(db, { apartamentoId: apt, servicoId: serv, responsavelNome: "Davi" });
    await classificarTodos(fichaId, "APROVADO");
    await classificarManual(db, fichaId, { criterioId: await idCriterio(db, BANC, 4), status: "REPROVADO", observacao: "Silicone falho", autor: "Davi" });
    await encerrarFicha(db, fichaId, { autor: "Davi", confirmado: true });
    expect((await carregarFicha(db, fichaId))!.resultado).toBe("COM_REPROVACAO");

    await expect(
      editarFichaFinalizada(db, fichaId, { alteracoes: [], motivo: "", autor: "Eva", versaoEsperada: 1 }),
    ).rejects.toThrow(/motivo/);
    await expect(
      editarFichaFinalizada(db, fichaId, {
        alteracoes: [{ criterioId: await idCriterio(db, BANC, 4), status: "APROVADO", observacao: "Refeito" }],
        motivo: "Reinspeção",
        autor: "Eva",
        versaoEsperada: 7,
      }),
    ).rejects.toThrow(/outra pessoa/);

    const r = await editarFichaFinalizada(db, fichaId, {
      alteracoes: [{ criterioId: await idCriterio(db, BANC, 4), status: "APROVADO", observacao: "Silicone refeito e aprovado na reinspeção" }],
      motivo: "Reinspeção após correção",
      autor: "Eva",
      versaoEsperada: 1,
    });
    expect(r.versao).toBe(2);

    const f = (await carregarFicha(db, fichaId))!;
    expect(f.resultado).toBe("SEM_REPROVACAO");
    expect(f.ficha.status).toBe("FINALIZADA");
    // Continua existindo uma única ficha para o serviço/apartamento
    const todas = await db.select().from(s.fichas).where(eq(s.fichas.apartamentoId, apt));
    expect(todas.filter((x) => x.servicoId === serv)).toHaveLength(1);

    const h = await historicoFicha(db, fichaId);
    const edicao = h.alteracoes.find((x) => x.h.tipo === "EDICAO")!;
    expect(edicao.h.valorAnterior).toMatchObject({ status: "REPROVADO", observacao: "Silicone falho" });
    expect(edicao.h.valorNovo).toMatchObject({ status: "APROVADO" });
    expect(edicao.h.alteradoPor).toBe("Eva");
    expect(edicao.h.motivo).toBe("Reinspeção após correção");
    expect(h.versoes.map((v) => v.versao)).toEqual([2, 1]);
    const v1 = h.versoes.find((v) => v.versao === 1)!.snapshot as { criterios: { ordem: number; status: string }[] };
    expect(v1.criterios.find((c) => c.ordem === 4)!.status).toBe("REPROVADO");
  });

  it("não permite deixar critério sem classificação na edição", async () => {
    const { fichaId } = await iniciarFicha(db, {
      apartamentoId: await idApartamento(db, "302"),
      servicoId: await idServico(db, BANC),
      responsavelNome: "Fábio",
    });
    await classificarTodos(fichaId);
    await encerrarFicha(db, fichaId, { autor: "Fábio", confirmado: true });
    await expect(
      editarFichaFinalizada(db, fichaId, {
        alteracoes: [{ criterioId: await idCriterio(db, BANC, 1), status: null as never, observacao: null }],
        motivo: "teste",
        autor: "Fábio",
        versaoEsperada: 1,
      }),
    ).rejects.toThrow(/classificado/);
  });

  it("rejeita apartamento inexistente", async () => {
    await expect(
      iniciarFicha(db, { apartamentoId: 99999, servicoId: await idServico(db, BANC), responsavelNome: "X Y" }),
    ).rejects.toThrow(/não encontrado/);
  });
});
