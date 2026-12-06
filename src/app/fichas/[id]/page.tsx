import Link from "next/link";
import { notFound } from "next/navigation";
import { EdicaoFicha } from "@/components/EdicaoFicha";
import { RevisaoFicha } from "@/components/RevisaoFicha";
import { ContinuarConversa } from "@/components/ContinuarConversa";
import { SeloSituacao, SeloStatus } from "@/components/Selos";
import { STATUS_LABEL, isStatus } from "@/lib/dominio";
import { carregarFicha, historicoFicha, type SnapshotFicha } from "@/server/fichas";
import { edicaoProtegida } from "@/server/http";
import { dataHora, dbDaRequisicao } from "@/server/pagina";
import { serializarFicha } from "@/server/serializar";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function valor(v: unknown): string {
  if (!v || typeof v !== "object") return "—";
  const o = v as Record<string, unknown>;
  const partes: string[] = [];
  if ("status" in o) partes.push(isStatus(o.status) ? STATUS_LABEL[o.status] : o.status ? String(o.status) : "Pendente");
  if (o.resultado) partes.push(String(o.resultado));
  if (o.medicao) partes.push(`medição ${o.medicao}`);
  if (o.observacao) partes.push(`obs.: ${o.observacao}`);
  if (o.responsavel) partes.push(`responsável: ${o.responsavel}`);
  return partes.join(" · ") || "—";
}

const TIPO_LABEL: Record<string, string> = {
  CRIACAO: "Ficha criada",
  RESPOSTA: "Critério registrado",
  ENCERRAMENTO: "Ficha encerrada",
  EDICAO: "Edição após encerramento",
};

export default async function FichaPage(props: PageProps<"/fichas/[id]">) {
  const { id } = await props.params;
  if (!UUID.test(id)) notFound();
  const db = await dbDaRequisicao();
  const f = await carregarFicha(db, id);
  if (!f) notFound();
  const hist = await historicoFicha(db, id);
  const dto = JSON.parse(JSON.stringify(serializarFicha(f)));
  const finalizada = f.ficha.status === "FINALIZADA";

  return (
    <>
      <div className="cabecalho-pagina">
        <div>
          <h1>
            {f.codigo} · {f.servico.descricao}
          </h1>
          <p>
            {f.servico.codigo} · Apartamento {f.apartamento.numero} · {f.pavimento.nome}
          </p>
        </div>
        <div className="acoes-linha">
          <SeloSituacao situacao={f.situacao} resultado={f.resultado} />
          <a className="btn" href={`/api/fichas/${f.ficha.id}/pdf`} target="_blank" rel="noreferrer">
            {finalizada ? "Gerar PDF" : "PDF preliminar"}
          </a>
          {!finalizada && (
            <ContinuarConversa servicoId={f.servico.id} apartamentoId={f.apartamento.id} responsavel={f.responsavel.nome} />
          )}
        </div>
      </div>

      <div className="cartao">
        <div className="ident-grid">
          <div><div className="r">Obra</div><div className="v">{f.obra.nome}</div></div>
          <div><div className="r">Torre</div><div className="v">{f.torre.nome}</div></div>
          <div><div className="r">Pavimento</div><div className="v">{f.pavimento.nome}</div></div>
          <div><div className="r">Apartamento</div><div className="v">{f.apartamento.numero}</div></div>
          <div><div className="r">Serviço</div><div className="v">{f.servico.descricao}</div></div>
          <div><div className="r">Código da FVS</div><div className="v">{f.servico.codigo}</div></div>
          <div><div className="r">Responsável</div><div className="v">{f.responsavel.nome}</div></div>
          <div><div className="r">Iniciada em</div><div className="v">{dataHora(f.ficha.iniciadaEm)}</div></div>
          <div><div className="r">Encerrada em</div><div className="v">{dataHora(f.ficha.finalizadaEm)}</div></div>
          <div><div className="r">Versão</div><div className="v">{f.ficha.versao}</div></div>
          <div>
            <div className="r">Resumo</div>
            <div className="v">
              {f.contagem.aprovados} aprov. · {f.contagem.reprovados} reprov. · {f.contagem.naoAvaliados} não aval. · {f.contagem.naoAplicaveis} N/A
              {f.contagem.pendentes > 0 && ` · ${f.contagem.pendentes} pendentes`}
            </div>
          </div>
          <div><div className="r">Identificador</div><div className="v" style={{ fontSize: "0.75rem", wordBreak: "break-all" }}>{f.ficha.id}</div></div>
        </div>
      </div>

      <div className="cartao">
        <h2>Critérios</h2>
        <div className="tabela-wrap">
          <table>
            <thead>
              <tr>
                <th>Nº</th>
                <th>Critério</th>
                <th>Metodologia</th>
                <th>Tolerância</th>
                <th>Resultado</th>
                <th>Observações / evidência</th>
              </tr>
            </thead>
            <tbody>
              {f.criterios.map((c) => (
                <tr key={c.criterioId}>
                  <td>{c.ordem}</td>
                  <td>
                    <strong>{c.nome}</strong>
                    <div className="mudo">{c.tipo}</div>
                  </td>
                  <td className="metodologia" style={{ minWidth: 240 }}>
                    {c.metodologia}
                    {c.notaValidacao && <div className="mudo" style={{ marginTop: 4 }}>Nota: {c.notaValidacao}</div>}
                  </td>
                  <td>{c.tolerancia}</td>
                  <td>
                    <SeloStatus status={c.status} />
                    {c.origem && <div className="mudo">{c.origem === "IA" ? "via conversa" : "manual"}</div>}
                  </td>
                  <td style={{ minWidth: 180 }}>
                    {c.medicao && <div>Medição: {c.medicao}</div>}
                    {c.observacao && <div>{c.observacao}</div>}
                    {c.evidencia && <div className="mudo">“{c.evidencia}”</div>}
                    {c.atualizadoPor && c.status && (
                      <div className="mudo">
                        {c.atualizadoPor} · {dataHora(c.atualizadoEm)}
                      </div>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {finalizada ? (
        <EdicaoFicha ficha={dto} protegida={edicaoProtegida()} />
      ) : (
        <RevisaoFicha ficha={dto} />
      )}

      <div className="grade grade-2" style={{ marginTop: 14 }}>
        <div className="cartao">
          <h2>Histórico de alterações</h2>
          {hist.alteracoes.length === 0 && <p className="mudo">Sem registros.</p>}
          {hist.alteracoes.map(({ h, criterioNome, criterioOrdem }) => (
            <div key={h.id} className={`linha-hist ${h.tipo}`}>
              <div>
                <strong>{TIPO_LABEL[h.tipo] ?? h.tipo}</strong>
                {criterioNome && ` — ${criterioOrdem}. ${criterioNome}`} <span className="mudo">(versão {h.versao})</span>
              </div>
              {h.tipo !== "CRIACAO" && (
                <div>
                  <span className="mudo">De:</span> {valor(h.valorAnterior)} <span className="mudo">→ Para:</span> {valor(h.valorNovo)}
                </div>
              )}
              <div className="mudo">
                {h.alteradoPor} · {dataHora(h.alteradoEm)}
                {h.motivo && ` · Motivo: ${h.motivo}`}
              </div>
            </div>
          ))}
        </div>
        <div className="cartao">
          <h2>Versões da ficha</h2>
          {hist.versoes.length === 0 && <p className="mudo">A primeira versão é registrada no encerramento.</p>}
          {hist.versoes.map((v) => {
            const snap = v.snapshot as SnapshotFicha;
            return (
              <details key={v.id} style={{ marginBottom: 8 }}>
                <summary>
                  <strong>Versão {v.versao}</strong> — {v.motivo ?? ""} · {v.criadoPor} · {dataHora(v.criadoEm)}
                </summary>
                <table style={{ marginTop: 6 }}>
                  <tbody>
                    {snap.criterios.map((c) => (
                      <tr key={c.criterioId}>
                        <td>{c.ordem}</td>
                        <td>{c.nome}</td>
                        <td>
                          <SeloStatus status={isStatus(c.status) ? c.status : null} />
                        </td>
                        <td className="mudo">{[c.medicao, c.observacao].filter(Boolean).join(" · ")}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </details>
            );
          })}
        </div>
      </div>
      <p style={{ marginTop: 14 }}>
        <Link href="/fichas">← Voltar ao histórico</Link>
      </p>
    </>
  );
}
