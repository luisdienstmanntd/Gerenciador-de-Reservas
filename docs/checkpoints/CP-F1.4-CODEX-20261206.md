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
