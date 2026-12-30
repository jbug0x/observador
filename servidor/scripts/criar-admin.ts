// Cria um administrador, ou recupera o acesso de um usuário que já existe.
// Uso: pnpm admin:criar <login> "<Nome>"
import { and, eq } from "drizzle-orm";
import { usuarios } from "../src/db/schema";
import { alterarUsuario, criarUsuario, naoRemovido, redefinirSenha } from "../src/lib/usuarios";
import { abrirBd } from "./bd";

const [login, nome] = process.argv.slice(2);
if (!login || !nome) {
  console.error('Uso: pnpm admin:criar <login> "<Nome>"');
  process.exit(1);
}

const { bd, conexao } = abrirBd();
const autor = { usuarioId: null, ip: null };
try {
  const [existente] = await bd.select().from(usuarios).where(and(eq(usuarios.login, login.trim().toLowerCase()), naoRemovido));
  if (existente?.sid) throw new Error("Esse usuário é do AD. Use outro login para criar um administrador local.");
  if (existente) await alterarUsuario(bd, autor, existente.id, { nome, papel: "administrador", ativo: true });
  const { senha } = existente
    ? await redefinirSenha(bd, autor, existente.id)
    : await criarUsuario(bd, autor, { login, nome, papel: "administrador" });
  console.log(`Administrador "${login}" pronto. Senha temporária, trocada no primeiro acesso:\n${senha}`);
} catch (erro) {
  console.error(erro instanceof Error ? erro.message : erro);
  process.exitCode = 1;
} finally {
  await conexao.end();
}
