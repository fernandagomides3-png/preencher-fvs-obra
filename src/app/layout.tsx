import type { Metadata, Viewport } from "next";
import "./globals.css";
import { MenuLateral } from "@/components/MenuLateral";

export const metadata: Metadata = {
  title: "FVSBot — Fichas de Verificação de Serviços",
  description: "Preenchimento inteligente de FVS por texto e áudio, com rastreabilidade e acompanhamento gerencial da obra.",
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: "#123b5d",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="pt-BR">
      <body>
        <div className="app">
          <MenuLateral />
          <main className="conteudo">{children}</main>
        </div>
      </body>
    </html>
  );
}
