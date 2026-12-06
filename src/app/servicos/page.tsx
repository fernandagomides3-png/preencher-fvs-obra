import { asc, eq } from "drizzle-orm";
import * as s from "@/db/schema";
import { dbDaRequisicao } from "@/server/pagina";

export default async function ServicosPage() {
  const db = await dbDaRequisicao();
  const servicos = await db.select().from(s.servicos).orderBy(asc(s.servicos.codigo));
  const criterios = await db.select().from(s.criterios).orderBy(asc(s.criterios.servicoId), asc(s.criterios.ordem));
  const obrasPorServico = await db
    .select({ servicoId: s.obraServicos.servicoId, obra: s.obras.nome })
    .from(s.obraServicos)
    .innerJoin(s.obras, eq(s.obraServicos.obraId, s.obras.id));

  return (
    <>
      <div className="cabecalho-pagina">
        <div>
          <h1>Serviços e critérios</h1>
          <p>Critérios, metodologias e tolerâncias conforme os documentos de referência. São estes os dados consultados pela IA.</p>
        </div>
      </div>
      {servicos.map((sv) => {
        const cs = criterios.filter((c) => c.servicoId === sv.id);
        return (
          <div className="cartao" key={sv.id}>
            <h2>
              {sv.codigo} — {sv.descricao} {!sv.ativo && <span className="badge cinza">inativo</span>}
            </h2>
            <p className="mudo">
              {cs.filter((c) => c.ativo).length} critérios ativos · Obras: {obrasPorServico.filter((o) => o.servicoId === sv.id).map((o) => o.obra).join(", ") || "—"}
            </p>
            <div className="tabela-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Nº</th>
                    <th>Critério</th>
                    <th>Tipo</th>
                    <th>Metodologia</th>
                    <th>Tolerância</th>
                    <th>Situação</th>
                  </tr>
                </thead>
                <tbody>
                  {cs.map((c) => (
                    <tr key={c.id} style={c.ativo ? undefined : { opacity: 0.55 }}>
                      <td>{c.ordem}</td>
                      <td>
                        <strong>{c.nome}</strong>
                      </td>
                      <td>{c.tipo}</td>
                      <td className="metodologia" style={{ minWidth: 280 }}>
                        {c.metodologia}
                        {c.notaValidacao && (
                          <div className="alerta aviso" style={{ marginTop: 6, marginBottom: 0 }}>
                            {c.notaValidacao}
                          </div>
                        )}
                      </td>
                      <td>
                        {c.tolerancia}
                        {c.requerMedicao && <div className="mudo">depende de medição</div>}
                        {c.toleranciaComparavel && <div className="mudo">comparação automática: até {Number(c.toleranciaMaxMm)} mm</div>}
                      </td>
                      <td>{c.ativo ? "Ativo" : "Inativo"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        );
      })}
    </>
  );
}
