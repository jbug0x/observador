import { obterBd } from "@/db";
import { analisarConta } from "@/lib/analise";
import { lerFiltro } from "@/lib/ao-vivo";
import { usuarioAtual } from "@/lib/auth";

const MAIOR_NOME = 256;

export async function GET(req: Request) {
  const usuario = await usuarioAtual();
  if (!usuario || usuario.trocarSenha) return Response.json({ erro: "Entre de novo." }, { status: 401 });
  const busca = Object.fromEntries(new URL(req.url).searchParams);
  if (!busca.conta || busca.conta.length > MAIOR_NOME) return Response.json({ erro: "Informe a conta." }, { status: 400 });
  const analise = await analisarConta(obterBd(), usuario.papel, busca.conta, lerFiltro(busca).periodo);
  if (!analise) return Response.json({ erro: "Sem permissão." }, { status: 403 });
  return Response.json(analise, { headers: { "Cache-Control": "no-store" } });
}
