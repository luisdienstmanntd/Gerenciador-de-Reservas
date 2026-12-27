# FF1 — rastreabilidade incremental

Complementa `docs/S2.1-rastreabilidade.md` (congelada, não alterada). Testes em `scripts/ff1/testes-ff1.mjs`.

| Critério | Função | Teste | Cobertura |
|---|---|---|---|
| AC-LOG-08 (sessão rotulada, autor do servidor, atômica) | F35 | F35, PERM, ATOM | parte de sessão coberta |
| AC-SEC-01 (perfil e privilégios) | todas | PERM | coberta para as seis funções |
| AC-TIPO-01..04 | F36 | F36, F36 concorrência | RS016, sem reclassificação e concorrência cobertas; revinculação (F21) e V02 pendentes |
| AC-TIPO-05..09 | CHECK de room service | RS01 | `fora_grade_roomservice` coerente por natureza; CHECK de `tipo_cliente` já existia |
| AC-LIN-01 | — | — | pendente (F20, F22, F24) |
| AC-LIN-02..04 | F26 | F26, PERM | cobertas |
| AC-LIN-05 (ajuste do limite) | F28 | F28 | coberta |
| AC-CFG-01 | F28 | PERM, F28 | coberta |
| AC-CFG-03..05 | F26, F27, F28 | F26, F27, F28 | cobertas nos limites da decisão técnica 3 do relatório |
| AC-HOR-01..04 | F27 | F27 | criar, desativar, reativar e recusa de reserva nova (RS015); mover e restaurar pendentes |
| AC-OPS-04 (administrar mesas) | F41 | F41, PERM | coberta |
| AC-MESA-04 (conflito sinalizado) | F41, F32 | F41 | só o sinal por mesa desativada e repetida; atribuição (F29) pendente |
| AC-MESA-05..09 | — | — | pendentes (F12, F14, F29) |
| AC-MESA-10 (`room_service`/`ROOM`) | F41 | F41 | recusa de criar, ativar e desativar coberta; simultaneidade de room service já garantida pelo índice existente, não retestada aqui |
| AC-VER-02 (G01) | F41 | N01, F41 | `mesas` incluída (S2-D24) |
| REL-D5/D6 (anonimizado não editável) | F36 | F36 anonimizado (2 testes) | coberta na F36; F20/F21 pendentes |
| Capacidade × dia operacional | F26, F27, F28 | FF1-02 (2 testes) | atual, futura, em curso de ontem, histórico encerrado, virada |
| Cadeia exata (S2-D23) | — | N00 | diretório igual ao manifesto |
| EEP §5.3 (CHECK) | — | N01, N02, RS01 | coberta |
