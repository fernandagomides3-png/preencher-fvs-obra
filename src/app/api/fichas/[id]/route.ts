import { NextResponse } from "next/server";
import { z } from "zod";
import { getDb } from "@/db";
import { STATUS } from "@/lib/dominio";
import { carregarFicha, editarFichaFinalizada } from "@/server/fichas";
import { aplicarLimite, exigirCodigoEdicao, exigirMesmaOrigem, lerJson, tratarErro, validarUuid } from "@/server/http";
import { serializarFicha } from "@/server/serializar";

export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    aplicarLimite(req, "leitura");
    const { id } = await params;
    validarUuid(id);
    const f = await carregarFicha(await getDb(), id);
    if (!f) return NextResponse.json({ erro: "Ficha não encontrada." }, { status: 404 });
    return NextResponse.json(serializarFicha(f));
  } catch (err) {
    return tratarErro(err);
  }
}

const Edicao = z.object({
  versaoEsperada: z.number().int().positive(),
  autor: z.string().trim().min(2).max(120),
  motivo: z.string().trim().min(3).max(1000),
  alteracoes: z
    .array(
      z.object({
        criterioId: z.number().int().positive(),
        status: z.enum(STATUS),
        observacao: z.string().max(2000).nullable(),
      }),
    )
    .min(1)
    .max(50),
});

/** Edição de ficha encerrada (reinspeção/correção) no registro original, com trilha de auditoria. */
export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    exigirMesmaOrigem(req);
    aplicarLimite(req, "escrita");
    exigirCodigoEdicao(req);
    const { id } = await params;
    validarUuid(id);
    const body = await lerJson(req, Edicao);
    const db = await getDb();
    const r = await editarFichaFinalizada(db, id, body);
    return NextResponse.json(r);
  } catch (err) {
    return tratarErro(err);
  }
}
