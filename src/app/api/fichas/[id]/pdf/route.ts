import { getDb } from "@/db";
import { carregarFicha } from "@/server/fichas";
import { aplicarLimite, tratarErro, validarUuid } from "@/server/http";
import { pdfFicha } from "@/server/pdf";

export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    aplicarLimite(req, "leitura");
    const { id } = await params;
    validarUuid(id);
    const f = await carregarFicha(await getDb(), id);
    if (!f) return Response.json({ erro: "Ficha não encontrada." }, { status: 404 });
    const buf = await pdfFicha(f);
    const nome = `${f.codigo}_${f.servico.codigo.replace(/[^A-Za-z0-9]+/g, "-")}_ap${f.apartamento.numero}.pdf`;
    return new Response(new Uint8Array(buf), {
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `inline; filename="${nome}"`,
        "Cache-Control": "no-store",
      },
    });
  } catch (err) {
    return tratarErro(err);
  }
}
