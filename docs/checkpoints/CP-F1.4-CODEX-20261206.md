# CP F1.4 — Codex — 2026-12-06

Branch ci/f1-4-quality-gates, base 8d05d15a867fd9ef72291b41baccda3c31a93073. PR #10 preservado em 51ea6b25021373769d86aaa6307e7624b73debe2; PR #5 preservado. F0.2 reservada ao Claude. Escopo CI, manifesto, detector e testes de infraestrutura; nenhum código funcional ou dependência alterados.
Main exige baseline 348/313/35. Baseline PR #10 não aplicável.
Versões propostas Node 24.23.0/npm 11.21.3: índice oficial consultado em 06/12 indica último patch 24 LTS; inclui releases de segurança anteriores 24.22.3 (10/11) e 24.22.1 (20/10). Imagem Docker fixada por digest e verificação de versões. Actions oficiais resolvidas via API e fixadas por SHA.
Isolamento: npm ci --ignore-scripts na preparação sem credenciais de produção; execução dos testes em contêiner sem rede, sem capabilities, root filesystem readonly, /tmp descartável, sem env do host e apenas diretório de resultados gravável.
Próxima ação: implementar manifesto de identidades e detector fail-closed, reproduzir Linux e executar runners reais.

Checkpoint runner 47642082508: instalação Windows, checks isolados, SQL e detector unitário passaram. Vitest falhou antes do relatório por EROFS na pasta temporária de bundle Vite. Detector recusou relatório ausente. Correção de infraestrutura mantém readonly e adiciona tmpfs apenas para .vite-temp/.vite; nenhuma exclusão de teste ou afrouxamento de assertion. Próxima ação: nova execução real.

Checkpoint após segunda execução: runner 47710634184 comprovou baseline 348/313/35 com relatório estruturado e exit1 preservado. Correção tmpfs manteve isolamento efetivo. Manifesto usa identidades UTF-8 exatas; problema de decodificação CP1252 durante geração local foi corrigido antes da comparação e não mudou testes.
Detector ampliado para 18 testes, incluindo CLI, relatório ausente com baseline válido, JSON inválido, skip explícito e contradição do exit code. Mensagens estáveis no manifesto restringidas a erro exato/fragmento funcional sem identificadores dinâmicos do bundler.
Próxima ação: validar head final nos runners e registrar resultados. Cobertura pendente de autorização de devDependency exata, conforme docs/F1.4-ci.md.

## Evidências finais da infraestrutura

SHA de código validado 317777476d3233c29c95d0ee66afcdc2188365ce.
Runner real https://github.com/luisdienstmanntd/Gerenciador-de-Reservas/actions/runs/47710791264 concluído. installation-windows SUCCESS; isolated-checks SUCCESS; regressions SUCCESS; vitest FAILURE com exit code 1 real.
Relatório Vitest 348/313/35. Detector ok=true, known=35, added=0, resolved=0, removed=0, ignored=0. Manifestos sem alteração inesperada. Sandbox ativo comprovou ausência de rede externa/credenciais/socket e fonte readonly.
18 testes da infraestrutura aprovados localmente e job correspondente aprovado no runner; scripts sintéticos e SQL PGlite aprovados. Relatórios estruturados e comparação publicados como artifacts, retenção sete dias. Não mede cobertura nesta atividade.
Arquivos modificados exclusivamente: .github/workflows/quality.yml, scripts/ci/{Dockerfile,baseline-main.json,check-isolation.mjs,detect-regressions.mjs,detector-checks.mjs,run-vitest.mjs}, docs/F1.4-ci.md e este checkpoint. package.json/package-lock.json, código funcional, heartbeat e configurações administrativas preservados. git diff --check aprovado.
PR draft #11. Primeiro checkpoint remoto a75c670, seguido por checkpoints de implementação e recuperação. SHA deste checkpoint pode ser obtido no head do PR para evitar autorreferência circular.
Limitações: imagem do runner ubuntu/windows não é digest imutável; imagem de teste Node e Actions são fixas. Actions não auditadas integralmente. Proteção administrativa é proposta. Cobertura depende de aprovação específica de @vitest/coverage-v8 4.1.9; nenhuma alteração de dependência executada.
Pendências futuras PR #10 registradas em docs/F1.4-ci.md sem mudar SHA revisado ou seu checkpoint. F0.2 permanece com Claude.
Próxima ação exata: revisão independente do PR #11, aprovação separada do provedor de cobertura e posterior aprovação administrativa dos gates. Nenhum merge/deploy autorizado nesta atividade.

Revisão complementar autorizada sobre cbad1b7. Lacuna confirmada: normalização anterior descartava erros globais/módulos e reason de conclusão; exit1 com mesmas assertions não distinguia erro global adicional. Plano: reporter de ciclo Vitest 4.1.9 preserva contagens de erros, conclusão e módulos previstos/concluídos, fixtures reais isoladas provam global+35 falhas e falhas de inicialização/configuração.
Dependência autorizada @vitest/coverage-v8 4.1.9 adicionada como devDependency exata; nenhuma versão preexistente alterada/removida, Supabase 2.110.2 preservado. Transitivas novas registradas no lockfile. Compatibilidade peer Vitest será validada na instalação.
Cobertura proposta: js/**/*.js excluindo **/*.test.js; JSON summary relativo e HTML resumido sanitizado gerado apenas a partir de métricas, sem publicar código-fonte, paths absolutos ou mapas. Sem percentual mínimo. Diretórios de escrita somente tmpfs e resultados.

Validação local complementar Windows: npm ci limpo aprovado, Vitest 348/313/35, runtime com 24 módulos previstos/concluídos e zero erro global/de coleta. Detector aprovado no relatório completo. Provedor 4.1.9 compatível com Vitest 4.1.9. 29 testes detector/runner sintético + cinco fixtures reais aprovados.
Medição inicial js/ reproduziu 54,76%/52,33%/51,47%/53,18%. sw.js identificado como módulo funcional fora de js/ e incluído explicitamente, sem excluir módulos para elevar métricas. Próxima ação: medição com 28 módulos e CI real do novo head.
