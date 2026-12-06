import Link from "next/link";
import { BarraSituacao } from "@/components/Graficos";
import { SeloSituacao } from "@/components/Selos";
import { opcoesFiltro } from "@/server/painel";
import { dbDaRequisicao, param, type SP } from "@/server/pagina";
import { NIVEIS, NIVEL_LABEL, gerarRelatorio, type Nivel } from "@/server/relatorios";

export default async function RelatoriosPage(props: PageProps<"/relatorios">) {
  const sp = (await props.searchParams) as SP;
  const db = await dbDaRequisicao();
  const op = await opcoesFiltro(db);
  const nivelParam = param(sp, "nivel") as Nivel;
  const nivel: Nivel = NIVEIS.includes(nivelParam) ? nivelParam : "obra";
  const opcoesNivel: Record<Nivel, { id: number; nome: string }[]> = {
    obra: op.obras.map((o) => ({ id: o.id, nome: o.nome })),
    torre: op.torres.map((t) => ({ id: t.id, nome: t.nome })),
    pavimento: op.pavimentos.map((p) => ({ id: p.id, nome: p.nome })),
    apartamento: op.apartamentos.map((a) => ({ id: a.id, nome: `Apartamento ${a.numero}` })),
    servico: op.servicos.map((s) => ({ id: s.id, nome: `${s.codigo} — ${s.descricao}` })),
  };
  const idParam = Number(param(sp, "id"));
  const id = opcoesNivel[nivel].some((o) => o.id === idParam) ? idParam : opcoesNivel[nivel][0]?.id;
  const r = id ? await gerarRelatorio(db, nivel, id) : null;

  return (
    <>
      <div className="cabecalho-pagina">
        <div>
          <h1>Relatórios consolidados</h1>
          <p>Por apartamento, pavimento, serviço, torre ou obra completa.</p>
        </div>
      </div>
      <div className="cartao" style={{ marginBottom: 14 }}>
        <div className="acoes-linha" style={{ marginBottom: 10 }}>
          {NIVEIS.map((n) => (
            <Link key={n} className={`btn pequeno${n === nivel ? " primario" : ""}`} href={`/relatorios?nivel=${n}`}>
              {NIVEL_LABEL[n]}
            </Link>
          ))}
        </div>
        <form method="get" className="filtros">
          <input type="hidden" name="nivel" value={nivel} />
          <div style={{ gridColumn: "span 2" }}>
            <label htmlFor="rid">{NIVEL_LABEL[nivel]}</label>
            <select id="rid" name="id" defaultValue={id}>
              {opcoesNivel[nivel].map((o) => (
                <option key={o.id} value={o.id}>
                  {o.nome}
                </option>
              ))}
            </select>
          </div>
          <div className="acoes">
            <button className="btn primario" type="submit">
              Gerar
            </button>
            {r && (
              <a className="btn" href={`/api/relatorios/pdf?nivel=${nivel}&id=${id}`} target="_blank" rel="noreferrer">
                Exportar PDF
              </a>
            )}
          </div>
        </form>
      </div>

      {!r ? (
        <div className="cartao mudo">Nada para exibir.</div>
      ) : (
        <>
          <h2>{r.titulo}</h2>
          <div className="kpis">
            <div className="kpi marca"><div className="rot">Total de fichas</div><div className="val">{r.indicadores.totalFichas}</div></div>
            <div className="kpi marca"><div className="rot">Serviços previstos</div><div className="val">{r.indicadores.servicosPrevistos}</div></div>
            <div className="kpi cinza"><div className="rot">○ Não iniciados</div><div className="val">{r.indicadores.naoIniciados}</div></div>
            <div className="kpi amarelo"><div className="rot">◐ Em andamento</div><div className="val">{r.indicadores.emAndamento}</div></div>
            <div className="kpi marca"><div className="rot">Finalizados</div><div className="val">{r.indicadores.finalizados}</div></div>
            <div className="kpi vermelho"><div className="rot">✕ Finalizados com reprovação</div><div className="val">{r.indicadores.finalizadosComReprovacao}</div></div>
          </div>
          <div className="grade grade-2" style={{ marginBottom: 14 }}>
            <BarraSituacao titulo="Distribuição por situação" descricao="Unidade: serviços previstos." itens={r.distribuicao} unidade="serviços" />
            <div className="cartao">
              <h3>Critérios com maior frequência de reprovação</h3>
              <div className="mudo" style={{ marginBottom: 8 }}>Unidade: critérios reprovados em fichas finalizadas.</div>
              {r.ranking.length === 0 ? (
                <p className="mudo">Nenhum critério reprovado.</p>
              ) : (
                <table>
                  <tbody>
                    {r.ranking.map((c) => (
                      <tr key={c.id}>
                        <td>{c.servicoCodigo}</td>
                        <td>
                          {c.ordem}. {c.nome}
                        </td>
                        <td className="num">
                          <strong>{c.reprovados}</strong>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          </div>

          <div className="cartao">
            <h3>Situação por {r.quebraRotulo.toLowerCase()}</h3>
            <div className="tabela-wrap">
              <table>
                <thead>
                  <tr>
                    <th>{r.quebraRotulo}</th>
                    <th className="num">Previstos</th>
                    <th className="num">Não iniciados</th>
                    <th className="num">Em andamento</th>
                    <th className="num">Finalizados</th>
                    <th className="num">Com reprovação</th>
                  </tr>
                </thead>
                <tbody>
                  {r.quebra.map((q) => (
                    <tr key={q.rotulo}>
                      <td>{q.rotulo}</td>
                      <td className="num">{q.total}</td>
                      <td className="num">{q.naoIniciados}</td>
                      <td className="num">{q.emAndamento}</td>
                      <td className="num">{q.finalizados}</td>
                      <td className="num">{q.comReprovacao}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <div className="cartao">
            <h3>Distribuição dos resultados por critério</h3>
            <div className="mudo" style={{ marginBottom: 8 }}>Unidade: critérios, considerando apenas fichas finalizadas.</div>
            {r.porCriterio.length === 0 ? (
              <p className="mudo">Nenhuma ficha finalizada no escopo.</p>
            ) : (
              <div className="tabela-wrap">
                <table>
                  <thead>
                    <tr>
                      <th>Serviço</th>
                      <th>Critério</th>
                      <th className="num">Aprovados</th>
                      <th className="num">Reprovados</th>
                      <th className="num">Não avaliados</th>
                      <th className="num">Não aplicáveis</th>
                    </tr>
                  </thead>
                  <tbody>
                    {r.porCriterio.map((c) => (
                      <tr key={c.id}>
                        <td>{c.servicoCodigo}</td>
                        <td>
                          {c.ordem}. {c.nome}
                        </td>
                        <td className="num">{c.aprovados}</td>
                        <td className="num">{c.reprovados}</td>
                        <td className="num">{c.naoAvaliados}</td>
                        <td className="num">{c.naoAplicaveis}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          <div className="cartao">
            <h3>Detalhamento</h3>
            <div className="tabela-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Ap.</th>
                    <th>Serviço</th>
                    <th>Ficha</th>
                    <th>Situação / resultado</th>
                    <th>Responsável</th>
                  </tr>
                </thead>
                <tbody>
                  {r.unidades.map((u) => (
                    <tr key={`${u.apartamento.id}-${u.servico.id}`}>
                      <td>{u.apartamento.numero}</td>
                      <td>{u.servico.descricao}</td>
                      <td>{u.ficha ? <Link href={`/fichas/${u.ficha.id}`}>{u.ficha.codigo}</Link> : "—"}</td>
                      <td>
                        <SeloSituacao situacao={u.situacao} resultado={u.resultado} />
                      </td>
                      <td>{u.ficha?.responsavel ?? "—"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}
    </>
  );
}
