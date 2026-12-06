# Wall Go

Jogo de barreiras e território para 2 a 4 pessoas, cada uma no seu celular (ou todas no mesmo celular).

- Acesse `/jogos/wallgo/` e toque em **Criar sala**. Compartilhe o link ou o código de 5 letras.
- Os outros abrem o link (ou digitam o código e tocam em **Entrar na sala**). Cabem até 4 jogadores.
- Na sala, o anfitrião escolhe o tabuleiro, se vale **derrubar barreira** e o tempo por jogada, e toca em **Começar**.

| Jogadores | Tabuleiro          |
|-----------|--------------------|
| 2         | 6×6 ou 7×7         |
| 3         | 7×7 ou 8×8         |
| 4         | 8×8, 9×9 ou 10×10  |

## Regras

- Cada jogador tem sempre **2 totens** (um quadrado e um cilíndrico), com a sua figurinha, em qualquer tabuleiro.
- **Colocação** em ida e volta: 1‑2‑3‑4 colocam o totem quadrado, 4‑3‑2‑1 o cilíndrico. Depois começa quem colocou primeiro.
- **Na vez:** escolher um totem, andar 0, 1 ou 2 casas na horizontal/vertical (pode virar), sem atravessar barreiras
  nem totens, e levantar uma barreira em um lado livre da casa onde ele parou (a borda do tabuleiro não conta).
- **Derrubar barreira** (opção da sala): cada totem pode, uma vez por partida, derrubar uma barreira encostada na
  casa em que está, antes de andar. Ou seja: 1 derrubada com o quadrado e 1 com o cilíndrico.
- **Fim:** quando todas as áreas fechadas têm totens de um só jogador. Pontos = casas das áreas que são só suas.
  Vence o maior território; empate → maior área única; persistindo, todos os empatados vencem.
- Jogador que não tem jogada possível passa a vez. Se o tempo acabar, ou se o jogador da vez estiver desconectado
  por 20 s, o anfitrião faz uma jogada aleatória por ele.

## Rede

Topologia em estrela com PeerJS (WebRTC): o anfitrião é o juiz. Os convidados mandam só a ação (`act`), o
anfitrião valida, aplica e envia o estado para todos. Se alguém recarregar a página, reconecta e volta ao mesmo
lugar (identificado por um `cid` salvo no `localStorage`). Se o anfitrião recarregar, a sala é recriada com o mesmo código.

## Firestore

Mesmo projeto e mesmas regras da Trilha (`../firestore.rules`), em `jogos/wallgo/`:

```
jogos/wallgo/jogadores/{uid}   apelido, avatar, pontos, vitorias, empates, derrotas, partidas, territorio, ultimoAcesso
jogos/wallgo/partidas/{id}     modo, sala, tabuleiro, jogadores, uids, vencedores, territorio, maiorArea, lances, hist, final, regras, inicio, fim, duracaoSeg
jogos/wallgo/salas/{CODIGO}    jogadores, uids, regras, tabuleiro, vitorias, partidas, expiraEm
```

Casas são numeradas `r*N + c`. Barreiras: horizontais (entre `(r,c)` e `(r+1,c)`) têm id `r*N + c`; verticais
(entre `(r,c)` e `(r,c+1)`) têm id `N*(N-1) + r*(N-1) + c`.

`hist`: `0q@14` = jogador 0 colocou o totem quadrado na casa 14; `1c:20>22w37` = jogador 1 moveu o cilíndrico
de 20 para 22 e levantou a barreira 37; `0qx42:14>15w15` = antes de andar, derrubou a barreira 42.
`final` guarda a posição final: `totens` (2 por jogador, em ordem) e `barreiras` (dono de cada barreira, -1 = nenhuma).

Pontos no ranking (só partidas online): vitória 3, empate na liderança 1.
