import Link from "next/link";
import { SeloSituacao } from "@/components/Selos";
import { RESULTADO_LABEL } from "@/lib/dominio";
import { carregarUnidades, filtrarHistorico, filtrosDe, opcoesFiltro } from "@/server/painel";
import { dataHora, dbDaRequisicao, param, type SP } from "@/server/pagina";

export default async function HistoricoPage(props: PageProps<"/fichas">) {
  const sp = (await props.searchParams) as SP;
  const db = await dbDaRequisicao();
  const filtros = filtrosDe(sp);
  const [{ unidades }, op] = await Promise.all([carregarUnidades(db, filtros), opcoesFiltro(db)]);
  const lista = filtrarHistorico(unidades, { busca: param(sp, "q"), de: param(sp, "de"), ate: param(sp, "ate") });
  const v = (k: string) => param(sp, k);

  return (
    <>
      <div className="cabecalho-pagina">
        <div>
          <h1>Histórico de fichas</h1>
          <p>{lista.length} ficha(s) encontradas.</p>
        </div>
      </div>
      <form className="cartao filtros" method="get" style={{ marginBottom: 16 }}>
        <div style={{ gridColumn: "span 2" }}>
          <label htmlFor="q">Pesquisar (código da ficha, código FVS, serviço, apartamento, responsável)</label>
          <input id="q" name="q" defaultValue={v("q")} placeholder="Ex.: 302, FVS.13, FVS-000012, Joana" />
        </div>
        <div>
          <label htmlFor="apartamento">Apartamento</label>
          <select id="apartamento" name="apartamento" defaultValue={v("apartamento")}>
            <option value="">Todos</option>
            {op.apartamentos.map((a) => (
              <option key={a.id} value={a.id}>
                {a.numero}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label htmlFor="servico">Serviço</label>
          <select id="servico" name="servico" defaultValue={v("servico")}>
            <option value="">Todos</option>
            {op.servicos.map((s) => (
              <option key={s.id} value={s.id}>
                {s.codigo} — {s.descricao}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label htmlFor="responsavel">Responsável</label>
          <input id="responsavel" name="responsavel" defaultValue={v("responsavel")} list="lista-r" />
          <datalist id="lista-r">
            {op.responsaveis.map((r) => (
              <option key={r.id} value={r.nome} />
            ))}
          </datalist>
        </div>
        <div>
          <label htmlFor="situacao">Situação</label>
          <select id="situacao" name="situacao" defaultValue={v("situacao")}>
            <option value="">Todas</option>
            <option value="EM_ANDAMENTO">Em andamento</option>
            <option value="FINALIZADO">Finalizado</option>
          </select>
        </div>
        <div>
          <label htmlFor="resultado">Resultado</label>
          <select id="resultado" name="resultado" defaultValue={v("resultado")}>
            <option value="">Todos</option>
            {Object.entries(RESULTADO_LABEL).map(([k, l]) => (
              <option key={k} value={k}>
                {l}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label htmlFor="de">De (data)</label>
          <input id="de" name="de" type="date" defaultValue={v("de")} />
        </div>
        <div>
          <label htmlFor="ate">Até (data)</label>
          <input id="ate" name="ate" type="date" defaultValue={v("ate")} />
        </div>
        <div className="acoes">
          <button className="btn primario" type="submit">
            Buscar
          </button>
          <Link className="btn" href="/fichas">
            Limpar
          </Link>
        </div>
      </form>

      <div className="cartao">
        {lista.length === 0 ? (
          <p className="mudo">
            Nenhuma ficha encontrada. <Link href="/nova">Iniciar uma nova FVS</Link>.
          </p>
        ) : (
          <div className="tabela-wrap">
            <table>
              <thead>
                <tr>
                  <th>Ficha</th>
                  <th>Apartamento</th>
                  <th>Serviço</th>
                  <th>Responsável</th>
                  <th>Situação / resultado</th>
                  <th className="num">Reprov.</th>
                  <th className="num">Não aval.</th>
                  <th>Atualizada</th>
                  <th>Ações</th>
                </tr>
              </thead>
              <tbody>
                {lista.map((u) => (
                  <tr key={u.ficha!.id}>
                    <td>
                      <Link href={`/fichas/${u.ficha!.id}`}>
                        <strong>{u.ficha!.codigo}</strong>
                      </Link>
                      {u.ficha!.versao > 1 && <div className="mudo">versão {u.ficha!.versao}</div>}
                    </td>
                    <td>
                      {u.apartamento.numero}
                      <div className="mudo">{u.pavimento.nome}</div>
                    </td>
                    <td>
                      {u.servico.descricao}
                      <div className="mudo">{u.servico.codigo}</div>
                    </td>
                    <td>{u.ficha!.responsavel}</td>
                    <td>
                      <SeloSituacao situacao={u.situacao} resultado={u.resultado} />
                    </td>
                    <td className="num">{u.contagem?.reprovados ?? 0}</td>
                    <td className="num">{u.contagem?.naoAvaliados ?? 0}</td>
                    <td>{dataHora(u.ficha!.atualizadaEm)}</td>
                    <td>
                      <div className="acoes-linha">
                        <Link className="btn pequeno" href={`/fichas/${u.ficha!.id}`}>
                          {u.situacao === "FINALIZADO" ? "Ver / editar" : "Revisar"}
                        </Link>
                        <a className="btn pequeno" href={`/api/fichas/${u.ficha!.id}/pdf`} target="_blank" rel="noreferrer">
                          PDF
                        </a>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </>
  );
}
