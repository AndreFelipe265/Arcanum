# 01 — Visão do produto

## Problema

Muitas pessoas precisam guardar dezenas de credenciais de forma segura sem depender de serviços pagos em
nuvem, sem expor seus dados a terceiros e sem instalar aplicativos pesados (como clientes baseados em
Electron) que consomem centenas de megabytes de RAM em segundo plano. Ao mesmo tempo, soluções locais simples
demais (como planilhas ou arquivos de texto) oferecem alto risco de vazamento ou corrupção acidental.

## Solução

O **Arcanum** é um cofre de senhas pessoal, 100% local e offline, construído exclusivamente sobre recursos
nativos do Node.js e SQLite. Ele combina criptografia autenticada (`AES-256-GCM`), derivação resistente de
chave (`PBKDF2-HMAC-SHA512`), interface web escura em tema roxo e backups rotativos automáticos, rodando com
consumo mínimo de recursos (~25 MB de RAM e ~0% de CPU em repouso).

## Público-alvo

- Pessoas que desejam controle total sobre o arquivo físico de suas senhas no próprio computador.
- Desenvolvedores e estudantes de computação que valorizam transparência criptográfica, código auditável e
  zero dependências externas.

## Objetivos mensuráveis

- **Privacidade total:** zero conexões externas e servidor vinculado exclusivamente a `127.0.0.1`.
- **Baixo consumo:** execução nativa sem dependências externas, iniciando em menos de 1 segundo.
- **Proteção contra perda de dados:** persistência atômica (SQLite em modo WAL) + backup automático a cada
  alteração + exportação em 1 clique do cofre cifrado (`.vault`).

## Escopo

- Configuração inicial com Senha Mestra e desbloqueio por sessão temporária em memória.
- Cadastro, consulta, edição, busca, categorização, favoritos e exclusão de credenciais cifradas.
- Gerador de senhas fortes baseado em CSPRNG (`crypto.getRandomValues` / `node:crypto`).
- Alteração de Senha Mestra com re-criptografia atômica das entradas.
- Backups automáticos rotativos, restauração, download do `.vault` cifrado e exportação/importação JSON.
- Interface web local (SPA) e interface de linha de comando (`cli.js`).

## Fora de escopo

- Sincronização em nuvem gerenciada por servidor próprio.
- Acesso remoto pela rede local ou internet.
- Extensão de preenchimento automático para navegadores (nesta versão).
- Recuperação de Senha Mestra perdida (por design *zero-knowledge*).
