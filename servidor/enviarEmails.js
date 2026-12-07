/* =========================================================
   ENVIO DOS E-MAILS (Nodemailer)
   As rotas só gravam o e-mail na tabela "emails" com status "pendente".
   Aqui o servidor lê essa fila, manda pelo SMTP e marca:
     - "enviado"  -> deu certo (guarda a hora em enviado_em)
     - "pendente" -> falhou, tenta de novo na próxima rodada
     - "erro"     -> falhou MAX_TENTATIVAS vezes (o super usuário pode reenviar)
   Os dados do SMTP ficam no .env (veja o .env.example).
   ========================================================= */

const nodemailer = require('nodemailer');
const { pool } = require('./db');

const MAX_TENTATIVAS = 5;
const INTERVALO = (Number(process.env.EMAIL_INTERVALO_SEGUNDOS) || 30) * 1000;

const configurado = Boolean(process.env.SMTP_HOST);

const transporte = configurado
  ? nodemailer.createTransport({
      host: process.env.SMTP_HOST,
      port: Number(process.env.SMTP_PORT) || 587,
      secure: process.env.SMTP_SECURE === 'true',   // true na porta 465, false na 587
      auth: process.env.SMTP_USER
        ? { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS }
        : undefined
    })
  : null;

const remetente = process.env.EMAIL_REMETENTE || process.env.SMTP_USER;

let rodando = false;    // evita duas rodadas ao mesmo tempo
let pedirDeNovo = false; // chegou e-mail novo durante uma rodada

// Manda todos os e-mails que estão na fila
async function enviarPendentes() {
  if (!transporte) return;
  if (rodando) {
    pedirDeNovo = true;
    return;
  }
  rodando = true;

  try {
    const { rows } = await pool.query(
      `SELECT id, para, assunto, corpo FROM emails
        WHERE status = 'pendente'
        ORDER BY criado_em
        LIMIT 20`
    );

    for (const email of rows) {
      try {
        await transporte.sendMail({
          from: remetente,
          to: email.para,
          subject: email.assunto,
          text: email.corpo
        });
        await pool.query(
          `UPDATE emails
              SET status = 'enviado', enviado_em = NOW(), tentativas = tentativas + 1, erro = NULL
            WHERE id = $1`,
          [email.id]
        );
        console.log(`✉️  E-mail ${email.id} enviado para ${email.para}`);
      } catch (erro) {
        // "tentativas" do lado direito é o valor antigo (antes deste UPDATE)
        await pool.query(
          `UPDATE emails
              SET tentativas = tentativas + 1,
                  erro = $2,
                  status = CASE WHEN tentativas + 1 >= $3 THEN 'erro'::status_email
                                ELSE 'pendente'::status_email END
            WHERE id = $1`,
          [email.id, String(erro.message).slice(0, 500), MAX_TENTATIVAS]
        );
        console.error(`✉️  Falha ao enviar o e-mail ${email.id} para ${email.para}:`, erro.message);
      }
    }
  } catch (erro) {
    // Ex.: banco fora do ar. Tenta de novo na próxima rodada.
    console.error('Fila de e-mails:', erro.message);
  } finally {
    rodando = false;
    if (pedirDeNovo) {
      pedirDeNovo = false;
      setImmediate(enviarPendentes);
    }
  }
}

// Chamado uma vez quando o servidor liga
function iniciarEnvioEmails() {
  if (!configurado) {
    console.log('✉️  Envio de e-mails desligado: preencha SMTP_HOST no .env. Até lá os e-mails ficam na fila.');
    return;
  }

  transporte.verify()
    .then(() => console.log(`✉️  SMTP pronto (${process.env.SMTP_HOST}). Os e-mails da fila serão enviados.`))
    .catch((erro) => console.error('✉️  Não foi possível conectar ao SMTP:', erro.message));

  enviarPendentes();                       // o que ficou na fila enquanto o servidor estava desligado
  setInterval(enviarPendentes, INTERVALO); // e depois, de tempos em tempos
}

module.exports = { iniciarEnvioEmails, enviarPendentes, envioLigado: configurado };
