// Karaokê dos amigos — servidor
// Guarda a fila, busca no YouTube e mantém TV e celulares sincronizados.
const express = require("express");
const http = require("http");
const path = require("path");
const crypto = require("crypto");
const QRCode = require("qrcode");
const { Server } = require("socket.io");

const PORT = process.env.PORT || 3000;
const YT_KEY = process.env.YOUTUBE_API_KEY || "";
const PUBLIC_URL = process.env.PUBLIC_URL || ""; // opcional: endereço que vai no QR code
const BUSCAS_POR_HORA = Number(process.env.BUSCAS_POR_HORA || 20); // por pessoa (IP)

const app = express();
const server = http.createServer(app);
const io = new Server(server);

app.use(express.static(path.join(__dirname, "public")));
app.get("/tv", (req, res) => res.sendFile(path.join(__dirname, "public", "tv.html")));

// ---------------- Estado (em memória) ----------------
const cantores = new Map(); // token -> { id, nome }
const enviadas = new Map(); // singerId -> quantas músicas já mandou (define a "rodada")
let fila = []; // { id, singerId, busca, video|null, rodada, criadoEm }
let atual = null; // entrada que está tocando/escolhendo na TV
let votos = new Map(); // singerId de quem votou -> nota (0 a 100), da música atual
const notas = new Map(); // singerId -> [médias de cada música cantada]

function nomeDe(singerId) {
  for (const c of cantores.values()) if (c.id === singerId) return c.nome;
  return "?";
}

// Fila justa: primeiro todo mundo canta 1 vez, depois todo mundo 2 vezes...
function ordenar() {
  fila.sort((a, b) => a.rodada - b.rodada || a.criadoEm - b.criadoEm);
}

function publico(e) {
  return e && { id: e.id, singerId: e.singerId, nome: nomeDe(e.singerId), busca: e.busca, video: e.video };
}

function ranking() {
  const lista = [];
  for (const [singerId, ns] of notas) {
    if (!ns.length) continue;
    const media = Math.round(ns.reduce((a, b) => a + b, 0) / ns.length);
    lista.push({ singerId, nome: nomeDe(singerId), media, musicas: ns.length, melhor: Math.max(...ns) });
  }
  return lista.sort((a, b) => b.media - a.media || b.melhor - a.melhor);
}

function estado() {
  return { fila: fila.map(publico), atual: publico(atual), votos: votos.size, ranking: ranking(), buscaAtiva: !!YT_KEY };
}

function transmitir() {
  io.emit("estado", estado());
}

// ---------------- Busca no YouTube ----------------
const cache = new Map(); // termo -> { quando, resultados }
const usoBusca = new Map(); // ip -> [timestamps]

function limiteOk(ip) {
  const agora = Date.now();
  const lista = (usoBusca.get(ip) || []).filter((t) => agora - t < 3600e3);
  if (lista.length >= BUSCAS_POR_HORA) return false;
  lista.push(agora);
  usoBusca.set(ip, lista);
  return true;
}

function decodificar(s) {
  return String(s)
    .replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/&#39;/g, "'")
    .replace(/&lt;/g, "<").replace(/&gt;/g, ">");
}

async function buscarYouTube(termo) {
  const chave = termo.toLowerCase().trim();
  const c = cache.get(chave);
  if (c && Date.now() - c.quando < 24 * 3600e3) return { resultados: c.resultados, doCache: true };

  if (!YT_KEY) {
    // Modo de teste sem chave: devolve resultados de mentira para ver a interface funcionando.
    const resultados = [1, 2, 3].map((n) => ({
      id: "teste" + n, titulo: `[TESTE] ${termo} — opção ${n}`, canal: "Sem chave da API",
      thumb: "",
    }));
    return { resultados, doCache: false };
  }

  const url = new URL("https://www.googleapis.com/youtube/v3/search");
  url.search = new URLSearchParams({
    part: "snippet", type: "video", videoEmbeddable: "true", maxResults: "6",
    q: termo, key: YT_KEY, regionCode: "BR",
  }).toString();
  const r = await fetch(url);
  if (!r.ok) {
    const txt = await r.text();
    const quota = /quota/i.test(txt);
    throw new Error(quota ? "O limite diário de buscas do YouTube acabou. Cole o link do vídeo." : "Falha na busca do YouTube.");
  }
  const json = await r.json();
  const resultados = (json.items || []).map((it) => ({
    id: it.id.videoId,
    titulo: decodificar(it.snippet.title),
    canal: decodificar(it.snippet.channelTitle),
    thumb: (it.snippet.thumbnails.medium || it.snippet.thumbnails.default || {}).url || "",
  }));
  cache.set(chave, { quando: Date.now(), resultados });
  return { resultados, doCache: false };
}

// Aceita link colado: youtube.com/watch?v=, youtu.be/, shorts/
function idDoLink(texto) {
  const m = String(texto).match(/(?:v=|youtu\.be\/|shorts\/|embed\/)([A-Za-z0-9_-]{11})/);
  return m ? m[1] : null;
}

app.get("/api/search", async (req, res) => {
  const q = String(req.query.q || "").slice(0, 120).trim();
  if (!q) return res.json({ resultados: [] });
  const id = idDoLink(q);
  if (id) return res.json({ resultados: [{ id, titulo: "Vídeo do link colado", canal: "", thumb: `https://i.ytimg.com/vi/${id}/mqdefault.jpg` }] });
  const ip = req.headers["x-forwarded-for"]?.split(",")[0].trim() || req.socket.remoteAddress;
  // busca já em cache não gasta limite
  if (!cache.has(q.toLowerCase()) && !limiteOk(ip)) {
    return res.status(429).json({ erro: "Muitas buscas seguidas. Espere um pouco ou cole o link do vídeo." });
  }
  try {
    res.json(await buscarYouTube(q));
  } catch (e) {
    res.status(502).json({ erro: e.message });
  }
});

app.get("/api/qr", async (req, res) => {
  const proto = req.headers["x-forwarded-proto"] || req.protocol;
  const url = PUBLIC_URL || `${proto}://${req.headers.host}/`;
  const png = await QRCode.toBuffer(url, { margin: 1, width: 320 });
  res.set("X-Url", url).type("png").send(png);
});

app.get("/api/url", (req, res) => {
  const proto = req.headers["x-forwarded-proto"] || req.protocol;
  res.json({ url: PUBLIC_URL || `${proto}://${req.headers.host}/` });
});

// ---------------- Tempo real ----------------
function limparTexto(s, max) {
  return String(s || "").replace(/\s+/g, " ").trim().slice(0, max);
}

function videoValido(v) {
  if (!v || typeof v.id !== "string" || !/^[A-Za-z0-9_-]{6,20}$/.test(v.id)) return null;
  return { id: v.id, titulo: limparTexto(v.titulo, 150), canal: limparTexto(v.canal, 80), thumb: /^https:\/\//.test(v.thumb) ? v.thumb : "" };
}

io.on("connection", (socket) => {
  let eu = null; // { id, nome }
  socket.emit("estado", estado());

  // Celular entra com nome. O token fica salvo no celular para manter a identidade.
  socket.on("entrar", ({ token, nome } = {}, responder) => {
    nome = limparTexto(nome, 24);
    if (token && cantores.has(token)) {
      eu = cantores.get(token);
      if (nome) eu.nome = nome;
    } else {
      if (!nome) return responder?.({ erro: "Digite seu nome." });
      token = crypto.randomUUID();
      eu = { id: crypto.randomUUID().slice(0, 8), nome };
      cantores.set(token, eu);
    }
    responder?.({ token, id: eu.id, nome: eu.nome });
    transmitir();
  });

  socket.on("adicionar", ({ busca, video } = {}, responder) => {
    if (!eu) return responder?.({ erro: "Entre com seu nome primeiro." });
    busca = limparTexto(busca, 120);
    const v = videoValido(video);
    if (!busca && !v) return responder?.({ erro: "Digite o nome da música." });
    const minhas = fila.filter((e) => e.singerId === eu.id).length;
    if (minhas >= 5) return responder?.({ erro: "Você já tem 5 músicas na fila. Espere uma tocar." });
    const rodada = enviadas.get(eu.id) || 0;
    enviadas.set(eu.id, rodada + 1);
    fila.push({ id: crypto.randomUUID().slice(0, 8), singerId: eu.id, busca: busca || v.titulo, video: v, rodada, criadoEm: Date.now() });
    ordenar();
    responder?.({ ok: true });
    transmitir();
  });

  socket.on("remover", ({ id } = {}) => {
    const e = fila.find((x) => x.id === id);
    if (!e) return;
    if (!socket.data.tv && (!eu || e.singerId !== eu.id)) return; // só remove a própria (ou a TV)
    fila = fila.filter((x) => x.id !== id);
    transmitir();
  });

  // Nota de 0 a 100 para quem está cantando (dá para mudar enquanto a música toca)
  socket.on("votar", ({ nota } = {}, responder) => {
    if (!eu) return responder?.({ erro: "Entre com seu nome primeiro." });
    if (!atual || !atual.video) return responder?.({ erro: "Nenhuma música tocando agora." });
    if (atual.singerId === eu.id) return responder?.({ erro: "Não vale votar em você mesmo 😉" });
    nota = Math.round(Number(nota));
    if (!Number.isFinite(nota) || nota < 0 || nota > 100) return responder?.({ erro: "Nota de 0 a 100." });
    votos.set(eu.id, nota);
    responder?.({ ok: true, nota, entrada: atual.id });
    transmitir();
  });

  // ----- Comandos da TV -----
  socket.on("tv:ola", () => {
    socket.data.tv = true;
    socket.emit("estado", estado());
  });

  // TV pega a próxima da fila
  socket.on("tv:proxima", (_, responder) => {
    if (!socket.data.tv) return;
    atual = fila.shift() || null;
    votos = new Map();
    responder?.(publico(atual));
    transmitir();
  });

  // TV escolheu o vídeo de uma música que veio só com o nome
  socket.on("tv:escolheu", ({ video } = {}) => {
    if (!socket.data.tv || !atual) return;
    atual.video = videoValido(video);
    transmitir();
  });

  // Música acabou. Se foi pulada, fica sem nota.
  socket.on("tv:terminou", ({ pulou } = {}, responder) => {
    if (!socket.data.tv) return;
    let resultado = null;
    if (atual && !pulou && votos.size) {
      const lista = [...votos.values()];
      const media = Math.round(lista.reduce((a, b) => a + b, 0) / lista.length);
      if (!notas.has(atual.singerId)) notas.set(atual.singerId, []);
      notas.get(atual.singerId).push(media);
      resultado = { nome: nomeDe(atual.singerId), musica: atual.video ? atual.video.titulo : atual.busca, media, votos: lista.length };
    }
    atual = null;
    votos = new Map();
    responder?.({ resultado, ranking: ranking() });
    transmitir();
  });
});

server.listen(PORT, () => {
  console.log(`Karaokê rodando em http://localhost:${PORT}  (TV: /tv)`);
  if (!YT_KEY) console.log("Sem YOUTUBE_API_KEY: busca em modo de teste.");
});
