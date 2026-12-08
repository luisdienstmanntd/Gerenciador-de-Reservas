# CP F1.5A.1 — Codex — 2026-12-07

**WIP** — proposta exclusivamente documental. Branch `audit/f1-5a1-transactional-integrity`, main inicial `fa0da6ad5d63368cc0884c53641fa402d4201730`; PR #10 analisado em `b868e610c1c9eddb82a4c2dfc28dd23d435db407`. Responsável: Codex.

Escopo: comparar riscos preexistentes e mudanças do PR #10; avaliar alternativas, migrações, segurança, critérios e testes. Proibidos código funcional, alterações no PR #10/#5, migrations, banco hospedado, deploy, merge e mudanças do detector/manifesto. F0.2 integrada; homologação F1.5A parcial. Main: 353 testes, 321 aprovados e 32 falhas conhecidas, checks obrigatórios aprovados na execução 47956419874.

Marco inicial: branch criada da main confirmada; leitura das regras centrais e comparação inicial do diff. Próximo passo: completar análise e proposta, atualizar painel, verificar documentação e publicar PR draft. Nenhuma execução funcional ou teste hospedado nesta atividade.

## Análise concluída para revisão

- Proposta `docs/F1.5A.1-integridade-transacional.md`: comparação com main, riscos preexistentes e novos do PR #10, alternativas A/B/C, recomendação B condicionada, segurança, F0.2, migrações, recuperação, critérios e testes. Não se recomenda aplicação antes de processo seguro de reconciliação e recuperação.
- Fontes: diff e checkpoints versionados, F0.2/F0.2B, documentos oficiais Supabase e PostgreSQL. Nenhuma consulta ou escrita no banco hospedado. Nenhum código funcional, detector ou manifesto alterado; PRs #5/#10 preservados.
- Baselines externos já registrados: main 353/321/32 (run 47956419874); PR #10 379/349/30 (run 47957102266). Não atribuir esses resultados ao SHA documental novo; consultar CI própria.
- Próxima ação: concluir verificação documental e CI, publicar draft e aguardar revisão e decisão do proprietário. Implementação, merge e deploy não autorizados.
