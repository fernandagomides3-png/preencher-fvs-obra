import { NextResponse } from "next/server";
import { z } from "zod";
import { getDb } from "@/db";
import { alterarCriterio, criarApartamento, criarCriterio, criarObra, criarServico, criarTorre } from "@/server/admin";
import { aplicarLimite, exigirAdmin, exigirMesmaOrigem, lerJson, tratarErro } from "@/server/http";

const texto = (min: number, maxLen: number) => z.string().trim().min(min).max(maxLen);

const Acao = z.discriminatedUnion("acao", [
  z.object({ acao: z.literal("verificar") }),
  z.object({
    acao: z.literal("criarObra"),
    codigo: texto(2, 40),
    nome: texto(2, 120),
    endereco: z.string().max(300).nullish(),
    servicoIds: z.array(z.number().int().positive()).max(50),
  }),
  z.object({
    acao: z.literal("criarTorre"),
    obraId: z.number().int().positive(),
    nome: texto(1, 60),
    pavimentoInicial: z.number().int().min(-5).max(200),
    pavimentos: z.number().int().min(1).max(100),
    apartamentosPorPavimento: z.number().int().min(1).max(30),
  }),
  z.object({ acao: z.literal("criarApartamento"), pavimentoId: z.number().int().positive(), numero: texto(1, 20) }),
  z.object({
    acao: z.literal("criarServico"),
    codigo: texto(2, 40),
    descricao: texto(3, 200),
    sinonimos: z.string().max(500).optional(),
    obraIds: z.array(z.number().int().positive()).max(50),
  }),
  z.object({
    acao: z.literal("criarCriterio"),
    servicoId: z.number().int().positive(),
    nome: texto(2, 200),
    tipo: texto(2, 80),
    metodologia: texto(5, 4000),
    tolerancia: texto(2, 300),
    toleranciaMaxMm: z.number().positive().max(1000).nullish(),
    toleranciaComparavel: z.boolean().optional(),
    requerMedicao: z.boolean().optional(),
  }),
  z.object({
    acao: z.literal("alterarCriterio"),
    criterioId: z.number().int().positive(),
    ativo: z.boolean().optional(),
    toleranciaComparavel: z.boolean().optional(),
    notaValidacao: z.string().max(2000).nullish(),
  }),
]);

export async function POST(req: Request) {
  try {
    exigirMesmaOrigem(req);
    aplicarLimite(req, "escrita");
    exigirAdmin(req);
    const a = await lerJson(req, Acao);
    const db = await getDb();
    switch (a.acao) {
      case "verificar":
        return NextResponse.json({ ok: true });
      case "criarObra":
        return NextResponse.json(await criarObra(db, a), { status: 201 });
      case "criarTorre":
        return NextResponse.json(await criarTorre(db, a), { status: 201 });
      case "criarApartamento":
        return NextResponse.json(await criarApartamento(db, a), { status: 201 });
      case "criarServico":
        return NextResponse.json(await criarServico(db, a), { status: 201 });
      case "criarCriterio":
        return NextResponse.json(await criarCriterio(db, a), { status: 201 });
      case "alterarCriterio":
        return NextResponse.json(await alterarCriterio(db, a.criterioId, a));
    }
  } catch (err) {
    return tratarErro(err);
  }
}
