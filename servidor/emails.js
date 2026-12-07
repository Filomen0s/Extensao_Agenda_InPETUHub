/* =========================================================
   E-MAILS AUTOMÁTICOS
   O texto é montado aqui e gravado na tabela "emails" com status
   "pendente" (fila). O enviarEmails.js lê essa fila e manda pelo
   SMTP com o Nodemailer.
   ========================================================= */

function formatarDataBR(data) {
  const [ano, mes, dia] = data.split('-');
  return `${dia}/${mes}/${ano}`;
}

// "Coworking — 10/12/2026, 08:00 às 12:00"
async function descrever(client, data, salaId, horarioId) {
  const { rows } = await client.query(
    'SELECT s.nome, h.inicio, h.fim FROM salas s, horarios h WHERE s.id = $1 AND h.id = $2',
    [salaId, horarioId]
  );
  const x = rows[0];
  return `${x.nome} — ${formatarDataBR(data)}, ${x.inicio.slice(0, 5)} às ${x.fim.slice(0, 5)}`;
}

/*
  Monta e grava o e-mail.
  tipo: 'reserva-aceita' | 'reserva-recusada' | 'reserva-cancelada' | 'reserva-substituida'
      | 'alteracao-aprovada' | 'alteracao-recusada'
  r: linha da tabela reservas | alteracao: linha de alteracoes_reserva (só na alteração)
*/
async function registrarEmail(client, tipo, r, motivo, alteracao) {
  const oQue = r.tipo === 'visita' ? 'visita guiada' : 'reserva';
  const atual = await descrever(client, r.data, r.sala_id, r.horario_id);
  const ola = `Olá, ${r.nome}!\n\n`;
  const fim = '\n\nSe tiver dúvidas, responda este e-mail ou fale com a gente pelo site.\n\nEquipe InPETU hub';

  let assunto;
  let corpo;

  if (tipo === 'reserva-aceita') {
    assunto = `Sua solicitação de ${oQue} foi aceita — InPETU hub`;
    corpo = `${ola}Sua solicitação de ${oQue} foi aceita:\n${atual}\n\n`
      + `Esperamos você no dia e horário marcados.\n\n(Esta é uma mensagem automática.)${fim}`;
  } else if (tipo === 'reserva-recusada') {
    assunto = `Sua solicitação de ${oQue} foi recusada — InPETU hub`;
    corpo = `${ola}Infelizmente sua solicitação de ${oQue} foi recusada:\n${atual}\n\n`
      + `Motivo: ${motivo}\n\nVocê pode fazer uma nova solicitação na nossa agenda.${fim}`;
  } else if (tipo === 'reserva-cancelada') {
    assunto = `Sua ${oQue} foi cancelada — InPETU hub`;
    corpo = `${ola}Sua ${oQue} confirmada foi cancelada pela nossa equipe:\n${atual}\n\n`
      + `Motivo: ${motivo}\n\nO horário foi liberado na agenda.${fim}`;
  } else if (tipo === 'reserva-substituida') {
    assunto = `Sua solicitação de ${oQue} não pôde ser atendida — InPETU hub`;
    corpo = `${ola}Sua solicitação de ${oQue}\n${atual}\nnão pôde ser atendida.\n\n`
      + `Motivo: ${motivo}\n\nEscolha outro horário na nossa agenda e faça uma nova solicitação.${fim}`;
  } else if (tipo === 'alteracao-aprovada') {
    // r já está no horário novo; o antigo vem do pedido de alteração
    const anterior = await descrever(client, alteracao.data_anterior, alteracao.sala_anterior_id, alteracao.horario_anterior_id);
    assunto = 'Seu pedido de alteração foi aprovado — InPETU hub';
    corpo = `${ola}Seu pedido de alteração foi aprovado.\n\nAntes:\n${anterior}\n\nAgora:\n${atual}\n\n`
      + `Esperamos você no novo dia e horário.\n\n(Esta é uma mensagem automática.)${fim}`;
  } else {
    const pedido = await descrever(client, alteracao.nova_data, alteracao.nova_sala_id, alteracao.novo_horario_id);
    assunto = 'Seu pedido de alteração foi recusado — InPETU hub';
    corpo = `${ola}Seu pedido para alterar a ${oQue}\n${atual}\npara\n${pedido}\nfoi recusado.\n\n`
      + `Motivo: ${motivo}\n\nSua ${oQue} continua no horário original.${fim}`;
  }

  await client.query(
    `INSERT INTO emails (reserva_id, alteracao_id, tipo, para, assunto, corpo)
     VALUES ($1, $2, $3, $4, $5, $6)`,
    [r.id, alteracao ? alteracao.id : null, tipo, r.email, assunto, corpo]
  );
}

module.exports = { registrarEmail };
