// Regras de usuários, sem depender do Next: usadas pelas telas, pelo script e pelos testes.
import { and, asc, eq, isNull } from "drizzle-orm";
import { z } from "zod";
import type { Bd, BdOuTransacao } from "@/db/conexao";
import { filtrosSalvos, PAPEIS, usuarios } from "@/db/schema";
import { abrirDiretorio, adConfigurado, type Credencial, type Diretorio, type Recusa } from "./ad";
import { registrar, type Autor } from "./registros";
import { conferirSenha, gerarHash, gerarSenhaTemporaria } from "./senha";
import { abrirSessao, DURACAO_SESSAO_AD_MS, DURACAO_SESSAO_MS, fecharSessoesDoUsuario } from "./sessoes";
import { criarFreio, LIMITES_AD } from "./tentativas";

/** Erro que pode ser mostrado a quem está usando a tela. */
export class ErroDeUso extends Error {}

/** Use em toda busca de usuário: quem foi removido continua na tabela. */
export const naoRemovido = isNull(usuarios.removidoEm);

const esquemaLogin = z
  .string()
  .trim()
  .toLowerCase()
  .regex(/^[a-z0-9._-]{3,40}$/, "Login: 3 a 40 caracteres, só letras sem acento, números, ponto, _ ou -.");
const esquemaNome = z.string().trim().min(1, "Informe o nome.").max(120, "Nome longo demais.");
const esquemaPapel = z.enum(PAPEIS, "Escolha um papel.");
const esquemaSenha = z
  .string()
  .min(12, "A senha precisa ter pelo menos 12 caracteres.")
  .max(200, "Senha longa demais.");

export const esquemaNovoUsuario = z.object({ login: esquemaLogin, nome: esquemaNome, papel: esquemaPapel });
export const esquemaUsuario = z.object({ nome: esquemaNome, papel: esquemaPapel, ativo: z.boolean() });

function validar<T>(esquema: z.ZodType<T>, dados: unknown): T {
  const lido = esquema.safeParse(dados);
  if (!lido.success) throw new ErroDeUso(lido.error.issues[0]?.message ?? "Dados inválidos.");
  return lido.data;
}

const freio = criarFreio();
const freioAd = criarFreio(LIMITES_AD);
const MUITAS_TENTATIVAS = "Muitas tentativas. Tente de novo em 15 minutos.";

const RECUSAS_AD: Record<Recusa, { motivo: string; mensagem: string }> = {
  senha: { motivo: "senha errada", mensagem: "Login ou senha incorretos." },
  vencida: { motivo: "senha do AD vencida", mensagem: "Sua senha do Windows venceu. Troque-a no computador e tente de novo." },
  "sem resposta": { motivo: "AD sem resposta", mensagem: "Não foi possível falar com o AD. Tente de novo em instantes." },
};

/** Devolve o motivo da recusa, ou null se a senha é da conta importada. */
async function conferirNoAd(diretorio: Diretorio | null, credencial: Credencial, sid: string) {
  if (!diretorio) return RECUSAS_AD["sem resposta"];
  const resposta = await diretorio.conferir(credencial);
  if ("recusa" in resposta) return RECUSAS_AD[resposta.recusa];
  // Uma conta nova com o login de outra não herda o acesso dela.
  if (resposta.valor?.sid !== sid) return { ...RECUSAS_AD.senha, motivo: "a conta do AD não é a que foi importada" };
  return null;
}

const diretorioPadrao = () => (adConfigurado() ? abrirDiretorio() : null);

export async function entrar(
  bd: Bd,
  dados: { login: string; senha: string },
  ip: string | null,
  diretorio: Diretorio | null = diretorioPadrao(),
) {
  const login = dados.login.trim().toLowerCase().slice(0, 100);
  if (!login || !dados.senha) throw new ErroDeUso("Informe login e senha.");
  if (!freio.permitir(login, ip)) throw new ErroDeUso(MUITAS_TENTATIVAS);

  const [usuario] = await bd.select().from(usuarios).where(and(eq(usuarios.login, login), naoRemovido));
  // O AD só é consultado para quem já foi importado e está ativo.
  if (usuario?.sid && usuario.ativo) {
    if (!freioAd.permitir(login, ip)) throw new ErroDeUso(MUITAS_TENTATIVAS);
    const recusa = await conferirNoAd(diretorio, { login, senha: dados.senha.slice(0, 1000) }, usuario.sid);
    if (recusa) {
      await registrar(bd, { usuarioId: usuario.id, ip }, "entrada_recusada", { motivo: recusa.motivo });
      throw new ErroDeUso(recusa.mensagem);
    }
    freioAd.acertou(login, ip);
    return concluirEntrada(bd, usuario.id, login, ip, DURACAO_SESSAO_AD_MS);
  }

  const certa = dados.senha.length <= 200 && (await conferirSenha(dados.senha, usuario?.senhaHash ?? null));
  if (!usuario || !certa || !usuario.ativo) {
    // Login desconhecido não é guardado: às vezes é a senha digitada no campo errado.
    await registrar(bd, { usuarioId: usuario?.id ?? null, ip }, "entrada_recusada", {
      motivo: !usuario ? "login desconhecido" : !certa && !usuario.sid ? "senha errada" : "usuário desativado",
    });
    throw new ErroDeUso("Login ou senha incorretos.");
  }
  return concluirEntrada(bd, usuario.id, login, ip, DURACAO_SESSAO_MS);
}

function concluirEntrada(bd: Bd, usuarioId: number, login: string, ip: string | null, duracaoMs: number) {
  freio.acertou(login, ip);
  return bd.transaction(async (tx) => {
    await tx.update(usuarios).set({ ultimoAcessoEm: new Date() }).where(eq(usuarios.id, usuarioId));
    await registrar(tx, { usuarioId, ip }, "entrou");
    return abrirSessao(tx, usuarioId, duracaoMs);
  });
}

/** Encerra as outras sessões e devolve uma nova. */
export async function trocarSenha(bd: Bd, autor: Autor & { usuarioId: number }, atual: string, nova: string) {
  validar(esquemaSenha, nova);
  const [usuario] = await bd.select().from(usuarios).where(and(eq(usuarios.id, autor.usuarioId), naoRemovido));
  if (usuario?.sid) throw new ErroDeUso("Sua senha é a do Windows. Troque-a no computador.");
  if (!usuario || !freio.permitir(`troca:${usuario.id}`, autor.ip)) throw new ErroDeUso(MUITAS_TENTATIVAS);
  if (atual.length > 200 || !(await conferirSenha(atual, usuario.senhaHash))) {
    throw new ErroDeUso("A senha atual está incorreta.");
  }
  freio.acertou(`troca:${usuario.id}`, autor.ip);
  if (atual === nova) throw new ErroDeUso("A nova senha precisa ser diferente da atual.");
  if (nova.toLowerCase().includes(usuario.login)) throw new ErroDeUso("A senha não pode conter o seu login.");
  const senhaHash = await gerarHash(nova);
  return bd.transaction(async (tx) => {
    await tx.update(usuarios).set({ senhaHash, trocarSenha: false }).where(eq(usuarios.id, usuario.id));
    await fecharSessoesDoUsuario(tx, usuario.id);
    await registrar(tx, autor, "senha_trocada");
    return abrirSessao(tx, usuario.id);
  });
}

export const listarUsuarios = (bd: Bd) =>
  bd
    .select({
      id: usuarios.id,
      login: usuarios.login,
      nome: usuarios.nome,
      papel: usuarios.papel,
      ativo: usuarios.ativo,
      trocarSenha: usuarios.trocarSenha,
      sid: usuarios.sid,
      ultimoAcessoEm: usuarios.ultimoAcessoEm,
    })
    .from(usuarios)
    .where(naoRemovido)
    .orderBy(asc(usuarios.nome));

export async function criarUsuario(bd: Bd, autor: Autor, dados: unknown) {
  const novo = validar(esquemaNovoUsuario, dados);
  const senha = gerarSenhaTemporaria();
  const senhaHash = await gerarHash(senha);
  await bd.transaction(async (tx) => {
    const criados = await tx
      .insert(usuarios)
      .values({ ...novo, senhaHash })
      .onConflictDoNothing({ target: usuarios.login, where: naoRemovido })
      .returning({ id: usuarios.id });
    if (!criados.length) throw new ErroDeUso("Já existe um usuário com esse login.");
    await registrar(tx, autor, "usuario_criado", { login: novo.login, papel: novo.papel });
  });
  return { login: novo.login, senha };
}

const esquemaBuscaAd = z.object({
  login: z.string().trim().toLowerCase().min(1, "Informe o seu login do Windows.").max(100, "Login longo demais."),
  senha: z.string().min(1, "Informe a sua senha do Windows.").max(1000, "Senha longa demais."),
  texto: z.string().trim().min(2, "Digite pelo menos 2 letras do nome ou do login.").max(100, "Texto longo demais."),
});

/** Procura pessoas no AD com a senha de quem está importando, que não é guardada. */
export async function procurarNoAd(
  bd: Bd,
  autor: Autor,
  dados: unknown,
  diretorio: Diretorio | null = diretorioPadrao(),
) {
  const { texto, ...credencial } = validar(esquemaBuscaAd, dados);
  if (!diretorio) throw new ErroDeUso("O AD não está configurado.");
  if (!freioAd.permitir(credencial.login, autor.ip)) throw new ErroDeUso(MUITAS_TENTATIVAS);
  const resposta = await diretorio.procurar(credencial, texto);
  if ("recusa" in resposta) throw new ErroDeUso(RECUSAS_AD[resposta.recusa].mensagem);
  freioAd.acertou(credencial.login, autor.ip);

  const cadastrados = new Set((await bd.select({ sid: usuarios.sid }).from(usuarios).where(naoRemovido)).map((u) => u.sid));
  return resposta.valor
    .map((pessoa) => ({ ...pessoa, jaImportada: cadastrados.has(pessoa.sid) }))
    .sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"));
}
export type PessoaEncontrada = Awaited<ReturnType<typeof procurarNoAd>>[number];

const esquemaImportado = z.object({
  sid: z.string("Escolha uma pessoa.").regex(/^S-1-5-21(-\d{1,10}){4}$/, "Escolha uma pessoa."),
  ...esquemaNovoUsuario.shape,
});

export async function importarUsuario(bd: Bd, autor: Autor, dados: unknown) {
  const novo = validar(esquemaImportado, dados);
  await bd.transaction(async (tx) => {
    const criados = await tx
      .insert(usuarios)
      .values({ ...novo, trocarSenha: false })
      .onConflictDoNothing()
      .returning({ id: usuarios.id });
    if (!criados.length) throw new ErroDeUso("Essa pessoa já foi importada, ou já existe um usuário com esse login.");
    await registrar(tx, autor, "usuario_importado", { login: novo.login, papel: novo.papel });
  });
  return { login: novo.login };
}

/** Trava os administradores: duas mudanças simultâneas não podem deixar o sistema sem nenhum. */
async function travarUsuario(tx: BdOuTransacao, id: number) {
  const administradores = await tx
    .select({ id: usuarios.id })
    .from(usuarios)
    .where(and(eq(usuarios.papel, "administrador"), eq(usuarios.ativo, true)))
    .orderBy(asc(usuarios.id))
    .for("update");
  const [atual] = await tx.select().from(usuarios).where(and(eq(usuarios.id, id), naoRemovido)).for("update");
  if (!atual) throw new ErroDeUso("Usuário não encontrado.");
  return { atual, unicoAdministrador: administradores.length === 1 && administradores[0].id === id };
}

export async function alterarUsuario(bd: Bd, autor: Autor, id: number, dados: unknown) {
  const novo = validar(esquemaUsuario, dados);
  await bd.transaction(async (tx) => {
    const { atual, unicoAdministrador } = await travarUsuario(tx, id);
    const continuaAdministrador = novo.ativo && novo.papel === "administrador";
    if (!continuaAdministrador && unicoAdministrador) {
      throw new ErroDeUso("Este é o único administrador ativo. Defina outro antes.");
    }

    const detalhes: Record<string, string> = { login: atual.login };
    if (atual.nome !== novo.nome) detalhes.nome = `${atual.nome} → ${novo.nome}`;
    if (atual.papel !== novo.papel) detalhes.papel = `${atual.papel} → ${novo.papel}`;
    if (atual.ativo !== novo.ativo) detalhes.situacao = novo.ativo ? "ativado" : "desativado";
    if (Object.keys(detalhes).length === 1) return;

    await tx.update(usuarios).set(novo).where(eq(usuarios.id, id));
    if (!novo.ativo) await fecharSessoesDoUsuario(tx, id);
    await registrar(tx, autor, "usuario_alterado", detalhes);
  });
}

/** Tira o acesso e libera o login. O nome fica guardado só para os registros de acesso. */
export async function removerUsuario(bd: Bd, autor: Autor, id: number) {
  if (autor.usuarioId === id) throw new ErroDeUso("Você não pode remover o seu próprio usuário.");
  await bd.transaction(async (tx) => {
    const { atual, unicoAdministrador } = await travarUsuario(tx, id);
    if (unicoAdministrador) throw new ErroDeUso("Este é o único administrador ativo. Defina outro antes.");
    await tx.update(usuarios).set({ ativo: false, senhaHash: atual.sid ? null : "", removidoEm: new Date() }).where(eq(usuarios.id, id));
    await fecharSessoesDoUsuario(tx, id);
    await tx.delete(filtrosSalvos).where(eq(filtrosSalvos.usuarioId, id));
    await registrar(tx, autor, "usuario_removido", { login: atual.login, nome: atual.nome });
  });
}

export async function redefinirSenha(bd: Bd, autor: Autor, id: number) {
  const senha = gerarSenhaTemporaria();
  const senhaHash = await gerarHash(senha);
  return bd.transaction(async (tx) => {
    const [usuario] = await tx
      .update(usuarios)
      .set({ senhaHash, trocarSenha: true })
      .where(and(eq(usuarios.id, id), naoRemovido, isNull(usuarios.sid)))
      .returning({ login: usuarios.login });
    if (!usuario) throw new ErroDeUso("Usuário local não encontrado. Quem é do AD usa a senha do Windows.");
    await fecharSessoesDoUsuario(tx, id);
    await registrar(tx, autor, "senha_redefinida", { login: usuario.login });
    return { login: usuario.login, senha };
  });
}
