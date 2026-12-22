# 🎤 Karaokê dos amigos

O vídeo do YouTube aparece grande no projetor (pelo Fire Stick), com a fila e o nome de quem pediu na lateral.
Cada amigo entra pelo QR code no celular e pede a música.

- **Celular:** `https://SEU-ENDERECO/`
- **TV (Fire Stick):** `https://SEU-ENDERECO/tv`

## Como funciona

- **Fila justa:** primeiro todo mundo canta uma vez, depois todo mundo canta a segunda, e assim por diante.
- **Escolha no celular:** a pessoa busca, vê as opções com miniatura e toca no vídeo certo.
- **"Mandar só o nome":** quando chega a vez, a TV mostra 5 opções. Você escolhe com o controle, ou a primeira começa sozinha em 15 s.
- **Link colado:** quem colar um link do YouTube na busca pula a pesquisa.
- **Limite por pessoa:** até 5 músicas na fila ao mesmo tempo, e cada um só tira as próprias.
- **Antes de cada música:** a TV mostra "Agora é a vez de FULANO" com contagem de 7 s.

### Nota e ranking

- Enquanto a música toca, aparece no celular de todo mundo, menos no de quem está cantando, um controle de **0 a 100**. Dá para mudar a nota até a música acabar.
- No fim da música, a TV mostra a média dos votos com uma frase divertida e, logo depois, o **ranking da noite** (média de cada cantor).
- Música pulada fica sem nota. Ninguém vota em si mesmo.
- O ranking também aparece no celular e zera quando o servidor reinicia.

### Controle do Fire Stick

| Momento | OK (centro) | ➡ Direita | ⬆ ⬇ |
|---|---|---|---|
| Tela inicial | começa a festa | | |
| Chamada da vez | começa já | pula a música | |
| Escolha do vídeo | confirma | pula a música | troca a opção |
| Tocando | pausa / continua | pergunta se quer pular (OK confirma) | |

O botão Voltar fecha o navegador, então evite apertar durante a festa.

## 1. Chave da API do YouTube (grátis, uns 5 minutos)

1. Acesse https://console.cloud.google.com/ e crie um projeto (por exemplo, "karaoke").
2. Em **APIs e serviços → Biblioteca**, procure **YouTube Data API v3** e clique em **Ativar**.
3. Em **APIs e serviços → Credenciais**, clique em **Criar credenciais → Chave de API**.
4. Recomendado: edite a chave e, em "Restrições de API", deixe só a **YouTube Data API v3**.

A cota grátis dá **100 buscas por dia**. Buscas repetidas ficam guardadas por 24 h e não gastam cota, e links colados também não. Cada pessoa pode fazer até 20 buscas por hora (variável `BUSCAS_POR_HORA`).

## 2. Testar no seu notebook

```bash
npm install
# Windows (PowerShell):  $env:YOUTUBE_API_KEY="SUA_CHAVE"; npm start
# Linux/macOS:           YOUTUBE_API_KEY=SUA_CHAVE npm start
```

Abra `http://localhost:3000/tv` no notebook e `http://IP-DO-NOTEBOOK:3000` no celular, na mesma rede Wi-Fi.
Sem a chave, a busca entra em **modo de teste**: devolve resultados de mentira, que servem para ver a fila funcionando mas não tocam.

## 3. Colocar na internet (para usar sem notebook)

Qualquer serviço que rode Node.js e aceite WebSocket serve. Um caminho grátis é o **Render**:

1. Suba esta pasta para um repositório no seu GitHub.
2. Em https://render.com, crie um **Web Service** ligado ao repositório.
   - Build command: `npm install`
   - Start command: `npm start`
3. Em **Environment**, adicione `YOUTUBE_API_KEY` com a sua chave.
4. O Render te dá um endereço do tipo `https://karaoke-xxxx.onrender.com`.

No plano grátis o servidor "dorme" quando ninguém usa, e a primeira abertura demora cerca de 1 minuto. Abra a página uns minutos antes da festa.
Se o servidor reiniciar, a fila é perdida, porque fica só na memória. Para uma noite de karaokê isso basta.

## 4. No Fire Stick

1. Instale o navegador **Silk** pela loja da Amazon, se ainda não tiver.
2. Abra `https://SEU-ENDERECO/tv` e salve nos favoritos.
3. Coloque em tela cheia e aperte **OK** na tela inicial. Esse primeiro OK libera o som automático do navegador.
4. Dica: em Configurações → Tela e sons → Protetor de tela, aumente o tempo ou desative. Senão o protetor pode aparecer enquanto a fila está vazia.

## Limitações conhecidas

- Alguns vídeos não podem tocar fora do YouTube. A busca já filtra a maioria, e se algum escapar a TV avisa e pula.
- Podem aparecer anúncios do YouTube entre as músicas.
- Quem tiver o endereço consegue pedir músicas. Ele só aparece no QR code da TV, mas não compartilhe por aí.
