import Link from "next/link";
import { RESULTADO_LABEL, SITUACAO_LABEL } from "@/lib/dominio";
import type { opcoesFiltro } from "@/server/painel";

type Opcoes = Awaited<ReturnType<typeof opcoesFiltro>>;

/** Filtros via GET: funcionam sem JavaScript e mantêm a URL compartilhável. */
export function FiltrosPainel({ opcoes, valores, acao }: { opcoes: Opcoes; valores: Record<string, string>; acao: string }) {
  return (
    <form className="cartao filtros" method="get" action={acao} style={{ marginBottom: 16 }}>
      {opcoes.obras.length > 1 && (
        <div>
          <label htmlFor="f-obra">Obra</label>
          <select id="f-obra" name="obra" defaultValue={valores.obra}>
            <option value="">Todas</option>
            {opcoes.obras.map((o) => (
              <option key={o.id} value={o.id}>
                {o.nome}
              </option>
            ))}
          </select>
        </div>
      )}
      <div>
        <label htmlFor="f-torre">Torre</label>
        <select id="f-torre" name="torre" defaultValue={valores.torre}>
          <option value="">Todas</option>
          {opcoes.torres.map((t) => (
            <option key={t.id} value={t.id}>
              {t.nome}
            </option>
          ))}
        </select>
      </div>
      <div>
        <label htmlFor="f-pav">Pavimento</label>
        <select id="f-pav" name="pavimento" defaultValue={valores.pavimento}>
          <option value="">Todos</option>
          {opcoes.pavimentos.map((p) => (
            <option key={p.id} value={p.id}>
              {p.nome}
            </option>
          ))}
        </select>
      </div>
      <div>
        <label htmlFor="f-ap">Apartamento</label>
        <select id="f-ap" name="apartamento" defaultValue={valores.apartamento}>
          <option value="">Todos</option>
          {opcoes.apartamentos.map((a) => (
            <option key={a.id} value={a.id}>
              {a.numero}
            </option>
          ))}
        </select>
      </div>
      <div>
        <label htmlFor="f-serv">Serviço</label>
        <select id="f-serv" name="servico" defaultValue={valores.servico}>
          <option value="">Todos</option>
          {opcoes.servicos.map((s) => (
            <option key={s.id} value={s.id}>
              {s.descricao}
            </option>
          ))}
        </select>
      </div>
      <div>
        <label htmlFor="f-sit">Situação de execução</label>
        <select id="f-sit" name="situacao" defaultValue={valores.situacao}>
          <option value="">Todas</option>
          {Object.entries(SITUACAO_LABEL).map(([k, v]) => (
            <option key={k} value={k}>
              {v}
            </option>
          ))}
        </select>
      </div>
      <div>
        <label htmlFor="f-res">Resultado da ficha</label>
        <select id="f-res" name="resultado" defaultValue={valores.resultado}>
          <option value="">Todos</option>
          {Object.entries(RESULTADO_LABEL).map(([k, v]) => (
            <option key={k} value={k}>
              {v}
            </option>
          ))}
        </select>
      </div>
      <div>
        <label htmlFor="f-resp">Responsável</label>
        <input id="f-resp" name="responsavel" defaultValue={valores.responsavel} placeholder="Nome" list="lista-resp" />
        <datalist id="lista-resp">
          {opcoes.responsaveis.map((r) => (
            <option key={r.id} value={r.nome} />
          ))}
        </datalist>
      </div>
      <div className="acoes">
        <button className="btn primario" type="submit">
          Filtrar
        </button>
        <Link className="btn" href={acao}>
          Limpar
        </Link>
      </div>
    </form>
  );
}
