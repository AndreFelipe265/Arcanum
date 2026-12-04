# 🔮 Arcanum — Cofre Seguro de Senhas (100% Local e Ultraleve)

O **Arcanum** é um cofre e gerenciador de senhas com interface escura em base roxa, projetado para rodar **exclusivamente no seu computador**, com foco em **criptografia forte**, **proteção contra perda de dados** e **consumo mínimo de recursos** (~25 MB de RAM e ~0% de CPU em repouso).

---

## ✨ Principais destaques

- 🔮 **Tema Arcano Roxo**: interface web escura em tons de violeta e roxo, responsiva e sem frameworks pesados.
- 🔒 **Criptografia autenticada (`AES-256-GCM` + `PBKDF2-HMAC-SHA512`)**: chave derivada com 100.000 iterações e *salt* de 32 bytes; cada credencial usa IV único de 12 bytes e Tag de Autenticação de 16 bytes. Nenhuma senha é salva em texto claro.
- 💾 **Proteção contra perda de dados**:
  - Banco **SQLite em modo WAL** (*Write-Ahead Logging*), resistente a quedas de energia.
  - **Backups automáticos rotativos**: a cada alteração, o sistema grava uma cópia datada na pasta local `./backups/`.
  - **Download do cofre cifrado (`.vault`)**: baixe uma cópia blindada para guardar em pendrive ou nuvem pessoal.
- ⚡ **Ultraleve e zero dependências externas**: usa exclusivamente módulos nativos do Node.js (`node:sqlite`, `node:crypto`, `node:http`). Sem Electron e sem `node_modules`.
- 🌐 **100% offline e isolado**: servidor vinculado estritamente a `127.0.0.1` (loopback). Zero telemetria e zero acesso externo.
- 🎲 **Gerador de senhas seguras**: geração criptográfica com `crypto.getRandomValues` / `node:crypto`.
- ⏳ **Bloqueio automático por inatividade**: remove a chave derivada da memória após 15 minutos sem uso (configurável).

---

## 🚀 Como executar

### Pré-requisitos

- **Node.js `>= 22.13.0`** (recomendado Node.js 24 LTS) — necessário para o módulo nativo `node:sqlite`.
- Nenhuma instalação de pacotes (`npm install`) é necessária.

### 1. Clonar e iniciar

```bash
git clone https://github.com/AndreFelipe265/arcanum.git
cd arcanum
./iniciar.sh
```

> **Alternativa universal (Linux, macOS ou Windows):**
>
> ```bash
> npm start
> ```
>
> Em seguida, abra o navegador em `http://127.0.0.1:3333`.

O script `./iniciar.sh` sobe o servidor em segundo plano e abre o navegador automaticamente no Linux (`xdg-open`).

### 2. Primeiro acesso

- Crie a sua **Senha Mestra** (mínimo de 6 caracteres; recomenda-se uma frase forte).
- ⚠️ **Importante:** o Arcanum segue arquitetura *zero-knowledge* e não salva a Senha Mestra nem envia dados para nuvem. Se você esquecer a Senha Mestra, não há recuperação possível.

### 3. Encerrar o servidor

Se iniciou via `./iniciar.sh`:

```bash
./parar.sh
```

### Variáveis de ambiente opcionais

O sistema funciona direto com os valores padrão. Caso queira personalizar porta ou pastas locais, copie `.env.example` para `.env` (bloqueado no `.gitignore`) ou passe as variáveis no terminal:

```bash
PORT=3333 ARCANUM_DATA_DIR=./data ARCANUM_BACKUP_DIR=./backups npm start
```

---

## 💻 Uso pelo terminal (CLI)

Você também pode gerenciar o cofre direto pelo terminal sem abrir o navegador:

```bash
node cli.js status          # Estado do cofre e quantidade de registros
node cli.js list            # Lista todas as credenciais cadastradas
node cli.js get <termo>     # Consulta uma credencial específica
node cli.js add             # Cadastra uma nova senha interativamente
node cli.js gen 24          # Gera uma senha forte de 24 caracteres
node cli.js backup          # Cria um backup imediato em ./backups/
```

---

## 🧪 Como testar

A suíte automatizada usa o runner nativo do Node.js (`node:test`) e executa sempre em diretórios temporários isolados (`os.tmpdir()`), **nunca tocando no seu cofre real em `./data/`**:

```bash
npm run check   # Verificação de sintaxe de todos os scripts
npm test        # Testes unitários, criptográficos, HTTP e de segurança
```

---

## 📁 Estrutura do projeto

```text
.
├── server.js               # Servidor HTTP local (127.0.0.1), sessões em RAM e API REST
├── database.js             # SQLite (WAL), PBKDF2-HMAC-SHA512, AES-256-GCM e backups rotativos
├── cli.js                  # Interface de linha de comando
├── iniciar.sh / parar.sh   # Scripts de inicialização e encerramento limpo no Linux
├── public/                 # Interface web estática (HTML5, CSS3 em base roxa, Vanilla JS)
├── tests/                  # Suíte de testes isolados (núcleo criptográfico e API HTTP)
├── docs/                   # Documentação viva (visão, requisitos, arquitetura, ADRs e riscos)
├── .github/                # CI de higiene + testes, templates de PR e issues
├── AGENTS.md               # Contrato técnico e armadilhas para pessoas e assistentes de IA
├── CONTRIBUTING.md         # Guia de ramos, commits e Pull Requests
├── SECURITY.md             # Política de reporte privado de vulnerabilidades
└── LICENSE                 # Licença MIT
```

> Os diretórios `data/` (banco `vault.db`) e `backups/` são criados localmente no primeiro uso e estão bloqueados no `.gitignore` e na CI para nunca serem versionados.

---

## 📚 Documentação e segurança

- Visão do produto: [`docs/01-visao-do-produto.md`](docs/01-visao-do-produto.md)
- Requisitos (`RF`, `RNF`) e regras de negócio (`RN`): [`docs/02-requisitos.md`](docs/02-requisitos.md)
- Arquitetura, decisões (`ADR`), controles de segurança e riscos: [`docs/03-arquitetura.md`](docs/03-arquitetura.md)
- Reporte privado de vulnerabilidades: [`SECURITY.md`](SECURITY.md)
- Como contribuir: [`CONTRIBUTING.md`](CONTRIBUTING.md)

---

## 📄 Licença

Distribuído sob a licença **MIT**. Veja [`LICENSE`](LICENSE) para mais detalhes.
