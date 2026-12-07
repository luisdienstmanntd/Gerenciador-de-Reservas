# Modelo de checkpoint

Arquivo: `docs/checkpoints/CP-<fatia>-<agente>-<AAAAMMDD>.md`. Sem credenciais, dados pessoais ou detalhes exploráveis (repositório público). Datas com fuso. Atualize durante o trabalho, não só ao final.

```markdown
# CP <fatia> — <agente> — <AAAA-MM-DD>

Branch: <nome>. Base: <SHA da main>. Estado: em_andamento | aguardando_aceite | bloqueada | preservada | concluida (WIP se incompleto).
Escopo autorizado: <o que foi autorizado, por quem, em que data; o que está proibido>.

## Feito
<marcos, arquivos alterados, decisões>

## Evidências
<comando, commit testado, resultado real; o que NÃO foi executado e por quê>

## Pendências e riscos
<bloqueios, dependências, decisões pendentes>

## Transferência (quando aplicável)
<estado comprovado, alterações só locais, operações em andamento, recursos reservados, novo responsável somente após autorização do proprietário>

## Próxima ação exata
<um passo concreto>
```

Estados: `em_andamento`, `aguardando_aceite` (revisão/autorização), `bloqueada` (informar o quê), `preservada` (congelada de propósito), `concluida` (critérios, gates e aceite cumpridos).
