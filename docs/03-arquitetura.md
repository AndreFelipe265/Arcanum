# 03 — Arquitetura, decisões (ADRs) e riscos

## Visão geral

O Arcanum opera localmente em três camadas isoladas, sem dependências externas e sem tráfego de rede fora da
interface de *loopback*:

```mermaid
flowchart LR
    Web["Interface Web (public/)"] -->|"HTTP 127.0.0.1 + Bearer Token"| Server["Servidor HTTP (server.js)"]
    CLI["Terminal (cli.js)"] --> DB["Núcleo Criptográfico (database.js)"]
    Server --> DB
    DB -->|"SQLite WAL + AES-256-GCM"| Vault["data/vault.db"]
    DB -->|"Rolling Backup"| Backups["backups/arcanum_backup_*.db"]
```

## Modelo de dados (SQLite)

O arquivo `vault.db` (armazenado em `data/`, nunca versionado) contém três tabelas criadas em `database.js`:

- **`vault_meta`**: armazena o `salt` (32 bytes em hex) e um bloco de verificação cifrado (`verify_iv`,
  `verify_tag`, `verify_ciphertext`) contendo o marcador `ARCANUM_VALID`. A Senha Mestra e a chave derivada
  nunca são persistidas.
- **`vault_entries`**: armazena apenas `id`, `iv` (12 bytes), `tag` (16 bytes), `data` (JSON cifrado contendo
  título, usuário, senha, URL, categoria, notas e favorito) e timestamps (`created_at`, `updated_at`).
- **`vault_config`**: pares chave-valor de preferências locais (por exemplo, `autoLockMinutes`).

## Controles de segurança e verificação

| Controle | Requisito | Como está implementado | Teste que comprova |
|---|---|---|---|
| Cifragem autenticada + ausência de texto claro no disco | RNF01 | `AES-256-GCM` com IV único por gravação em `database.js` | `tests/vault.test.js` (`RF02/RNF01` e `RNF01`) |
| Rejeição de adulteração do banco | RNF01 | Verificação da Auth Tag GCM na descriptografia | `tests/vault.test.js` (`RNF01: detecta adulteração`) |
| Re-criptografia atômica na troca de Senha Mestra | RF03 | Transação SQL (`BEGIN`/`COMMIT`/`ROLLBACK`) em `changeMasterPassword` | `tests/vault.test.js` (`RF03`) |
| Autorização em todas as rotas protegidas | RNF03 | Middleware `authenticate(req)` antes das rotas `/api/*` privadas | `tests/server.test.js` (`RNF03`) |
| Revogação imediata ao bloquear | RNF03 | Remoção da entrada em `activeSessions` em `/api/lock` | `tests/server.test.js` (`RF01/RF02/RNF03`) |
| Vinculação estrita ao loopback | RNF03 | `HOST = '127.0.0.1'` fixo em `server.js` | `tests/server.test.js` (`Teste derivado`) |
| Proteção contra SQL Injection | RNF01 | Todas as consultas usam `db.prepare(...)` com `?` | `tests/server.test.js` (`Teste derivado`) |
| Proteção contra *Directory Traversal* | RNF04 | Normalização e checagem `startsWith(PUBLIC_DIR)` | `tests/server.test.js` (`RNF04`) |
| Backups rotativos e restauração fiel | RF04, RNF02 | `wal_checkpoint(TRUNCATE)` + nome com milissegundos + retenção | `tests/vault.test.js` (`RF04/RNF02`) |

---

## Registro de decisões arquiteturais (ADRs)

### ADR-001 — Node.js nativo sem dependências externas em vez de Electron ou frameworks

- **Contexto:** o usuário precisa de um cofre local com consumo mínimo de RAM/CPU e manutenção simples.
- **Alternativas:** (a) Electron + React (~250–500 MB de RAM e centenas de pacotes npm); (b) Python + Tkinter
  (exige biblioteca gráfica Tk e pacote `cryptography` externo); (c) Node.js `>= 22.13` com `node:sqlite`,
  `node:crypto` e `node:http` + SPA em Vanilla JS.
- **Decisão:** opção (c).
- **Consequências:** consumo ~25 MB de RAM, zero superfície de ataque de terceiros (`node_modules` vazio),
  mas exige Node.js `>= 22.13.0` na máquina.

### ADR-002 — AES-256-GCM com PBKDF2-HMAC-SHA512 (100.000 iterações)

- **Contexto:** o cofre precisa proteger confidencialidade e detectar qualquer alteração indevida no arquivo
  SQLite sem bibliotecas externas.
- **Alternativas:** (a) `AES-256-CBC` + HMAC manual; (b) `AES-256-GCM` nativo do `node:crypto` (OpenSSL);
  (c) Argon2id via módulo nativo C++ externo.
- **Decisão:** `AES-256-GCM` + `PBKDF2-HMAC-SHA512` (100.000 iterações) via `node:crypto`.
- **Consequências:** criptografia autenticada acelerada por hardware (AES-NI) e zero compilação nativa;
  quando `crypto.argon2` estiver estável em todas as LTS suportadas, pode ser adotado com migração de versão
  em `vault_meta`.

### ADR-003 — SQLite em modo WAL com backups rotativos automáticos

- **Contexto:** o usuário destacou o medo de perder senhas por falha do computador ou erro humano.
- **Decisão:** ativar `PRAGMA journal_mode = WAL` e gerar cópia após `wal_checkpoint(TRUNCATE)` a cada escrita,
  mantendo os últimos 15 arquivos em `backups/`.
- **Consequências:** alta resiliência contra quedas de energia e histórico instantâneo para restauração.
  Backups automáticos ficam na mesma máquina; por isso a interface oferece download do `.vault` cifrado para
  cópia externa (pendrive ou nuvem pessoal).

### ADR-004 — Isolamento por loopback (`127.0.0.1`) e sessão em memória

- **Contexto:** rodar interface web local sem expor o serviço na rede e sem exigir redigitar a senha a cada
  clique.
- **Decisão:** vincular `server.js` exclusivamente a `127.0.0.1` e manter a chave derivada apenas em um `Map`
  em RAM associado a um Bearer token aleatório de 256 bits, com expiração por inatividade (RN03).
- **Consequências:** nenhuma outra máquina da rede alcança a porta; ao bloquear ou encerrar o processo, a
  chave deixa de existir em memória.

---

## Registro de riscos

| Risco | Impacto | Mitigação | Situação atual |
|---|---|---|---|
| **R01 — Versionar `data/vault.db` ou backups num repositório público** | Crítico (exposição do cofre cifrado ou logs pessoais) | `.gitignore` bloqueia `data/`, `backups/`, `*.db`, `*.vault` e exportações JSON; job de higiene na CI bloqueia PRs que incluam esses arquivos | Mitigado |
| **R02 — Perda física do computador ou formatação** | Alto (perda definitiva das credenciais) | Backups rotativos locais + botão de download do `.vault` cifrado para guarda externa (pendrive/nuvem pessoal) | Mitigado (depende do usuário copiar o `.vault` periodicamente) |
| **R03 — Esquecimento da Senha Mestra** | Alto (impossível descriptografar os dados) | Aviso explícito na tela de configuração e no `README.md` recomendando guarda física segura da Senha Mestra | Aceito por design (*zero-knowledge*) |
| **R04 — Colisão de nome de backup em gravações rápidas** | Médio (sobrescrita silenciosa de snapshot anterior) | Timestamp com milissegundos + sufixo aleatório em `createRollingBackup()`, validado pelo teste `RF04/RNF02` | Encerrado |
| **R05 — Outro processo local ou malware na mesma máquina ler a RAM** | Médio | Auto-bloqueio por inatividade (RN03), bloqueio manual com 1 clique e `sessionStorage` no navegador | Mitigado no limite de aplicações locais |
