import { connection } from "next/server";
import { getDb } from "@/db";

/** Acesso ao banco em páginas: sempre por requisição (dados reais, sem pré-renderização). */
export async function dbDaRequisicao() {
  await connection();
  return getDb();
}

export function dataHora(d: Date | string | null | undefined) {
  if (!d) return "—";
  return new Date(d).toLocaleString("pt-BR", { timeZone: process.env.APP_TIMEZONE || "America/Sao_Paulo", dateStyle: "short", timeStyle: "short" });
}

export type SP = Record<string, string | string[] | undefined>;

export function param(sp: SP, k: string): string {
  const v = sp[k];
  return (Array.isArray(v) ? v[0] : v) ?? "";
}
