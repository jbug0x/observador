import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: { default: "Observador", template: "%s · Observador" },
  description: "Acompanhamento de servidores Windows.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="pt-BR">
      <body className="min-h-dvh bg-slate-50 text-slate-900 antialiased">{children}</body>
    </html>
  );
}
