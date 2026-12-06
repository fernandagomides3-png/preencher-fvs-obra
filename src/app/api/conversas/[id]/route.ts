import { NextResponse } from "next/server";
import { getDb } from "@/db";
import { estadoConversa } from "@/server/conversas";
import { aplicarLimite, tratarErro, validarUuid } from "@/server/http";
import { serializarEstado } from "@/server/serializar";

export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    aplicarLimite(req, "leitura");
    const { id } = await params;
    validarUuid(id);
    const db = await getDb();
    const e = await estadoConversa(db, id);
    if (!e) return NextResponse.json({ erro: "Conversa não encontrada." }, { status: 404 });
    return NextResponse.json(serializarEstado(e));
  } catch (err) {
    return tratarErro(err);
  }
}
