# Plano de segurança F2 (proposta; nada implementado)

> **Nota S1 (2026-12-14):** com a estratégia C → B (PR #38), a F2.1b/F2.1c deixam de alinhar o hospedado atual (F2.1c obsoleta; F2.1b.3 reformulada). F2.0, F2.2, F2.3 e F2.4 passam a ser requisitos do baseline local (S2) e do checklist do projeto novo; **a F2.5 permanece gate obrigatório da API pública**. Este plano é preservado como registro histórico; ver `docs/S1-requisitos-nova-base.md` §7.

Status: proposta aguardando revisão do proprietário. Texto sanitizado para repositório público.

## Princípios

- Fatias pequenas, cada uma em PR próprio; PR de migration separado de PR de código.
- Toda mudança de banco é testada primeiro em ambiente descartável (branch de banco ou PGlite) e tem script de rollback escrito e testado antes de qualquer aplicação.
- Nenhuma migration, alteração de permissão, escrita hospedada, deploy ou merge sem autorização explícita e específica do proprietário.
- Nenhuma limpeza automática, agendamento ou exclusão de logs antes de política de retenção aprovada.
- Cada fatia termina em checkpoint, revisão independente e critérios de aceite verificados com evidência real.

## Ordem e dependências

F2.0 → F2.1 (pode correr em paralelo a F2.0) → F2.2 → F2.3 → F2.4 → F2.5.

## F2.0 — Verificar a configuração do Auth (pré-requisito)

- Dependência: acesso do proprietário ao painel do Supabase (ou execução do guia de reprodução).
- Ação: conferir cadastro público, acesso anônimo, confirmação de e-mail, expiração/tempo máximo de sessão, MFA, senhas vazadas, política de senha, URLs de redirecionamento.
- Aceite: cadastro público e acesso anônimo confirmados desligados (ou desligados pelo proprietário); estados registrados (ligado/desligado) neste repositório.
- Impacto: nenhum. Rollback: não se aplica. Se algo estiver aberto, tratar como incidente: fechar, revisar contas criadas e avaliar impacto.

## F2.1 — Reconciliação segura do histórico de migrations

- Dependência: nenhuma.
- F2.1a: inventário somente leitura comparando catálogo hospedado e replay das migrations versionadas em ambiente descartável; tabela de divergências.
- F2.1b: versionar o que existe no banco e falta no repositório, como arquivos idempotentes que **não** são executados no hospedado.
- F2.1c: alinhar o histórico hospedado ao versionado apenas em metadados (sem reexecutar DDL), com aprovação específica. Rollback: reversão do registro de metadados.
- Testes: replay do zero reproduz o catálogo; diff de schema antes/depois vazio.
- Aceite: lista de migrations local = hospedada; nenhuma diferença de schema.
- Impacto operacional: nenhum no aplicativo. Risco: registro incorreto levar o CLI a reexecutar migration; mitigar com ensaio em ambiente descartável.

## F2.2 — Privilégios excessivos e funções administrativas

- Dependência: F2.1; F2.0 recomendada antes.
- Escopo: reduzir privilégios de tabela dos perfis de API ao DML necessário; ajustar privilégios padrão para novos objetos; restringir execução de funções administrativas e de manutenção; fixar `search_path` onde faltar.
- Limpeza de logs: fechar a exposição da função de manutenção a usuários comuns **sem** agendar, sem chamar do aplicativo e sem excluir dados.
- Testes: matriz de privilégios (anon, authenticated, service_role) antes/depois; suíte do aplicativo; smoke manual de criar/editar/cancelar reserva, log, notificações, heartbeat e scripts de manutenção.
- Rollback: script de GRANT inverso versionado e testado.
- Aceite: matriz exata aprovada; aplicativo e heartbeat funcionando; avisos de segurança correspondentes encerrados.

## F2.3 — Segurança das views e compatibilidade com Power BI

- Dependência: inventário de como o Power BI se conecta (credencial e papel) e F2.2.
- F2.3a: inventário do consumo (quais views e colunas, qual credencial).
- F2.3b: decisão (views com direitos do consultante mais RLS adequado, **ou** papel dedicado somente leitura com permissão mínima); sem decisão não se altera view.
- Testes: contagens e somas por dia idênticas antes/depois com o mesmo papel; atualização completa do Power BI em relatório de teste; desempenho.
- Rollback: restaurar propriedades e permissões anteriores das views.
- Aceite: relatórios idênticos; exceções documentadas e justificadas.

## F2.4 — Autenticação e autorização por perfil

- Dependência: F2.0 e F2.2.
- F2.4a: modelo de perfis (por exemplo gerência, recepção, somente leitura) e políticas RLS por papel e operação, substituindo "qualquer autenticado".
- F2.4b: confiabilidade do log: gerar eventos no servidor para as ações auditadas e restringir inserção direta pelo cliente (ou, no mínimo, validar ação e conteúdo e vincular à reserva existente); trata também a atomicidade entre alteração e registro.
- F2.4c: endurecimento do Auth: cadastro público e anônimo desligados, MFA para perfis privilegiados, duração máxima de sessão, proteção contra senhas vazadas, política de senha, revisão de URLs de redirecionamento.
- Testes: usuários sintéticos por papel (permite/nega por tabela e operação), fluxo de login e redefinição de senha, sessão expirada, tentativa de forjar evento.
- Impacto: usuários atuais precisam de perfil; janela combinada e perfil padrão temporário; rollback por script que restaura as políticas anteriores.
- Aceite: matriz papel × tabela × operação aprovada; usuário sem perfil não acessa nada; eventos de log não podem ser fabricados diretamente.

## F2.5 — Separação das interfaces públicas e administrativas

- Dependência: F2.4.
- Hoje há uma única aplicação com login, sem interface pública de reservas.
- Proposta: se houver página pública, hospedá-la em destino separado usando apenas o papel anônimo com operações mínimas e controladas; interface administrativa em destino próprio, com login e MFA e cabeçalhos de segurança (CSP, frame-ancestors, referrer); sem código administrativo no pacote público; cache e service worker por superfície.
- Testes: varredura do pacote público; testes de CSP; verificação de que o perfil anônimo não alcança dados de negócio.
- Rollback: restaurar a release anterior de hospedagem.
- Aceite: duas superfícies independentes; o perfil anônimo só executa as operações previstas.
