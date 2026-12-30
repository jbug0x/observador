import type { Metadata } from "next";
import { Formulario } from "@/components/formulario";
import { Campo, Entrada, Titulo } from "@/components/ui";
import { exigirUsuario } from "@/lib/auth";
import { acaoTrocarSenha } from "./acoes";

export const metadata: Metadata = { title: "Sua conta" };

export default async function PaginaConta() {
  const usuario = await exigirUsuario();
  if (usuario.sid) {
    return <Titulo descricao="Você entra com a senha do Windows. Para trocá-la, use o próprio computador.">Sua conta</Titulo>;
  }
  return (
    <div className="max-w-md">
      <Titulo
        descricao={
          usuario.trocarSenha
            ? "Sua senha atual é temporária. Crie a sua para começar a usar o sistema."
            : "Ao trocar, as sessões abertas em outros computadores são encerradas."
        }
      >
        Trocar senha
      </Titulo>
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
    </div>
  );
}
