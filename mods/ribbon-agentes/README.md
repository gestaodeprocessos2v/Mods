# ribbon-agentes

Cópia do [ribbon-meu](../ribbon-meu) (0.3.1) com o acompanhamento de subagentes adaptado do
[savvy-progress](https://github.com/johnnyvizz/claude-kit/tree/main/plugins/savvy-progress),
**sem a estimativa de custo**. O ribbon-meu continua como estava.

A faixa acima do prompt mostra o uso das janelas de 5 horas e 7 dias, quando cada uma renova, o
contexto consumido (CTX) e o estado do cache, como no ribbon-meu. Além disso:

- **Seta de ritmo:** `▲22` ao lado do uso de 5H ou 7D quer dizer 22 pontos acima do proporcional ao
  tempo já passado da janela. Aparece a partir de 1 ponto; sem seta, o uso está no ritmo.
- **Botão Mostrar:** abre o consumo proporcional das duas janelas. Em cada barra, o traço marca o
  ritmo (a parte do tempo que já passou); verde é o uso dentro dele, laranja é o que passou e o
  verde apagado é a folga. Acima, o uso e o ritmo
  (`Ritmo de uso: 16% de 76%`); embaixo, a projeção pela média até agora: quando o limite acaba ou
  em quanto termina. No terminal o botão não aparece.
- **Item AGENTES na faixa:** sempre visível, ao lado do estado do cache, com quantos subagentes estão em uso no momento
  (`AGENTES 0 em uso` quando não há nenhum) e quantos já terminaram (ex.:
  `AGENTES 1 em uso · 2 concluídos`). Clicar abre o painel; clicar de novo fecha.
- **Botão Conferir** (`/conferir`): abre um painel com o que falta atualizar: arquivos sem commit,
  commits sem push, skills e memórias diferentes das do OneDrive e envios de outro PC. Roda o
  `sincronizar.ps1 -Modo Conferir` da pasta `Claude.AI\Sincronizar` do OneDrive, que não muda
  nenhum arquivo; num PC sem esse script, o painel só avisa. Dentro dele, **Rever a conversa** pede
  ao Claude, com a skill `conferir-pendencias`, que procure na conversa o que ainda não foi
  registrado e pergunte o que fazer.
- **Painel de agentes** (`/agentes` abre e fecha; `/agentes abrir` só abre ou traz para a frente):
  - **Grupos:** "Em execução" e "Concluídos" (recolhível), com modo compacto.
  - **Em cada agente:**
    - o tipo e a descrição;
    - o modelo e o esforço;
    - o contexto (% e tokens), com barra;
    - os pedidos ao modelo;
    - o tempo;
    - a rodada, quando a mesma tarefa rodou de novo;
    - se falhou.
  - **No cabeçalho:** o total de agentes, os tokens e o tempo.
  - **Caranguejos:** em pixels, andam enquanto o agente trabalha. Explore vai de detetive com
    lupa e Plan de engenheiro. Os agentes `savvy-*`, se usados, mantêm o figurino do
    savvy-progress. As animações param quando o sistema pede menos movimento.
- **Abertura automática:** o painel abre sozinho uma vez por sessão, quando o primeiro subagente
  começa.

O mod não altera o pedido dos agentes nem registra ferramentas para o Claude. Só o botão **Rever a
conversa** gasta tokens; o resto lê os números que o próprio Claude Code informa e o resultado do
script.

> Não instale junto com o `ribbon-meu` nem com o `ribbon-pt`: os três desenham a mesma faixa e
> ela apareceria repetida. Para trocar, desative um em `/plugin` antes de ativar o outro.

## Instalação

```
/plugin install ribbon-agentes --marketplace gestaodeprocessos2v/mods
```

## O que ficou de fora do savvy-progress

- **Custo:** a estimativa em dólar, com a tabela de preços da API.
- **Coisas da skill savvy-flow:** a barra do fluxo, as ferramentas `progress` e `step` e as
  tarefas planejadas.
- **Pedido dos agentes:** a linha que o savvy-progress acrescentava ao pedido dos agentes
  `savvy-*`.
- **Idiomas e direção:** os textos em inglês, russo e hebraico, e o modo da direita para a
  esquerda. Aqui tudo está em português.

## Créditos

- Faixa: [robonuggets/ribbon](https://github.com/robonuggets/ribbon), de Jay E (RoboNuggets), MIT,
  via ribbon-pt e ribbon-meu.
- Painel de agentes e caranguejos: [savvy-progress](https://github.com/johnnyvizz/claude-kit), de
  johnnyvizz, MIT. O caranguejo em pixels vem do DockCrab (Clawdy), como no original.
- Fonte Outfit — SIL Open Font License 1.1.
- Os avisos das duas licenças estão em `LICENSE`.
