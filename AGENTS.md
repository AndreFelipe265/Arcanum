# AGENTS.md — contrato do projeto para pessoas e assistentes de IA

> **Leia este arquivo inteiro antes de alterar qualquer código ou documentação.**
>
> O Arcanum é um cofre de senhas pessoal, 100% local e público no GitHub. Este contrato registra as regras
> inegociáveis, a arquitetura, as convenções e as armadilhas já aprendidas para manter o repositório seguro,
> leve e coerente ao longo do tempo — tanto para quem desenvolve quanto para qualquer assistente de IA.

---

## 1. O que é o projeto

O **Arcanum** é um gerenciador/cofre de senhas 100% offline, projetado para rodar exclusivamente na máquina do
usuário com consumo mínimo de memória (~25 MB de RAM, 0% de CPU em repouso) e proteção contra perda de dados.

Ele não é um aplicativo Electron, não sincroniza com nuvem própria e não usa dependências externas em tempo de
execução. O núcleo técnico é o equilíbrio entre **criptografia autenticada local (`AES-256-GCM` + `PBKDF2-HMAC-SHA512`)**,
**persistência resistente a falhas (`SQLite WAL` + backups rotativos)** e **zero dependências de terceiros**.

A visão completa do produto está em [`docs/01-visao-do-produto.md`](docs/01-visao-do-produto.md).

---

## 2. Regras inegociáveis

Violar qualquer uma destas regras reprova o Pull Request:

1. **Nada pessoal ou real no repositório.** Nenhum arquivo de cofre (`data/`, `*.db`, `*.vault`, `*.sqlite`),
   nenhum backup (`backups/`), nenhum `.env`, nenhuma senha real, nenhum token e nenhum dado pessoal em
   código, comentário, teste ou documentação. O repositório é público e o histórico Git não se apaga de
   verdade depois de publicado.
2. **Commits sem menção ou coautoria de IA.** Nunca adicione `Co-Authored-By` de assistente de IA,
   `Generated with` ou assinatura de ferramenta no commit, título ou descrição de PR. O histórico pertence
   exclusivamente ao autor/colaboradores humanos.
3. **Zero dependências externas no produto.** O Arcanum usa exclusivamente módulos nativos do Node.js
   (`node:http`, `node:crypto`, `node:sqlite`, `node:fs`, `node:path`) e Vanilla JS/CSS no navegador.
   Adicionar dependência exige ADR justificando por que a biblioteca padrão não atende e conferência de
   licença compatível com MIT.
4. **Servidor restrito ao loopback (`127.0.0.1`).** Nunca altere `HOST` para `0.0.0.0` ou exponha o servidor
   na rede local. O cofre é estritamente local.
5. **Autorização e criptografia ficam no servidor.** A interface (`public/`) apenas exibe e coleta; toda
   validação de token de sessão, derivação de chave e cifragem acontece em `server.js` e `database.js`.
6. **Testes nunca tocam em `./data/` ou `./backups/`.** Todo teste automatizado deve usar diretórios
   temporários (`os.tmpdir()`) via `ARCANUM_DATA_DIR` e `ARCANUM_BACKUP_DIR`. O usuário pode ter um cofre
   real na pasta `./data/` da máquina local.
7. **Consultas SQL sempre parametrizadas.** Nunca monte queries em `database.js` com interpolação de texto
   (`${...}`) ou concatenação. Use sempre placeholders (`?`).
8. **Segredo ou senha nunca é impresso em log ou saída de teste.** Em testes, gere senhas descartáveis via
   `crypto.randomBytes(...)` em vez de literais fixos que pareçam credenciais.

---

## 3. Arquitetura e mapa de responsabilidades

```text
[ Navegador (public/) ] ── HTTP (127.0.0.1) ──▶ [ server.js ] ──▶ [ database.js ] ──▶ [ SQLite WAL ]
[ Terminal  (cli.js)  ] ─────────────────────────────────────────▶ [ database.js ] ──▶ [ backups/   ]
```

| Camada / Arquivo | Responsabilidade | O que NÃO faz |
|---|---|---|
| `database.js` | SQLite (modo WAL), `PBKDF2`, `AES-256-GCM`, CRUD cifrado, backups rotativos e restauração | Não conhece HTTP, sessões, tokens nem DOM |
| `server.js` | Servidor HTTP em `127.0.0.1`, sessões em RAM com auto-bloqueio, API REST e arquivos estáticos | Não executa SQL direto nem cifra dados fora de `database.js` |
| `cli.js` | Operações interativas pelo terminal reutilizando `database.js` | Não mantém servidor de pé nem duplica criptografia |
| `public/` (`index.html`, `style.css`, `app.js`) | Interface web (tema Arcanum roxo), busca/filtro local, cópia rápida e gerador via Web Crypto | Não armazena senha mestra, não acessa disco e não decide autorização |
| `iniciar.sh` / `parar.sh` | Controle do processo local em segundo plano (PID/log em `data/`) | Não contém lógica de negócio nem credenciais |
| `tests/` | Testes unitários, integração HTTP e verificações derivadas em pasta temporária | Nunca lê nem modifica `./data/` ou `./backups/` |
| `docs/` | Documentação viva: visão, requisitos (`RF`/`RNF`/`RN`), arquitetura e ADRs | Não guarda credenciais nem dados reais |

**Stack fixa:** Node.js `>= 22.13.0` (`node:sqlite`, `node:crypto`, `node:http`, `node:test`), HTML5/CSS3/Vanilla JS.
Não troque a stack por conta própria — trocar exige uma ADR em `docs/03-arquitetura.md`.

---

## 4. Convenções de código e Git

- **Idioma:** documentação, comentários, mensagens da interface, commits e PRs em português; identificadores
  técnicos e nomes de funções/variáveis em inglês (como já adotado no código existente). Não misture idiomas
  no mesmo identificador.
- **Estilo:** segue `.editorconfig` (UTF-8, LF, 2 espaços para JS/HTML/CSS/JSON/YAML, 4 espaços para `.sh`).
  Não reformate arquivos fora do escopo da tarefa.
- **Commits:** formato `<tipo>: <o que mudou e por quê>` (`feat`, `fix`, `docs`, `test`, `refactor`, `chore`,
  `ci`), com corpo explicando o motivo e citando os identificadores (`RF`, `RNF`, `RN`, `ADR`) quando aplicável.
- **Ramos:** `feat/<descricao>`, `fix/<descricao>`, `docs/<descricao>`, `chore/<descricao>` a partir de `main`.
- **Verificação obrigatória antes de commitar:**

```bash
npm run check
npm test
```

---

## 5. Trabalhando com assistentes de IA

- Aponte o assistente para este `AGENTS.md` e para o requisito correspondente em `docs/02-requisitos.md`.
- Peça alterações cirúrgicas em vez de reescrever arquivos inteiros.
- Exija teste automatizado junto de qualquer mudança em regra de negócio, criptografia ou rota HTTP.
- Revise o `git diff` inteiro antes de commitar — especialmente para garantir que nenhum dado pessoal ou
  arquivo de `data/` entrou no índice.

---

## 6. Armadilhas conhecidas

- **Backups criados dentro do mesmo segundo sobrescreviam o anterior.** *Sintoma:* restaurar um snapshot logo
  após outra escrita devolvia o estado mais novo em vez do anterior. *Causa:* o nome `arcanum_backup_YYYY-MM-DD_HH-MM-SS.db`
  tinha resolução só de segundos. *Solução:* incluir milissegundos e sufixo aleatório em caso de colisão em
  `createRollingBackup()` (`database.js`), coberto pelo teste `RF04/RNF02` em `tests/vault.test.js`.
- **Fim de linha CRLF quebra `iniciar.sh` e `parar.sh` no Linux.** *Sintoma:* erro `no such file or directory`
  ou `\r: command not found` apontando para um script que existe. *Causa:* editor no Windows gravou CRLF e o
  shebang virou `#!/usr/bin/env bash\r`. *Solução:* `.gitattributes` fixa `eol=lf` em `*.sh`.
- **Testes rodando contra `./data/vault.db` podem destruir o cofre real do usuário.** *Causa:* `database.js` usa
  `./data` por padrão. *Solução:* todo teste define `ARCANUM_DATA_DIR` e `ARCANUM_BACKUP_DIR` apontando para
  um diretório criado com `fs.mkdtempSync(path.join(os.tmpdir(), ...))` antes de importar `database.js`.
- **`node:sqlite` exige Node.js moderno (`>= 22.13.0`).** *Sintoma:* `Cannot find module 'node:sqlite'` ou aviso
  experimental em versões antigas do Node 20/22. *Solução:* manter `engines.node` em `package.json` e usar
  Node 24 na CI.
- **Arquivos `.directory` do KDE / gerenciadores de arquivo.** *Sintoma:* arquivo oculto com preferências da
  pasta aparece como untracked no Linux/KDE. *Solução:* `.directory` está bloqueado no `.gitignore` e na CI de
  higiene.

---

## 7. Onde encontrar o resto

| Preciso de… | Onde está |
|---|---|
| Como instalar, rodar e usar no dia a dia | [`README.md`](README.md) |
| Problema, público, escopo e fora de escopo | [`docs/01-visao-do-produto.md`](docs/01-visao-do-produto.md) |
| Requisitos (`RF`, `RNF`) e regras de negócio (`RN`) | [`docs/02-requisitos.md`](docs/02-requisitos.md) |
| Arquitetura, modelo de dados, ADRs, segurança e riscos | [`docs/03-arquitetura.md`](docs/03-arquitetura.md) |
| Fluxo de ramos, commits e Pull Requests | [`CONTRIBUTING.md`](CONTRIBUTING.md) |
| Reporte privado de vulnerabilidades | [`SECURITY.md`](SECURITY.md) |

> **Este arquivo é vivo.** Toda regra nova, mudança de arquitetura ou armadilha descoberta entra aqui no mesmo
> Pull Request que a originou.
