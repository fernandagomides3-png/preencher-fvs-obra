import { NextResponse } from "next/server";
import { and, eq, isNotNull, lt } from "drizzle-orm";
import { getDb } from "@/db";
import * as s from "@/db/schema";
import { aplicarLimite, exigirMesmaOrigem, HttpError, tratarErro, validarUuid } from "@/server/http";
import { AUDIO_MAX_BYTES, AUDIO_MIME_PERMITIDOS, mimeBase, transcrever } from "@/server/transcricao";

export const maxDuration = 120;

/** Recebe a gravação, transcreve (pt-BR) e devolve o texto para conferência/correção do usuário. */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    exigirMesmaOrigem(req);
    aplicarLimite(req, "audio");
    const { id } = await params;
    validarUuid(id);
    const len = Number(req.headers.get("content-length") ?? 0);
    if (len > AUDIO_MAX_BYTES + 64 * 1024) throw new HttpError(413, "Áudio muito grande.");

    const db = await getDb();
    const [conversa] = await db.select({ id: s.conversas.id }).from(s.conversas).where(eq(s.conversas.id, id));
    if (!conversa) throw new HttpError(404, "Conversa não encontrada.");

    let form: FormData;
    try {
      form = await req.formData();
    } catch {
      throw new HttpError(400, "Envio de áudio inválido.");
    }
    const arquivo = form.get("audio");
    if (!(arquivo instanceof Blob)) throw new HttpError(400, "Arquivo de áudio ausente.");
    if (arquivo.size === 0) throw new HttpError(400, "Áudio vazio.");
    if (arquivo.size > AUDIO_MAX_BYTES)
      throw new HttpError(413, `Áudio muito grande (máx. ${Math.round(AUDIO_MAX_BYTES / 1024 / 1024)} MB).`);
    const mime = arquivo.type || "audio/webm";
    if (!AUDIO_MIME_PERMITIDOS.includes(mimeBase(mime))) throw new HttpError(415, "Formato de áudio não suportado.");

    const { texto, modelo } = await transcrever(arquivo, mime);

    // LGPD: por padrão o áudio NÃO é armazenado; só a transcrição. Com STORE_AUDIO=true,
    // os bytes ficam guardados por AUDIO_RETENTION_DAYS e depois são apagados.
    const guardar = process.env.STORE_AUDIO === "true";
    const dias = Number(process.env.AUDIO_RETENTION_DAYS) || 30;
    const [audio] = await db
      .insert(s.audios)
      .values({
        conversaId: id,
        mime: mimeBase(mime),
        tamanhoBytes: arquivo.size,
        transcricao: texto,
        modelo,
        dados: guardar ? Buffer.from(await arquivo.arrayBuffer()) : null,
        expiraEm: guardar ? new Date(Date.now() + dias * 86_400_000) : null,
      })
      .returning({ id: s.audios.id });
    await db
      .update(s.audios)
      .set({ dados: null })
      .where(and(isNotNull(s.audios.dados), lt(s.audios.expiraEm, new Date())));

    return NextResponse.json({ audioId: audio.id, texto });
  } catch (err) {
    return tratarErro(err);
  }
}
