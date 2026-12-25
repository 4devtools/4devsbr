# Resta Um

Usa o kit comum (`../comum`) com o módulo de corrida (`../comum/corrida.js`), como o Tangram.

- Tabuleiros e motor em `tabuleiros.js` (`window.RESTAUM`): cada desafio é um mapa ('o' pino, '.' vazia, ' ' fora).
  Tipo 'q' (cruz) pula na horizontal e na vertical; tipo 't' (triângulo, fileira i com i + 1 casas) também na diagonal.
  Ao mudar, rode `node scripts/restaum-tabuleiros.js`, que confere o desenho e se dá para terminar com 1 pino.
- O tabuleiro francês de 37 casas ficou de fora: do centro não tem solução, e o resolvedor leva dezenas de segundos
  nas outras posições (a dica ficaria lenta demais).
- Resolvedor: busca em profundidade com as posições sem saída guardadas (`resolve`). A dica roda em `motor.js`
  (Web Worker, até 5 s): faz o próximo pulo certo ou, se daqui não dá mais, diz quantos pulos desfazer
  (essa resposta não tira o recorde).
- Tabuleiro (`criaTab`): toque no pino (as casas de destino ficam marcadas) e na casa de destino, ou arraste.
  Com 1 pino termina sozinho; sem pulos, ✔ Terminar ou ↶ Desfazer.
- Nota da corrida = pinos que sobraram (1 é perfeito). Ação `{ feito: rodada, j: [[de, para], …], ms }`: o anfitrião
  refaz os pulos e só aceita se sobrou 1 pino ou não há mais pulos.
- Computador: alguns segundos por pino, conforme o nível (`LEVELS.seg`), e nos níveis mais baixos às vezes sobram
  2 ou 3 pinos (`cpuNota`).
- Modo sozinho: melhor resultado em `localStorage['restaum-solo']` (`{ id: ms }` com 1 pino, `{ n, ms }` com mais).
- Firestore em `jogos/restaum/`; a partida guarda os desafios e, de cada rodada, o vencedor, o tempo e os pinos.
