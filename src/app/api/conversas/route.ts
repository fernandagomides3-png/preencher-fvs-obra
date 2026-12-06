import { NextResponse } from "next/server";
import { z } from "zod";
import { getDb } from "@/db";
import { criarConversa } from "@/server/conversas";
import { aplicarLimite, exigirMesmaOrigem, lerJson, tratarErro } from "@/server/http";

const Corpo = z.object({
  servicoId: z.number().int().positive().nullish(),
  apartamentoId: z.number().int().positive().nullish(),
  responsavelNome: z.string().trim().max(120).nullish(),
});

export async function POST(req: Request) {
  try {
    exigirMesmaOrigem(req);
    aplicarLimite(req, "escrita");
    const body = await lerJson(req, Corpo);
    const db = await getDb();
    const id = await criarConversa(db, body);
    return NextResponse.json({ id }, { status: 201 });
  } catch (err) {
    return tratarErro(err);
  }
}
