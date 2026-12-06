import Link from "next/link";
import { BarraSituacao, BarrasH, Medidor } from "@/components/Graficos";
import { FiltrosPainel } from "@/components/FiltrosPainel";
import { SeloSituacao } from "@/components/Selos";
import { temReprovacao } from "@/lib/dominio";
import { agrupar, carregarUnidades, distribuicaoPorTom, filtrosDe, indicadores, opcoesFiltro } from "@/server/painel";
import { dbDaRequisicao, param, type SP } from "@/server/pagina";

export default async function Dashboard(props: PageProps<"/painel">) {
  const sp = (await props.searchParams) as SP;
  const db = await dbDaRequisicao();
  const filtros = filtrosDe(sp);
  const [{ unidades, respostas, servicos }, opcoes] = await Promise.all([carregarUnidades(db, filtros), opcoesFiltro(db)]);
  const i = indicadores(unidades, respostas);
  const dist = distribuicaoPorTom(unidades);
  const valores = Object.fromEntries(
    ["obra", "torre", "pavimento", "apartamento", "servico", "situacao", "resultado", "responsavel"].map((k) => [k, param(sp, k)]),
  );

  const porServico = servicos
    .filter((s) => unidades.some((u) => u.servico.id === s.id))
    .map((s) => {
      const us = unidades.filter((u) => u.servico.id === s.id);
      return {
        rotulo: s.descricao.length > 28 ? `${s.descricao.slice(0, 26)}…` : s.descricao,
        nomeCompleto: s.descricao,
        reprov: us.filter((u) => u.resultado && temReprovacao(u.resultado)).length,
        fin: us.filter((u) => u.situacao === "FINALIZADO").length,
        naoAvaliadosCrit: us.reduce((a, u) => a + (u.contagem?.naoAvaliados ?? 0), 0),
      };
    });
  const porPavimento = agrupar(unidades, (u) => u.pavimento.numero, (u) => u.pavimento.nome)
    .sort((a, b) => a.chave - b.chave)
    .map((g) => ({
      rotulo: g.rotulo,
      valor: g.unidades.filter((u) => u.resultado && temReprovacao(u.resultado)).length,
      detalhe: `${g.unidades.filter((u) => u.situacao === "FINALIZADO").length} finalizados`,
    }));
  const critAvaliados = i.criterios.aprovados + i.criterios.reprovados;

  // Tabela apartamento × serviço
  const linhas = agrupar(unidades, (u) => u.apartamento.id, (u) => u.apartamento.numero);
  const servicosTabela = servicos.filter((s) => unidades.some((u) => u.servico.id === s.id));

  return (
    <>
      <div className="cabecalho-pagina">
        <div>
          <h1>Dashboard</h1>
          <p>Acompanhamento da execução e do resultado das inspeções (dados em tempo real do banco de dados).</p>
        </div>
        <Link className="btn primario" href="/">
          + Nova FVS
        </Link>
      </div>

      <FiltrosPainel opcoes={opcoes} valores={valores} acao="/painel" />

      <div className="kpis">
        <div className="kpi marca">
          <div className="rot">Apartamentos cadastrados</div>
          <div className="val">{i.apartamentos}</div>
        </div>
        <div className="kpi marca">
          <div className="rot">Serviços previstos</div>
          <div className="val">{i.servicosPrevistos}</div>
          <div className="sub">apartamentos × serviços</div>
        </div>
        <div className="kpi cinza">
          <div className="rot">○ Não iniciados</div>
          <div className="val">{i.naoIniciados}</div>
        </div>
        <div className="kpi amarelo">
          <div className="rot">◐ Em andamento</div>
          <div className="val">{i.emAndamento}</div>
        </div>
        <div className="kpi marca">
          <div className="rot">Finalizados</div>
          <div className="val">{i.finalizados}</div>
        </div>
        <div className="kpi vermelho">
          <div className="rot">✕ Finalizados com reprovação</div>
          <div className="val">{i.finalizadosComReprovacao}</div>
        </div>
        <div className="kpi verde">
          <div className="rot">✓ Finalizados sem reprovação</div>
          <div className="val">{i.finalizadosSemReprovacao}</div>
        </div>
        <div className="kpi laranja">
          <div className="rot">! Fichas com critérios não avaliados</div>
          <div className="val">{i.fichasComNaoAvaliados}</div>
        </div>
      </div>

      <div className="grade grade-2" style={{ marginBottom: 14 }}>
        <BarraSituacao
          titulo="Distribuição dos serviços por situação"
          descricao="Unidade: serviços previstos. A reprovação prevalece sobre itens não avaliados."
          itens={dist}
          unidade="serviços"
        />
        <Medidor
          titulo="Percentual de serviços finalizados"
          descricao="Serviços com ficha encerrada sobre o total de serviços previstos no filtro."
          valor={i.finalizados}
          total={i.servicosPrevistos}
          detalhe={`${i.finalizados} de ${i.servicosPrevistos} serviços`}
        />
      </div>
      <div className="grade grade-3" style={{ marginBottom: 14 }}>
        <BarrasH
          titulo="Reprovações por serviço"
          descricao="Unidade: fichas finalizadas com ao menos um critério reprovado."
          itens={porServico.map((p) => ({ rotulo: p.rotulo, valor: p.reprov, detalhe: `${p.nomeCompleto}; ${p.fin} finalizadas` }))}
          cor="vermelho"
          unidade="fichas"
        />
        <BarrasH
          titulo="Reprovações por pavimento"
          descricao="Unidade: fichas finalizadas com reprovação."
          itens={porPavimento}
          cor="vermelho"
          unidade="fichas"
        />
        <BarrasH
          titulo="Critérios não avaliados"
          descricao="Unidade: critérios marcados como NÃO AVALIADO, por serviço."
          itens={porServico.map((p) => ({ rotulo: p.rotulo, valor: p.naoAvaliadosCrit, detalhe: p.nomeCompleto }))}
          cor="laranja"
          unidade="critérios"
        />
      </div>
      <div className="grade grade-2" style={{ marginBottom: 14 }}>
        <Medidor
          titulo="Desempenho geral — fichas"
          descricao="Fichas finalizadas sem reprovação e sem itens não avaliados, sobre o total de fichas finalizadas."
          valor={i.finalizadosSemReprovacao}
          total={i.finalizados}
          detalhe={`${i.finalizadosSemReprovacao} de ${i.finalizados} fichas finalizadas`}
        />
        <Medidor
          titulo="Desempenho geral — critérios"
          descricao="Critérios aprovados sobre critérios efetivamente avaliados (aprovados + reprovados), em todas as fichas do filtro."
          valor={i.criterios.aprovados}
          total={critAvaliados}
          detalhe={`${i.criterios.aprovados} aprovados, ${i.criterios.reprovados} reprovados`}
        />
      </div>

      <div className="cartao">
        <h2>Acompanhamento por apartamento</h2>
        {linhas.length === 0 ? (
          <p className="mudo">Nenhum apartamento no filtro atual.</p>
        ) : (
          <div className="tabela-wrap">
            <table>
              <thead>
                <tr>
                  <th>Apartamento</th>
                  <th>Pavimento</th>
                  {servicosTabela.map((s) => (
                    <th key={s.id}>{s.descricao}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {linhas.map((l) => (
                  <tr key={l.chave}>
                    <td>
                      <strong>{l.rotulo}</strong>
                    </td>
                    <td>{l.unidades[0].pavimento.nome}</td>
                    {servicosTabela.map((s) => {
                      const u = l.unidades.find((x) => x.servico.id === s.id);
                      if (!u) return <td key={s.id} className="mudo">—</td>;
                      return (
                        <td key={s.id}>
                          {u.ficha ? (
                            <Link href={`/fichas/${u.ficha.id}`} title={`${u.ficha.codigo} — ${u.ficha.responsavel}`}>
                              <SeloSituacao situacao={u.situacao} resultado={u.resultado} />
                            </Link>
                          ) : (
                            <Link href={`/?servico=${s.id}&apartamento=${u.apartamento.id}`} title="Iniciar FVS">
                              <SeloSituacao situacao={u.situacao} resultado={u.resultado} />
                            </Link>
                          )}
                        </td>
                      );
                    })}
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
