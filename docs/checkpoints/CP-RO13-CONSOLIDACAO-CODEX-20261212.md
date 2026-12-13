# CP RO-13 — Consolidação documental P1–P11 — Codex — 2026-12-12

Branch: claude/regra-sem-retencao. Base confirmada do PR #33: e0d367b00c8be5b0bcd326ad930fd8b3771fe8e2. Head inicial: 150a1c64f4fec212943008e20ccfa2608a9208e9. Estado: draft, documental, aguardando revisão independente do ChatGPT; não integrado.

## Transferência e autorização
- Transferência formal do Claude confirmada no comentário do proprietário no PR #33: https://github.com/luisdienstmanntd/Gerenciador-de-Reservas/pull/33#issuecomment-7641723736. O registro informa branch sincronizada, sem commits locais pendentes, e que Claude não fará novas alterações.
- Escopo autorizado: consolidar no PR #33 as decisões P1–P11 aprovadas, atualizar contratos documentais, roadmap/painel, productlog e checkpoint, manter draft.
- O checkpoint original do Claude, CP-RO13-SEM-RETENCAO-CLAUDE-20261212.md, foi preservado sem alteração.

## Decisões consolidadas
- P1: estorno integral inicialmente manual para pagamento aprovado sem disponibilidade.
- P2: cartão de crédito e PIX.
- P3: conferir antecedência antes do pagamento; revalidar validade comercial na confirmação.
- P4: sem cronômetro comercial; retenção/purga administrativa de dados definida separadamente.
- P5: aviso obrigatório antes do pagamento.
- P6: F7 retirada, sem renumeração.
- P7: intenções pendentes apenas no painel financeiro autorizado.
- P8: pré-verificação obrigatória, informativa, sem retenção de disponibilidade.
- P9: prioridade à primeira transação válida que obtiver a disponibilidade sob lock e revalidação.
- P10: aviso imediato na página e atendimento humano.
- P11: F5a obrigatória para proteger transacionalmente toda operação interna que altera capacidade; F5b complementar e adiável.

Regra central: reserva somente após pagamento verificado no servidor e revalidação transacional positiva da validade comercial e da capacidade. Pagamento pendente não bloqueia mesas. Pagamento aprovado sem disponibilidade não cria reserva acima da capacidade; abre ocorrência financeira e fluxo de estorno manual.

## Roadmap mínimo Sandbox
Essenciais: dependências F2 e autorização por fatia; F4.1/F4.2 em ambiente descartável; F5a; F6 isolada; F8/F9 com cartão/PIX e webhooks verificados; F10 mínimo com acesso financeiro autorizado; F11 com pré-verificação e avisos; F12 com dados sintéticos. F5b, BI completo, rotinas administrativas de retenção/purga e F13/F14 ficam adiáveis/posteriores. F7 está retirada.
Matriz F5a/F5b consta em docs/RO-13-reserva-sem-retencao-impacto.md e docs/F4-F7-proposta-motor-transacional.md.

## Arquivos documentais atualizados
IA_ESTADO.md; docs/F3.0-mapa-motor-reservas.md; docs/F3.0b-contrato-reserva-publica.md; docs/F3.0c3-contrato-idempotencia.md; docs/F4-F7-proposta-motor-transacional.md; docs/RO-13-reserva-sem-retencao-impacto.md; productlog.md; work/osteria-publica/README.md. Novo checkpoint deste registro. Nenhum arquivo funcional, migration, harness ou teste foi alterado.

## Verificações e limites
- Revisado o PR #33 e a transferência formal; PR #33 permaneceu aberto/draft na branch claude/regra-sem-retencao.
- PR #31 consultado apenas para preservar sua branch e estado; nenhuma modificação foi feita nele.
- Nenhum teste ou CI foi iniciado; nenhum SQL executado; Supabase hospedado não consultado; sem merge/deploy.
- Commit documental deve usar [skip ci]. O SHA final será o commit registrado no PR #33 após a publicação.
- Próxima atividade: revisão independente do ChatGPT do diff e do SHA final; integração somente com autorização posterior do proprietário.


## Atualização A01–A06 e sincronização documental — 2026-12-12

- Revisão final do ChatGPT sobre o SHA `a61aac5c2abca02901db1f9b2997e7e5944e72d0`; decisões P1–P11 ratificadas. Aplicados A01–A06: N5 explicita estorno integral inicialmente manual; A6 condiciona índice único e lock à participação transacional garantida pela F5a; N2 classifica somente a constraint `reservas_posicao_ativa_unica` como colisão de capacidade e mantém confirmação financeira/ocorrência idempotente recuperáveis após rollback; I4 mantém ocorrência rastreável, encerrável após resolução, com histórico integral; fluxo principal inclui pré-verificação e aviso antes do pagamento; matriz F5a inclui capacidade, linhas extras e configuração de disponibilidade.
- Main confirmada no GitHub: `33f542f7b9c61a5a52499d61783dd3fde759132e`, merge do PR #31. PR #33 estava em `a61aac5c2abca02901db1f9b2997e7e5944e72d0`; a sincronização será um merge commit com primeira ancestralidade da branch de trabalho e main como segundo pai, sem rebase/force push, preservando os arquivos e registros integrados de #31/#32.
- Alterações exclusivamente em Markdown/documentação. Commit com `[skip ci]`; nenhum teste ou workflow iniciado. Sem SQL, Supabase, migrations, código funcional, harness, testes, workflow, merge do PR #33 ou deploy.
- F2.1b.2b permanece sob responsabilidade do Claude e não foi iniciada nem alterada. PR #33 permanece draft para aceite final do ChatGPT.
- Próxima atividade: revisão independente final do diff e do SHA após sincronização.
