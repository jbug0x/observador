# Protocolo do agente

**Versão:** 1. Ainda pode mudar até a primeira versão publicada.

O agente envia dados por HTTPS, em JSON. O servidor só confirma o recebimento: a resposta nunca traz comandos nem configuração.

## Regras gerais

- **Autenticação:** `Authorization: Bearer obs_...`. O servidor de origem é identificado pelo token.
- **Compressão:** `Content-Encoding: gzip`, opcional e recomendada.
- **Limites:** 2 MB na rede, 16 MB depois de descomprimir, 500 eventos por lote e 600 mensagens por minuto para cada servidor. O pulso tem limite próprio, de 120 por minuto.
- **Horários:** ISO 8601 com fuso, como `2026-01-15T12:00:00.123Z`. A precisão guardada é de milissegundos.

## `POST /api/v1/agente/eventos`

```json
{
  "eventos": [
    {
      "canal": "Security",
      "provedor": "Microsoft-Windows-Security-Auditing",
      "id": 4740,
      "registro": 123456,
      "ocorrido_em": "2026-01-15T12:00:00.123Z",
      "dados": {
        "TargetUserName": "maria.teste",
        "TargetDomainName": "PC-001"
      }
    }
  ]
}
```

- `registro` é o `EventRecordID`.
- `dados` traz os campos do evento com os nomes originais do Windows, sempre como texto. São guardados até 60 campos, de até 4.000 caracteres cada. O excedente é cortado.

Resposta `200`:

```json
{ "gravados": 1, "repetidos": 0, "rejeitados": [{ "posicao": 3, "motivo": "vencido" }] }
```

| Motivo | Significado |
|---|---|
| `formato` | Evento fora do formato |
| `vencido` | Mais antigo que o prazo de retenção |
| `futuro` | Mais de 24 horas à frente: relógio errado na origem |

`posicao` começa em zero. Eventos rejeitados não devem ser reenviados: o agente os registra no próprio log e segue. Servidor, canal, registro e horário identificam um evento, então reenviar um lote não duplica dados.

## `POST /api/v1/agente/sinal`

Enviado uma vez por minuto.

```json
{
  "versao": "0.1.0",
  "perfil": "controlador-de-dominio",
  "canais": [
    {
      "canal": "Security",
      "modo": "circular",
      "tamanho_bytes": 900000000,
      "maximo_bytes": 1073741824,
      "registro_enviado": 123456,
      "registro_ultimo": 123460,
      "erro": null
    }
  ],
  "saude": {
    "cpu_percentual": 12.5,
    "memoria_total_bytes": 17179869184,
    "memoria_livre_bytes": 8589934592,
    "discos": [{ "nome": "C:", "total_bytes": 500000000000, "livre_bytes": 200000000000 }],
    "servicos": [{ "nome": "NTDS", "estado": "em_execucao" }]
  },
  "lacunas": [
    { "canal": "Security", "inicio": "2026-01-10T00:00:00Z", "fim": "2026-01-11T00:00:00Z" }
  ]
}
```

- `modo` é `circular`, `retain`, `autobackup` ou `desconhecido`.
- `erro` diz por que o agente não consegue ler o canal, como falta de permissão. É opcional.
- Valores que não puderam ser medidos vão como `null`. `lacunas` é opcional.
- Resposta `200`: `{ "recebido": true }`.

## `POST /api/v1/agente/pulso`

Processador e memória, enviados a cada segundo para a tela ao vivo. É opcional: sem ele, a tela usa as medidas do sinal.

```json
{ "cpu_percentual": 12.5, "memoria_total_bytes": 17179869184, "memoria_livre_bytes": 8589934592 }
```

- O servidor guarda só o último minuto, em memória. Nada disso vai para o banco.
- O agente não reenvia um pulso que falhou. O próximo já traz a medida nova.
- Valores que não puderam ser medidos vão como `null`. Resposta `200`: `{ "recebido": true }`.

## Erros

O corpo traz `{ "erro": "..." }`.

| Código | Significado | O que o agente faz |
|---|---|---|
| `400`, `415` | Mensagem inválida | Registra o erro e não avança a leitura |
| `401` | Token inválido ou revogado | Registra o erro e tenta de novo em intervalos longos |
| `413` | Grande demais | Divide o lote |
| `429` | Muitas mensagens | Espera o tempo de `Retry-After` |
| `5xx` ou sem resposta | Falha no servidor | Tenta de novo com intervalos crescentes |

O agente só avança a leitura do log depois de uma resposta `200`.
