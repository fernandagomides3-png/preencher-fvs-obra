import { timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { z } from "zod";
import { RegraNegocioError } from "./fichas";
import { IaIndisponivelError } from "./ia";
import { TranscricaoError } from "./transcricao";

// ---------------------------------------------------------------------------
// Limite de requisições (janela deslizante em memória, por IP e por rota).
// Em implantação com várias instâncias, substituir por um armazenamento compartilhado (ex.: Redis).
// ---------------------------------------------------------------------------

type Janela = { inicio: number; contagem: number };
const g = globalThis as unknown as { __fvsRate?: Map<string, Janela> };
const janelas: Map<string, Janela> = (g.__fvsRate ??= new Map());

export function limitar(chave: string, limite: number, janelaMs: number): boolean {
  const agora = Date.now();
  const j = janelas.get(chave);
  if (!j || agora - j.inicio > janelaMs) {
    janelas.set(chave, { inicio: agora, contagem: 1 });
    if (janelas.size > 10_000) {
      for (const [k, v] of janelas) if (agora - v.inicio > janelaMs) janelas.delete(k);
    }
    return true;
  }
  j.contagem++;
  return j.contagem <= limite;
}

export function ipDe(req: Request): string {
  const xf = req.headers.get("x-forwarded-for");
  if (xf) return xf.split(",")[0].trim();
  return req.headers.get("x-real-ip") ?? "local";
}

export const LIMITES = {
  ia: { limite: Number(process.env.RATE_LIMIT_AI_PER_MIN) || 20, janela: 60_000 },
  audio: { limite: Number(process.env.RATE_LIMIT_AUDIO_PER_MIN) || 10, janela: 60_000 },
  escrita: { limite: Number(process.env.RATE_LIMIT_WRITE_PER_MIN) || 60, janela: 60_000 },
  leitura: { limite: Number(process.env.RATE_LIMIT_READ_PER_MIN) || 120, janela: 60_000 },
};

export class HttpError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}

export function aplicarLimite(req: Request, tipo: keyof typeof LIMITES) {
  const { limite, janela } = LIMITES[tipo];
  if (!limitar(`${tipo}:${ipDe(req)}`, limite, janela))
    throw new HttpError(429, "Muitas requisições. Aguarde um instante e tente novamente.");
}

/** Bloqueia requisições de escrita vindas de outras origens (proteção contra CSRF/abuso). */
export function exigirMesmaOrigem(req: Request) {
  const origin = req.headers.get("origin");
  if (!origin) {
    if (req.headers.get("sec-fetch-site") === "cross-site") throw new HttpError(403, "Origem não permitida.");
    return;
  }
  const host = req.headers.get("x-forwarded-host") ?? req.headers.get("host");
  const permitidas = (process.env.ALLOWED_ORIGINS ?? "").split(",").map((s) => s.trim()).filter(Boolean);
  try {
    const o = new URL(origin);
    if (o.host === host || permitidas.includes(origin)) return;
  } catch {
    /* origem malformada */
  }
  throw new HttpError(403, "Origem não permitida.");
}

function compararSegredo(recebido: string | null, esperado: string): boolean {
  if (!recebido) return false;
  const a = Buffer.from(recebido);
  const b = Buffer.from(esperado);
  return a.length === b.length && timingSafeEqual(a, b);
}

/** Funções administrativas exigem ADMIN_TOKEN. Sem ele configurado, ficam desativadas. */
export function exigirAdmin(req: Request) {
  const token = process.env.ADMIN_TOKEN;
  if (!token) throw new HttpError(403, "Funções administrativas desativadas: configure ADMIN_TOKEN no servidor.");
  if (!compararSegredo(req.headers.get("x-admin-token"), token)) throw new HttpError(401, "Código de administrador inválido.");
}

/** Edição de fichas encerradas: exige EDIT_ACCESS_CODE quando configurado (ou o código de administrador). */
export function exigirCodigoEdicao(req: Request) {
  const code = process.env.EDIT_ACCESS_CODE;
  const admin = process.env.ADMIN_TOKEN;
  if (!code && !admin) return;
  const recebido = req.headers.get("x-edit-code");
  if ((code && compararSegredo(recebido, code)) || (admin && compararSegredo(recebido, admin))) return;
  throw new HttpError(401, "Código de edição inválido.");
}

export function edicaoProtegida(): boolean {
  return Boolean(process.env.EDIT_ACCESS_CODE || process.env.ADMIN_TOKEN);
}

export async function lerJson<T extends z.ZodType>(req: Request, schema: T, maxBytes = 64 * 1024): Promise<z.infer<T>> {
  const len = Number(req.headers.get("content-length") ?? 0);
  if (len > maxBytes) throw new HttpError(413, "Requisição muito grande.");
  let body: unknown;
  try {
    const raw = await req.text();
    if (raw.length > maxBytes) throw new HttpError(413, "Requisição muito grande.");
    body = JSON.parse(raw);
  } catch (e) {
    if (e instanceof HttpError) throw e;
    throw new HttpError(400, "JSON inválido.");
  }
  const r = schema.safeParse(body);
  if (!r.success) throw new HttpError(400, "Dados inválidos: " + r.error.issues.map((i) => `${i.path.join(".")} ${i.message}`).join("; "));
  return r.data;
}

export const uuidSchema = z.string().uuid();

export function validarUuid(id: string) {
  if (!uuidSchema.safeParse(id).success) throw new HttpError(404, "Não encontrado.");
}

export function tratarErro(err: unknown) {
  if (err instanceof HttpError) return NextResponse.json({ erro: err.message }, { status: err.status });
  if (err instanceof RegraNegocioError) return NextResponse.json({ erro: err.message }, { status: err.status });
  if (err instanceof IaIndisponivelError) return NextResponse.json({ erro: err.message }, { status: 503 });
  if (err instanceof TranscricaoError) return NextResponse.json({ erro: err.message }, { status: 502 });
  console.error("[fvsbot] erro inesperado", err);
  return NextResponse.json({ erro: "Erro interno. Tente novamente." }, { status: 500 });
}
