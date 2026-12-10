# CP F3.0c — Estabilização de teste intermitente — Codex — 2026-12-10 (America/Sao_Paulo)

Branch: `fix/f3-0c-testes-intermitentes`. Base: `074082a755bd023f284cc25b81f2d20b2083a417`. Estado: aguardando_aceite (PR draft #27; execução 48675339646 concluída; sem autorização de merge).
Escopo autorizado: estabilizar o teste intermitente da F3.0c em branch independente, somente teste e documentação. Proibido: alterar PR #25, PR #26, PR #10 ou branches do Claude; alterar código funcional, detector, baseline ou CI; merge, deploy, Supabase, migrations ou agendamento.

## Feito

- Confirmada a branch independente a partir da main atual. O SHA da main coincide com a base informada pelo proprietário.
- Reproduzida a falha no snapshot limpo do arquivo da main: os cinco cenários parametrizados de pagamento falharam ao preparar a revisão com `TypeError: Cannot read properties of null (reading 'click')`; o cenário indicado “responde vazio” também foi reproduzido.
- Causa do teste: o fixture mantinha pendente a consulta inicial de disponibilidade apesar de configurar `tempoLimiteMs: 20` para esses cenários. A preparação dependia de doze ciclos fixos de 1 ms e podia tentar clicar antes da renderização do horário/da etapa de revisão. A mesma janela de 20 ms cobria consultas de disponibilidade e o pagamento.
- Correção apenas em `reserva.test.js`: resposta imediata da disponibilidade inicial no helper da revisão; MutationObserver aguarda o horário renderizado e a etapa observável; observadores são desconectados no teardown. Os limites de tempo existentes, sleeps, assertions, aplicação, detector e baseline não foram alterados.

## Evidências

- Fonte-base: `main` `074082a755bd023f284cc25b81f2d20b2083a417`; reprodução da alteração usando somente os arquivos do repositório nesse SHA.
- Ambiente local: Node `v24.14.1`, npm `11.11.0`, Vitest `4.1.12`; Docker não instalado. O snapshot foi parcial, com dependências locais fornecidas por junction; não equivale ao container da CI (Node `24.23.0` / npm `11.21.3`).
- Pós-correção: filtro `vitest run work/osteria-publica/reserva/reserva.test.js -t "pagamento que"` aprovado em cinco execuções consecutivas (5/5 casos em cada execução).
- Arquivo completo após a alteração: 91 testes aprovados, mas o processo terminou com dois unhandled rejections tardios em cenários distintos do alvo, ao fechar janelas JSDOM com operações ainda pendentes. Este resultado não é declarado como execução limpa; causa e reprodução exata desses avisos não foram isoladas neste escopo.
- Suíte completa cinco vezes: não executada; este ambiente não tem checkout integral limpo nem Docker, e a dependência de rede direta pelo shell não está disponível. CI do PR é a validação integral pendente.
- Nenhum teste foi adicionado/removido; as 29 identidades conhecidas, o manifesto e o detector não foram modificados. Nenhuma consulta hospedada, migration, db push, repair ou deploy foi executado.

## Pendências e riscos

- A CI do PR precisa confirmar o resultado no ambiente Node 24.23.0 e se as 29 falhas conhecidas mantêm as mesmas identidades.
- Os dois avisos tardios vistos na execução local completa podem ser sensíveis ao ambiente; precisam ser confrontados com o job Vitest da CI. Não há evidência de mudança funcional na aplicação nesta correção de fixture.
- PR #25 segue draft e sem merge; PR #26 e PR #10, bem como branches do Claude, permanecem intocados.

## CI remota

- PR #27, head `0b9ed45500221d4cb66f5a48683e3f1a456727fe`; execução 48675339646.
- Imagem de teste da CI: Node `24.23.0`, npm `11.21.3`; Vitest retornou 794 testes, 765 aprovados e 29 falhas. Detector: `added: []`, `resolved: []`, `removed: []`, `changedErrors: []`; as 29 falhas coincidem com o baseline.
- Checks obrigatórios `installation-windows`, `isolated-checks` e `regressions`: sucesso. `vitest`: falha esperada pelo baseline de 29 testes.
- Sem alteração no detector, manifesto ou baseline. O SHA de teste informado no relatório do job é um merge ref temporário do PR; o head do código permanece `0b9ed45500221d4cb66f5a48683e3f1a456727fe`.

## Próxima ação exata

Aguardar revisão independente do PR #27. Não fazer merge nesta atividade. Após revisão e integração autorizada, retomar a revisão/integração condicionada do PR #25.
