# Hex

Usa o kit comum (`../comum`). Losango N×N (opção `tam`: 7, 9 ou 11), casa = r*N + c; `b` guarda a COR (0 vermelho,
1 azul), e `cor[lugar]` diz a cor de cada jogador (quem começa é vermelho). Vermelho liga r = 0 a r = N−1; azul liga
c = 0 a c = N−1. Opção `troca` (regra da troca): no primeiro lance do segundo jogador ele pode ficar com a pedra
inicial, espelhada na diagonal (`{ swap }`).
Desenho: losango em pé (x = (c − r)·w/2, y = (c + r)·1,5R), que aproveita a altura do celular; com casas menores que
34 px na tela, a jogada é confirmada com um segundo toque.
Computador: vitória/bloqueio imediatos; Monte Carlo "todas as jogadas como primeira" (fácil 250 e médio 1500
simulações); difícil soma uma busca de 2 lances com a distância dupla (two-distance) entre os melhores candidatos.
Firestore em `jogos/hex/`; a partida guarda `hist` (casas e "troca"), `tabuleiro`, `vermelho` (lugar que jogou de vermelho).
