import type { Metadata } from "next";
import { IBM_Plex_Mono, IBM_Plex_Sans } from "next/font/google";
import { cookies } from "next/headers";
import { COOKIE_TEMA, lerTema } from "@/lib/tema";
import "./globals.css";

// Baixadas na montagem e servidas pelo próprio Observador: o navegador não acessa o Google.
const texto = IBM_Plex_Sans({ subsets: ["latin"], weight: ["400", "500", "600"], variable: "--fonte-texto" });
const mono = IBM_Plex_Mono({ subsets: ["latin"], weight: "400", variable: "--fonte-mono" });

export const metadata: Metadata = {
  title: { default: "Observador", template: "%s · Observador" },
  description: "Acompanhamento de servidores Windows.",
};

export default async function RootLayout({ children }: LayoutProps<"/">) {
  const tema = lerTema((await cookies()).get(COOKIE_TEMA)?.value);
  return (
    <html lang="pt-BR" data-tema={tema} className={`${texto.variable} ${mono.variable}`}>
      <body className="min-h-dvh bg-fundo font-sans text-sm text-texto antialiased">{children}</body>
    </html>
  );
}
