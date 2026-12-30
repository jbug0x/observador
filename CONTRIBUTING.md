# Como contribuir

Obrigado pelo interesse no Observador. Relatos de erro, ideias, documentação, traduções e código são bem-vindos.

## Antes de tudo: não publique dados reais

Logs do Windows contêm dados pessoais e informações da sua rede. **Nunca** inclua em issues, pull requests, testes ou imagens:

- nomes de usuários, máquinas, servidores ou domínios reais;
- IPs e SIDs reais;
- arquivos `.evtx`, tokens, senhas ou certificados.

Use dados fictícios: domínio `exemplo.local`, usuário `maria.teste`, máquina `PC-001` e IPs da faixa `192.0.2.0/24`.

Falhas de segurança não devem ser relatadas em issue pública. Veja [SECURITY.md](SECURITY.md).

## Princípios

Uma contribuição precisa respeitar estes pontos:

1. **O Observador só observa.** Não são aceitas funções que alterem os servidores monitorados.
2. **Nada específico de uma organização.** O que varia de um lugar para outro vira configuração.
3. **Funciona sem internet.** Sem CDN, telemetria ou serviço externo obrigatório.
4. **Coleta mínima.** Todo evento ou campo novo precisa de uma utilidade clara.
5. **O agente é simples.** Ele roda em servidores críticos, então cada dependência precisa ser justificada.

## Relatar um erro ou sugerir algo

Procure antes uma issue parecida. Para erros, informe a versão do Observador, a versão do Windows Server, os passos, o que esperava e o que aconteceu. Para mudanças grandes, abra uma issue para conversar antes de escrever código.

## Enviar uma mudança

1. Crie um fork e um branch a partir de `main`.
2. Faça uma mudança por pull request.
3. Inclua testes para comportamento novo ou corrigido.
4. Atualize a documentação no mesmo pull request.
5. Explique o que mudou, o motivo e como testou.

## Ambiente de desenvolvimento

### Servidor

Requisitos: Node 24, pnpm e Docker. Na pasta `servidor/`:

1. Copie `.env.example` para `.env` e troque a senha nos dois lugares.
2. Rode:

```bash
pnpm install
docker compose up -d
pnpm db:migrar
pnpm dev
```

O sistema abre em http://localhost:3040. Para criar o primeiro administrador, ou recuperar o acesso dele:

```bash
pnpm admin:criar <login> "<Nome>"
```

O comando mostra uma senha temporária, trocada no primeiro acesso. Para ver as telas sem um servidor Windows, carregue eventos inventados (só funciona em banco local):

```bash
pnpm dados:ficticios
```

Para cadastrar um servidor e receber o token do agente, use a tela **Configurações** ou:

```bash
pnpm servidor:criar DC01
```

Antes de enviar uma mudança, rode:

```bash
pnpm typecheck
pnpm lint
pnpm test
```

Os testes usam um banco separado, `observador_teste`, que é **apagado a cada execução**.

Depois de mudar `src/db/schema.ts`, gere a migração com `pnpm db:gerar --name <nome>` e confira o SQL. A tabela `eventos` é particionada, o que o Drizzle não gera sozinho.

### Agente

Requisitos: Windows e Go 1.27. Na pasta `agente/`:

```powershell
go vet ./...
go test ./...
go build -trimpath -ldflags "-s -w" -o observador-agente.exe .
```

Os testes só leem o log *System*, então não precisam de administrador. O log *Security* precisa.

Para testar com o servidor local, crie um `agente.yaml` com `servidor: http://localhost:3040` e o token de `pnpm servidor:criar`, e rode com `-config`. Guarde esses arquivos fora do repositório.

## Convenções

- **Idioma:** português na documentação, na interface e nos nomes do domínio do problema (`bloqueios`, `servidores`). Issues em inglês também são aceitas.
- **Commits:** curtos, no imperativo: `Adiciona filtro por servidor`.
- **Go:** formatado com `gofmt`.
- **TypeScript:** sem erros de tipo nem do ESLint.
- **Eventos do Windows:** identificados por canal, provedor e ID, com link para a documentação da Microsoft.
- **Grupos conhecidos:** identificados pelo SID, nunca pelo nome.

## Novos perfis de coleta

Um perfil diz quais eventos coletar para um tipo de servidor. Para propor um, informe os eventos, a política de auditoria necessária, os campos usados, o volume esperado e o que a tela mostrará.

## Licença das contribuições

Ao contribuir, você declara que pode ceder esse código e concorda em publicá-lo sob a licença do projeto, a [AGPL-3.0](LICENSE).
