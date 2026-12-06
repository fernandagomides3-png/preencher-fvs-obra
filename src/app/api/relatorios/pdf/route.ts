import { getDb } from "@/db";
import { aplicarLimite, HttpError, tratarErro } from "@/server/http";
import { pdfRelatorio } from "@/server/pdf";
import { gerarRelatorio, NIVEIS, type Nivel } from "@/server/relatorios";

export async function GET(req: Request) {
  try {
    aplicarLimite(req, "leitura");
    const url = new URL(req.url);
    const nivel = url.searchParams.get("nivel") as Nivel;
    const id = Number(url.searchParams.get("id"));
    if (!NIVEIS.includes(nivel) || !Number.isInteger(id) || id <= 0) throw new HttpError(400, "Parâmetros inválidos.");
    const r = await gerarRelatorio(await getDb(), nivel, id);
    const buf = await pdfRelatorio(r);
    return new Response(new Uint8Array(buf), {
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `inline; filename="relatorio_${nivel}_${id}.pdf"`,
        "Cache-Control": "no-store",
      },
    });
  } catch (err) {
    return tratarErro(err);
  }
}
