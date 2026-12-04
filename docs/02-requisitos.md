# 02 — Requisitos e regras de negócio

Cada requisito e regra possui um identificador estável para rastreabilidade em commits, testes e decisões de
arquitetura.

## Requisitos funcionais (RF)

| ID | Descrição |
|---|---|
| **RF01** | Permitir a inicialização única do cofre com uma Senha Mestra e o desbloqueio/bloqueio posterior por sessão. |
| **RF02** | Permitir criar, listar, buscar, filtrar por categoria/favorito, editar e excluir credenciais (título, usuário, senha, URL, categoria, notas e favorito). |
| **RF03** | Permitir alterar a Senha Mestra re-criptografando todas as entradas existentes de forma atômica. |
| **RF04** | Gerar backups automáticos rotativos do banco após alterações e permitir restaurar um backup anterior. |
| **RF05** | Permitir baixar uma cópia do arquivo cifrado (`.vault`), exportar credenciais em JSON e importar entradas de um JSON. |
| **RF06** | Disponibilizar gerador de senhas criptograficamente seguras com parâmetros configuráveis (comprimento e conjuntos de caracteres). |
| **RF07** | Permitir operar o cofre também pela linha de comando (`cli.js`) para status, listagem, consulta, cadastro, geração e backup. |

## Requisitos não funcionais (RNF)

| ID | Descrição e critério verificável |
|---|---|
| **RNF01** | **Confidencialidade e integridade:** derivação de chave com `PBKDF2-HMAC-SHA512` (100.000 iterações, salt de 32 bytes) e cifragem `AES-256-GCM` com IV único de 12 bytes e validação da Auth Tag de 16 bytes; nenhum campo de credencial pode aparecer em claro no SQLite. |
| **RNF02** | **Durabilidade:** SQLite em modo `WAL` (`PRAGMA journal_mode = WAL`) com `wal_checkpoint(TRUNCATE)` antes de cada cópia de backup. |
| **RNF03** | **Isolamento e autorização:** servidor HTTP vinculado estritamente a `127.0.0.1`, rotas protegidas exigindo `Bearer` token válido em memória (HTTP `401` sem token) e revogação imediata no bloqueio manual ou por inatividade. |
| **RNF04** | **Proteção de arquivos estáticos:** bloquear qualquer tentativa de *directory traversal* fora da pasta `public/` (HTTP `403` ou `404`). |
| **RNF05** | **Leveza e zero dependências:** executar usando exclusivamente módulos nativos do Node.js `>= 22.13.0`, sem bibliotecas de terceiros em produção. |
| **RNF06** | **Isolamento de testes:** a suíte automatizada deve usar diretórios temporários via variáveis de ambiente, sem nunca tocar em `./data/` ou `./backups/`. |

## Regras de negócio (RN)

| ID | Regra e motivo |
|---|---|
| **RN01** | A Senha Mestra deve ter no mínimo 6 caracteres e não pode ser recuperada se perdida. *Motivo:* a chave nunca é gravada no disco (*zero-knowledge*). |
| **RN02** | Toda credencial exige um título/serviço não vazio. *Motivo:* evitar registros órfãos sem identificação na busca e listagem. |
| **RN03** | O cofre bloqueia automaticamente após período de inatividade (padrão de 15 minutos, configurável). *Motivo:* reduzir exposição da chave derivada em RAM caso o computador fique destravado. |
| **RN04** | A política de retenção mantém no máximo `ARCANUM_MAX_BACKUPS` (padrão 15) cópias automáticas mais recentes, removendo as mais antigas. *Motivo:* proteger contra perdas sem crescer indefinidamente em disco. |
| **RN05** | O token de sessão da interface web fica apenas em `sessionStorage`, nunca em `localStorage`. *Motivo:* encerrar a sessão automaticamente ao fechar a aba do navegador. |
