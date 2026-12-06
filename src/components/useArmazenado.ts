"use client";

import { useSyncExternalStore } from "react";

const EVENTO = "fvsbot:armazenamento";

function assinar(cb: () => void) {
  window.addEventListener("storage", cb);
  window.addEventListener(EVENTO, cb);
  return () => {
    window.removeEventListener("storage", cb);
    window.removeEventListener(EVENTO, cb);
  };
}

/** Lê um valor do localStorage/sessionStorage de forma compatível com SSR. */
export function useArmazenado(chave: string, tipo: "local" | "sessao" = "local"): string | null {
  return useSyncExternalStore(
    assinar,
    () => (tipo === "local" ? window.localStorage : window.sessionStorage).getItem(chave),
    () => null,
  );
}

export function gravarArmazenado(chave: string, valor: string | null, tipo: "local" | "sessao" = "local") {
  const st = tipo === "local" ? window.localStorage : window.sessionStorage;
  if (valor === null) st.removeItem(chave);
  else st.setItem(chave, valor);
  window.dispatchEvent(new Event(EVENTO));
}

export const CHAVE_RESPONSAVEL = "fvsbot:responsavel";
