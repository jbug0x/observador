import { sql } from "drizzle-orm";
import {
  bigint,
  boolean,
  check,
  index,
  integer,
  jsonb,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uniqueIndex,
} from "drizzle-orm/pg-core";

const instante = (nome: string) => timestamp(nome, { withTimezone: true, mode: "date" });

/** Ajustes feitos pela tela. Sempre uma única linha. */
export const configuracoes = pgTable(
  "configuracoes",
  {
    id: integer("id").primaryKey().default(1),
    nomeOrganizacao: text("nome_organizacao").notNull().default(""),
    retencaoDias: integer("retencao_dias").notNull().default(90),
    semSinalMinutos: integer("sem_sinal_minutos").notNull().default(5),
    /** Porcentagem livre abaixo da qual o disco vira aviso. */
    discoLivreMinimo: integer("disco_livre_minimo").notNull().default(10),
    sessaoHoras: integer("sessao_horas").notNull().default(12),
    /** Quem recebe os avisos por e-mail. Vazio: ninguém. */
    avisosPara: text("avisos_para").array().notNull().default([]),
    avisarBloqueios: boolean("avisar_bloqueios").notNull().default(true),
    avisarServidores: boolean("avisar_servidores").notNull().default(true),
    avisarGraves: boolean("avisar_graves").notNull().default(true),
    /** O que aconteceu antes disso não gera aviso. */
    avisosDesde: instante("avisos_desde").notNull().defaultNow(),
  },
  (t) => [
    check("configuracoes_linha_unica", sql`${t.id} = 1`),
    check("configuracoes_retencao_valida", sql`${t.retencaoDias} between 1 and 3650`),
    check("configuracoes_sem_sinal_valido", sql`${t.semSinalMinutos} between 2 and 1440`),
    check("configuracoes_disco_valido", sql`${t.discoLivreMinimo} between 1 and 50`),
    check("configuracoes_sessao_valida", sql`${t.sessaoHoras} between 1 and 24`),
  ],
);

/** Servidores Windows observados. */
export const servidores = pgTable(
  "servidores",
  {
    id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
    nome: text("nome").notNull(),
    /** SHA-256 do token. O token em si só é mostrado na criação. */
    tokenHash: text("token_hash").notNull(),
    ativo: boolean("ativo").notNull().default(true),
    versaoAgente: text("versao_agente"),
    perfil: text("perfil"),
    /** De onde o agente se conecta. Serve para reconhecer falhas repassadas por outro DC. */
    endereco: text("endereco"),
    ultimoSinalEm: instante("ultimo_sinal_em"),
    /** O problema já avisado por e-mail e ainda não resolvido. */
    problemaAvisado: text("problema_avisado", { enum: ["sem_sinal", "coleta"] }),
    criadoEm: instante("criado_em").notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("servidores_nome_unico").on(sql`lower(${t.nome})`),
    uniqueIndex("servidores_token_unico").on(t.tokenHash),
  ],
);

/**
 * Eventos do Windows. A tabela é particionada por dia (UTC) no SQL da migração, o que o
 * Drizzle não sabe descrever. As partições são cuidadas por lib/particoes.ts.
 */
export const eventos = pgTable(
  "eventos",
  {
    servidorId: integer("servidor_id")
      .notNull()
      .references(() => servidores.id),
    canal: text("canal").notNull(),
    /** EventRecordID: número do registro dentro do canal. */
    registro: bigint("registro", { mode: "number" }).notNull(),
    ocorridoEm: instante("ocorrido_em").notNull(),
    provedor: text("provedor").notNull(),
    eventoId: integer("evento_id").notNull(),
    alvoNome: text("alvo_nome"),
    alvoSid: text("alvo_sid"),
    autorNome: text("autor_nome"),
    autorSid: text("autor_sid"),
    maquina: text("maquina"),
    ip: text("ip"),
    codigo: text("codigo"),
    /** Campos originais do evento. Texto não confiável: escapar ao mostrar. */
    dados: jsonb("dados").$type<Record<string, string>>().notNull(),
    recebidoEm: instante("recebido_em").notNull().defaultNow(),
  },
  (t) => [
    primaryKey({ columns: [t.servidorId, t.canal, t.registro, t.ocorridoEm] }),
    index("eventos_ocorrido_em").on(t.ocorridoEm),
    index("eventos_evento_id").on(t.eventoId, t.ocorridoEm),
    index("eventos_alvo_sid").on(t.alvoSid, t.ocorridoEm),
    // O NTLM (4776) informa só o nome da conta, sem o SID.
    index("eventos_alvo_nome").on(sql`lower(${t.alvoNome})`, t.ocorridoEm),
  ],
);

/** Saúde informada pelo agente a cada sinal. */
export const medicoes = pgTable(
  "medicoes",
  {
    servidorId: integer("servidor_id")
      .notNull()
      .references(() => servidores.id),
    recebidoEm: instante("recebido_em").notNull().defaultNow(),
    saude: jsonb("saude").notNull(),
    canais: jsonb("canais").notNull(),
  },
  (t) => [primaryKey({ columns: [t.servidorId, t.recebidoEm] }), index("medicoes_recebido_em").on(t.recebidoEm)],
);

/** Trechos em que eventos se perderam antes de o agente conseguir ler. */
export const lacunas = pgTable(
  "lacunas",
  {
    id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
    servidorId: integer("servidor_id")
      .notNull()
      .references(() => servidores.id),
    canal: text("canal").notNull(),
    inicio: instante("inicio").notNull(),
    fim: instante("fim").notNull(),
    informadaEm: instante("informada_em").notNull().defaultNow(),
  },
  (t) => [uniqueIndex("lacunas_unica").on(t.servidorId, t.canal, t.inicio)],
);

export const PAPEIS = ["administrador", "auditor", "tecnico", "consulta"] as const;
export type Papel = (typeof PAPEIS)[number];

export const usuarios = pgTable(
  "usuarios",
  {
    id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
    /** Sempre em minúsculas. */
    login: text("login").notNull(),
    nome: text("nome").notNull(),
    /** SID da conta no AD. Vazio em usuários locais. */
    sid: text("sid"),
    /** Só usuários locais têm senha aqui. */
    senhaHash: text("senha_hash"),
    papel: text("papel", { enum: PAPEIS }).notNull(),
    ativo: boolean("ativo").notNull().default(true),
    /** Senha temporária: a pessoa precisa criar a dela antes de usar o sistema. */
    trocarSenha: boolean("trocar_senha").notNull().default(true),
    ultimoAcessoEm: instante("ultimo_acesso_em"),
    /** A linha de quem foi removido continua aqui para os registros de acesso mostrarem o nome. */
    removidoEm: instante("removido_em"),
    criadoEm: instante("criado_em").notNull().defaultNow(),
  },
  (t) => [
    // O login de quem foi removido pode ser usado de novo.
    uniqueIndex("usuarios_login_unico").on(t.login).where(sql`${t.removidoEm} is null`),
    uniqueIndex("usuarios_sid_unico").on(t.sid).where(sql`${t.removidoEm} is null`),
    check("usuarios_senha_ou_ad", sql`(${t.sid} is null) <> (${t.senhaHash} is null)`),
    check("usuarios_papel_valido", sql`${t.papel} in ('administrador', 'auditor', 'tecnico', 'consulta')`),
  ],
);

export const sessoes = pgTable(
  "sessoes",
  {
    /** SHA-256 do valor guardado no navegador. */
    id: text("id").primaryKey(),
    usuarioId: integer("usuario_id")
      .notNull()
      .references(() => usuarios.id),
    expiraEm: instante("expira_em").notNull(),
  },
  (t) => [index("sessoes_usuario").on(t.usuarioId)],
);

/** Filtros da tela Logs guardados por cada pessoa. */
export const filtrosSalvos = pgTable(
  "filtros_salvos",
  {
    id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
    usuarioId: integer("usuario_id")
      .notNull()
      .references(() => usuarios.id),
    nome: text("nome").notNull(),
    /** O filtro como aparece no endereço da página. */
    consulta: text("consulta").notNull(),
  },
  (t) => [uniqueIndex("filtros_salvos_nome_unico").on(t.usuarioId, t.nome)],
);

/** Quem fez o quê no Observador. O sistema só acrescenta linhas aqui. */
export const registrosAcesso = pgTable(
  "registros_acesso",
  {
    id: bigint("id", { mode: "number" }).primaryKey().generatedAlwaysAsIdentity(),
    ocorridoEm: instante("ocorrido_em").notNull().defaultNow(),
    usuarioId: integer("usuario_id").references(() => usuarios.id),
    acao: text("acao").notNull(),
    detalhes: jsonb("detalhes").$type<Record<string, string>>().notNull().default({}),
    ip: text("ip"),
  },
  (t) => [index("registros_acesso_ocorrido_em").on(t.ocorridoEm), index("registros_acesso_usuario").on(t.usuarioId)],
);

export const SEGURANCAS_EMAIL = ["starttls", "tls", "nenhuma"] as const;

/** A conta que envia os avisos. No máximo uma linha; sem ela, nada é enviado. */
export const contaEmail = pgTable(
  "conta_email",
  {
    id: integer("id").primaryKey().default(1),
    servidor: text("servidor").notNull(),
    porta: integer("porta").notNull(),
    seguranca: text("seguranca", { enum: SEGURANCAS_EMAIL }).notNull(),
    usuario: text("usuario").notNull(),
    /** Cifrada por lib/email.ts. Vazia quando o servidor não pede. */
    senhaCifrada: text("senha_cifrada"),
    remetente: text("remetente").notNull(),
  },
  (t) => [check("conta_email_linha_unica", sql`${t.id} = 1`)],
);

/** Fila de e-mails: a tela e as regras escrevem, o worker envia. */
export const avisos = pgTable(
  "avisos",
  {
    id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
    criadoEm: instante("criado_em").notNull().defaultNow(),
    assunto: text("assunto").notNull(),
    texto: text("texto").notNull(),
    enviadoEm: instante("enviado_em"),
    tentativas: integer("tentativas").notNull().default(0),
    proximaEm: instante("proxima_em").notNull().defaultNow(),
    erro: text("erro"),
  },
  (t) => [index("avisos_criado_em").on(t.criadoEm)],
);

/** O que já virou aviso, para não repetir. */
export const avisados = pgTable(
  "avisados",
  {
    tipo: text("tipo", { enum: ["bloqueio", "grave"] }).notNull(),
    referencia: text("referencia").notNull(),
    quando: instante("quando").notNull(),
  },
  (t) => [primaryKey({ columns: [t.tipo, t.referencia, t.quando] })],
);
