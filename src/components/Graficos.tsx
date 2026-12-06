import type { Tom } from "@/lib/dominio";
import { ICONE_TOM } from "./Selos";

function pct(v: number, total: number) {
  return total > 0 ? (v / total) * 100 : 0;
}
function fmtPct(v: number, total: number) {
  return total > 0 ? `${((v / total) * 100).toFixed(1).replace(".", ",")}%` : "—";
}

/** Barra segmentada (partes de um todo) com legenda, rótulos e tabela de dados. */
export function BarraSituacao({
  titulo,
  descricao,
  itens,
  unidade,
}: {
  titulo: string;
  descricao: string;
  itens: { tom: Tom; rotulo: string; valor: number }[];
  unidade: string;
}) {
  const total = itens.reduce((a, i) => a + i.valor, 0);
  return (
    <div className="cartao grafico">
      <h3>{titulo}</h3>
      <div className="desc">{descricao}</div>
      {total === 0 ? (
        <p className="mudo">Sem dados no filtro atual.</p>
      ) : (
        <div className="barra-empilhada" role="img" aria-label={`${titulo}: ${itens.map((i) => `${i.rotulo} ${i.valor}`).join(", ")}`}>
          {itens
            .filter((i) => i.valor > 0)
            .map((i) => (
              <div
                key={i.tom}
                className={`seg bg-${i.tom}`}
                style={{ width: `${pct(i.valor, total)}%` }}
                title={`${i.rotulo}: ${i.valor} ${unidade} (${fmtPct(i.valor, total)})`}
              />
            ))}
        </div>
      )}
      <div className="legenda">
        {itens.map((i) => (
          <span key={i.tom} className="item" title={`${i.rotulo}: ${i.valor} (${fmtPct(i.valor, total)})`}>
            <span className={`amostra bg-${i.tom}`} />
            <span aria-hidden="true">{ICONE_TOM[i.tom]}</span>
            {i.rotulo}: <strong>{i.valor}</strong> <span className="mudo">({fmtPct(i.valor, total)})</span>
          </span>
        ))}
      </div>
    </div>
  );
}

/** Barras horizontais de uma única série (magnitude), com valor rotulado e tabela opcional. */
export function BarrasH({
  titulo,
  descricao,
  itens,
  cor = "marca",
  unidade,
}: {
  titulo: string;
  descricao: string;
  itens: { rotulo: string; valor: number; detalhe?: string }[];
  cor?: Tom | "marca";
  unidade: string;
}) {
  const max = Math.max(1, ...itens.map((i) => i.valor));
  const algum = itens.some((i) => i.valor > 0);
  return (
    <div className="cartao grafico">
      <h3>{titulo}</h3>
      <div className="desc">{descricao}</div>
      {itens.length === 0 || !algum ? (
        <p className="mudo">Nenhum registro no filtro atual.</p>
      ) : (
        <div className="barras-h">
          {itens.map((i) => (
            <div className="linha" key={i.rotulo} title={`${i.rotulo}: ${i.valor} ${unidade}${i.detalhe ? ` — ${i.detalhe}` : ""}`}>
              <span>{i.rotulo}</span>
              <div className="trilho">
                {i.valor > 0 && <div className={`preench bg-${cor}`} style={{ width: `${pct(i.valor, max)}%` }} />}
              </div>
              <span className="valor">{i.valor}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export function Medidor({
  titulo,
  descricao,
  valor,
  total,
  detalhe,
}: {
  titulo: string;
  descricao: string;
  valor: number;
  total: number;
  detalhe: string;
}) {
  return (
    <div className="cartao grafico">
      <h3>{titulo}</h3>
      <div className="desc">{descricao}</div>
      <div className="medidor">
        <span className="grande">{fmtPct(valor, total)}</span>
        <span className="suave">{detalhe}</span>
      </div>
      <div className="progresso" role="img" aria-label={`${titulo}: ${fmtPct(valor, total)}`} title={`${valor} de ${total}`}>
        <div style={{ width: `${pct(valor, total)}%` }} />
      </div>
    </div>
  );
}
