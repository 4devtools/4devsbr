# Trilha

Jogo de Trilha (moinho / *nine men's morris*) para duas pessoas, cada uma no seu celular.

- Acesse `/trilha/` e toque em **Criar sala**. Compartilhe o link ou o código de 5 letras.
- O outro jogador abre o link (ou digita o código e toca em **Entrar na sala**).
- Também há o modo **Jogar no mesmo celular**.

A comunicação é direta entre os celulares (WebRTC via [PeerJS](https://peerjs.com)), usando o servidor
público gratuito do PeerJS apenas para o "aperto de mão" inicial. Não precisa de backend: funciona em
hospedagem estática (GitHub Pages).

Se a página for recarregada, a partida é retomada automaticamente (estado salvo no `sessionStorage`).

Obs.: em algumas redes móveis muito restritivas (NAT simétrico) a conexão P2P pode falhar sem um servidor TURN.
