/* =========================================================
   ROTAS DAS RESERVAS (agenda, nova solicitação, minhas solicitações,
   cancelar e pedir alteração)
   ========================================================= */

const express = require('express');
const { pool, transacao } = require('../db');
const { loginOpcional, exigirLogin } = require('../auth');
const { ErroApp } = require('../erros');
const {
  STATUS_ATIVOS, STATUS_PENDENTES, apenasNumeros, texto, dataValida, hojeTexto, horaAgora, SELECT_RESERVA, reservaJson
} = require('../formatar');
const { registrarEmail } = require('../emails');
const { enviarPendentes } = require('../enviarEmails');

const router = express.Router();

/*
  GET /api/agenda?inicio=2026-12-01&fim=2026-12-31
  Todas as reservas ativas do período (para o calendário saber o que está ocupado).
  - Confirmadas: vêm com nome e status para todo mundo.
  - Em análise: só o dono vê nome e status; para os outros vem só "ocupado".
*/
router.get('/agenda', loginOpcional, async (req, res) => {
  const { inicio, fim } = req.query;
  if (!dataValida(inicio) || !dataValida(fim)) throw new ErroApp(400, 'Período inválido.');

  const { rows } = await pool.query(
    `SELECT id, data, sala_id, horario_id, status, nome, usuario_id, prioridade
       FROM reservas
      WHERE data BETWEEN $1 AND $2
        AND status = ANY($3::status_reserva[])
      ORDER BY data, hora_inicio`,
    [inicio, fim, STATUS_ATIVOS]
  );

  const meuId = req.usuario ? String(req.usuario.id) : null;
  const souParceiro = Boolean(req.usuario && req.usuario.parceiro);

  res.json({
    reservas: rows.map((r) => {
      const minha = meuId !== null && String(r.usuario_id) === meuId;
      const visivel = r.status === 'confirmada' || minha;
      return {
        id: String(r.id),
        data: r.data,
        salaId: r.sala_id,
        horarioId: r.horario_id,
        visivel: visivel,
        status: visivel ? r.status : null,
        nome: visivel ? r.nome : null,
        // Só para empresa parceira: pedido comum em análise que ela pode tomar
        substituivel: souParceiro && !minha && STATUS_PENDENTES.includes(r.status) && !r.prioridade
      };
    })
  });
});

const MOTIVO_SUBSTITUIDA = 'O mesmo horário foi solicitado por uma empresa parceira do InPETU hub, que tem prioridade.';

// POST /api/reservas  ->  nova solicitação (com ou sem conta). Começa "em-analise".
router.post('/reservas', loginOpcional, async (req, res) => {
  const b = req.body;

  if (b.consentimento !== true) {
    throw new ErroApp(400, 'É preciso autorizar o uso dos dados para enviar a solicitação.', 'consentimento');
  }
  if (!dataValida(b.data)) throw new ErroApp(400, 'Escolha um dia no calendário.');

  // Hoje: não dá para reservar um horário que já começou
  const { rows: horarios } = await pool.query('SELECT inicio FROM horarios WHERE id = $1', [b.horarioId]);
  if (horarios.length === 0) throw new ErroApp(400, 'Escolha um horário.', 'horario');
  if (b.data === hojeTexto() && horarios[0].inicio.slice(0, 5) <= horaAgora()) {
    throw new ErroApp(400, 'Esse horário já começou. Escolha outro.', 'horario');
  }

  const salaId = texto(b.salaId);
  const parceiro = Boolean(req.usuario && req.usuario.parceiro);

  // Tudo numa transação: se a reserva do parceiro não puder ser gravada,
  // os pedidos comuns que ele tiraria do lugar voltam a ficar como estavam
  const { id, substituidas } = await transacao(async (client) => {
    // Mesma trava do gatilho de conflito: ninguém mexe nesta sala/dia até terminar
    await client.query('SELECT pg_advisory_xact_lock(hashtext($1))', [salaId + '|' + b.data]);

    /*
      Empresa parceira fica com o lugar de pedidos COMUNS ainda em análise
      que cruzam o horário dela. Não mexe em reserva confirmada nem em pedido
      de outro parceiro: nesses casos o gatilho do banco recusa com 23P01.
    */
    let substituidas = [];
    if (parceiro) {
      const { rows } = await client.query(
        `UPDATE reservas r
            SET status = 'recusada', motivo = $4, analisada_em = NOW(), analisada_por_id = NULL
           FROM horarios h
          WHERE h.id = $3
            AND r.sala_id = $1 AND r.data = $2
            AND r.status = ANY($5::status_reserva[])
            AND NOT r.prioridade
            AND r.hora_inicio < h.fim AND h.inicio < r.hora_fim
          RETURNING r.*`,
        [salaId, b.data, b.horarioId, MOTIVO_SUBSTITUIDA, STATUS_PENDENTES]
      );
      substituidas = rows;
    }

    // Sala livre, dia bloqueado, CPF/CNPJ válido, prioridade... são decididos pelo banco (gatilhos e CHECKs)
    const { rows: [nova] } = await client.query(
      `INSERT INTO reservas (usuario_id, data, sala_id, horario_id, nome, documento, email,
                             ddi, telefone, origem, tematica, consentimento_em)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, NOW())
       RETURNING id`,
      [req.usuario ? req.usuario.id : null, b.data, salaId, b.horarioId, texto(b.nome),
       apenasNumeros(b.documento), texto(b.email), texto(b.ddi) || '+55',
       apenasNumeros(b.telefone), texto(b.origem), texto(b.tematica)]
    );

    if (substituidas.length > 0) {
      const ids = substituidas.map((r) => r.id);
      await client.query('UPDATE reservas SET substituida_por_id = $1 WHERE id = ANY($2::BIGINT[])', [nova.id, ids]);
      // Pedido de alteração pendente de uma reserva que saiu da fila também é encerrado
      await client.query(
        `UPDATE alteracoes_reserva SET status = 'recusada', resposta = $2, respondida_em = NOW()
          WHERE reserva_id = ANY($1::BIGINT[]) AND status = 'pendente'`,
        [ids, 'A reserva foi substituída por um pedido de empresa parceira.']
      );
      // E-mail automático avisando quem perdeu o lugar
      for (const r of substituidas) {
        await registrarEmail(client, 'reserva-substituida', r, MOTIVO_SUBSTITUIDA);
      }
    }

    return { id: nova.id, substituidas };
  });

  if (substituidas.length > 0) enviarPendentes();

  const completa = await pool.query(SELECT_RESERVA + ' WHERE r.id = $1', [id]);
  res.status(201).json({ reserva: reservaJson(completa.rows[0]) });
});

// GET /api/minhas-reservas
router.get('/minhas-reservas', exigirLogin, async (req, res) => {
  const { rows } = await pool.query(
    SELECT_RESERVA + ' WHERE r.usuario_id = $1 ORDER BY r.data DESC, r.hora_inicio DESC',
    [req.usuario.id]
  );
  res.json({ reservas: rows.map(reservaJson) });
});

// POST /api/reservas/:id/cancelar  ->  o cliente cancela a própria solicitação
router.post('/reservas/:id/cancelar', exigirLogin, async (req, res) => {
  const { rows } = await pool.query(
    `UPDATE reservas
        SET status = 'cancelada', cancelada_pelo_cliente = TRUE,
            analisada_por_id = $2, analisada_em = NOW()
      WHERE id = $1 AND usuario_id = $2
        AND status = ANY($3::status_reserva[])
        AND data >= CURRENT_DATE
      RETURNING id`,
    [req.params.id, req.usuario.id, STATUS_ATIVOS]
  );

  if (rows.length === 0) throw new ErroApp(404, 'Solicitação não encontrada ou não pode mais ser cancelada.');
  res.json({ aviso: 'Solicitação cancelada.' });
});

// POST /api/reservas/:id/alteracao  ->  o cliente pede para mudar dia/sala/horário
router.post('/reservas/:id/alteracao', exigirLogin, async (req, res) => {
  const data = req.body.data;
  const salaId = texto(req.body.salaId);
  const horarioId = texto(req.body.horarioId);
  const motivo = texto(req.body.motivo);

  if (!dataValida(data) || data < hojeTexto()) throw new ErroApp(400, 'Escolha uma data a partir de hoje.', 'data');
  if (motivo.length < 10) throw new ErroApp(400, 'Explique o motivo da alteração (pelo menos 10 caracteres).', 'motivo');

  await transacao(async (client) => {
    // FOR UPDATE: "segura" a reserva até o fim, para ninguém mexer nela ao mesmo tempo
    const { rows: [r] } = await client.query(
      `SELECT * FROM reservas
        WHERE id = $1 AND usuario_id = $2
          AND status = ANY($3::status_reserva[]) AND data >= CURRENT_DATE
        FOR UPDATE`,
      [req.params.id, req.usuario.id, STATUS_ATIVOS]
    );
    if (!r) throw new ErroApp(404, 'Solicitação não encontrada ou não pode mais ser alterada.');

    // Confere o novo horário: tipo certo, dia aberto e sem outra reserva no meio
    const { rows: [novo] } = await client.query(
      `SELECT s.e_visita, s.ativa, h.so_visita,
              EXISTS (SELECT 1 FROM dias_bloqueados b WHERE b.data = $1::date) AS bloqueado,
              EXISTS (SELECT 1 FROM reservas o
                       WHERE o.sala_id = s.id AND o.data = $1::date AND o.id <> $4
                         AND o.status = ANY($5::status_reserva[])
                         AND o.hora_inicio < h.fim AND h.inicio < o.hora_fim) AS ocupado
         FROM salas s, horarios h
        WHERE s.id = $2 AND h.id = $3`,
      [data, salaId, horarioId, r.id, STATUS_ATIVOS]
    );

    if (!novo) throw new ErroApp(400, 'Escolha uma sala e um horário válidos.', 'horario');
    if (novo.e_visita !== (r.tipo === 'visita') || novo.so_visita !== novo.e_visita) {
      throw new ErroApp(400, 'Esse horário não vale para este tipo de solicitação.', 'horario');
    }
    if (novo.bloqueado || !novo.ativa) throw new ErroApp(400, 'O hub não está aceitando reservas nesse dia ou sala.', 'data');
    if (novo.ocupado) throw new ErroApp(409, 'Esse horário já está ocupado. Escolha outro.', 'horario');

    // A reserva continua no horário atual até o super usuário responder
    await client.query(
      `INSERT INTO alteracoes_reserva (reserva_id, data_anterior, sala_anterior_id, horario_anterior_id,
                                       nova_data, nova_sala_id, novo_horario_id, motivo)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
      [r.id, r.data, r.sala_id, r.horario_id, data, salaId, horarioId, motivo]
    );
  });

  res.status(201).json({ aviso: 'Pedido de alteração enviado. Aguarde a análise da equipe.' });
});

module.exports = router;
