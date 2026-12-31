# Sincronização obrigatória entre computadores, GitHub e produção

- Esta regra vale para todo o projeto, em qualquer computador e com qualquer agente.
- Antes de alterar código, leia productlog.md por completo, consulte origin/main e confira branch, commit e alterações locais. Faça fetch e atualize a base sem descartar trabalho local. Nunca use uma cópia antiga de work/, backup ou release como base presumida.
- GitHub é a fonte oficial do código compartilhado. Todo trabalho deve ser commitado e enviado ao GitHub antes de encerrar a sessão ou trocar de computador. Trabalho incompleto deve ir para uma branch identificada, com estado e pendências registrados; não publicar trabalho incompleto em produção.
- Antes de integrar, atualize a branch com main, resolva conflitos preservando funcionalidades e execute as verificações pertinentes. Se main avançar durante o trabalho, revise a integração antes de publicar. Não usar force push em main nem sobrescrever alterações de outro computador.
- Produção deve corresponder aos artefatos de um commit identificado de main no GitHub. Registre commit, release, validação e pendências no histórico de publicação. Diferenças de arquivos gerados precisam ser reproduzíveis a partir desse commit.
- Deploy deve partir de checkout limpo desse commit, após push, validação e conferência das migrations necessárias. Confira novamente origin/main imediatamente antes de publicar; se avançou, interrompa a publicação antiga e reconcilie. Não fazer deploy de pasta antiga ou código exclusivo de um computador.
- Após deploy, confira a versão servida, os arquivos publicados e a atualização do service worker/cache; teste os fluxos afetados. Só declarar sincronizado após verificar. Em falha, registrar explicitamente a divergência e o próximo passo.
- Se produção e GitHub divergirem, preserve ambas as versões, compare e reconcilie funcionalidades antes de qualquer deploy. Não presumir que publicar main resolve: produção pode conter melhorias ainda não versionadas.
- Rollback deve ser explícito, justificado e registrado no GitHub, reconciliando main e produção; nunca restaurar silenciosamente uma versão antiga.
- Ao encerrar, informar branch/commit enviado, commit publicado (ou deploy pendente), verificações e pendências. A regra exige esse processo; não significa que já exista sincronização automática ou CI/CD configurado.


# Protocolo de continuidade entre IAs

Este protocolo complementa a regra acima. Objetivo: qualquer IA, em qualquer sessão ou máquina, deve ler o GitHub e continuar de onde a anterior parou, sem depender de arquivos locais, downloads, scratchpad, conversas anteriores ou memória de sessão. O repositório é **público**.

## Ordem de leitura (toda sessão, nesta ordem)

1. `AGENTS.md` (este arquivo) e `CLAUDE.md`.
2. `IA_ESTADO.md`: painel central. Contém fase atual, PRs, autorizações vigentes, bloqueios e a **próxima atividade exata**.
3. Estado remoto real: `git fetch origin`, SHA de `origin/main`, `git ls-remote --heads origin`, PRs abertos (`gh api repos/luisdienstmanntd/Gerenciador-de-Reservas/pulls?state=open`), branches de trabalho e resultados mais recentes da CI no HEAD relevante. **O GitHub prevalece sobre o painel.** Se divergirem, registre a divergência e investigue antes de agir.
4. Somente então: os checkpoints relevantes, inclusive os ainda não integrados nas branches/PRs remotos, e os arquivos estritamente necessários. Leia `productlog.md` por inteiro antes de alterar código (regra acima); para análise e documentação, basta consultar as entradas ligadas à tarefa.

Não carregue o histórico inteiro em toda sessão. Cada documento tem um papel único; não duplique informação, aponte para ela.

## Onde fica cada coisa

| Documento | Papel |
|---|---|
| `IA_ESTADO.md` | Painel central e atual (estado, não histórico). |
| `docs/checkpoints/CP-<fatia>-<agente>-<AAAAMMDD>.md` | Registro por atividade: o que foi feito, evidências, próxima ação. Modelo em `docs/checkpoints/MODELO.md`. |
| `productlog.md` | Decisões, pedidos, erros e aprendizados do produto (regras próprias neste arquivo). |
| `docs/F*.md` | Análises, propostas e planos de cada fatia. |
| `plano_de_ação.md` | Plano histórico da migração Firestore → Supabase (concluído; não é o roadmap atual). |

## Atualização obrigatória

- Ao **concluir** uma atividade, ao **interromper** o trabalho (inclusive por limite de créditos ou de contexto) ou ao **transferir** para outra IA, a IA atualiza o `IA_ESTADO.md` **e** o seu checkpoint, publica na sua branch e confere o estado remoto depois do push.
- Registre checkpoint também antes da primeira alteração, após cada marco verificável, antes de operação longa ou arriscada e quando perceber que o limite pode estar próximo. Não espere o fim: limites e quedas de conexão acontecem sem aviso.
- Trabalho incompleto deve possuir checkpoint persistido em branch remota identificada e, preferencialmente, PR draft. Identifique o estado como **WIP**, os testes que falham, o que não foi executado e o próximo passo. O painel central aprovado deve estar na main. Nunca apresente WIP como pronto.
- Edite no `IA_ESTADO.md` apenas o que mudou (campos do painel e o **próprio** bloco em "Registro por agente"). Em conflito de merge, preserve ambas as versões e reconcilie; nunca apague o registro de outra IA.
- O documento não contém o hash do commit que o grava; esse hash vem do Git.
- Resultados de teste sempre citam o commit testado; nunca atribua resultado a outro commit. Não declare nada "pronto" sem evidência real.

## Segurança do repositório público

- Nunca publique credenciais, tokens, dados pessoais, relatórios privados completos de auditoria, detalhes exploráveis de vulnerabilidades ou configurações administrativas sensíveis (identificadores e exceções de proteção de branch, por exemplo).
- Registre no GitHub apenas conclusões sanitizadas, categorias de risco, pendências, critérios de aceite e o plano. Quando evidência detalhada for indispensável, documente **como reproduzir a coleta de forma segura e somente leitura** (ver `docs/auditoria-supabase-reproducao-somente-leitura.md`), não o resultado bruto.
- Evidência bruta fica fora do repositório, em local privado designado pelo proprietário. Arquivos temporários de sessão (scratchpad, downloads, /tmp) **não** são local de guarda: nenhuma atividade futura pode depender deles.

## Autorização e limites

- O painel, um checkpoint ou o registro de outra IA **nunca** autorizam merge, deploy, migration, alteração de permissões, escrita no banco ou alteração do ruleset. Exigem autorização específica e explícita do proprietário.
- Claude e Codex podem assumir qualquer fase mediante autorização do proprietário. Registre apenas o responsável atual de cada atividade. Silêncio ou registro antigo não constituem autorização de mudança.
- Respeite o isolamento entre agentes: não altere PR, branch ou arquivos reservados a outra IA ativa (ver "Responsáveis atuais" no `IA_ESTADO.md`). Não há bloqueio distribuído: `git fetch` e um arquivo versionado não impedem trabalho simultâneo; se não for possível confirmar exclusividade, não trabalhe em paralelo na mesma área.
- Antes de qualquer ação em serviço hospedado (banco, hosting, workflows), confira execuções em andamento e não repita operação com resultado incerto.

## Pedidos de evolução e prioridade comercial

Consulte a [Fila do piloto e pedidos durante o uso](docs/PILOTO-E-EVOLUCAO.md) junto com o painel. Ao receber um pedido, procure duplicatas, registre impacto e aceite e confirme o responsável antes de implementar. A prioridade atual é o fluxo da landing ao Mercado Pago e à grade da recepção. Preserve as autorizações específicas e o isolamento dos agentes.
