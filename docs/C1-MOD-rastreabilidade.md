# C1 — MOD: rastreabilidade

Suíte `scripts/c1-mod/testes-c1-mod.mjs` (`npm run test:c1-mod`). Migration `20270101100000_c1_mod_categoria_modalidade.sql`. A rastreabilidade congelada da S2.1 não é alterada.

| Critério ou decisão | Situação | Testes |
|---|---|---|
| REL-AC-41 | atendido no banco | REL-AC-41 |
| REL-AC-51 | atendido no banco | REL-AC-51, Mesa, F26/F27 |
| REL-AC-52 | **parcial**: aborto e nenhuma presunção provados; `nao_informado` com `origem_dados = importacao` **não** implementado (H1) | D1 (cinco casos), REL-AC-52 |
| REL-AC-53 | atendido no banco (modalidade imutável; categoria recapturada só na troca de titular) | REL-AC-53, Categoria na troca de titular (dois testes) |
| REL-AC-54 | não se aplica à C1: ramo `RS016` permanece (FF3) | D2 |
| D1 | travas, cinco abortos, concorrência, prazo, isolamento, atomicidade | D1 (oito testes), N02, Forma, Atomicidade (18), Falha injetada, Falha real do catálogo, Transação externa, Concorrência com o arquivo sozinho |
| D2 | testes `RS016` antigos intactos; substituto (`22023`, CHECK, `RS006`) | REL-AC-41, 51, 53, D2 |
| D3 | matriz da F32 no adendo REL §12 | D3 positivos e negativos |
| D4 | V02 idêntica para fixtures equivalentes | D4 (dois testes), Categoria na troca de titular (V02) |
| D6 | modalidade obrigatória, sem padrão | D6, Conversão |
| G07/G11, cancelamento lógico | inalterados | N02, G07/G11, Cancelamento |
| F06, F11a, pendência | por modalidade | F06/F11a |
