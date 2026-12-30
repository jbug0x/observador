// Consultas ao Active Directory por LDAPS. Só lê, sempre com a senha de quem está pedindo:
// o Observador não tem conta de serviço nem guarda senha do domínio.
import { readFileSync } from "node:fs";
import { Client, InvalidCredentialsError, type Entry } from "ldapts";

export type PessoaAd = { sid: string; login: string; nome: string };
export type Credencial = { login: string; senha: string };
/** "vencida" só aparece quando a senha digitada está certa. */
export type Recusa = "senha" | "vencida" | "sem resposta";
export type RespostaAd<T> = { valor: T } | { recusa: Recusa };

export type Diretorio = {
  /** Confere a senha e devolve a própria pessoa, ou null se a conta não puder ser identificada com certeza. */
  conferir(credencial: Credencial): Promise<RespostaAd<PessoaAd | null>>;
  /** Contas ativas cujo nome ou login começa com o texto. */
  procurar(credencial: Credencial, texto: string): Promise<RespostaAd<PessoaAd[]>>;
};

export const MAXIMO_PESSOAS = 20;
const ESPERA_MS = 5_000;

const lista = (texto = "") => texto.split(",").map((t) => t.trim()).filter(Boolean);

export const adConfigurado = () => Boolean(process.env.AD_DOMINIO && lista(process.env.AD_SERVIDORES).length);

/** Impede que o texto digitado mude o sentido do filtro LDAP (RFC 4515). */
export const escaparFiltro = (texto: string) =>
  texto.replace(/[\\*()\0]/g, (c) => `\\${c.charCodeAt(0).toString(16).padStart(2, "0")}`);

/** SID binário para "S-1-5-21-...". */
export function lerSid(bytes: Buffer) {
  const partes = Array.from({ length: bytes[1] }, (_, i) => bytes.readUInt32LE(8 + i * 4));
  return ["S", bytes[0], bytes.readUIntBE(2, 6), ...partes].join("-");
}

function lerPessoa(entrada: Entry): PessoaAd {
  const texto = (campo: string) => (typeof entrada[campo] === "string" ? entrada[campo] : "");
  const login = texto("sAMAccountName").toLowerCase();
  return { sid: lerSid(entrada.objectSid as Buffer), login, nome: (texto("displayName") || texto("cn") || login).slice(0, 120) };
}

const PESSOA = "(objectCategory=person)(objectClass=user)";
const ATIVA = "(!(userAccountControl:1.2.840.113556.1.4.803:=2))";

export function abrirDiretorio(): Diretorio {
  const dominio = process.env.AD_DOMINIO!.trim().toLowerCase();
  const servidores = lista(process.env.AD_SERVIDORES);
  const base = dominio.split(".").map((parte) => `DC=${parte}`).join(",");

  async function buscar(cliente: Client, filtro: string) {
    const paginas = cliente.searchPaginated(base, {
      filter: filtro,
      attributes: ["objectSid", "sAMAccountName", "displayName", "cn"],
      explicitBufferAttributes: ["objectSid"],
      paged: { pageSize: MAXIMO_PESSOAS },
    });
    // A primeira página basta.
    for await (const { searchEntries } of paginas) return searchEntries.map(lerPessoa);
    return [];
  }

  /** Tenta um DC de cada vez. Uma senha recusada não é repetida em outro, para não contar duas vezes. */
  async function comSenha<T>({ login, senha }: Credencial, usar: (cliente: Client) => Promise<T>): Promise<RespostaAd<T>> {
    // Sem senha, o AD aceitaria a conexão como anônima.
    if (!senha) return { recusa: "senha" };
    for (const servidor of servidores) {
      let cliente: Client | undefined;
      try {
        cliente = new Client({
          url: `ldaps://${servidor}`,
          timeout: ESPERA_MS,
          connectTimeout: ESPERA_MS,
          tlsOptions: { minVersion: "TLSv1.2", ca: process.env.AD_CA ? readFileSync(process.env.AD_CA) : undefined },
        });
        await cliente.bind(`${login}@${dominio}`, senha);
        return { valor: await usar(cliente) };
      } catch (erro) {
        if (erro instanceof InvalidCredentialsError) {
          // 532: senha vencida. 773: precisa ser trocada no próximo logon.
          return { recusa: /data (532|773)\b/.test(erro.message) ? "vencida" : "senha" };
        }
        console.error(`AD: falha ao consultar ${servidor}:`, erro instanceof Error ? erro.message : erro);
      } finally {
        await cliente?.unbind().catch(() => {});
      }
    }
    return { recusa: "sem resposta" };
  }

  return {
    conferir: (credencial) =>
      comSenha(credencial, async (cliente) => {
        const login = escaparFiltro(credencial.login);
        // O AD aceita "login@dominio" também como UPN de outra conta. Se houver uma assim, não dá
        // para saber de quem é a senha conferida.
        const contas = await buscar(cliente, `(&${PESSOA}(|(sAMAccountName=${login})(userPrincipalName=${login}@${dominio})))`);
        return contas.length === 1 && contas[0].login === credencial.login ? contas[0] : null;
      }),
    procurar: (credencial, texto) =>
      comSenha(credencial, (cliente) => buscar(cliente, `(&${PESSOA}${ATIVA}(anr=${escaparFiltro(texto)}))`)),
  };
}
