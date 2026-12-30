import type { Metadata } from "next";
import { cookies } from "next/headers";
import { EscolhaTema } from "@/components/escolha-tema";
import { Formulario } from "@/components/formulario";
import { Campo, Entrada, Secao, Titulo } from "@/components/ui";
import { exigirUsuario } from "@/lib/auth";
import { DESCRICAO_PAPEIS } from "@/lib/papeis";
import { COOKIE_TEMA, lerTema } from "@/lib/tema";
import { acaoTrocarSenha } from "./acoes";

export const metadata: Metadata = { title: "Sua conta" };

export default async function PaginaConta() {
  const usuario = await exigirUsuario();
  const papel = DESCRICAO_PAPEIS[usuario.papel];
  return (
    <div className="max-w-xl">
      <Titulo descricao={`Login ${usuario.login}, papel ${papel.rotulo}. ${papel.descricao}`}>Sua conta</Titulo>
      <div className="grid gap-4">
        {usuario.sid ? (
          <Secao titulo="Senha">
            <p>Você entra com a senha do Windows. Para trocá-la, use o próprio computador.</p>
          </Secao>
        ) : (
          <Secao
            titulo="Trocar senha"
            descricao={
              usuario.trocarSenha
                ? "Sua senha atual é temporária. Crie a sua para começar a usar o sistema."
                : "Ao trocar, as sessões abertas em outros computadores são encerradas."
            }
          >
            <Formulario acao={acaoTrocarSenha} botao="Trocar senha">
              <input type="hidden" name="username" autoComplete="username" value={usuario.login} readOnly />
              <Campo rotulo={usuario.trocarSenha ? "Senha temporária" : "Senha atual"}>
                <Entrada name="atual" type="password" autoComplete="current-password" required />
              </Campo>
              <Campo rotulo="Nova senha" ajuda="Pelo menos 12 caracteres. Uma frase curta funciona bem.">
                <Entrada name="nova" type="password" autoComplete="new-password" minLength={12} required />
              </Campo>
              <Campo rotulo="Repita a nova senha">
                <Entrada name="repetida" type="password" autoComplete="new-password" minLength={12} required />
              </Campo>
            </Formulario>
          </Secao>
        )}
        <Secao titulo="Aparência" descricao="Vale só para este navegador.">
          <EscolhaTema atual={lerTema((await cookies()).get(COOKIE_TEMA)?.value)} />
        </Secao>
      </div>
    </div>
  );
}
