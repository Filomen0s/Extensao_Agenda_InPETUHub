/* =========================================================
   GERENCIAMENTO DE CADASTROS - InPETU hub
   Página do administrador (só o super usuário entra).
   Lê e grava os dados no PostgreSQL pela API do servidor Node.
   ========================================================= */

/* ---------------- DADOS FIXOS ----------------
   Nomes das salas e horários (os mesmos do ../index.js e do banco).
*/

const SALAS = [
  { id: "auditorio",           nome: "Auditório" },
  { id: "sala-reuniao",        nome: "Sala de Reunião" },
  { id: "coworking",           nome: "Coworking" },
  { id: "sala-reuniao-1",      nome: "Sala de Reunião 1" },
  { id: "sala-reuniao-2",      nome: "Sala de Reunião 2" },
  { id: "sala-pre-incubacao",  nome: "Sala de Pré-Incubação" },
  { id: "espaco-convivencia",  nome: "Espaço de Convivência" },
  { id: "sala-maker-via",      nome: "Sala Maker VIA" },
  { id: "sala-via-hub",        nome: "Sala VIA hub" },
  { id: "estudio-via",         nome: "Estúdio VIA" },
  { id: "lounge-via",          nome: "Lounge VIA" },
  { id: "distrito-inovacao-1", nome: "Sala Distrito de Inovação 1" },
  { id: "distrito-inovacao-2", nome: "Sala Distrito de Inovação 2" },
  { id: "visita-guiada",       nome: "Visita guiada", imagem: "espaco-convivencia" }
];

const HORARIOS = [
  { id: "manha",    inicio: "08:00", fim: "12:00" },
  { id: "tarde",    inicio: "14:00", fim: "18:00" },
  { id: "noite",    inicio: "19:00", fim: "21:00" },
  { id: "integral", inicio: "08:00", fim: "18:00" },
  { id: "meio",     inicio: "12:00", fim: "18:00" },
  { id: "visita-1", inicio: "09:00", fim: "10:00" },
  { id: "visita-2", inicio: "10:30", fim: "11:30" },
  { id: "visita-3", inicio: "14:00", fim: "15:00" },
  { id: "visita-4", inicio: "15:30", fim: "16:30" }
];

const STATUS = {
  "solicitada": "Solicitada",
  "em-analise": "Em análise",
  "confirmada": "Confirmada",
  "recusada": "Recusada",
  "cancelada": "Cancelada",
  "concluida": "Concluída"
};

const STATUS_ATIVOS = ["solicitada", "em-analise", "confirmada"];

// Situação de cada e-mail na fila (tabela "emails")
const STATUS_EMAIL = {
  "pendente": { texto: "Na fila", classe: "status-em-analise" },
  "enviado":  { texto: "Enviado", classe: "status-confirmada" },
  "erro":     { texto: "Erro no envio", classe: "status-recusada" }
};

// Mesmo endereço do servidor usado no ../index.js (local ou publicado no Render)
const API_PUBLICADA = "https://inpetu-agenda-api.onrender.com";
const NO_COMPUTADOR = ["localhost", "127.0.0.1", ""].includes(location.hostname);
const API = location.port === "3000" ? "" : (NO_COMPUTADOR ? "http://localhost:3000" : API_PUBLICADA);
const CHAVE_TOKEN = "inpetuToken";

// Quais solicitações aparecem em cada aba
const FILTROS = {
  "em-analise": (r) => ["solicitada", "em-analise"].includes(r.status),
  "alteracoes": (r) => temAlteracaoPendente(r),
  "confirmada": (r) => ["confirmada", "concluida"].includes(r.status),
  "encerradas": (r) => ["recusada", "cancelada"].includes(r.status),
  "todas":      () => true
};

/* ---------------- ESTADO E ELEMENTOS ---------------- */

const hoje = new Date();
hoje.setHours(0, 0, 0, 0);

let filtroAtual = "em-analise";
let acaoPendente = null;    // { id, acao } esperando a confirmação
let usuarioAtual = null;    // super usuário logado
let dados = { reservas: [], usuarios: [], emails: [] };   // o que veio do servidor
let envioLigado = false;   // o servidor tem o SMTP configurado no .env?

const lista = document.getElementById("lista");
const busca = document.getElementById("busca");
const modalAcao = document.getElementById("modalAcao");
const acaoMotivo = document.getElementById("acaoMotivo");

/* =========================================================
   SERVIDOR (API)
   ========================================================= */

// Igual à função api() do ../index.js: manda o token e devolve o JSON
async function api(caminho, metodo, corpo) {
  const cabecalhos = { "Content-Type": "application/json" };
  const token = localStorage.getItem(CHAVE_TOKEN);
  if (token) cabecalhos.Authorization = "Bearer " + token;

  let resposta;
  try {
    resposta = await fetch(API + caminho, {
      method: metodo || "GET",
      headers: cabecalhos,
      body: corpo ? JSON.stringify(corpo) : undefined
    });
  } catch (erro) {
    throw new Error("Não foi possível falar com o servidor. Ele está ligado? (npm start na pasta servidor)");
  }

  const resultado = await resposta.json().catch(() => ({}));
  if (!resposta.ok) {
    const erro = new Error(resultado.erro || "Erro no servidor.");
    erro.campo = resultado.campo;
    erro.status = resposta.status;
    throw erro;
  }
  return resultado;
}

/* =========================================================
   FUNÇÕES AUXILIARES
   ========================================================= */

function temAlteracaoPendente(r) {
  return Boolean(r.alteracao && r.alteracao.status === "pendente" && STATUS_ATIVOS.includes(r.status));
}

function buscarSala(id) {
  return SALAS.find((sala) => sala.id === id);
}

function imagemSala(id) {
  const sala = buscarSala(id);
  return `../img/salas/${sala.imagem || sala.id}.png`;
}

function buscarHorario(id) {
  return HORARIOS.find((h) => h.id === id);
}

function textoParaData(texto) {
  const [ano, mes, dia] = texto.split("-").map(Number);
  return new Date(ano, mes - 1, dia);
}

function formatarDataBR(texto) {
  const [ano, mes, dia] = texto.split("-");
  return `${dia}/${mes}/${ano}`;
}

function formatarDataHora(textoIso) {
  if (!textoIso) return "—";
  const d = new Date(textoIso);
  return d.toLocaleDateString("pt-BR") + " " + d.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });
}

// "Coworking — 10/12/2026, 08:00 às 12:00" (serve para a reserva e para o pedido de alteração)
function descrever(r) {
  const h = buscarHorario(r.horarioId);
  return `${buscarSala(r.salaId).nome} — ${formatarDataBR(r.data)}, ${h.inicio} às ${h.fim}`;
}

// O banco guarda só os números: aqui volta a máscara para mostrar na tela
function formatarDocumento(numeros) {
  if (numeros.length === 11) return numeros.replace(/(\d{3})(\d{3})(\d{3})(\d{2})/, "$1.$2.$3-$4");
  if (numeros.length === 14) return numeros.replace(/(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})/, "$1.$2.$3/$4-$5");
  return numeros;
}

function telefoneCompleto(dadosContato) {
  const n = dadosContato.telefone;
  let telefone = n;
  if (dadosContato.ddi === "+55") {
    telefone = n.length === 11
      ? n.replace(/(\d{2})(\d{5})(\d{4})/, "($1) $2-$3")
      : n.replace(/(\d{2})(\d{4})(\d{4})/, "($1) $2-$3");
  }
  return `${dadosContato.ddi} ${telefone}`;
}

// Evita que um texto digitado com "<" vire HTML na tela
function escaparHtml(texto) {
  const div = document.createElement("div");
  div.textContent = texto == null ? "" : texto;
  return div.innerHTML;
}

let tempoAviso = null;
function mostrarAviso(texto) {
  const aviso = document.getElementById("aviso");
  aviso.textContent = texto;
  aviso.classList.remove("escondido");
  clearTimeout(tempoAviso);
  tempoAviso = setTimeout(() => aviso.classList.add("escondido"), 3500);
}

/* =========================================================
   ACESSO (só o super usuário)
   ========================================================= */

function mostrarPainel(permitido) {
  document.getElementById("painel").classList.toggle("escondido", !permitido);
  document.getElementById("semAcesso").classList.toggle("escondido", permitido);
  document.getElementById("btnSair").classList.toggle("escondido", !usuarioAtual);
  document.getElementById("adminNome").textContent = permitido
    ? `Olá, ${usuarioAtual.responsavel || usuarioAtual.nome}`
    : "";
}

// Pergunta ao servidor quem está logado; mostra o painel ou "acesso restrito"
async function conferirAcesso() {
  usuarioAtual = null;

  if (localStorage.getItem(CHAVE_TOKEN)) {
    try {
      usuarioAtual = (await api("/api/eu")).usuario;
    } catch (erro) {
      if (erro.status === 401) localStorage.removeItem(CHAVE_TOKEN);
      else mostrarAviso(erro.message);
    }
  }

  const permitido = Boolean(usuarioAtual && usuarioAtual.superUsuario);
  mostrarPainel(permitido);
  if (permitido) await carregarTudo();
}

// Busca reservas, usuários e e-mails ao mesmo tempo
async function carregarTudo() {
  try {
    const [reservas, usuarios, emails] = await Promise.all([
      api("/api/admin/reservas"),
      api("/api/admin/usuarios"),
      api("/api/admin/emails")
    ]);
    dados = { reservas: reservas.reservas, usuarios: usuarios.usuarios, emails: emails.emails };
    envioLigado = emails.envioLigado;
  } catch (erro) {
    // Perdeu o acesso (token vencido ou deixou de ser super usuário)
    if (erro.status === 401 || erro.status === 403) {
      await conferirAcesso();
      return;
    }
    mostrarAviso(erro.message);
  }
  desenhar();
}

function sair() {
  localStorage.removeItem(CHAVE_TOKEN);
  window.location.href = "../index.html";
}

/* =========================================================
   DESENHAR A PÁGINA
   ========================================================= */

// Confere se a solicitação (ou usuário) tem o texto da busca
function combinaComBusca(textos) {
  const termo = busca.value.trim().toLowerCase();
  if (termo === "") return true;
  return textos.some((t) => String(t || "").toLowerCase().includes(termo));
}

function reservaCombina(r) {
  return combinaComBusca([r.nome, r.email, r.documento, formatarDocumento(r.documento), buscarSala(r.salaId).nome, r.tematica]);
}

function desenhar() {
  const { reservas, usuarios, emails } = dados;

  // Números nas abas e qual está ativa
  document.querySelectorAll("#abas .aba").forEach((aba) => {
    const filtro = aba.dataset.filtro;
    let total;
    if (filtro === "usuarios") total = usuarios.length;
    else if (filtro === "emails") total = emails.length;
    else total = reservas.filter(FILTROS[filtro]).length;

    aba.querySelector("span").textContent = total;
    aba.classList.toggle("ativo", filtro === filtroAtual);
  });

  if (filtroAtual === "usuarios") {
    desenharUsuarios(usuarios);
    return;
  }
  if (filtroAtual === "emails") {
    desenharEmails(emails);
    return;
  }

  // O servidor já manda ordenado pela data e pelo horário (as mais próximas primeiro)
  const filtradas = reservas.filter(FILTROS[filtroAtual]).filter(reservaCombina);

  let aviso = "";
  if (filtroAtual === "em-analise") {
    ordenarFila(filtradas);
    aviso = `<p class="aviso-simulado">Fila de análise: pedidos de empresas parceiras aparecem primeiro e,
      depois, os demais, sempre por ordem de chegada. Pedido sem resposta em 48h é aceito automaticamente.</p>`;
  }

  lista.innerHTML = aviso + (filtradas.length === 0
    ? `<p class="lista-vazia">Nenhuma solicitação aqui.</p>`
    : filtradas.map(criarCartaoSolicitacao).join(""));
}

// Fila: empresas parceiras no topo; dentro de cada grupo, quem pediu primeiro
function ordenarFila(lista) {
  lista.sort((a, b) => {
    if (a.prioridade !== b.prioridade) return a.prioridade ? -1 : 1;
    return new Date(a.criadaEm) - new Date(b.criadaEm);
  });
}

// Quadro amarelo com o pedido de alteração (ou cinza, se já foi respondido)
function blocoAlteracao(r) {
  const alt = r.alteracao;
  if (!alt) return "";

  const pendente = temAlteracaoPendente(r);
  let resposta = "";
  if (alt.status === "aprovada") {
    resposta = `<br><em>Permitida por ${escaparHtml(alt.respondidaPor)} em ${formatarDataHora(alt.respondidaEm)}.</em>`;
  } else if (alt.status === "recusada") {
    resposta = `<br><em>Recusada por ${escaparHtml(alt.respondidaPor)} em ${formatarDataHora(alt.respondidaEm)} — ${escaparHtml(alt.resposta)}</em>`;
  } else if (!pendente) {
    return "";   // pedido pendente de uma solicitação que já foi cancelada/recusada
  }

  return `
    <div class="solicitacao-alteracao ${pendente ? "" : "respondida"}">
      <strong>Pedido de alteração · enviado em ${formatarDataHora(alt.pedidaEm)}</strong>
      De: ${escaparHtml(descrever(alt.anterior))}<br>
      <span class="seta-troca">Para: ${escaparHtml(descrever(alt))}</span><br>
      Motivo: ${escaparHtml(alt.motivo)}
      ${resposta}
    </div>
  `;
}

function criarCartaoSolicitacao(r) {
  const status = r.status;
  const h = buscarHorario(r.horarioId);
  const tipo = r.tipo === "visita" ? "Visita guiada" : "Reserva de sala";
  const passou = textoParaData(r.data) < hoje;
  const pendente = temAlteracaoPendente(r);

  // Botões de acordo com o status
  let botoes = "";
  if (pendente) {
    botoes += `
      <button type="button" class="btn-acao btn-liberar" data-acao="permitir-alteracao" data-id="${r.id}">Permitir alteração</button>
      <button type="button" class="btn-acao btn-recusar" data-acao="recusar-alteracao" data-id="${r.id}">Recusar alteração</button>
    `;
  }
  if (status === "em-analise" || status === "solicitada") {
    botoes += `
      <button type="button" class="btn-acao btn-liberar" data-acao="confirmar" data-id="${r.id}">Liberar</button>
      <button type="button" class="btn-acao btn-recusar" data-acao="recusar" data-id="${r.id}">Recusar</button>
    `;
  } else if (status === "confirmada" && !passou) {
    botoes += `<button type="button" class="btn-acao btn-recusar" data-acao="cancelar" data-id="${r.id}">Cancelar reserva</button>`;
  }

  // Quem analisou (aparece depois de liberar/recusar/cancelar)
  let analise = "";
  if (r.analisadaEm) {
    analise = `<p class="solicitacao-analise">${STATUS[status]} por ${escaparHtml(r.analisadaPor)} em ${formatarDataHora(r.analisadaEm)}`
      + (r.motivo ? ` — Motivo: ${escaparHtml(r.motivo)}` : "") + `</p>`;
  }

  return `
    <article class="solicitacao">
      <div class="solicitacao-topo">
        <img src="${imagemSala(r.salaId)}" alt="">
        <div>
          <p class="solicitacao-tipo">${tipo}${passou ? " · data já passou" : ""}</p>
          <h3>${escaparHtml(buscarSala(r.salaId).nome)}</h3>
          <p class="solicitacao-quando">${formatarDataBR(r.data)} · ${h.inicio} às ${h.fim}</p>
        </div>
        <div class="etiquetas">
          <span class="lista-status status-${status}">${STATUS[status]}</span>
          ${r.prioridade ? `<span class="lista-status status-parceiro">Empresa parceira</span>` : ""}
          ${pendente ? `<span class="lista-status status-alteracao">Alteração pedida</span>` : ""}
        </div>
      </div>

      <dl class="solicitacao-dados">
        <div><dt>Solicitante</dt><dd>${escaparHtml(r.nome)}</dd></div>
        <div><dt>CPF/CNPJ</dt><dd>${escaparHtml(formatarDocumento(r.documento))}</dd></div>
        <div><dt>E-mail</dt><dd>${escaparHtml(r.email)}</dd></div>
        <div><dt>Telefone</dt><dd>${escaparHtml(telefoneCompleto(r))}</dd></div>
        <div><dt>Como conheceu</dt><dd>${escaparHtml(r.origem || "—")}</dd></div>
        <div><dt>Enviada em</dt><dd>${formatarDataHora(r.criadaEm)}${r.usuarioId ? "" : " (sem conta)"}</dd></div>
        ${FILTROS["em-analise"](r) && !passou
          ? `<div><dt>Aceite automático</dt><dd>${formatarDataHora(r.prazoAceite)}</dd></div>` : ""}
        <div class="dado-inteiro"><dt>Temática</dt><dd>${escaparHtml(r.tematica)}</dd></div>
      </dl>

      ${blocoAlteracao(r)}
      ${analise}
      ${botoes ? `<div class="solicitacao-botoes">${botoes}</div>` : ""}
    </article>
  `;
}

// Aba "Usuários": só consulta (super usuário é cadastrado direto no banco de dados)
function desenharUsuarios(usuarios) {
  const filtrados = usuarios.filter((u) =>
    combinaComBusca([u.nome, u.responsavel, u.email, u.documento, formatarDocumento(u.documento)]));

  const aviso = `<p class="aviso-simulado">O acesso de super usuário não é alterado por esta página:
    ele só é cadastrado direto no banco de dados.</p>`;

  if (filtrados.length === 0) {
    lista.innerHTML = aviso + `<p class="lista-vazia">Nenhum usuário encontrado.</p>`;
    return;
  }

  lista.innerHTML = aviso + filtrados.map((u) => {
    const tipo = u.tipo === "empresa" ? "Empresa" : "Pessoa física";
    const souEu = u.id === usuarioAtual.id;

    return `
      <article class="solicitacao usuario">
        <div class="solicitacao-topo">
          <div>
            <p class="solicitacao-tipo">${tipo}${souEu ? " · você" : ""}</p>
            <h3>${escaparHtml(u.nome)}</h3>
            <p class="solicitacao-quando">${escaparHtml(u.email)}</p>
          </div>
          <div class="etiquetas">
            ${u.superUsuario ? `<span class="lista-status status-super">Super usuário</span>` : ""}
            ${u.parceiro ? `<span class="lista-status status-parceiro">Empresa parceira</span>` : ""}
          </div>
        </div>

        <dl class="solicitacao-dados">
          <div><dt>${u.tipo === "empresa" ? "CNPJ" : "CPF"}</dt><dd>${escaparHtml(formatarDocumento(u.documento))}</dd></div>
          <div><dt>Telefone</dt><dd>${escaparHtml(telefoneCompleto(u))}</dd></div>
          ${u.tipo === "empresa" ? `<div><dt>Responsável</dt><dd>${escaparHtml(u.responsavel || "—")}</dd></div>` : ""}
          <div><dt>Cadastrado em</dt><dd>${formatarDataHora(u.criadoEm)}</dd></div>
          <div><dt>Solicitações</dt><dd>${u.solicitacoes}</dd></div>
        </dl>
      </article>
    `;
  }).join("");
}

// Aba "E-mails enviados" (fila da tabela "emails")
function desenharEmails(emails) {
  const filtrados = emails.filter((e) => combinaComBusca([e.para, e.assunto, e.corpo]));

  const aviso = envioLigado
    ? `<p class="aviso-simulado">Os e-mails são enviados automaticamente logo depois do aceite, da recusa, do cancelamento ou da resposta a um pedido de alteração.
        Se o envio falhar, o servidor tenta de novo algumas vezes antes de marcar "Erro no envio".</p>`
    : `<p class="aviso-simulado">O envio está desligado: falta configurar o SMTP no arquivo servidor/.env.
        Os e-mails ficam "Na fila" e saem assim que o envio for ligado.</p>`;

  if (filtrados.length === 0) {
    lista.innerHTML = aviso + `<p class="lista-vazia">Nenhum e-mail.</p>`;
    return;
  }

  lista.innerHTML = aviso + filtrados.map((e) => {
    const situacao = STATUS_EMAIL[e.status];

    let detalhe = "";
    if (e.status === "enviado") {
      detalhe = `<p class="solicitacao-analise">Enviado em ${formatarDataHora(e.enviadoEm)}.</p>`;
    } else if (e.erro) {
      detalhe = `<p class="email-erro">Tentativas: ${e.tentativas} · Último erro: ${escaparHtml(e.erro)}</p>`;
    }
    if (e.status === "erro") {
      detalhe += `<div class="solicitacao-botoes">
          <button type="button" class="btn-acao btn-liberar" data-acao="reenviar-email" data-id="${e.id}">Reenviar</button>
        </div>`;
    }

    return `
      <article class="solicitacao">
        <div class="solicitacao-topo">
          <div>
            <p class="solicitacao-tipo email-para">Para: ${escaparHtml(e.para)} · ${formatarDataHora(e.criadoEm)}</p>
            <h3 class="email-assunto">${escaparHtml(e.assunto)}</h3>
          </div>
          <span class="lista-status ${situacao.classe}">${situacao.texto}</span>
        </div>
        ${detalhe}
        <p class="email-corpo">${escaparHtml(e.corpo)}</p>
      </article>
    `;
  }).join("");
}

// Volta um e-mail com erro para a fila (ex.: depois de corrigir o SMTP no .env)
async function reenviarEmail(id) {
  try {
    const resposta = await api(`/api/admin/emails/${id}/reenviar`, "POST");
    mostrarAviso(resposta.aviso);
  } catch (erro) {
    mostrarAviso(erro.message);
  }
  await carregarTudo();
}

/* =========================================================
   AÇÕES: liberar / recusar / cancelar / alteração
   ========================================================= */

/*
  rota: monta o endereço da API. Nas ações de alteração vai o id do PEDIDO
  de alteração; nas outras, o id da reserva.
*/
const ACOES = {
  "confirmar": {
    titulo: "Liberar esta reserva?", botao: "Liberar", motivo: false,
    texto: "A solicitação passa para Confirmada, aparece para todos na agenda e o cliente recebe um e-mail avisando que foi aceita.",
    rota: (r) => `/api/admin/reservas/${r.id}/liberar`
  },
  "recusar": {
    titulo: "Recusar esta solicitação?", botao: "Recusar", motivo: true,
    texto: "O horário volta a ficar livre e o cliente recebe um e-mail com o motivo.",
    rota: (r) => `/api/admin/reservas/${r.id}/recusar`
  },
  "cancelar": {
    titulo: "Cancelar esta reserva?", botao: "Cancelar reserva", motivo: true,
    texto: "A reserva confirmada será cancelada e o cliente recebe um e-mail com o motivo.",
    rota: (r) => `/api/admin/reservas/${r.id}/cancelar`
  },
  "permitir-alteracao": {
    titulo: "Permitir a alteração?", botao: "Permitir", motivo: false,
    texto: "A reserva passa para o novo dia/horário pedido pelo cliente, que recebe um e-mail avisando que a alteração foi aprovada.",
    rota: (r) => `/api/admin/alteracoes/${r.alteracao.id}/permitir`
  },
  "recusar-alteracao": {
    titulo: "Recusar a alteração?", botao: "Recusar alteração", motivo: true,
    texto: "A reserva continua no horário atual e o cliente recebe um e-mail com o motivo.",
    rota: (r) => `/api/admin/alteracoes/${r.alteracao.id}/recusar`
  }
};

function pedirAcao(id, acao) {
  const r = dados.reservas.find((item) => item.id === String(id));
  if (!r) return;

  const config = ACOES[acao];
  acaoPendente = { id: r.id, acao: acao };

  // Na alteração mostra o antes e o depois
  const detalhe = acao.includes("alteracao")
    ? `De: ${escaparHtml(descrever(r))}<br>Para: <strong>${escaparHtml(descrever(r.alteracao))}</strong>`
    : `<strong>${escaparHtml(descrever(r))}</strong>`;

  document.getElementById("acaoTitulo").textContent = config.titulo;
  document.getElementById("acaoTexto").innerHTML = `${detalhe}<br>${config.texto}`;
  document.getElementById("acaoConfirmar").textContent = config.botao;
  document.getElementById("acaoConfirmar").disabled = false;
  document.getElementById("campoMotivo").classList.toggle("escondido", !config.motivo);
  document.getElementById("campoMotivo").classList.remove("invalido");
  document.getElementById("erroAcaoMotivo").textContent = "";
  acaoMotivo.value = "";

  modalAcao.classList.remove("escondido");
  if (config.motivo) acaoMotivo.focus();
}

function fecharAcao() {
  modalAcao.classList.add("escondido");
  acaoPendente = null;
}

function erroNaAcao(mensagem) {
  document.getElementById("erroAcaoMotivo").textContent = mensagem;
  document.getElementById("campoMotivo").classList.add("invalido");
}

async function executarAcao() {
  if (!acaoPendente) return;

  const { id, acao } = acaoPendente;
  const config = ACOES[acao];
  const r = dados.reservas.find((item) => item.id === id);
  const motivo = acaoMotivo.value.trim();

  if (config.motivo && motivo.length < 5) {
    erroNaAcao("Escreva o motivo (pelo menos 5 caracteres). Ele vai no e-mail para o cliente.");
    return;
  }

  const botao = document.getElementById("acaoConfirmar");
  botao.disabled = true;

  try {
    // O servidor muda o status e, na recusa/cancelamento, coloca o e-mail na fila
    const resposta = await api(config.rota(r), "POST", { motivo: motivo });
    fecharAcao();
    mostrarAviso(resposta.aviso);
    await carregarTudo();
  } catch (erro) {
    if (erro.campo === "motivo") {
      erroNaAcao(erro.message);
      botao.disabled = false;
    } else {
      // Ex.: o novo horário da alteração já foi ocupado. Mostra a mensagem na própria janela.
      document.getElementById("acaoTexto").innerHTML += `<span class="erro">${escaparHtml(erro.message)}</span>`;
    }
  }
}

/* =========================================================
   EVENTOS
   ========================================================= */

document.querySelectorAll("#abas .aba").forEach((aba) => {
  aba.addEventListener("click", () => {
    filtroAtual = aba.dataset.filtro;
    desenhar();
  });
});

busca.addEventListener("input", desenhar);

// Botões dos cartões (um único "ouvinte" para a lista toda)
lista.addEventListener("click", (evento) => {
  const botao = evento.target.closest("[data-acao]");
  if (!botao) return;

  if (botao.dataset.acao === "reenviar-email") {
    reenviarEmail(botao.dataset.id);
  } else {
    pedirAcao(botao.dataset.id, botao.dataset.acao);
  }
});

document.getElementById("acaoVoltar").addEventListener("click", fecharAcao);
document.getElementById("acaoConfirmar").addEventListener("click", executarAcao);
document.getElementById("btnSair").addEventListener("click", sair);

document.addEventListener("keydown", (evento) => {
  if (evento.key === "Escape") fecharAcao();
});

// Entrou ou saiu da conta em outra aba: confere o acesso de novo
window.addEventListener("storage", (evento) => {
  if (evento.key === CHAVE_TOKEN) conferirAcesso();
});

/* ---------------- INÍCIO ---------------- */

conferirAcesso();
