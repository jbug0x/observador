import { obterBd } from "@/db";
import { receberSinal } from "@/lib/agente";

export const POST = (req: Request) => receberSinal(obterBd(), req);
