# Como contribuir com o Arcanum

> **Antes do primeiro commit, leia [`AGENTS.md`](AGENTS.md).** Ele traz as regras inegociáveis, a arquitetura,
> o limite de cada camada e as armadilhas conhecidas do projeto.

## Ambiente de desenvolvimento

Requisitos: **Node.js `>= 22.13.0`** (recomendado Node 24 LTS). Não há `npm install` de dependências externas.

```bash
# Conferir sintaxe de todos os módulos
npm run check

# Rodar a suíte de testes (isolada em diretório temporário)
npm test

# Iniciar o servidor local
npm start
```

## Ramos

Mantenha `main` sempre funcional. Crie um ramo descritivo a partir da `main` atualizada:

| Prefixo | Uso | Exemplo |
|---|---|---|
| `feat/` | Nova funcionalidade | `feat/busca-por-tags` |
| `fix/` | Correção de defeito | `fix/colisao-nome-backup` |
| `docs/` | Somente documentação | `docs/atualiza-arquitetura` |
| `test/` | Somente testes | `test/adulteracao-gcm` |
| `chore/` | Manutenção, CI e configuração | `chore/ci-higiene` |

## Commits

Formato: `<tipo>: <o que mudou e por quê>`

Tipos aceitos: `feat`, `fix`, `docs`, `test`, `refactor`, `perf`, `chore`, `ci`.

Escreva em português e explique **o porquê** no corpo do commit (o "o quê" já aparece no diff). Cite os
identificadores de requisito ou ADR quando aplicável (`RF`, `RNF`, `RN`, `ADR`):

```text
fix: incluir milissegundos no nome do backup rotativo

Backups criados dentro do mesmo segundo sobrescreviam o arquivo anterior,
comprometendo a restauração durante importações rápidas.

Refs RF04, RNF02
```

Não inclua trailers de coautoria ou assinatura de ferramentas de IA nos commits.

## Pull Requests

1. Abra a partir de um ramo dedicado e pequeno (prefira mudanças focadas a PRs extensos).
2. Preencha o modelo em `.github/pull_request_template.md`: o que muda, o que não muda e como testar.
3. Para fechar uma issue automaticamente no merge, use a palavra-chave em inglês: `Closes #N`.
4. Aguarde todos os checks da CI (higiene + testes) ficarem verdes antes do merge.

## Definition of Done

- [ ] Sintaxe e testes passando (`npm run check && npm test`)
- [ ] Teste automatizado cobrindo o comportamento novo ou a correção
- [ ] Autorização e criptografia mantidas no servidor (nunca na interface)
- [ ] Documentação (`docs/`, `README.md`, `AGENTS.md`) atualizada no mesmo PR se afetada
- [ ] Nenhum dado real, arquivo de cofre (`data/`, `*.db`, `*.vault`) ou segredo adicionado
