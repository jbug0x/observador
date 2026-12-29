import { obterBd } from "@/db";
import { lerAoVivo, lerFiltro, lerMaisAntigos } from "@/lib/ao-vivo";
import { usuarioAtual } from "@/lib/auth";

const SEM_GUARDAR = { "Cache-Control": "no-store" };

export async function GET(req: Request) {
  const usuario = await usuarioAtual();
  if (!usuario || usuario.trocarSenha) return Response.json({ erro: "Entre de novo." }, { status: 401 });
  const busca = Object.fromEntries(new URL(req.url).searchParams);
  const filtro = lerFiltro(busca);
  const antes = Number(busca.antes);
  if (Number.isSafeInteger(antes) && antes > 0 && antes < 8.64e15) {
    return Response.json({ eventos: await lerMaisAntigos(obterBd(), usuario.papel, filtro, antes) }, { headers: SEM_GUARDAR });
  }
  const dados = await lerAoVivo(obterBd(), usuario.papel, filtro, { marca: busca.marca, so: busca.so === "servidores" || busca.so === "log" ? busca.so : undefined });
  return Response.json(dados, { headers: SEM_GUARDAR });
}
