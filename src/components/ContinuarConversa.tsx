"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { lerResposta } from "@/lib/resposta";

/** Abre uma conversa ligada à ficha em andamento (a ficha é retomada, nunca duplicada). */
export function ContinuarConversa({ servicoId, apartamentoId, responsavel }: { servicoId: number; apartamentoId: number; responsavel: string }) {
  const router = useRouter();
  const [ocupado, setOcupado] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  async function ir() {
    setOcupado(true);
    setErro(null);
    const nome = window.localStorage.getItem("fvsbot:responsavel") || responsavel;
    const res = await fetch("/api/conversas", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ servicoId, apartamentoId, responsavelNome: nome }),
    });
    const data = await lerResposta(res);
    if (!res.ok) {
      setErro(data.erro ?? "Falha ao abrir a conversa.");
      setOcupado(false);
      return;
    }
    router.push(`/conversa/${data.id}`);
  }
  return (
    <>
      <button className="btn primario" type="button" onClick={ir} disabled={ocupado}>
        {ocupado ? "Abrindo…" : "Continuar no chat"}
      </button>
      {erro && <span className="alerta erro">{erro}</span>}
    </>
  );
}
