import { Elo } from "@/components/ui";

export default function NaoEncontrada() {
  return (
    <main className="mx-auto max-w-prose px-4 py-16">
      <h1 className="text-3xl font-normal tracking-tight">Página não encontrada</h1>
      <p className="mt-2">O endereço não existe ou o seu papel não dá acesso a ele.</p>
      <p className="mt-4">
        <Elo href="/">Ir para o painel</Elo>
      </p>
    </main>
  );
}
