import Link from "next/link";
import { SeloSituacao } from "@/components/Selos";
import { agrupar, carregarUnidades } from "@/server/painel";
import { dbDaRequisicao } from "@/server/pagina";

export default async function ApartamentosPage() {
  const db = await dbDaRequisicao();
  const { unidades } = await carregarUnidades(db);
  const obras = agrupar(unidades, (u) => u.obra.id, (u) => u.obra.nome);

  return (
    <>
      <div className="cabecalho-pagina">
        <div>
          <h1>Apartamentos</h1>
          <p>Estrutura cadastrada e situação de cada serviço por apartamento. Clique em um serviço para abrir ou iniciar a ficha.</p>
        </div>
      </div>
      {obras.length === 0 && <div className="cartao mudo">Nenhum apartamento cadastrado.</div>}
      {obras.map((obra) =>
        agrupar(obra.unidades, (u) => u.torre.id, (u) => u.torre.nome).map((torre) => {
          const pavs = agrupar(torre.unidades, (u) => u.pavimento.numero, (u) => u.pavimento.nome).sort((a, b) => b.chave - a.chave);
          return (
            <div className="cartao" key={`${obra.chave}-${torre.chave}`}>
              <h2>
                {obra.rotulo} · {torre.rotulo}
              </h2>
              <p className="mudo">
                {new Set(torre.unidades.map((u) => u.apartamento.id)).size} apartamentos · {pavs.length} pavimentos ·{" "}
                {torre.unidades.length} serviços previstos
              </p>
              {pavs.map((p) => {
                const apts = agrupar(p.unidades, (u) => u.apartamento.id, (u) => u.apartamento.numero);
                return (
                  <div className="mapa-ap" key={p.chave} style={{ marginBottom: 6 }}>
                    <div className="celula-ap" style={{ background: "#f8fafc", display: "flex", alignItems: "center" }}>
                      <strong>{p.rotulo}</strong>
                    </div>
                    {apts.map((a) => (
                      <div className="celula-ap" key={a.chave}>
                        <div className="num">Ap. {a.rotulo}</div>
                        {a.unidades.map((u) => (
                          <div className="linha-serv" key={u.servico.id}>
                            <span title={u.servico.descricao} className="mudo">
                              {u.servico.codigo.split(" ")[0]}
                            </span>
                            <Link
                              href={u.ficha ? `/fichas/${u.ficha.id}` : `/nova?servico=${u.servico.id}&apartamento=${u.apartamento.id}`}
                              title={`${u.servico.codigo} — ${u.servico.descricao}`}
                            >
                              <SeloSituacao situacao={u.situacao} resultado={u.resultado} />
                            </Link>
                          </div>
                        ))}
                      </div>
                    ))}
                  </div>
                );
              })}
            </div>
          );
        }),
      )}
    </>
  );
}
