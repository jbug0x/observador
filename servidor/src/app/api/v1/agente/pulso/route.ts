import { obterBd } from "@/db";
import { receberPulso } from "@/lib/agente";

export const POST = (req: Request) => receberPulso(obterBd(), req);
