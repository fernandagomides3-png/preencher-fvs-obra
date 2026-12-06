import {
  STATUS_LABEL,
  rotuloSituacao,
  tomDe,
  type Resultado,
  type Situacao,
  type StatusCriterio,
  type Tom,
} from "@/lib/dominio";

/** Ícone por tom: a cor nunca é o único indicador (acessibilidade / daltonismo). */
export const ICONE_TOM: Record<Tom, string> = {
  cinza: "○",
  amarelo: "◐",
  verde: "✓",
  laranja: "!",
  vermelho: "✕",
};

export function SeloSituacao({ situacao, resultado }: { situacao: Situacao; resultado: Resultado | null }) {
  const tom = tomDe(situacao, resultado);
  return (
    <span className={`badge ${tom}`}>
      <span className="ic" aria-hidden="true">
        {ICONE_TOM[tom]}
      </span>
      {rotuloSituacao(situacao, resultado)}
    </span>
  );
}

const TOM_STATUS: Record<StatusCriterio, Tom> = {
  APROVADO: "verde",
  REPROVADO: "vermelho",
  NAO_AVALIADO: "laranja",
  NAO_APLICAVEL: "cinza",
};

export function SeloStatus({ status }: { status: StatusCriterio | null }) {
  if (!status)
    return (
      <span className="badge pendente">
        <span className="ic" aria-hidden="true">
          …
        </span>
        Pendente
      </span>
    );
  const tom = TOM_STATUS[status];
  const ic = status === "NAO_APLICAVEL" ? "–" : ICONE_TOM[tom];
  return (
    <span className={`badge ${tom}`}>
      <span className="ic" aria-hidden="true">
        {ic}
      </span>
      {STATUS_LABEL[status]}
    </span>
  );
}
