/* =========================================================
   FORMATAR: transforma as linhas do banco (snake_case)
   no formato que o site já usava (camelCase).
   ========================================================= */

const STATUS_ATIVOS = ['solicitada', 'em-analise', 'confirmada'];
const STATUS_PENDENTES = ['solicitada', 'em-analise'];   // ainda na fila, esperando resposta

// Pedido sem resposta depois deste tempo é aceito pelo sistema (aceiteAutomatico.js)
const PRAZO_ACEITE_HORAS = 48;

// Só os números (tira pontos, traços, parênteses e espaços das máscaras)
function apenasNumeros(valor) {
  return String(valor || '').replace(/\D/g, '');
}

// Texto sem espaços sobrando ('' se não for texto)
function texto(valor) {
  return typeof valor === 'string' ? valor.trim() : '';
}

// "2026-12-10"
function dataValida(valor) {
  return typeof valor === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(valor);
}

// Data e hora do computador do servidor
function hojeTexto() {
  const agora = new Date();
  const mes = String(agora.getMonth() + 1).padStart(2, '0');
  const dia = String(agora.getDate()).padStart(2, '0');
  return `${agora.getFullYear()}-${mes}-${dia}`;
}

function horaAgora() {
  const agora = new Date();
  return `${String(agora.getHours()).padStart(2, '0')}:${String(agora.getMinutes()).padStart(2, '0')}`;
}

// Nunca devolve o senha_hash para o site
function usuarioJson(u) {
  return {
    id: String(u.id),
    tipo: u.tipo,
    nome: u.nome,
    documento: u.documento,
    responsavel: u.responsavel || '',
    email: u.email,
    ddi: u.ddi,
    telefone: u.telefone,
    origem: u.origem,
    superUsuario: u.super_usuario,
    principal: u.principal,
    parceiro: Boolean(u.parceiro),   // CNPJ de empresa parceira (a consulta precisa trazer "parceiro")
    criadoEm: u.criado_em
  };
}

/*
  Consulta completa de uma reserva: junta quem analisou e o último
  pedido de alteração (LATERAL = "para cada reserva, pegue 1 alteração").
  Use assim:  SELECT_RESERVA + ' WHERE r.id = $1'
*/
const SELECT_RESERVA = `
  SELECT r.*,
         CASE WHEN r.cancelada_pelo_cliente THEN 'o próprio cliente'
              WHEN r.aceita_automaticamente THEN 'o sistema (sem resposta em 48h)'
              WHEN r.substituida_por_id IS NOT NULL THEN 'o sistema (prioridade de empresa parceira)'
              ELSE COALESCE(NULLIF(ua.responsavel, ''), ua.nome) END AS analisada_por_nome,
         a.id               AS alt_id,
         a.status           AS alt_status,
         a.nova_data        AS alt_data,
         a.nova_sala_id     AS alt_sala_id,
         a.novo_horario_id  AS alt_horario_id,
         a.motivo           AS alt_motivo,
         a.resposta         AS alt_resposta,
         a.pedida_em        AS alt_pedida_em,
         a.respondida_em    AS alt_respondida_em,
         a.data_anterior    AS alt_data_anterior,
         a.sala_anterior_id AS alt_sala_anterior_id,
         a.horario_anterior_id AS alt_horario_anterior_id,
         COALESCE(NULLIF(ur.responsavel, ''), ur.nome) AS alt_respondida_por
    FROM reservas r
    LEFT JOIN usuarios ua ON ua.id = r.analisada_por_id
    LEFT JOIN LATERAL (
      SELECT * FROM alteracoes_reserva WHERE reserva_id = r.id ORDER BY id DESC LIMIT 1
    ) a ON TRUE
    LEFT JOIN usuarios ur ON ur.id = a.respondida_por_id
`;

function reservaJson(r) {
  return {
    id: String(r.id),
    usuarioId: r.usuario_id ? String(r.usuario_id) : null,
    tipo: r.tipo,
    status: r.status,
    data: r.data,
    salaId: r.sala_id,
    horarioId: r.horario_id,
    nome: r.nome,
    documento: r.documento,
    email: r.email,
    ddi: r.ddi,
    telefone: r.telefone,
    origem: r.origem,
    tematica: r.tematica,
    criadaEm: r.criada_em,
    analisadaPor: r.analisada_por_nome || null,
    analisadaEm: r.analisada_em,
    motivo: r.motivo || '',
    prioridade: r.prioridade,
    aceitaAutomaticamente: r.aceita_automaticamente,
    substituida: r.substituida_por_id !== null,
    // Até quando a equipe pode responder antes do aceite automático
    prazoAceite: new Date(new Date(r.criada_em).getTime() + PRAZO_ACEITE_HORAS * 3600 * 1000),
    alteracao: r.alt_id ? {
      id: String(r.alt_id),
      status: r.alt_status,
      data: r.alt_data,
      salaId: r.alt_sala_id,
      horarioId: r.alt_horario_id,
      motivo: r.alt_motivo,
      resposta: r.alt_resposta || '',
      pedidaEm: r.alt_pedida_em,
      respondidaEm: r.alt_respondida_em,
      respondidaPor: r.alt_respondida_por || '',
      anterior: { data: r.alt_data_anterior, salaId: r.alt_sala_anterior_id, horarioId: r.alt_horario_anterior_id }
    } : null
  };
}

module.exports = {
  STATUS_ATIVOS, STATUS_PENDENTES, PRAZO_ACEITE_HORAS, apenasNumeros, texto, dataValida, hojeTexto, horaAgora,
  usuarioJson, SELECT_RESERVA, reservaJson
};
