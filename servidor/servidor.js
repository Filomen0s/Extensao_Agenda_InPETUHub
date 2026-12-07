/* =========================================================
   SERVIDOR - InPETU hub (Node.js + Express + PostgreSQL)
   - /api/...  -> rotas que leem e gravam no banco
   - o resto   -> o próprio site (index.html, gerenciamentoCadastro...)
   Ligar:  npm start   (ou  npm run dev  para reiniciar sozinho ao salvar)
   ========================================================= */

const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '.env'), quiet: true });

const express = require('express');
const cors = require('cors');
require('./db');   // abre o pool e testa a conexão
const { tratarErro } = require('./erros');

if (!process.env.JWT_SECRET) {
  console.error('Falta o JWT_SECRET no arquivo servidor/.env (veja o .env.example).');
  process.exit(1);
}

const app = express();

// Deixa o site aberto em outro endereço (Netlify, Live Server) usar a API.
// CORS_ORIGEM (opcional) limita aos endereços listados, separados por vírgula.
const origens = (process.env.CORS_ORIGEM || '').split(',').map((o) => o.trim()).filter(Boolean);
app.use(cors(origens.length > 0 ? { origin: origens } : undefined));
app.use(express.json());   // lê o JSON que o site manda no corpo das requisições

/* ---------------- API ---------------- */

// Para o Render saber que o servidor está no ar (e para "acordar" o servidor)
app.get('/api/saude', (req, res) => res.json({ ok: true }));

app.use('/api', require('./rotas/conta'));
app.use('/api', require('./rotas/reservas'));
app.use('/api/admin', require('./rotas/admin'));

app.use('/api', (req, res) => {
  res.status(404).json({ erro: 'Rota não encontrada.' });
});

/* ---------------- SITE ----------------
   Só os arquivos do site são públicos (a pasta "servidor" e o .env não).
*/

const pastaSite = path.join(__dirname, '..');

app.get('/', (req, res) => res.sendFile(path.join(pastaSite, 'index.html')));
['index.html', 'index.css', 'index.js'].forEach((arquivo) => {
  app.get('/' + arquivo, (req, res) => res.sendFile(path.join(pastaSite, arquivo)));
});
app.use('/img', express.static(path.join(pastaSite, 'img')));
app.use('/gerenciamentoCadastro', express.static(path.join(pastaSite, 'gerenciamentoCadastro')));

/* ---------------- ERROS ---------------- */

app.use(tratarErro);

const PORTA = Number(process.env.PORT) || 3000;
app.listen(PORTA, () => {
  console.log(`🚀 Servidor rodando em http://localhost:${PORTA}`);
  require('./enviarEmails').iniciarEnvioEmails();   // começa a mandar os e-mails da fila
  require('./aceiteAutomatico').iniciarAceiteAutomatico();   // aceita pedidos sem resposta em 48h
});
