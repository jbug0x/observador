import { obterBd } from "@/db";
import { usuarioAtual } from "@/lib/auth";
import { abrirEvento, tiposDoPapel } from "@/lib/eventos";

export async function GET(_: Request, { params }: { params: Promise<{ chave: string }> }) {
  const usuario = await usuarioAtual();
  if (!usuario || usuario.trocarSenha) return Response.json({ erro: "Entre de novo." }, { status: 401 });
  const evento = await abrirEvento(obterBd(), (await params).chave, tiposDoPapel(usuario.papel));
  if (!evento) return Response.json({ erro: "Evento não encontrado." }, { status: 404 });
  return Response.json(evento, { headers: { "Cache-Control": "no-store" } });
}
