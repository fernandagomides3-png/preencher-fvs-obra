"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { lerResposta } from "@/lib/resposta";
import { CHAVE_RESPONSAVEL, gravarArmazenado, useArmazenado } from "./useArmazenado";

type Props = {
  servicos: { id: number; codigo: string; descricao: string }[];
  apartamentos: { id: number; numero: string; pavimento: number }[];
  inicial: { servicoId: string; apartamentoId: string };
};

export function NovaFvs({ servicos, apartamentos, inicial }: Props) {
  const router = useRouter();
  const [servicoId, setServicoId] = useState(inicial.servicoId);
  const [apartamentoId, setApartamentoId] = useState(inicial.apartamentoId);
  const salvo = useArmazenado(CHAVE_RESPONSAVEL);
  const [nomeEditado, setNome] = useState<string | null>(null);
  const nome = nomeEditado ?? salvo ?? "";
  const [enviando, setEnviando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);

  async function iniciar(e: React.FormEvent) {
    e.preventDefault();
    setEnviando(true);
    setErro(null);
    try {
      if (nome.trim()) gravarArmazenado(CHAVE_RESPONSAVEL, nome.trim());
      const res = await fetch("/api/conversas", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          servicoId: servicoId ? Number(servicoId) : null,
          apartamentoId: apartamentoId ? Number(apartamentoId) : null,
          responsavelNome: nome.trim() || null,
        }),
      });
      const data = await lerResposta(res);
      if (!res.ok) throw new Error(data.erro ?? "Falha ao iniciar.");
      router.push(`/conversa/${data.id}`);
    } catch (err) {
      setErro((err as Error).message);
      setEnviando(false);
    }
  }

  const pavimentos = [...new Set(apartamentos.map((a) => a.pavimento))];

  return (
    <form className="cartao" onSubmit={iniciar} style={{ maxWidth: 640 }}>
      {erro && <div className="alerta erro">{erro}</div>}
      <div className="campo">
        <label htmlFor="servico">Serviço (opcional)</label>
        <select id="servico" value={servicoId} onChange={(e) => setServicoId(e.target.value)}>
          <option value="">— A IA pergunta na conversa —</option>
          {servicos.map((s) => (
            <option key={s.id} value={s.id}>
              {s.codigo} — {s.descricao}
            </option>
          ))}
        </select>
      </div>
      <div className="campo">
        <label htmlFor="apartamento">Apartamento (opcional)</label>
        <select id="apartamento" value={apartamentoId} onChange={(e) => setApartamentoId(e.target.value)}>
          <option value="">— A IA pergunta na conversa —</option>
          {pavimentos.map((p) => (
            <optgroup key={p} label={`${p}º pavimento`}>
              {apartamentos
                .filter((a) => a.pavimento === p)
                .map((a) => (
                  <option key={a.id} value={a.id}>
                    Apartamento {a.numero}
                  </option>
                ))}
            </optgroup>
          ))}
        </select>
      </div>
      <div className="campo">
        <label htmlFor="nome">Responsável pelo preenchimento (obrigatório para iniciar a ficha)</label>
        <input id="nome" value={nome} onChange={(e) => setNome(e.target.value)} maxLength={120} placeholder="Seu nome completo" autoComplete="name" />
        <div className="mudo" style={{ marginTop: 4 }}>
          O nome identifica quem registrou a ficha; não é uma autenticação. Fica salvo apenas neste navegador para agilizar os próximos preenchimentos.
        </div>
      </div>
      <button className="btn primario" type="submit" disabled={enviando}>
        {enviando ? "Iniciando…" : "Iniciar conversa"}
      </button>
    </form>
  );
}
