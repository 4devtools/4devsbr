# Sorteador

Página: https://4devsbr.com.br/ferramentas/sorteador/

- `sorteador.js`: funções de sorteio (`nomes`, `numeros`, `pares`, `duplas`, `equipes`) e a interface. No Node, `require` devolve as funções.
- `maquina.js`: roleta (canvas), globo de bolinhas (canvas, com física só visual) e lista passante. Só desenha; recebe o índice de quem já ganhou.
- `forca.js`: barra de força (segurar ou clicar rápido). Devolve de 0 a 1, usado só em `animar()`, para a duração e as voltas. **Não pode entrar em `fazer()`**: a página promete que a força não muda quem ganha.
- `sala.js`: sala com convidados (PeerJS, carregado só ao abrir ou entrar). Convite `?sala=CODIGO`; `?dono=CODIGO` reabre a do organizador. Mensagens: `estado`, `forca`, `giro`, `pula`, `tchau`.
- O convidado recebe no `giro` o resultado pronto e repete a animação. Quem chega no meio espera o fim. O que vem da rede passa por `conferido()`.
- Usa `crypto.getRandomValues` e descarta a sobra da divisão, para todos os resultados terem a mesma chance.
- Equipes têm 3 pessoas ou mais e diferem no máximo em uma pessoa. Quem está em "separar" cai em equipes diferentes.
- O resultado é sorteado **e guardado** antes da animação.
- Lista e números: série de rodadas (`serie`). Cada giro sorteia um, em `puxar()`, entre os que sobraram; entre as rodadas o formulário fica preso. Pares, duplas e equipes: um clique sorteia tudo, com no máximo 24 giros.
- Pares: nome que está nas duas listas não forma par consigo mesmo (`pares()` devolve `null` se for impossível).
- Automático: roleta até 24 itens, lista passante acima. Roleta e globo escolhidos à mão vão até 60.
- A quebra de linha sempre separa os itens, junto com o separador escolhido.

localStorage: `sorteador-sala-CODIGO` (até 50), `sorteador-estado` (listas e opções) e `sorteador-historico` (até 50, cada um com a lista e as opções se couberem em 60 KB).
