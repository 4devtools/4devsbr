# Bloqueio

Usa o kit comum (`../comum`). Corrida com barreiras para 2 a 4 jogadores, num tabuleiro 9×9 (casa = r*9 + c).

- Lados (`SIDES`): 2 jogadores S e N; 3 jogadores S, W, N; 4 jogadores S, W, N, E (sentido horário a partir de baixo).
  Cada um sai do meio do seu lado e vence ao chegar a qualquer casa do lado oposto.
- Barreiras numa âncora de cruzamento (r, c de 0 a 7): `h[r*8+c]` horizontal entre as linhas r e r+1 (colunas c e c+1),
  `v[r*8+c]` vertical entre as colunas c e c+1 (linhas r e r+1). Valor = lugar de quem colocou, -1 = livre.
  Estoque `left`: 10 por jogador com 2, 5 com 3 ou 4. `wallWhy` recusa cruzar/cobrir outra e fechar o caminho de
  alguém (busca em largura a partir das casas do objetivo, `dmap`, ignorando os peões).
- Ações: `{ m: casa }` (anda 1; pulo sobre peão vizinho; diagonal se atrás dele houver barreira, borda ou peão) ou
  `{ w: 'h'|'v', r, c }`. Depois de 400 lances sem vencedor, empate.
- Desenho: SVG com o tabuleiro num `<g>` girado para que, online, o peão de quem olha fique embaixo (no mesmo celular
  não gira); os toques são convertidos pela matriz do `<g>`. Modo 🧱 Barreira: toque no vão escolhe o cruzamento e a
  direção (vão entre linhas = horizontal), ⟲ Girar troca, novo toque ou ✔ Colocar confirma; prévia vermelha = proibida.
- Computador: fácil anda pelo menor caminho e às vezes barra o líder; médio avalia cada ação (andar ou barreiras que
  cortam o menor caminho do líder) por (distância do adversário − minha distância), com ruído; difícil faz o mesmo sem
  ruído e, com 2 jogadores, olha também a melhor resposta do adversário.
- Firestore em `jogos/bloqueio/`; a partida guarda `hist` (casas como "e2" e barreiras como "e4h") e `barreiras` usadas.
