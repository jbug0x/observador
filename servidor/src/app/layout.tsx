import type { Metadata } from "next";
import { JetBrains_Mono, Onest } from "next/font/google";
import "./globals.css";

// Baixadas na montagem e servidas pelo próprio Observador: o navegador não acessa o Google.
const texto = Onest({ subsets: ["latin"], variable: "--fonte-texto" });
const mono = JetBrains_Mono({ subsets: ["latin"], variable: "--fonte-mono" });

export const metadata: Metadata = {
  title: { default: "Observador", template: "%s · Observador" },
  description: "Acompanhamento de servidores Windows.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="pt-BR" className={`${texto.variable} ${mono.variable}`}>
      <body className="min-h-dvh bg-fundo font-sans text-[15px] text-texto antialiased">{children}</body>
    </html>
  );
}
