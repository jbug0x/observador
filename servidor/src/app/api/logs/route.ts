import { obterBd } from "@/db";
import { usuarioAtual } from "@/lib/auth";
import { lerFiltroDoLog, paraConsulta } from "@/lib/busca";
import { listarEventos, tiposDoPapel } from "@/lib/eventos";

const POR_PAGINA = 100;

/** Os eventos mais antigos que um ponto da lista. */
export async function GET(req: Request) {
  const usuario = await usuarioAtual();
  if (!usuario || usuario.trocarSenha) return Response.json({ erro: "Entre de novo." }, { status: 401 });
  const busca = new URL(req.url).searchParams;
  const antes = Number(busca.get("antes"));
  if (!Number.isSafeInteger(antes) || antes <= 0 || antes >= 8.64e15) return Response.json({ erro: "Ponto da lista inválido." }, { status: 400 });
  const filtro = paraConsulta(lerFiltroDoLog(busca), tiposDoPapel(usuario.papel));
  const eventos = await listarEventos(obterBd(), { ...filtro, antes }, POR_PAGINA);
  return Response.json({ eventos }, { headers: { "Cache-Control": "no-store" } });
}
