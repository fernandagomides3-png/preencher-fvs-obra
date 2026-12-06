import { NextResponse } from "next/server";
import { z } from "zod";
import { getDb } from "@/db";
import { carregarFicha, encerrarFicha } from "@/server/fichas";
import { aplicarLimite, exigirMesmaOrigem, lerJson, tratarErro, validarUuid } from "@/server/http";
import { serializarFicha } from "@/server/serializar";

const Corpo = z.object({
  confirmado: z.literal(true),
  autor: z.string().trim().min(2).max(120),
});

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    exigirMesmaOrigem(req);
    aplicarLimite(req, "escrita");
    const { id } = await params;
    validarUuid(id);
    const body = await lerJson(req, Corpo);
    const db = await getDb();
    await encerrarFicha(db, id, body);
    return NextResponse.json(serializarFicha((await carregarFicha(db, id))!));
  } catch (err) {
    return tratarErro(err);
  }
}
