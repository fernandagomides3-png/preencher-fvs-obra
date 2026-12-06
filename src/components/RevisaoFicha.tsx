"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { lerResposta } from "@/lib/resposta";
import { CHAVE_RESPONSAVEL, useArmazenado } from "./useArmazenado";
import { STATUS, STATUS_LABEL, type StatusCriterio } from "@/lib/dominio";
import type { FichaDTO } from "@/server/serializar";
import { SeloStatus } from "./Selos";

/**
 * Tela de revisão antes do encerramento. Critérios pendentes podem ser classificados
 * explicitamente aqui (inclusive como NÃO AVALIADO). O encerramento exige confirmação.
 */
export function RevisaoFicha({ ficha }: { ficha: FichaDTO }) {
  const router = useRouter();
  const salvo = useArmazenado(CHAVE_RESPONSAVEL);
  const [autorEditado, setAutor] = useState<string | null>(null);
  const autor = autorEditado ?? salvo ?? ficha.responsavel;
  const [escolhas, setEscolhas] = useState<Record<number, StatusCriterio | "">>({});
  const [confirmado, setConfirmado] = useState(false);
  const [ocupado, setOcupado] = useState(false);
  const [msg, setMsg] = useState<{ tipo: "erro" | "ok"; texto: string } | null>(null);

  const pendentes = ficha.criterios.filter((c) => !c.status);

  async function salvarClassificacoes() {
    const classificacoes = Object.entries(escolhas)
      .filter(([, v]) => v)
      .map(([k, v]) => ({ criterioId: Number(k), status: v as StatusCriterio }));
    if (classificacoes.length === 0) return;
    setOcupado(true);
    setMsg(null);
    const res = await fetch(`/api/fichas/${ficha.id}/respostas`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ autor, classificacoes }),
    });
    const data = await lerResposta(res);
    setOcupado(false);
    if (!res.ok) return setMsg({ tipo: "erro", texto: data.erro ?? "Falha ao salvar." });
    setEscolhas({});
    router.refresh();
  }

  function marcarPendentesNaoAvaliado() {
    const novo: Record<number, StatusCriterio> = {};
    for (const c of pendentes) novo[c.criterioId] = "NAO_AVALIADO";
    setEscolhas(novo);
  }

  async function encerrar() {
    setOcupado(true);
    setMsg(null);
    const res = await fetch(`/api/fichas/${ficha.id}/encerrar`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ confirmado: true, autor }),
    });
    const data = await lerResposta(res);
    setOcupado(false);
    if (!res.ok) return setMsg({ tipo: "erro", texto: data.erro ?? "Falha ao encerrar." });
    setMsg({ tipo: "ok", texto: "Ficha encerrada." });
    router.refresh();
  }

  return (
    <div className="cartao">
      <h2>Revisão e encerramento</h2>
      {msg && <div className={`alerta ${msg.tipo}`}>{msg.texto}</div>}
      <div className="campo" style={{ maxWidth: 360 }}>
        <label htmlFor="autor-rev">Responsável pela revisão</label>
        <input id="autor-rev" value={autor} onChange={(e) => setAutor(e.target.value)} maxLength={120} />
      </div>

      {pendentes.length > 0 ? (
        <>
          <div className="alerta aviso">
            {pendentes.length} critério(s) sem classificação. A ficha só pode ser encerrada quando todos estiverem classificados. Se algum
            critério não foi conferido, classifique-o explicitamente como <strong>NÃO AVALIADO</strong>.
          </div>
          <div className="tabela-wrap">
            <table>
              <tbody>
                {pendentes.map((c) => (
                  <tr key={c.criterioId}>
                    <td>
                      {c.ordem}. {c.nome}
                    </td>
                    <td>
                      <SeloStatus status={null} />
                    </td>
                    <td style={{ minWidth: 200 }}>
                      <select
                        aria-label={`Classificação de ${c.nome}`}
                        value={escolhas[c.criterioId] ?? ""}
                        onChange={(e) => setEscolhas({ ...escolhas, [c.criterioId]: e.target.value as StatusCriterio })}
                      >
                        <option value="">— manter pendente —</option>
                        {STATUS.map((s) => (
                          <option key={s} value={s}>
                            {STATUS_LABEL[s]}
                          </option>
                        ))}
                      </select>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="acoes-linha" style={{ marginTop: 10 }}>
            <button className="btn" type="button" onClick={marcarPendentesNaoAvaliado} disabled={ocupado}>
              Preencher pendentes com “Não avaliado”
            </button>
            <button
              className="btn primario"
              type="button"
              onClick={salvarClassificacoes}
              disabled={ocupado || autor.trim().length < 2 || !Object.values(escolhas).some(Boolean)}
            >
              Salvar classificações
            </button>
          </div>
          <p className="mudo" style={{ marginTop: 8 }}>
            Você também pode responder pelo chat. Nada é salvo até clicar em “Salvar classificações”.
          </p>
        </>
      ) : (
        <>
          <div className="alerta ok">Todos os {ficha.criterios.length} critérios estão classificados. Revise a tabela acima antes de encerrar.</div>
          <label style={{ display: "flex", gap: 8, alignItems: "flex-start", fontSize: "0.9rem", color: "var(--texto)" }}>
            <input type="checkbox" checked={confirmado} onChange={(e) => setConfirmado(e.target.checked)} style={{ width: 18, minHeight: 18, marginTop: 2 }} />
            Confirmo que revisei os critérios, metodologias, resultados e observações desta ficha e que as classificações refletem a inspeção
            realizada.
          </label>
          <div style={{ marginTop: 10 }}>
            <button className="btn sucesso" type="button" onClick={encerrar} disabled={!confirmado || ocupado || autor.trim().length < 2}>
              Encerrar ficha
            </button>
          </div>
        </>
      )}
    </div>
  );
}
