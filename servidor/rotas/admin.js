/* =========================================================
   ROTAS DO ADMINISTRADOR (página gerenciamentoCadastro)
   Todas exigem login de super usuário.
   ========================================================= */

const express = require('express');
const { pool, transacao } = require('../db');
const { exigirSuper } = require('../auth');
const { ErroApp } = require('../erros');
const { registrarEmail } = require('../emails');
const { enviarPendentes, envioLigado } = require('../enviarEmails');
const { aceitarVencidos } = require('../aceiteAutomatico');
const { STATUS_ATIVOS, texto, usuarioJson, SELECT_RESERVA, reservaJson } = require('../formatar');

const router = express.Router();
router.use(exigirSuper);   // vale para todas as rotas abaixo

// GET /api/admin/reservas
router.get('/reservas', async (req, res) => {
  await aceitarVencidos();   // a fila nunca aparece com pedido de mais de 48h sem resposta
  const { rows } = await pool.query(SELECT_RESERVA + ' ORDER BY r.data, r.hora_inicio');
  res.json({ reservas: rows.map(reservaJson) });
});

// GET /api/admin/usuarios  (com o número de solicitações de cada um)
router.get('/usuarios', async (req, res) => {
  const { rows } = await pool.query(
    `SELECT u.*, e_parceira(u.documento) AS parceiro, COUNT(r.id)::INT AS solicitacoes
       FROM usuarios u
       LEFT JOIN reservas r ON r.usuario_id = u.id
      GROUP BY u.id
      ORDER BY u.criado_em`
  );
  res.json({ usuarios: rows.map((u) => ({ ...usuarioJson(u), solicitacoes: u.solicitacoes })) });
});

// GET /api/admin/emails
router.get('/emails', async (req, res) => {
  const { rows } = await pool.query(
    `SELECT id, tipo, para, assunto, corpo, status, tentativas, erro, criado_em, enviado_em
       FROM emails ORDER BY id DESC`
  );
  res.json({
    envioLigado: envioLigado,   // false = SMTP não configurado no .env
    emails: rows.map((e) => ({
      id: String(e.id), tipo: e.tipo, para: e.para, assunto: e.assunto, corpo: e.corpo,
      status: e.status, tentativas: e.tentativas, erro: e.erro,
      criadoEm: e.criado_em, enviadoEm: e.enviado_em
    }))
  });
});

// POST /api/admin/emails/:id/reenviar  ->  volta um e-mail com erro para a fila
router.post('/emails/:id/reenviar', async (req, res) => {
  const { rowCount } = await pool.query(
    `UPDATE emails SET status = 'pendente', tentativas = 0, erro = NULL
      WHERE id = $1 AND status = 'erro'`,
    [req.params.id]
  );
  if (rowCount === 0) throw new ErroApp(409, 'Este e-mail não está com erro. Atualize a página.');

  enviarPendentes();
  res.json({ aviso: 'E-mail colocado na fila de novo.' });
});

// Texto do aviso depois de liberar/recusar/cancelar/responder alteração
function avisoEmail(para) {
  return envioLigado
    ? `E-mail para ${para} sendo enviado.`
    : `E-mail para ${para} colocado na fila (envio desligado: falta o SMTP no .env).`;
}

/* ---------------- Liberar / recusar / cancelar ---------------- */

const ACOES = {
  liberar:  { status: 'confirmada', de: ['solicitada', 'em-analise'], motivo: false, aviso: 'Reserva liberada.',     email: 'reserva-aceita' },
  recusar:  { status: 'recusada',   de: ['solicitada', 'em-analise'], motivo: true,  aviso: 'Solicitação recusada.', email: 'reserva-recusada' },
  cancelar: { status: 'cancelada',  de: ['confirmada'],               motivo: true,  aviso: 'Reserva cancelada.',   email: 'reserva-cancelada' }
};

// POST /api/admin/reservas/:id/liberar | recusar | cancelar   { motivo }
router.post('/reservas/:id/:acao', async (req, res) => {
  const config = ACOES[req.params.acao];
  if (!config) throw new ErroApp(404, 'Ação inválida.');

  const motivo = texto(req.body.motivo);
  if (config.motivo && motivo.length < 5) {
    throw new ErroApp(400, 'Escreva o motivo (pelo menos 5 caracteres). Ele vai no e-mail para o cliente.', 'motivo');
  }

  const reserva = await transacao(async (client) => {
    // Só muda se ainda estiver no status esperado (evita analisar duas vezes)
    const { rows: [r] } = await client.query(
      `UPDATE reservas
          SET status = $2::status_reserva, analisada_por_id = $3, analisada_em = NOW(), motivo = $4
        WHERE id = $1 AND status = ANY($5::status_reserva[])
          AND ($2::status_reserva <> 'cancelada' OR data >= CURRENT_DATE)
        RETURNING *`,
      [req.params.id, config.status, req.usuario.id, motivo || null, config.de]
    );
    if (!r) throw new ErroApp(409, 'Esta solicitação já foi analisada ou não aceita mais esta ação. Atualize a página.');

    // E-mail automático: aviso de aceite, ou o motivo da recusa/cancelamento (fica na fila da tabela "emails")
    if (config.email) await registrarEmail(client, config.email, r, motivo);
    return r;
  });

  if (config.email) enviarPendentes();   // manda já, sem esperar a próxima rodada
  res.json({
    aviso: config.email ? `${config.aviso} ${avisoEmail(reserva.email)}` : config.aviso
  });
});

/* ---------------- Pedidos de alteração ---------------- */

// POST /api/admin/alteracoes/:id/permitir
router.post('/alteracoes/:id/permitir', async (req, res) => {
  let email;
  try {
    email = await transacao(async (client) => {
      const { rows: [a] } = await client.query(
        "SELECT * FROM alteracoes_reserva WHERE id = $1 AND status = 'pendente' FOR UPDATE",
        [req.params.id]
      );
      if (!a) throw new ErroApp(409, 'Este pedido já foi respondido. Atualize a página.');

      const { rows: [r] } = await client.query('SELECT status FROM reservas WHERE id = $1 FOR UPDATE', [a.reserva_id]);
      if (!STATUS_ATIVOS.includes(r.status)) throw new ErroApp(409, 'A reserva não está mais ativa.');

      // Move a reserva. Se o novo horário estiver ocupado, o gatilho do banco impede (erro 23P01).
      const { rows: [movida] } = await client.query(
        'UPDATE reservas SET data = $2, sala_id = $3, horario_id = $4 WHERE id = $1 RETURNING *',
        [a.reserva_id, a.nova_data, a.nova_sala_id, a.novo_horario_id]
      );
      await client.query(
        "UPDATE alteracoes_reserva SET status = 'aprovada', respondida_por_id = $2, respondida_em = NOW() WHERE id = $1",
        [a.id, req.usuario.id]
      );

      // E-mail automático avisando o cliente do novo dia/horário
      await registrarEmail(client, 'alteracao-aprovada', movida, null, a);
      return movida.email;
    });
  } catch (erro) {
    if (erro.code === '23P01') {
      throw new ErroApp(409, 'O novo horário não está mais livre. Recuse a alteração e explique o motivo ao cliente.');
    }
    throw erro;
  }

  enviarPendentes();   // manda já, sem esperar a próxima rodada
  res.json({ aviso: `Alteração permitida. ${avisoEmail(email)}` });
});

// POST /api/admin/alteracoes/:id/recusar   { motivo }
router.post('/alteracoes/:id/recusar', async (req, res) => {
  const motivo = texto(req.body.motivo);
  if (motivo.length < 5) {
    throw new ErroApp(400, 'Escreva o motivo (pelo menos 5 caracteres). Ele vai no e-mail para o cliente.', 'motivo');
  }

  const email = await transacao(async (client) => {
    const { rows: [a] } = await client.query(
      `UPDATE alteracoes_reserva
          SET status = 'recusada', resposta = $2, respondida_por_id = $3, respondida_em = NOW()
        WHERE id = $1 AND status = 'pendente'
        RETURNING *`,
      [req.params.id, motivo, req.usuario.id]
    );
    if (!a) throw new ErroApp(409, 'Este pedido já foi respondido. Atualize a página.');

    const { rows: [r] } = await client.query('SELECT * FROM reservas WHERE id = $1', [a.reserva_id]);
    await registrarEmail(client, 'alteracao-recusada', r, motivo, a);
    return r.email;
  });

  enviarPendentes();
  res.json({ aviso: `Alteração recusada. ${avisoEmail(email)}` });
});

/*
  Acesso de super usuário: NÃO existe rota para dar ou tirar.
  Super usuário só é cadastrado direto no banco de dados
  (veja "Cadastrar super usuário" no fim do banco/inpetu_hub.sql).
*/

module.exports = router;
