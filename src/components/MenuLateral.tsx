"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";

const ITENS = [
  { href: "/", rotulo: "Dashboard", icone: "▦" },
  { href: "/nova", rotulo: "Nova FVS", icone: "＋" },
  { href: "/fichas", rotulo: "Histórico de fichas", icone: "☰" },
  { href: "/apartamentos", rotulo: "Apartamentos", icone: "⌂" },
  { href: "/servicos", rotulo: "Serviços e critérios", icone: "✓" },
  { href: "/relatorios", rotulo: "Relatórios", icone: "▤" },
  { href: "/configuracoes", rotulo: "Configurações", icone: "⚙" },
];

export function MenuLateral() {
  const path = usePathname();
  const [aberto, setAberto] = useState(false);
  const ativo = (href: string) => (href === "/" ? path === "/" : path.startsWith(href) || (href === "/nova" && path.startsWith("/conversa")));
  return (
    <>
      <div className="topo-movel">
        <button type="button" onClick={() => setAberto(true)} aria-label="Abrir menu">
          ☰
        </button>
        <strong>FVSBot</strong>
      </div>
      {aberto && <div className="veu" onClick={() => setAberto(false)} />}
      <aside className={`lateral${aberto ? " aberta" : ""}`}>
        <div className="logo">
          <div>
            FVSBot
            <span className="tag">Qualidade de obra</span>
          </div>
        </div>
        <nav aria-label="Navegação principal">
          {ITENS.map((i) => (
            <Link key={i.href} href={i.href} className={ativo(i.href) ? "ativo" : ""} onClick={() => setAberto(false)}>
              <span aria-hidden="true">{i.icone}</span>
              {i.rotulo}
            </Link>
          ))}
        </nav>
        <div className="rodape">A identificação por nome não substitui autenticação. As decisões técnicas são do profissional responsável.</div>
      </aside>
    </>
  );
}
