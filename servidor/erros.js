/* =========================================================
   ERROS: transforma os erros do código e do PostgreSQL
   em respostas JSON com mensagens em português para o site.
   ========================================================= */

// Erro "esperado" (dado inválido, sem permissão...). O campo diz qual input marcar em vermelho.
class ErroApp extends Error {
  constructor(status, mensagem, campo) {
    super(mensagem);
    this.status = status;
    this.campo = campo;
  }
}

// Nome da regra (constraint) do banco -> [campo do formulário, mensagem]
const MENSAGENS = {
  usuarios_documento_uq:   ['documento', 'Já existe uma conta com este CPF/CNPJ.'],
  usuarios_email_uq:       ['email', 'Já existe uma conta com este e-mail.'],
  usuarios_documento_ck:   ['documento', 'CPF ou CNPJ inválido. Confira os números.'],
  usuarios_responsavel_ck: ['responsavel', 'Informe o nome do responsável.'],
  usuarios_email_ck:       ['email', 'Informe um e-mail válido.'],
  usuarios_ddi_ck:         ['telefone', 'Código do país inválido.'],
  usuarios_telefone_ck:    ['telefone', 'Telefone inválido para o país escolhido.'],
  usuarios_nome_ck:        ['nome', 'Informe o nome (pelo menos 3 letras).'],
  usuarios_origem_ck:      ['origem', 'Escolha uma opção.'],

  reservas_documento_ck:   ['documento', 'CPF ou CNPJ inválido. Confira os números.'],
  reservas_email_ck:       ['email', 'Informe um e-mail válido.'],
  reservas_ddi_ck:         ['telefone', 'Código do país inválido.'],
  reservas_telefone_ck:    ['telefone', 'Telefone inválido para o país escolhido.'],
  reservas_nome_ck:        ['nome', 'Informe o nome completo ou a razão social.'],
  reservas_origem_ck:      ['origem', 'Escolha como você conheceu o InPETU hub.'],
  reservas_tematica_ck:    ['tematica', 'Descreva a temática com pelo menos 10 caracteres.'],
  reservas_motivo_ck:      ['motivo', 'Escreva o motivo (pelo menos 5 caracteres).'],

  alteracoes_motivo_ck:       ['motivo', 'Explique o motivo da alteração (pelo menos 10 caracteres).'],
  alteracoes_resposta_ck:     ['motivo', 'Escreva o motivo (pelo menos 5 caracteres).'],
  alteracoes_diferente_ck:    ['horario', 'Escolha um dia ou horário diferente do atual.'],
  alteracoes_uma_pendente_uq: [null, 'Esta reserva já tem um pedido de alteração aguardando análise.']
};

// Último "app.use" do servidor: todo erro passa por aqui
function tratarErro(erro, req, res, next) {
  if (erro instanceof ErroApp) {
    return res.status(erro.status).json({ erro: erro.message, campo: erro.campo });
  }

  // JSON mal escrito no corpo da requisição
  if (erro.type === 'entity.parse.failed') {
    return res.status(400).json({ erro: 'Dados enviados em formato inválido.' });
  }

  // ---- Erros do PostgreSQL (pelo código do erro) ----

  // 23P01: o gatilho "reservas_sem_conflito" achou outra reserva no mesmo horário
  if (erro.code === '23P01') {
    return res.status(409).json({ erro: 'Esse horário já está reservado. Escolha outro.', campo: 'horario' });
  }

  // 23505 = valor repetido (UNIQUE) / 23514 = regra CHECK não respeitada
  if ((erro.code === '23505' || erro.code === '23514') && MENSAGENS[erro.constraint]) {
    const [campo, mensagem] = MENSAGENS[erro.constraint];
    return res.status(erro.code === '23505' ? 409 : 400).json({ erro: mensagem, campo: campo });
  }

  // P0001: mensagens dos gatilhos (RAISE EXCEPTION), já em português
  if (erro.code === 'P0001') {
    return res.status(400).json({ erro: erro.message });
  }

  // Data inválida, texto grande demais, sala/horário que não existe...
  if (['22001', '22007', '22008', '22P02', '23502', '23503', '23514'].includes(erro.code)) {
    return res.status(400).json({ erro: 'Dados inválidos. Confira os campos e tente de novo.' });
  }

  // Banco desligado, senha errada no .env ou banco com outro nome
  // (a senha em branco no .env não tem código: o pg só manda a mensagem "SASL...")
  if (['ECONNREFUSED', '28P01', '3D000', '28000'].includes(erro.code) ||
      /SASL|password must be a string/i.test(erro.message || '')) {
    console.error('Banco de dados indisponível:', erro.message);
    return res.status(503).json({ erro: 'O servidor não conseguiu conectar ao banco de dados.' });
  }

  console.error(erro);
  res.status(500).json({ erro: 'Erro interno no servidor.' });
}

module.exports = { ErroApp, tratarErro };
