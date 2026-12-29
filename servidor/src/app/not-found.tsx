import Link from "next/link";

export default function NaoEncontrada() {
  return (
    <main className="mx-auto max-w-prose px-4 py-16">
      <h1 className="text-2xl font-semibold">Página não encontrada</h1>
      <p className="mt-2">O endereço não existe ou o seu papel não dá acesso a ele.</p>
      <p className="mt-4">
        <Link href="/" className="text-teal-900 underline">
          Ir para o painel
        </Link>
      </p>
    </main>
  );
}
