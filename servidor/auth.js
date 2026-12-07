/* =========================================================
   LOGIN COM TOKEN (JWT)
   Depois do login o site recebe um "token" e manda ele em toda
   requisição no cabeçalho:  Authorization: Bearer <token>
   ========================================================= */

const jwt = require('jsonwebtoken');
const { pool } = require('./db');
const { ErroApp } = require('./erros');

const VALIDADE_TOKEN = '8h';   // depois disso precisa entrar de novo

function gerarToken(usuario) {
  return jwt.sign({ id: String(usuario.id) }, process.env.JWT_SECRET, { expiresIn: VALIDADE_TOKEN });
}

// Lê o token e busca o usuário no banco (null se não tiver token ou se for inválido)
async function lerUsuario(req) {
  const cabecalho = req.headers.authorization || '';
  if (!cabecalho.startsWith('Bearer ')) return null;

  let dados;
  try {
    dados = jwt.verify(cabecalho.slice(7), process.env.JWT_SECRET);
  } catch (erro) {
    return null;   // token vencido ou alterado
  }

  // Busca de novo no banco: se o acesso de super usuário ou a parceria mudou, vale na hora
  const { rows } = await pool.query(
    'SELECT u.*, e_parceira(u.documento) AS parceiro FROM usuarios u WHERE u.id = $1',
    [dados.id]
  );
  return rows[0] || null;
}

// Rotas que funcionam com ou sem login (ex.: ver a agenda, fazer reserva)
async function loginOpcional(req, res, next) {
  req.usuario = await lerUsuario(req);
  next();
}

// Rotas que precisam de login
async function exigirLogin(req, res, next) {
  req.usuario = await lerUsuario(req);
  if (!req.usuario) throw new ErroApp(401, 'Entre na sua conta para continuar.');
  next();
}

// Rotas só do super usuário (página de gerenciamento)
async function exigirSuper(req, res, next) {
  req.usuario = await lerUsuario(req);
  if (!req.usuario) throw new ErroApp(401, 'Entre na sua conta para continuar.');
  if (!req.usuario.super_usuario) throw new ErroApp(403, 'Acesso só para o super usuário.');
  next();
}

module.exports = { gerarToken, loginOpcional, exigirLogin, exigirSuper };
