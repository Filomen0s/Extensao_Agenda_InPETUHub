/* =========================================================
   ACEITE AUTOMÁTICO
   Pedido que ninguém aceitou nem recusou em 48h (PRAZO_ACEITE_HORAS)
   é aceito pelo sistema. Roda quando o servidor liga e depois a cada minuto.
   Depois de aceito, nenhuma empresa parceira tira mais o lugar dele.
   O cliente recebe o e-mail automático de "solicitação aceita".
   ========================================================= */

const { transacao } = require('./db');
const { STATUS_PENDENTES, PRAZO_ACEITE_HORAS } = require('./formatar');
const { registrarEmail } = require('./emails');
const { enviarPendentes } = require('./enviarEmails');

const INTERVALO = 60 * 1000;   // confere a cada 1 minuto

async function aceitarVencidos() {
  try {
    // Aceita e coloca os e-mails na fila juntos: se um falhar, nada muda
    const aceitas = await transacao(async (client) => {
      const { rows } = await client.query(
        `UPDATE reservas
            SET status = 'confirmada', aceita_automaticamente = TRUE,
                analisada_em = NOW(), analisada_por_id = NULL
          WHERE status = ANY($1::status_reserva[])
            AND criada_em <= NOW() - make_interval(hours => $2)
            AND data >= CURRENT_DATE          -- não confirma reserva de um dia que já passou
          RETURNING *`,
        [STATUS_PENDENTES, PRAZO_ACEITE_HORAS]
      );
      for (const r of rows) await registrarEmail(client, 'reserva-aceita', r);
      return rows;
    });

    if (aceitas.length > 0) {
      console.log(`⏱️  ${aceitas.length} pedido(s) aceito(s) automaticamente (sem resposta em ${PRAZO_ACEITE_HORAS}h).`);
      enviarPendentes();   // manda já, sem esperar a próxima rodada
    }
  } catch (erro) {
    // Ex.: banco fora do ar. Tenta de novo no próximo minuto.
    console.error('Aceite automático:', erro.message);
  }
}

function iniciarAceiteAutomatico() {
  aceitarVencidos();
  setInterval(aceitarVencidos, INTERVALO);
}

module.exports = { iniciarAceiteAutomatico, aceitarVencidos };
