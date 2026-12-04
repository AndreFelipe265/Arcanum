# Política de segurança

## Como reportar uma vulnerabilidade

**Não abra uma issue pública.** Como o Arcanum é um cofre de senhas, divulgar uma falha antes da correção expõe quem usa o projeto.

Use o reporte privado do GitHub: aba **Security** › **Advisories** › **Report a vulnerability**.

Inclua, se puder:

- qual arquivo ou endpoint é afetado e em qual versão do Node.js o problema ocorre;
- os passos mínimos para reproduzir com dados fictícios;
- o impacto esperado (por exemplo: vazamento em memória, falha na autenticação da sessão, adulteração não detectada).

## Garantias de segurança cobertas por testes

Os controles de criptografia, autenticação e isolamento local estão documentados e ligados aos testes automatizados em [`docs/03-arquitetura.md`](docs/03-arquitetura.md#controles-de-segurança-e-verificação).

## Segredos e dados pessoais

- Nenhum banco de senhas (`data/`, `*.db`, `*.vault`), backup (`backups/`) ou arquivo `.env` é versionado.
- Se você encontrar qualquer segredo ou dado pessoal acidentalmente presente no histórico, reporte pelo canal privado acima. Qualquer credencial exposta deve ser **revogada e trocada imediatamente** antes de limpar o histórico.
