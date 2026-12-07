/* =========================================================
   ROTAS DA CONTA: criar conta, entrar, ver e alterar os dados
   ========================================================= */

const express = require('express');
const bcrypt = require('bcryptjs');
const { pool } = require('../db');
const { gerarToken, exigirLogin } = require('../auth');
const { ErroApp } = require('../erros');
const { apenasNumeros, texto, usuarioJson } = require('../formatar');

const router = express.Router();

// Pega os campos da conta enviados pelo site (as máscaras saem aqui)
function lerDadosConta(corpo) {
  const empresa = corpo.tipo === 'empresa';
  return {
    tipo: empresa ? 'empresa' : 'pessoa',
    nome: texto(corpo.nome),
    documento: apenasNumeros(corpo.documento),
    responsavel: empresa ? texto(corpo.responsavel) : null,
    email: texto(corpo.email),
    ddi: texto(corpo.ddi) || '+55',
    telefone: apenasNumeros(corpo.telefone),
    origem: texto(corpo.origem)
  };
}

// POST /api/cadastro  ->  cria a conta e já entra
router.post('/cadastro', async (req, res) => {
  const dados = lerDadosConta(req.body);
  const senha = String(req.body.senha || '');

  if (senha.length < 6) throw new ErroApp(400, 'A senha precisa ter pelo menos 6 caracteres.', 'senha');
  if (req.body.consentimento !== true) throw new ErroApp(400, 'É preciso autorizar o uso dos dados.', 'consentimento');

  const senhaHash = await bcrypt.hash(senha, 10);

  // As regras (CPF/CNPJ válido, e-mail repetido...) são conferidas pelo próprio banco
  const { rows } = await pool.query(
    `INSERT INTO usuarios (tipo, nome, documento, responsavel, email, ddi, telefone, origem,
                           senha_hash, consentimento_em)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, NOW())
     RETURNING *, e_parceira(documento) AS parceiro`,
    [dados.tipo, dados.nome, dados.documento, dados.responsavel, dados.email,
     dados.ddi, dados.telefone, dados.origem, senhaHash]
  );

  res.status(201).json({ token: gerarToken(rows[0]), usuario: usuarioJson(rows[0]) });
});

// POST /api/login
router.post('/login', async (req, res) => {
  const email = texto(req.body.email);
  const senha = String(req.body.senha || '');

  const { rows } = await pool.query('SELECT u.*, e_parceira(u.documento) AS parceiro FROM usuarios u WHERE lower(u.email) = lower($1)', [email]);
  const usuario = rows[0];

  // Mesma mensagem nos dois casos, para não revelar quais e-mails têm conta
  const senhaCerta = usuario ? await bcrypt.compare(senha, usuario.senha_hash) : false;
  if (!senhaCerta) throw new ErroApp(401, 'E-mail ou senha incorretos.', 'senha');

  res.json({ token: gerarToken(usuario), usuario: usuarioJson(usuario) });
});

// GET /api/eu  ->  quem está logado
router.get('/eu', exigirLogin, async (req, res) => {
  res.json({ usuario: usuarioJson(req.usuario) });
});

// PUT /api/eu  ->  "Meus dados"
router.put('/eu', exigirLogin, async (req, res) => {
  // O banco também bloqueia (gatilho), mas assim a mensagem fica mais clara
  if (req.usuario.super_usuario) {
    throw new ErroApp(403, 'As informações do super usuário não podem ser alteradas.');
  }

  const dados = lerDadosConta(req.body);
  const novaSenha = String(req.body.novaSenha || '');
  let senhaHash = req.usuario.senha_hash;

  // Trocar a senha é opcional; se trocar, precisa confirmar a senha atual
  if (novaSenha !== '') {
    if (novaSenha.length < 6) throw new ErroApp(400, 'A senha precisa ter pelo menos 6 caracteres.', 'senha');

    const senhaAtualCerta = await bcrypt.compare(String(req.body.senhaAtual || ''), req.usuario.senha_hash);
    if (!senhaAtualCerta) throw new ErroApp(400, 'Senha atual incorreta.', 'senhaAtual');

    senhaHash = await bcrypt.hash(novaSenha, 10);
  }

  const { rows } = await pool.query(
    `UPDATE usuarios
        SET tipo = $2, nome = $3, documento = $4, responsavel = $5, email = $6,
            ddi = $7, telefone = $8, origem = $9, senha_hash = $10
      WHERE id = $1
      RETURNING *, e_parceira(documento) AS parceiro`,
    [req.usuario.id, dados.tipo, dados.nome, dados.documento, dados.responsavel,
     dados.email, dados.ddi, dados.telefone, dados.origem, senhaHash]
  );

  res.json({ usuario: usuarioJson(rows[0]) });
});

module.exports = router;
