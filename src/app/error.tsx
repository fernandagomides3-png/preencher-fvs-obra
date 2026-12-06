"use client";

import Link from "next/link";

/** Falha ao carregar uma página (ex.: banco indisponível ou ainda não configurado após o deploy). */
export default function ErroPagina({ error, retry }: { error: unknown; retry: () => void }) {
  const digest = error instanceof Error ? (error as Error & { digest?: string }).digest : undefined;
  return (
    <div className="cartao" role="alert" style={{ maxWidth: 640 }}>
      <h1 style={{ marginTop: 0 }}>Não foi possível carregar esta página</h1>
      <p>
        O servidor não conseguiu acessar os dados. Tente novamente em instantes. Se o sistema acabou de ser publicado,
        verifique a situação das integrações em{" "}
        <a href="/api/saude" target="_blank" rel="noreferrer">
          /api/saude
        </a>{" "}
        — o banco de dados precisa estar configurado (DATABASE_URL) para o sistema funcionar.
      </p>
      {digest && <p className="mudo">Código do erro (para consulta nos logs): {digest}</p>}
      <div className="acoes-linha">
        <button className="btn primario" type="button" onClick={() => retry()}>
          Tentar novamente
        </button>
        <Link className="btn" href="/painel">
          Ir para o painel
        </Link>
      </div>
    </div>
  );
}
