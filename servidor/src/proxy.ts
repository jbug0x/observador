import { NextResponse, type NextRequest } from "next/server";
import { COOKIE_SESSAO } from "@/lib/cookie";

// Só evita abrir uma tela à toa. A sessão e a permissão são conferidas em cada página e ação.
export function proxy(pedido: NextRequest) {
  if (pedido.cookies.has(COOKIE_SESSAO) || pedido.nextUrl.pathname === "/login") return NextResponse.next();
  return NextResponse.redirect(new URL("/login", pedido.url));
}

export const config = { matcher: ["/((?!api/|_next/|favicon.ico).*)"] };
