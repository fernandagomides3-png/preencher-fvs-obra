import { beforeAll, describe, expect, it } from "vitest";
import type { DB } from "@/db";
import * as s from "@/db/schema";
import { carregarFicha, classificarManual, editarFichaFinalizada, encerrarFicha, iniciarFicha } from "@/server/fichas";
import { carregarUnidades, distribuicaoPorTom, indicadores } from "@/server/painel";
import { gerarRelatorio } from "@/server/relatorios";
import { pdfFicha, pdfRelatorio } from "@/server/pdf";
import { criarBancoTeste, idApartamento, idCriterio, idServico } from "./helpers";

let db: DB;
const BANC = "FVS.13 V02";
const REV = "FVS.09E V02";
let fichaReprovada: string;

beforeAll(async () => {
  db = await criarBancoTeste();
  const banc = await idServico(db, BANC);
  const rev = await idServico(db, REV);
  // 101 bancadas: finalizada sem reprovação
  const a = await iniciarFicha(db, { apartamentoId: await idApartamento(db, "101"), servicoId: banc, responsavelNome: "Ana" });
  for (const o of [1, 2, 3, 4, 5]) await classificarManual(db, a.fichaId, { criterioId: await idCriterio(db, BANC, o), status: "APROVADO", autor: "Ana" });
  await encerrarFicha(db, a.fichaId, { autor: "Ana", confirmado: true });
  // 101 revestimento: em andamento
  await iniciarFicha(db, { apartamentoId: await idApartamento(db, "101"), servicoId: rev, responsavelNome: "Ana" });
  // 202 bancadas: finalizada com reprovação (critério 4)
  const b = await iniciarFicha(db, { apartamentoId: await idApartamento(db, "202"), servicoId: banc, responsavelNome: "Bruno" });
  for (const o of [1, 2, 3, 5]) await classificarManual(db, b.fichaId, { criterioId: await idCriterio(db, BANC, o), status: "APROVADO", autor: "Bruno" });
  await classificarManual(db, b.fichaId, { criterioId: await idCriterio(db, BANC, 4), status: "REPROVADO", autor: "Bruno" });
  await encerrarFicha(db, b.fichaId, { autor: "Bruno", confirmado: true });
  fichaReprovada = b.fichaId;
  // 303 bancadas: finalizada com não avaliado
  const c = await iniciarFicha(db, { apartamentoId: await idApartamento(db, "303"), servicoId: banc, responsavelNome: "Carla" });
  for (const o of [1, 2, 3, 4]) await classificarManual(db, c.fichaId, { criterioId: await idCriterio(db, BANC, o), status: "APROVADO", autor: "Carla" });
  await classificarManual(db, c.fichaId, { criterioId: await idCriterio(db, BANC, 5), status: "NAO_AVALIADO", autor: "Carla" });
  await encerrarFicha(db, c.fichaId, { autor: "Carla", confirmado: true });
});

describe("dashboard com dados reais", () => {
  it("calcula indicadores sobre o universo de 60 serviços previstos", async () => {
    const { unidades, respostas } = await carregarUnidades(db);
    const i = indicadores(unidades, respostas);
    expect(i.apartamentos).toBe(30);
    expect(i.servicosPrevistos).toBe(60);
    expect(i.totalFichas).toBe(4);
    expect(i.naoIniciados).toBe(56);
    expect(i.emAndamento).toBe(1);
    expect(i.finalizados).toBe(3);
    expect(i.finalizadosComReprovacao).toBe(1);
    expect(i.finalizadosSemReprovacao).toBe(1);
    expect(i.fichasComNaoAvaliados).toBe(1);
    const dist = distribuicaoPorTom(unidades);
    expect(dist.reduce((a, d) => a + d.valor, 0)).toBe(60);
    expect(dist.find((d) => d.tom === "vermelho")!.valor).toBe(1);
    expect(dist.find((d) => d.tom === "laranja")!.valor).toBe(1);
  });

  it("aplica filtros de serviço, situação, resultado e responsável", async () => {
    const banc = await idServico(db, BANC);
    expect((await carregarUnidades(db, { servicoId: banc })).unidades).toHaveLength(30);
    expect((await carregarUnidades(db, { situacao: "EM_ANDAMENTO" })).unidades).toHaveLength(1);
    expect((await carregarUnidades(db, { resultado: "COM_REPROVACAO" })).unidades[0].apartamento.numero).toBe("202");
    expect((await carregarUnidades(db, { responsavel: "carla" })).unidades).toHaveLength(1);
  });

  it("reflete edição de ficha encerrada", async () => {
    await editarFichaFinalizada(db, fichaReprovada, {
      alteracoes: [{ criterioId: await idCriterio(db, BANC, 4), status: "APROVADO", observacao: "Corrigido" }],
      motivo: "Reinspeção",
      autor: "Bruno",
      versaoEsperada: 1,
    });
    const { unidades, respostas } = await carregarUnidades(db);
    const i = indicadores(unidades, respostas);
    expect(i.finalizadosComReprovacao).toBe(0);
    expect(i.finalizadosSemReprovacao).toBe(2);
    // desfaz para os próximos testes
    await editarFichaFinalizada(db, fichaReprovada, {
      alteracoes: [{ criterioId: await idCriterio(db, BANC, 4), status: "REPROVADO", observacao: "Silicone falho" }],
      motivo: "Correção do registro",
      autor: "Bruno",
      versaoEsperada: 2,
    });
  });
});

describe("relatórios consolidados", () => {
  it("relatório por pavimento e por obra", async () => {
    const [pav2] = (await db.select().from(s.pavimentos)).filter((p) => p.numero === 2);
    const r = await gerarRelatorio(db, "pavimento", pav2.id);
    expect(r.indicadores.servicosPrevistos).toBe(6);
    expect(r.indicadores.finalizadosComReprovacao).toBe(1);
    expect(r.ranking[0].nome).toBe("Aspecto final da bancada");
    expect(r.ranking[0].reprovados).toBe(1);

    const [obra] = await db.select().from(s.obras);
    const ro = await gerarRelatorio(db, "obra", obra.id);
    expect(ro.indicadores.totalFichas).toBe(4);
    expect(ro.quebra).toHaveLength(10);
    const asp = ro.porCriterio.find((c) => c.nome === "Aspecto final da bancada")!;
    expect(asp.aprovados + asp.reprovados + asp.naoAvaliados + asp.naoAplicaveis).toBe(3); // 3 fichas finalizadas de bancada
  });

  it("gera PDFs válidos (ficha e relatório)", async () => {
    const f = (await carregarFicha(db, fichaReprovada))!;
    const buf = await pdfFicha(f);
    expect(buf.subarray(0, 5).toString()).toBe("%PDF-");
    expect(buf.length).toBeGreaterThan(2000);
    const [obra] = await db.select().from(s.obras);
    const rb = await pdfRelatorio(await gerarRelatorio(db, "obra", obra.id));
    expect(rb.subarray(0, 5).toString()).toBe("%PDF-");
  });
});
