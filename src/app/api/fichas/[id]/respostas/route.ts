import { NextResponse } from "next/server";
import { z } from "zod";
import { getDb } from "@/db";
import { STATUS } from "@/lib/dominio";
import { carregarFicha, classificarManual } from "@/server/fichas";
import { aplicarLimite, exigirMesmaOrigem, lerJson, tratarErro, validarUuid } from "@/server/http";
import { serializarFicha } from "@/server/serializar";

const Corpo = z.object({
  autor: z.string().trim().min(2).max(120),
  classificacoes: z
    .array(
      z.object({
        criterioId: z.number().int().positive(),
        status: z.enum(STATUS),
        observacao: z.string().max(2000).nullish(),
      }),
    )
    .min(1)
    .max(50),
});

/** Classificação explícita feita pelo usuário na tela de revisão (ficha em andamento). */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    exigirMesmaOrigem(req);
    aplicarLimite(req, "escrita");
    const { id } = await params;
    validarUuid(id);
    const body = await lerJson(req, Corpo);
    const db = await getDb();
    for (const c of body.classificacoes) {
      await classificarManual(db, id, { criterioId: c.criterioId, status: c.status, observacao: c.observacao, autor: body.autor });
    }
    return NextResponse.json(serializarFicha((await carregarFicha(db, id))!));
  } catch (err) {
    return tratarErro(err);
  }
}
