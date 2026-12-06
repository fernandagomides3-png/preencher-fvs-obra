import { NextResponse } from "next/server";
import { z } from "zod";
import { getDb } from "@/db";
import { estadoConversa, processarMensagem } from "@/server/conversas";
import { interpretadorPadrao } from "@/server/ia";
import { aplicarLimite, exigirMesmaOrigem, lerJson, tratarErro, validarUuid } from "@/server/http";
import { serializarEstado } from "@/server/serializar";

// Tempo máximo da função na Vercel (300 s é o teto do plano Hobby com Fluid compute).
export const maxDuration = 300;

const Corpo = z.object({
  texto: z.string().trim().min(1).max(4000),
  origem: z.enum(["texto", "audio"]).default("texto"),
  audioId: z.string().uuid().nullish(),
});

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    exigirMesmaOrigem(req);
    aplicarLimite(req, "ia");
    const { id } = await params;
    validarUuid(id);
    const body = await lerJson(req, Corpo);
    const db = await getDb();
    await processarMensagem(db, interpretadorPadrao(), id, body);
    const e = await estadoConversa(db, id);
    return NextResponse.json(serializarEstado(e!));
  } catch (err) {
    return tratarErro(err);
  }
}
