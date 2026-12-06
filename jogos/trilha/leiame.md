# Trilha

Jogo de Trilha (moinho / *nine men's morris*) para duas pessoas, cada uma no seu celular.

- Acesse `/jogos/trilha/` (o endereço antigo `/trilha/` redireciona para cá) e toque em **Criar sala**. Compartilhe o link ou o código de 5 letras.
- O outro jogador abre o link (ou digita o código e toca em **Entrar na sala**).
- Também há o modo **Jogar no mesmo celular**.

A comunicação é direta entre os celulares (WebRTC via [PeerJS](https://peerjs.com)), usando o servidor
público gratuito do PeerJS apenas para o "aperto de mão" inicial. Não precisa de backend: funciona em
hospedagem estática (GitHub Pages).

Se a página for recarregada, a partida é retomada automaticamente (estado salvo no `sessionStorage`).

Obs.: em algumas redes móveis muito restritivas (NAT simétrico) a conexão P2P pode falhar sem um servidor TURN.

## Firestore (jogadores, histórico e placar)

Projeto Firebase `many-data-mrf-202612`, banco `(default)`, login anônimo. As jogadas continuam indo direto entre
os celulares (PeerJS); o Firestore só guarda:

```
jogos/trilha/jogadores/{uid}   apelido, avatar, vitorias, derrotas, partidas, ultimoAcesso
jogos/trilha/partidas/{id}     jogadores, vencedor, placar, lances, hist, regras, inicio, fim, duracaoSeg
jogos/trilha/salas/{CODIGO}    jogadores, regras, placar da sala, partidas, expiraEm
```

`hist` usa notação compacta: `p5` colocou no ponto 5, `m3-4` moveu de 3 para 4, `r9` removeu a peça do ponto 9.
As regras de segurança estão em `../firestore.rules` (valem para todos os jogos) (colar em Firestore → Regras). Para apagar salas antigas
automaticamente, crie uma política de TTL no grupo de coleções `salas`, campo `expiraEm`.
