import { obterBd } from "@/db";
import { receberEventos } from "@/lib/agente";

export const POST = (req: Request) => receberEventos(obterBd(), req);
