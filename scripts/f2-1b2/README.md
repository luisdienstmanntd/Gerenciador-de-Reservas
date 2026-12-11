# F2.1b.2a — normalizador SQL, manifesto e pareamento textual

Escopo (decisões D1–D9 do proprietário, `docs/F2.1b.2-proposta-pareamento-baseline.md` §12): normalizador SQL único e
conservador, manifesto L0 das migrations locais, pareamento textual com o histórico hospedado e saídas determinísticas.
**Não** executa SQL, não acessa banco nem rede, não usa o harness F4.0 (a 2b depende da X6, em PR do Codex).

## Arquivos
- `normalizador-sql.mjs` — analisador léxico estrito do PostgreSQL 17 (módulo puro). Níveis: L0 bytes, L1 fluxo de tokens
  (espaço ignorado), L2 (L1 sem comentários). Erra só para `diferente`/`nao_comparavel`; nunca afirma equivalência de efeito.
- `pareamento.mjs` — manifesto das migrations locais e pareamento com um arquivo de histórico (opcional, privado).
- `testes-normalizador.mjs`, `testes-pareamento.mjs` — testes `node:test` com dados sintéticos e os arquivos públicos de migrations.

## Uso
```
npm run test:f2-1b2
node scripts/f2-1b2/pareamento.mjs [--migracoes supabase/migrations] [--historico <json privado>] [--saida <dir>] [--commit <sha>]
```
`--saida` grava `resultado.json` (determinístico, JSON canônico), `execucao.json` (variável: datas, versão do Node, SHA-256 do
resultado) e `resumo-publico.json` (só contagens e categorias). `--historico` aponta para o arquivo privado de statements; o
resultado detalhado só pode ser gravado no repositório privado. O manifesto público das migrations locais está em
`docs/F2.1b.2a-manifesto-migrations.json`; os testes garantem que migrations já listadas não mudem.

## Regras léxicas implementadas (resumo)
Fronteiras de token preservadas (comentário = separador, nunca vazio); comentários de bloco aninhados; `''`/`""`; `E'…'` com
barra invertida; `U&`, `B`, `X`, `N`; dollar-quoted com corpo intacto (comentários internos contam); operadores por casamento
mais longo; literais separados por quebra de linha formam um literal (L2 estrito: não igual a `'abcd'`; a dobra é só
diagnóstico) e, sem quebra, a entrada é `nao_comparavel`. Rejeita (`nao_comparavel`, sem copiar trecho): literal, identificador,
comentário ou dollar-quote não terminado, UTF-8 inválido, NUL/controles, BOM (salvo `aceitarBom`), caractere desconhecido,
número ou parâmetro com lixo, `UESCAPE` inválido e qualquer menção a `standard_conforming_strings`.
