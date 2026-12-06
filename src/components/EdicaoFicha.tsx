"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { lerResposta } from "@/lib/resposta";
import { CHAVE_RESPONSAVEL, useArmazenado } from "./useArmazenado";
import { STATUS, STATUS_LABEL, type StatusCriterio } from "@/lib/dominio";
import type { FichaDTO } from "@/server/serializar";

type Linha = { status: StatusCriterio; observacao: string };

/** Edição de ficha encerrada: altera a ficha original, exige motivo e registra a trilha de auditoria. */
export function EdicaoFicha({ ficha, protegida }: { ficha: FichaDTO; protegida: boolean }) {
  const router = useRouter();
  const original = () =>
    Object.fromEntries(ficha.criterios.map((c) => [c.criterioId, { status: c.status as StatusCriterio, observacao: c.observacao ?? "" }])) as Record<
      number,
      Linha
    >;
  const [aberta, setAberta] = useState(false);
  const [linhas, setLinhas] = useState<Record<number, Linha>>(original);
  const salvo = useArmazenado(CHAVE_RESPONSAVEL);
  const [autorEditado, setAutor] = useState<string | null>(null);
  const autor = autorEditado ?? salvo ?? "";
  const [motivo, setMotivo] = useState("");
  const [codigo, setCodigo] = useState("");
  const [ocupado, setOcupado] = useState(false);
  const [msg, setMsg] = useState<{ tipo: "erro" | "ok"; texto: string } | null>(null);

  const alteradas = ficha.criterios.filter((c) => {
    const l = linhas[c.criterioId];
    return l.status !== c.status || (l.observacao.trim() || null) !== (c.observacao ?? null);
  });

  async function salvar() {
    setOcupado(true);
    setMsg(null);
    const res = await fetch(`/api/fichas/${ficha.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json", ...(protegida ? { "x-edit-code": codigo } : {}) },
      body: JSON.stringify({
        versaoEsperada: ficha.versao,
        autor,
        motivo,
        alteracoes: alteradas.map((c) => ({
          criterioId: c.criterioId,
          status: linhas[c.criterioId].status,
          observacao: linhas[c.criterioId].observacao.trim() || null,
        })),
      }),
    });
    const data = await lerResposta(res);
    setOcupado(false);
    if (!res.ok) return setMsg({ tipo: "erro", texto: data.erro ?? "Falha ao salvar." });
    setMsg({ tipo: "ok", texto: `Alterações salvas (versão ${data.versao}).` });
    setMotivo("");
    setAberta(false);
    router.refresh();
  }

  if (!aberta)
    return (
      <div className="cartao">
        <h2>Editar ficha encerrada</h2>
        {msg && <div className={`alerta ${msg.tipo}`}>{msg.texto}</div>}
        <p className="suave">
          Reinspeções e correções são registradas nesta mesma ficha. Cada alteração guarda o conteúdo anterior, o novo, o responsável, a data e o
          motivo, e gera uma nova versão consultável.
        </p>
        <button
          className="btn"
          type="button"
          onClick={() => {
            setLinhas(original());
            setAberta(true);
          }}
        >
          Editar ficha
        </button>
      </div>
    );

  return (
    <div className="cartao">
      <h2>Editar ficha encerrada (versão atual {ficha.versao})</h2>
      {msg && <div className={`alerta ${msg.tipo}`}>{msg.texto}</div>}
      <div className="tabela-wrap">
        <table>
          <thead>
            <tr>
              <th>Critério</th>
              <th>Resultado</th>
              <th>Observação</th>
            </tr>
          </thead>
          <tbody>
            {ficha.criterios.map((c) => (
              <tr key={c.criterioId} style={alteradas.includes(c) ? { background: "var(--amarelo-bg)" } : undefined}>
                <td>
                  {c.ordem}. {c.nome}
                </td>
                <td style={{ minWidth: 170 }}>
                  <select
                    aria-label={`Resultado de ${c.nome}`}
                    value={linhas[c.criterioId].status}
                    onChange={(e) => setLinhas({ ...linhas, [c.criterioId]: { ...linhas[c.criterioId], status: e.target.value as StatusCriterio } })}
                  >
                    {STATUS.map((s) => (
                      <option key={s} value={s}>
                        {STATUS_LABEL[s]}
                      </option>
                    ))}
                  </select>
                </td>
                <td style={{ minWidth: 220 }}>
                  <input
                    aria-label={`Observação de ${c.nome}`}
                    value={linhas[c.criterioId].observacao}
                    maxLength={2000}
                    onChange={(e) => setLinhas({ ...linhas, [c.criterioId]: { ...linhas[c.criterioId], observacao: e.target.value } })}
                  />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="grade grade-2" style={{ marginTop: 12 }}>
        <div className="campo">
          <label htmlFor="ed-autor">Responsável pela alteração *</label>
          <input id="ed-autor" value={autor} onChange={(e) => setAutor(e.target.value)} maxLength={120} />
        </div>
        {protegida && (
          <div className="campo">
            <label htmlFor="ed-cod">Código de edição *</label>
            <input id="ed-cod" type="password" value={codigo} onChange={(e) => setCodigo(e.target.value)} autoComplete="off" />
          </div>
        )}
      </div>
      <div className="campo">
        <label htmlFor="ed-motivo">Motivo da alteração *</label>
        <textarea id="ed-motivo" rows={2} value={motivo} onChange={(e) => setMotivo(e.target.value)} maxLength={1000} placeholder="Ex.: reinspeção após correção do silicone" />
      </div>
      <div className="acoes-linha">
        <button
          className="btn primario"
          type="button"
          onClick={salvar}
          disabled={ocupado || alteradas.length === 0 || autor.trim().length < 2 || motivo.trim().length < 3 || (protegida && !codigo)}
        >
          Salvar {alteradas.length > 0 ? `${alteradas.length} alteração(ões)` : ""}
        </button>
        <button className="btn" type="button" onClick={() => setAberta(false)} disabled={ocupado}>
          Cancelar
        </button>
      </div>
    </div>
  );
}
