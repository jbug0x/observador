import { obterBd } from "@/db";
import { situacaoRecente } from "@/lib/ao-vivo";
import { ipDoPedido, usuarioAtual } from "@/lib/auth";
import { descreverFiltro, lerFiltroDoLog, paraConsulta } from "@/lib/busca";
import { tiposDoPapel } from "@/lib/eventos";
import { gerarCsv } from "@/lib/exportar";
import { pode } from "@/lib/papeis";
import { registrar } from "@/lib/registros";
import { FUSO } from "@/lib/datas";

const carimbo = new Intl.DateTimeFormat("sv-SE", { timeZone: FUSO, dateStyle: "short", timeStyle: "short" });

export async function GET(req: Request) {
  const usuario = await usuarioAtual();
  if (!usuario || usuario.trocarSenha) return Response.json({ erro: "Entre de novo." }, { status: 401 });
  if (!pode(usuario.papel, "exportar")) return Response.json({ erro: "Sem permissão." }, { status: 403 });
  const bd = obterBd();
  const filtro = lerFiltroDoLog(new URL(req.url).searchParams);
  const servidor = filtro.servidor ? (await situacaoRecente(bd)).find((s) => s.id === filtro.servidor)?.nome : null;
  // Antes de enviar: uma exportação interrompida também levou dados.
  await registrar(bd, { usuarioId: usuario.id, ip: await ipDoPedido() }, "logs_exportados", descreverFiltro(filtro, servidor ?? null));

  const partes = gerarCsv(bd, paraConsulta(filtro, tiposDoPapel(usuario.papel)));
  const codificador = new TextEncoder();
  const corpo = new ReadableStream<Uint8Array>({
    async pull(saida) {
      const { done, value } = await partes.next();
      if (done) saida.close();
      else saida.enqueue(codificador.encode(value));
    },
    async cancel() {
      await partes.return(undefined);
    },
  });
  const nome = `observador-logs-${carimbo.format(new Date()).replace(" ", "-").replace(":", "")}.csv`;
  return new Response(corpo, {
    headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="${nome}"`, "Cache-Control": "no-store" },
  });
}
