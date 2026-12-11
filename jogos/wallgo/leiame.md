# Wall Go

Jogo de barreiras e território para 2 a 4 pessoas, cada uma no seu celular (ou todas no mesmo celular), ou contra até 3 computadores.

- Acesse `/jogos/wallgo/` e toque em **Criar sala**. Compartilhe o link ou o código de 5 letras.
- Os outros abrem o link (ou digitam o código e tocam em **Entrar na sala**). Cabem até 4 jogadores.
- Na sala, o anfitrião escolhe o tabuleiro, as barreiras por jogador (padrão 20), se vale **derrubar barreira** e o
  tempo por jogada, e toca em **Começar**.

| Jogadores | Tabuleiro          | Peões por jogador        | Derrubadas por jogador |
|-----------|--------------------|--------------------------|------------------------|
| 2         | 6×6 ou 7×7         | 4 (2 quadrados, 2 cilíndricos) | 2                |
| 3         | 7×7 ou 8×8         | 2 (1 quadrado, 1 cilíndrico)   | 1                |
| 4         | 8×8, 9×9 ou 10×10  | 2 (1 quadrado, 1 cilíndrico)   | 1                |

## Regras

- Os peões levam a figurinha do jogador; o número de peões depende só do número de jogadores (tabela acima),
  nunca do tamanho do tabuleiro.
- **Colocação** em ida e volta (1‑2‑3‑4, 4‑3‑2‑1, …): rodadas ímpares colocam um peão quadrado, pares um cilíndrico.
  Depois começa quem colocou primeiro.
- **Na vez:** escolher um peão, andar 0, 1 ou 2 casas na horizontal/vertical (pode virar), sem atravessar barreiras
  nem peões, e levantar uma barreira em um lado livre da casa onde ele parou (a borda do tabuleiro não conta).
- **Barreiras:** cada jogador tem um estoque (padrão 20; a sala pode escolher 10 a 30 ou sem limite). Quando o
  estoque acaba, nas próximas vezes o jogador só anda.
- **Derrubar barreira** (opção da sala): antes de andar, qualquer peão pode derrubar uma barreira encostada na casa
  em que está. Limite por partida: 2 por jogador com 2 jogadores, 1 por jogador com 3 ou mais.
- **Fim:** quando todas as áreas fechadas têm peões de um só jogador, ou quando ninguém mais consegue levantar
  barreira (estoques acabaram ou não há onde colocar). Pontos = casas das áreas que são só suas.
  Vence o maior território; empate → maior área única; persistindo, todos os empatados vencem.
- Jogador que não tem jogada possível passa a vez. Se o tempo acabar, ou se o jogador da vez estiver desconectado
  por 20 s, o anfitrião faz uma jogada aleatória por ele.

## Computador

Três níveis (fácil 1 ponto, médio 2, difícil 3 no ranking), com 1 a 3 adversários. A avaliação soma as casas das áreas
só de um jogador (peso 1) e as casas de áreas disputadas a que ele chega antes de todos (peso 0,6), menos o melhor
adversário. Fácil: 30% das jogadas ao acaso e muito ruído. Médio: melhor jogada pela avaliação. Difícil: entre as 10
melhores, simula a rodada (cada adversário responde com a melhor jogada para ele) e escolhe a que termina melhor.
Simulações: médio vence o fácil 18 de 20; difícil vence o médio 15 de 16 (2 jogadores) e 11 de 20 contra três médios.

## Rede e kit

Usa o kit comum (`../comum/kit.js`): sala online com PeerJS (o anfitrião valida as jogadas), modo no mesmo celular,
cronômetro, ranking e o botão **“Esse apelido é meu!”**. A página só tem as regras e o desenho do tabuleiro.
Dentro da partida, `stage` = `place` (colocação) ou `move`.

## Firestore

Mesmo projeto e mesmas regras dos outros jogos (`../firestore.rules`), em `jogos/wallgo/`:

```
jogos/wallgo/jogadores/{uid}   apelido, avatar, pontos, vitorias, empates, derrotas, partidas, territorio, ultimoAcesso
jogos/wallgo/partidas/{id}     modo, sala, tabuleiro, jogadores, uids, vencedores, territorio, maiorArea, lances, hist, final, regras, inicio, fim, duracaoSeg
jogos/wallgo/salas/{CODIGO}    jogadores, uids, regras, tabuleiro, vitorias, partidas, expiraEm
```

Casas são numeradas `r*N + c`. Barreiras: horizontais (entre `(r,c)` e `(r+1,c)`) têm id `r*N + c`; verticais
(entre `(r,c)` e `(r,c+1)`) têm id `N*(N-1) + r*(N-1) + c`.

`hist`: cada peão é identificado pela forma e número (`q0`, `c0`, `q1`, `c1`). `0q0@14` = jogador 0 colocou o
primeiro peão quadrado na casa 14; `1c0:20>22w37` = jogador 1 moveu o primeiro cilíndrico de 20 para 22 e levantou a
barreira 37; `0q1x42:14>15w15` = antes de andar, derrubou a barreira 42; `0c1:9>10` = andou sem barreira (estoque acabou).
`final` guarda a posição final: `totens` (peões de cada jogador, em ordem) e `barreiras` (dono de cada barreira, -1 = nenhuma).
`regras` = opções da sala: `{ tam, walls (0 = sem limite), brk, tlimit }` (partidas antigas: `{ peoes, barreiras, derrubar, tempo }`).

Pontos no ranking (só partidas online): vitória 3, empate na liderança 1.
