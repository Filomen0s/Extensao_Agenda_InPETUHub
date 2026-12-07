/* =========================================================
   AGENDA - InPETU hub
   Calendário + reserva de salas (dados no PostgreSQL, pela API do servidor Node)
   ========================================================= */

/* ---------------- DADOS FIXOS ---------------- */

const SALAS = [
  { id: "auditorio",           nome: "Auditório",                 imagem: "img/salas/auditorio.png" },
  { id: "sala-reuniao",        nome: "Sala de Reunião",           imagem: "img/salas/sala-reuniao.png" },
  { id: "coworking",           nome: "Coworking",                 imagem: "img/salas/coworking.png" },
  { id: "sala-reuniao-1",      nome: "Sala de Reunião 1",         imagem: "img/salas/sala-reuniao-1.png" },
  { id: "sala-reuniao-2",      nome: "Sala de Reunião 2",         imagem: "img/salas/sala-reuniao-2.png" },
  { id: "sala-pre-incubacao",  nome: "Sala de Pré-Incubação",     imagem: "img/salas/sala-pre-incubacao.png" },
  { id: "espaco-convivencia",  nome: "Espaço de Convivência",     imagem: "img/salas/espaco-convivencia.png" },
  { id: "sala-maker-via",      nome: "Sala Maker VIA",            imagem: "img/salas/sala-maker-via.png" },
  { id: "sala-via-hub",        nome: "Sala VIA hub",              imagem: "img/salas/sala-via-hub.png" },
  { id: "estudio-via",         nome: "Estúdio VIA",               imagem: "img/salas/estudio-via.png" },
  { id: "lounge-via",          nome: "Lounge VIA",                imagem: "img/salas/lounge-via.png" },
  { id: "distrito-inovacao-1", nome: "Sala Distrito de Inovação 1", imagem: "img/salas/distrito-inovacao-1.png" },
  { id: "distrito-inovacao-2", nome: "Sala Distrito de Inovação 2", imagem: "img/salas/distrito-inovacao-2.png" }
];

// Horários que podem ser reservados (mesma ordem do protótipo no Figma)
const HORARIOS = [
  { id: "manha",    inicio: "08:00", fim: "12:00" },
  { id: "tarde",    inicio: "14:00", fim: "18:00" },
  { id: "noite",    inicio: "19:00", fim: "21:00" },
  { id: "integral", inicio: "08:00", fim: "18:00" },
  { id: "meio",     inicio: "12:00", fim: "18:00" }
];

// Visita guiada (RF15): funciona como uma "sala" própria, com horários mais curtos
const VISITA_GUIADA = { id: "visita-guiada", nome: "Visita guiada", imagem: "img/salas/espaco-convivencia.png" };

const HORARIOS_VISITA = [
  { id: "visita-1", inicio: "09:00", fim: "10:00" },
  { id: "visita-2", inicio: "10:30", fim: "11:30" },
  { id: "visita-3", inicio: "14:00", fim: "15:00" },
  { id: "visita-4", inicio: "15:30", fim: "16:30" }
];

// Status das solicitações (RF17). Toda solicitação nova começa "em análise" (RN07).
const STATUS = {
  "solicitada": "Solicitada",
  "em-analise": "Em análise",
  "confirmada": "Confirmada",
  "recusada": "Recusada",
  "cancelada": "Cancelada",
  "concluida": "Concluída"
};

// Só estes status ocupam o horário. Recusada e cancelada liberam a sala de novo (RN06).
const STATUS_ATIVOS = ["solicitada", "em-analise", "confirmada"];

// Feriados nacionais fixos (mês-dia) - nesses dias o hub fica fechado
const FERIADOS = ["01-01", "04-21", "05-01", "09-07", "10-12", "11-02", "11-15", "11-20", "12-25"];

const MESES = [
  "Janeiro", "Fevereiro", "Março", "Abril", "Maio", "Junho",
  "Julho", "Agosto", "Setembro", "Outubro", "Novembro", "Dezembro"
];

// Códigos de país (DDI) para o telefone: o hub também recebe clientes de fora do Brasil
const DDIS = [
  { codigo: "+55",  pais: "Brasil" },
  { codigo: "+1",   pais: "EUA / Canadá" },
  { codigo: "+54",  pais: "Argentina" },
  { codigo: "+598", pais: "Uruguai" },
  { codigo: "+595", pais: "Paraguai" },
  { codigo: "+56",  pais: "Chile" },
  { codigo: "+57",  pais: "Colômbia" },
  { codigo: "+351", pais: "Portugal" },
  { codigo: "+34",  pais: "Espanha" },
  { codigo: "+33",  pais: "França" },
  { codigo: "+49",  pais: "Alemanha" },
  { codigo: "+39",  pais: "Itália" },
  { codigo: "+44",  pais: "Reino Unido" },
  { codigo: "+81",  pais: "Japão" },
  { codigo: "+86",  pais: "China" }
];

// Nomes fictícios para as reservas simuladas que "já existiam" na agenda
const NOMES_SIMULADOS = [
  "Startup Maré Tech", "Lab Ilha Verde", "Instituto Sambaqui", "Coletivo Ondas",
  "Agência Farol Sul", "Rede Mangue Digital", "Núcleo Restinga", "Studio Lagoa",
  "Associação Ponta Norte", "Garapuvu Inovação"
];

/*
  Endereço do servidor Node (pasta "servidor").
  - Aberto pelo próprio servidor (http://localhost:3000): usa o mesmo endereço.
  - Aberto no computador pelo Live Server ou direto do arquivo: chama a porta 3000.
  - Publicado (Netlify): chama o back-end publicado no Render (API_PUBLICADA).
*/
const API_PUBLICADA = "https://inpetu-agenda-api.onrender.com";
const NO_COMPUTADOR = ["localhost", "127.0.0.1", ""].includes(location.hostname);
const API = location.port === "3000" ? "" : (NO_COMPUTADOR ? "http://localhost:3000" : API_PUBLICADA);
const CHAVE_TOKEN = "inpetuToken";   // token de login guardado no navegador

// As reservas que já existiam na agenda (simuladas) só vão até esta data.
// Depois dela, todas as salas ficam livres.
const FIM_RESERVAS_EXISTENTES = "2026-11-30";

/* ---------------- ESTADO DA PÁGINA ---------------- */

const hoje = new Date();
hoje.setHours(0, 0, 0, 0);

let mesAtual = new Date(hoje.getFullYear(), hoje.getMonth(), 1);
let modoReserva = false;
let tipoSolicitacao = "sala";  // "sala" ou "visita"
let dataSelecionada = null;   // texto no formato "2026-11-17"
let salaSelecionada = null;   // id da sala
let horarioSelecionado = null; // id do horário
let diaAgenda = null;         // dia clicado na agenda normal (para ver as reservas)

const SALAS_VISIVEIS = 3;     // quantas salas aparecem por vez na lista do dia
const ESPACO_EXTRA_LISTA = 40; // altura a mais (em px) na área que mostra as salas

/* ---------------- ELEMENTOS DO HTML ---------------- */

const cartao = document.getElementById("cartao");
const tituloMes = document.getElementById("tituloMes");
const containerDias = document.getElementById("dias");
const diasDoCalendario = Array.from(containerDias.querySelectorAll(".dia")); // os 42 dias do HTML
const areaBotaoReservar = document.getElementById("areaBotaoReservar");
const btnReservar = document.getElementById("btnReservar");
const reserva = document.getElementById("reserva");
const dica = document.getElementById("dica");
const carrosselJanela = document.getElementById("carrosselJanela");
const carrosselTrilho = document.getElementById("carrosselTrilho");
const formulario = document.getElementById("formulario");
const resumo = document.getElementById("resumo");
const horario = document.getElementById("horario");
const horarioBotao = document.getElementById("horarioBotao");
const horarioTexto = document.getElementById("horarioTexto");
const horarioLista = document.getElementById("horarioLista");
const sombra = document.getElementById("sombra");
const modal = document.getElementById("modal");
const modalTexto = document.getElementById("modalTexto");
const listaDia = document.getElementById("listaDia");
const listaDiaTitulo = document.getElementById("listaDiaTitulo");
const listaDiaItens = document.getElementById("listaDiaItens");
const listaJanela = document.getElementById("listaJanela");
const listaAcima = document.getElementById("listaAcima");
const listaAbaixo = document.getElementById("listaAbaixo");
const listaContador = document.getElementById("listaContador");

/* =========================================================
   FUNÇÕES AUXILIARES
   ========================================================= */

// Converte um Date para o texto "AAAA-MM-DD"
function dataParaTexto(data) {
  const ano = data.getFullYear();
  const mes = String(data.getMonth() + 1).padStart(2, "0");
  const dia = String(data.getDate()).padStart(2, "0");
  return `${ano}-${mes}-${dia}`;
}

// Converte "AAAA-MM-DD" de volta para Date
function textoParaData(texto) {
  const [ano, mes, dia] = texto.split("-").map(Number);
  return new Date(ano, mes - 1, dia);
}

// "2026-11-17" -> "17/11/2026"
function formatarDataBR(texto) {
  const [ano, mes, dia] = texto.split("-");
  return `${dia}/${mes}/${ano}`;
}

// "08:30" -> 510 (minutos desde a meia-noite)
function paraMinutos(hora) {
  const [h, m] = hora.split(":").map(Number);
  return h * 60 + m;
}

function buscarSala(id) {
  return SALAS.concat(VISITA_GUIADA).find((sala) => sala.id === id);
}

function buscarHorario(id) {
  return HORARIOS.concat(HORARIOS_VISITA).find((h) => h.id === id);
}

// A visita guiada tem os próprios horários; as salas usam os horários normais
function horariosDaSala(salaId) {
  return salaId === VISITA_GUIADA.id ? HORARIOS_VISITA : HORARIOS;
}

// Dois horários se sobrepõem? (ex.: 08-18 bate com 14-18)
function horariosConflitam(a, b) {
  return paraMinutos(a.inicio) < paraMinutos(b.fim) && paraMinutos(b.inicio) < paraMinutos(a.fim);
}

/*
  Gera um número entre 0 e 1 sempre igual para o mesmo texto.
  Serve para simular reservas que "já existiam" na agenda,
  enquanto ainda não temos banco de dados.
*/
function numeroFixo(texto) {
  let hash = 0;
  for (let i = 0; i < texto.length; i++) {
    hash = (hash * 31 + texto.charCodeAt(i)) % 100000;
  }
  return hash / 100000;
}

/* =========================================================
   SERVIDOR (API)
   ========================================================= */

/*
  Faz uma requisição para o servidor e devolve o JSON da resposta.
  Manda o token de login (se tiver). Se der erro, lança um Error com a
  mensagem do servidor e o "campo" que deve ficar vermelho no formulário.
*/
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

  const dados = await resposta.json().catch(() => ({}));
  if (!resposta.ok) {
    const erro = new Error(dados.erro || "Erro no servidor.");
    erro.campo = dados.campo;
    erro.status = resposta.status;
    throw erro;
  }
  return dados;
}

/*
  As reservas ativas ficam guardadas aqui por mês (cache), para o calendário
  não precisar chamar o servidor a cada clique.
  Ex.: reservasPorMes["2026-12"] = [ { data, salaId, horarioId, visivel, status, nome } ]
*/
let reservasPorMes = {};
const mesesCarregando = {};   // evita pedir o mesmo mês duas vezes ao mesmo tempo

function chaveMes(data) {
  return dataParaTexto(data).slice(0, 7);   // "2026-12"
}

// Busca no servidor as reservas do mês da data (se ainda não tiver)
async function carregarMes(data, forcar) {
  const chave = chaveMes(data);
  if (reservasPorMes[chave] && !forcar) return;
  if (mesesCarregando[chave]) return mesesCarregando[chave];

  const ano = data.getFullYear();
  const mes = data.getMonth();
  const inicio = dataParaTexto(new Date(ano, mes, 1));
  const fim = dataParaTexto(new Date(ano, mes + 1, 0));

  mesesCarregando[chave] = api(`/api/agenda?inicio=${inicio}&fim=${fim}`)
    .then((dados) => { reservasPorMes[chave] = dados.reservas; })
    .finally(() => { delete mesesCarregando[chave]; });

  return mesesCarregando[chave];
}

// Apaga o cache e busca de novo o mês que está na tela (ex.: depois de entrar ou reservar)
async function recarregarAgenda() {
  reservasPorMes = {};
  try {
    await carregarMes(mesAtual);
  } catch (erro) {
    mostrarAviso(erro.message);
  }
  atualizarAgenda();
}

// Solicitações que ainda ocupam o horário (o servidor só manda as em análise e confirmadas)
function reservasAtivas() {
  return Object.values(reservasPorMes).flat();
}

/*
  Quem pode ver a solicitação na agenda? Quem decide é o servidor:
  - Confirmada: todo mundo.
  - Em análise: só quem fez a solicitação (logado na mesma conta).
  Mesmo escondida, a solicitação em análise continua ocupando o horário.
*/
function reservaVisivel(r) {
  return r.visivel;
}

// Todas as salas reservadas em um dia (as que já existiam + as do banco de dados),
// ordenadas pelo horário de início
function reservasDoDia(textoData) {
  const lista = [];

  // Reservas que já existiam na agenda (simuladas enquanto não há banco de dados)
  if (diaDeFuncionamento(textoParaData(textoData))) {
    SALAS.forEach((sala) => {
      ocupacoesSimuladas(textoData, sala.id).forEach((horarioId) => {
        const indiceNome = Math.floor(numeroFixo("nome" + textoData + sala.id + horarioId) * NOMES_SIMULADOS.length);
        lista.push({ salaId: sala.id, horarioId: horarioId, status: "confirmada", nome: NOMES_SIMULADOS[indiceNome] });
      });
    });
  }

  // Reservas feitas pelo formulário (as recusadas/canceladas não aparecem
  // e as em análise só aparecem para quem pediu)
  const salvas = reservasAtivas().filter((r) => r.data === textoData && reservaVisivel(r));

  return lista
    .concat(salvas)
    .sort((a, b) => paraMinutos(buscarHorario(a.horarioId).inicio) - paraMinutos(buscarHorario(b.horarioId).inicio));
}

/* =========================================================
   REGRAS DE DISPONIBILIDADE
   ========================================================= */

// O hub pode ser reservado neste dia?
// Pode em qualquer dia (inclusive fim de semana e feriado),
// menos no passado e nos dias de evento próprio do hub.
function hubAberto(data) {
  if (data < hoje) return false;
  if (diaDeEventoProprio(data)) return false;
  return true;
}

// Alguns dias (até novembro) o hub está todo ocupado por eventos próprios (simulação)
function diaDeEventoProprio(data) {
  const textoData = dataParaTexto(data);
  return textoData <= FIM_RESERVAS_EXISTENTES && numeroFixo("evento" + textoData) < 0.12;
}

// Dia de expediente normal? (sem fim de semana, feriado e evento próprio)
// As reservas que já existiam na agenda só acontecem nesses dias.
function diaDeFuncionamento(data) {
  const diaSemana = data.getDay(); // 0 = domingo, 6 = sábado
  if (diaSemana === 0 || diaSemana === 6) return false;

  const mesDia = dataParaTexto(data).slice(5); // "MM-DD"
  if (FERIADOS.includes(mesDia)) return false;

  if (diaDeEventoProprio(data)) return false;

  return true;
}

// Reservas simuladas que já existiam (sem banco de dados ainda)
function ocupacoesSimuladas(textoData, salaId) {
  // Depois de novembro não existe nenhuma reserva antiga
  // (dá para comparar as datas como texto porque estão no formato AAAA-MM-DD)
  if (textoData > FIM_RESERVAS_EXISTENTES) return [];

  // Fim de semana e feriado não têm reservas antigas (igual à agenda)
  if (!diaDeFuncionamento(textoParaData(textoData))) return [];

  // As visitas guiadas não têm reservas antigas simuladas
  if (salaId === VISITA_GUIADA.id) return [];

  const sorteio = numeroFixo(textoData + salaId);

  // Uma sala reservada continua podendo ser reservada nos outros horários,
  // por isso as reservas antigas nunca ocupam todos os horários do dia.
  if (sorteio < 0.2) return ["integral"];        // 08:00-18:00 (sobra a noite)
  if (sorteio < 0.3) return ["manha", "noite"];  // sobra a tarde
  if (sorteio < 0.45) return ["manha"];
  if (sorteio < 0.55) return ["tarde"];
  if (sorteio < 0.6) return ["noite"];
  return [];
}

// Lista todos os horários ocupados de uma sala em um dia.
// "ignorarId" deixa uma reserva de fora (usado no pedido de alteração,
// para a reserva não bater com ela mesma).
function horariosOcupados(textoData, salaId, ignorarId) {
  const simulados = ocupacoesSimuladas(textoData, salaId).map(buscarHorario);

  const salvos = reservasAtivas()
    .filter((r) => r.data === textoData && r.salaId === salaId && r.id !== ignorarId)
    // Empresa parceira fazendo um pedido NOVO fica com o lugar de pedidos comuns
    // em análise (o servidor marca esses como "substituivel" só para ela).
    // No pedido de alteração (que sempre passa ignorarId) essa prioridade não vale.
    .filter((r) => !(r.substituivel && ignorarId === undefined))
    .map((r) => buscarHorario(r.horarioId));

  return simulados.concat(salvos);
}

function horarioLivre(textoData, salaId, horarioId, ignorarId) {
  const desejado = buscarHorario(horarioId);

  // Não dá para reservar em um dia que já passou
  if (textoParaData(textoData) < hoje) return false;

  // Se for hoje, não dá para reservar um horário que já começou
  if (textoData === dataParaTexto(new Date())) {
    const agora = new Date();
    const minutosAgora = agora.getHours() * 60 + agora.getMinutes();
    if (paraMinutos(desejado.inicio) <= minutosAgora) return false;
  }

  const ocupados = horariosOcupados(textoData, salaId, ignorarId);
  return !ocupados.some((ocupado) => horariosConflitam(ocupado, desejado));
}

function salaDisponivel(textoData, salaId) {
  return horariosDaSala(salaId).some((h) => horarioLivre(textoData, salaId, h.id));
}

// Tem algo livre neste dia? (sala livre ou horário de visita livre, conforme o tipo escolhido)
function diaDisponivel(data) {
  if (!hubAberto(data)) return false;
  const textoData = dataParaTexto(data);

  if (tipoSolicitacao === "visita") {
    return salaDisponivel(textoData, VISITA_GUIADA.id);
  }
  return SALAS.some((sala) => salaDisponivel(textoData, sala.id));
}

/* =========================================================
   CALENDÁRIO
   ========================================================= */

/*
  Os 42 dias já existem no index.html.
  Esta função só atualiza um dia: número, cores (classes) e se pode clicar.
*/
function atualizarDia(botao, data, foraDoMes) {
  const textoData = dataParaTexto(data);
  const temReserva = !foraDoMes && reservasDoDia(textoData).length > 0;

  // Agenda normal: todos os dias do mês podem ser clicados.
  // Modo reserva: só os dias com reserva ou com sala livre.
  const clicavel = !foraDoMes && (!modoReserva || temReserva || diaDisponivel(data));
  const escolhido = textoData === (modoReserva ? dataSelecionada : diaAgenda);

  botao.textContent = data.getDate();
  botao.dataset.data = textoData;   // usado no clique (ver "EVENTOS")
  botao.disabled = !clicavel;
  botao.title = clicavel ? "Ver salas" : "";

  botao.classList.toggle("fora-do-mes", foraDoMes);
  botao.classList.toggle("hoje", textoData === dataParaTexto(hoje));
  botao.classList.toggle("com-reserva", temReserva);                 // azul
  botao.classList.toggle("selecionavel", clicavel && !temReserva);  // branco clicável
  botao.classList.toggle("selecionado", clicavel && escolhido);
}

// Mostra embaixo do calendário as salas reservadas no dia clicado
function mostrarReservasDoDia(textoData) {
  diaAgenda = textoData;
  const reservas = reservasDoDia(textoData);

  listaDiaTitulo.textContent = `Salas reservadas em ${formatarDataBR(textoData)}`;
  listaDiaItens.innerHTML = "";

  // Cria um grupo recolhível para cada sala (e para as visitas guiadas) com reserva no dia
  SALAS.concat(VISITA_GUIADA).forEach((sala) => {
    const reservasDaSala = reservas
      .filter((r) => r.salaId === sala.id)
      .sort(compararHorarios);

    if (reservasDaSala.length === 0) return;

    listaDiaItens.appendChild(criarGrupoSala(sala, reservasDaSala));
  });

  // Dia sem nenhuma reserva
  if (reservas.length === 0) {
    const vazio = document.createElement("li");
    vazio.className = "lista-vazia";
    vazio.textContent = "Nenhuma sala reservada neste dia.";
    listaDiaItens.appendChild(vazio);
  }

  listaDia.classList.remove("escondido");

  // Só dá para medir as salas depois que a lista aparece na tela
  ajustarJanelaLista();
  desenharCalendario();
}

/* =========================================================
   CARROSSEL VERTICAL (lista de salas do dia)
   ========================================================= */

/*
  A lista fica dentro de uma "janela" com a altura de 3 salas.
  As outras salas ficam escondidas embaixo e aparecem rolando
  (rodinha do mouse, dedo no celular ou setas) de forma suave.
*/
function ajustarJanelaLista() {
  const grupos = Array.from(listaDiaItens.children);

  if (grupos.length > SALAS_VISIVEIS) {
    // Altura da janela = soma da altura das 3 primeiras salas
    let altura = 0;
    for (let i = 0; i < SALAS_VISIVEIS; i++) {
      altura += grupos[i].offsetHeight;
    }
    listaJanela.style.height = altura + ESPACO_EXTRA_LISTA + "px";
  } else {
    listaJanela.style.height = "auto";
  }

  // Volta para o topo sem animação ao trocar de dia
  listaJanela.scrollTo({ top: 0, behavior: "instant" });
  atualizarCarrosselVertical();
}

// Índices da primeira e da última sala que estão aparecendo na janela
function salasNaJanela() {
  const grupos = Array.from(listaDiaItens.children);
  const topo = listaJanela.scrollTop;
  const base = topo + listaJanela.clientHeight;

  let primeira = -1;
  let ultima = -1;

  grupos.forEach((grupo, indice) => {
    // Conta a sala como visível só se ela aparecer inteira na janela
    const topoSala = grupo.offsetTop;
    const baseSala = topoSala + grupo.offsetHeight;
    if (topoSala >= topo - 2 && baseSala <= base + 2) {
      if (primeira === -1) primeira = indice;
      ultima = indice;
    }
  });

  // Se uma sala aberta for maior que a janela, usa a que está no topo
  if (primeira === -1) {
    primeira = Math.max(0, grupos.findIndex((g) => g.offsetTop + g.offsetHeight > topo));
    ultima = primeira;
  }

  return { primeira, ultima };
}

// Atualiza setas, contador e as sombras de "tem mais salas"
function atualizarCarrosselVertical() {
  const total = listaDiaItens.children.length;
  const precisaRolar = total > SALAS_VISIVEIS;

  const noTopo = listaJanela.scrollTop <= 1;
  const noFim = listaJanela.scrollTop + listaJanela.clientHeight >= listaJanela.scrollHeight - 1;

  // Com 3 salas ou menos não precisa de setas nem contador
  listaAcima.classList.toggle("invisivel", !precisaRolar);
  listaAbaixo.classList.toggle("invisivel", !precisaRolar);
  listaAcima.disabled = noTopo;
  listaAbaixo.disabled = noFim;

  // Esfumaçado em cima/embaixo quando há salas escondidas daquele lado
  listaJanela.classList.toggle("tem-acima", !noTopo);
  listaJanela.classList.toggle("tem-abaixo", !noFim);

  if (precisaRolar) {
    const { primeira, ultima } = salasNaJanela();
    listaContador.textContent = `${primeira + 1}–${ultima + 1} de ${total} salas`;
  } else {
    listaContador.textContent = "";
  }
}

// Setas: passo = 1 desce uma sala, passo = -1 sobe uma sala
function moverListaDia(passo) {
  const grupos = Array.from(listaDiaItens.children);
  const { primeira } = salasNaJanela();
  const alvo = Math.min(Math.max(primeira + passo, 0), grupos.length - 1);

  listaJanela.scrollTo({ top: grupos[alvo].offsetTop, behavior: "smooth" });
}

// Quando um grupo abre, rola a janela até os horários dele aparecerem inteiros
function mostrarGrupoInteiro(item) {
  const topoItem = item.offsetTop;
  const baseItem = topoItem + item.offsetHeight;
  const baseJanela = listaJanela.scrollTop + listaJanela.clientHeight;

  if (baseItem > baseJanela) {
    // Desce só o necessário, mas sem esconder o nome da sala
    const novoTopo = Math.min(topoItem, baseItem - listaJanela.clientHeight);
    listaJanela.scrollTo({ top: novoTopo, behavior: "smooth" });
  }
}

// Ordena do horário mais cedo para o mais tarde (se começarem juntos, o que termina antes vem primeiro)
function compararHorarios(a, b) {
  const ha = buscarHorario(a.horarioId);
  const hb = buscarHorario(b.horarioId);
  const diferencaInicio = paraMinutos(ha.inicio) - paraMinutos(hb.inicio);
  if (diferencaInicio !== 0) return diferencaInicio;
  return paraMinutos(ha.fim) - paraMinutos(hb.fim);
}

/*
  Monta um grupo assim (usa <details>, que já abre e fecha sozinho):
  <li>
    <details>
      <summary> foto | nome da sala | "2 horários" | seta </summary>
      <ul> um item por horário reservado </ul>
    </details>
  </li>
*/
function criarGrupoSala(sala, reservasDaSala) {
  const item = document.createElement("li");
  const grupo = document.createElement("details");
  grupo.className = "grupo-sala";

  // Cabeçalho do grupo (a parte que o usuário clica)
  const cabecalho = document.createElement("summary");

  const foto = document.createElement("img");
  foto.src = sala.imagem;
  foto.alt = sala.nome;

  const nome = document.createElement("strong");
  nome.textContent = sala.nome;

  const quantidade = document.createElement("span");
  quantidade.className = "grupo-quantidade";
  const total = reservasDaSala.length;
  quantidade.textContent = total === 1 ? "1 horário" : `${total} horários`;

  const seta = document.createElement("span");
  seta.className = "grupo-seta";
  seta.textContent = "›";

  cabecalho.append(foto, nome, quantidade, seta);

  // Lista de horários (aparece quando o grupo é aberto)
  const horarios = document.createElement("ul");
  horarios.className = "grupo-horarios";

  reservasDaSala.forEach((r) => {
    const h = buscarHorario(r.horarioId);
    const linha = document.createElement("li");

    const hora = document.createElement("span");
    hora.className = "lista-hora";
    hora.textContent = `${h.inicio} - ${h.fim}`;

    // Nome de quem reservou (fica entre o horário e o status)
    const nome = document.createElement("span");
    nome.className = "lista-nome";
    nome.textContent = r.nome || "—";
    nome.title = r.nome || "";

    const codigoStatus = r.status || "em-analise";
    const status = document.createElement("span");
    status.className = "lista-status status-" + codigoStatus;
    status.textContent = STATUS[codigoStatus];

    linha.append(hora, nome, status);
    horarios.appendChild(linha);
  });

  grupo.append(cabecalho, horarios);
  item.appendChild(grupo);

  // Ao abrir/fechar: espera a animação terminar e ajusta a rolagem
  grupo.addEventListener("toggle", () => {
    setTimeout(() => {
      if (grupo.open) mostrarGrupoInteiro(item);
      atualizarCarrosselVertical();
    }, 320);
  });

  return item;
}

function desenharCalendario() {
  const ano = mesAtual.getFullYear();
  const mes = mesAtual.getMonth();

  tituloMes.textContent = `${MESES[mes]} ${ano}`;

  // A semana começa na segunda: transforma domingo (0) em 6, segunda (1) em 0...
  const espacosAntes = (new Date(ano, mes, 1).getDay() + 6) % 7;
  const totalDias = new Date(ano, mes + 1, 0).getDate();
  const semanasUsadas = Math.ceil((espacosAntes + totalDias) / 7);

  diasDoCalendario.forEach((botao, posicao) => {
    // O primeiro quadradinho pode ser um dia do mês anterior
    const data = new Date(ano, mes, 1 - espacosAntes + posicao);
    atualizarDia(botao, data, data.getMonth() !== mes);

    // Esconde a 6ª semana quando o mês cabe em 5
    botao.classList.toggle("escondido", posicao >= semanasUsadas * 7);
  });

  // Mês ainda não carregado: busca no servidor e desenha de novo quando chegar
  if (!reservasPorMes[chaveMes(mesAtual)] && !mesesCarregando[chaveMes(mesAtual)]) {
    carregarMes(mesAtual)
      .then(atualizarAgenda)
      .catch((erro) => mostrarAviso(erro.message));
  }
}

function mudarMes(quantidade) {
  mesAtual = new Date(mesAtual.getFullYear(), mesAtual.getMonth() + quantidade, 1);
  desenharCalendario();
}

/* =========================================================
   CARROSSEL DE SALAS
   ========================================================= */

function desenharSalas() {
  carrosselTrilho.innerHTML = "";

  SALAS.forEach((sala) => {
    const botao = document.createElement("button");
    botao.type = "button";
    botao.className = "sala";
    botao.innerHTML = `
      <div class="sala-foto"><img src="${sala.imagem}" alt="${sala.nome}"></div>
      <span>${sala.nome}</span>
    `;

    if (dataSelecionada) {
      if (!salaDisponivel(dataSelecionada, sala.id)) {
        botao.classList.add("indisponivel");
        botao.disabled = true;
        botao.title = "Sala indisponível neste dia";
      } else if (sala.id === salaSelecionada) {
        botao.classList.add("selecionada");
      }
    }

    botao.addEventListener("click", () => selecionarSala(sala.id));
    carrosselTrilho.appendChild(botao);
  });
}

function rolarCarrossel(direcao) {
  // Anda aproximadamente "uma tela" do carrossel por clique
  const distancia = carrosselJanela.clientWidth * 0.8;
  carrosselJanela.scrollBy({ left: distancia * direcao, behavior: "smooth" });
}

/* =========================================================
   SELEÇÕES DO USUÁRIO
   ========================================================= */

function abrirReserva() {
  modoReserva = true;
  cartao.classList.add("modo-reserva");
  areaBotaoReservar.classList.add("escondido");
  reserva.classList.remove("escondido");

  // A lista de reservas do dia é só da agenda normal
  diaAgenda = null;
  listaDia.classList.add("escondido");

  desenharCalendario();
  desenharSalas();
}

// Troca entre "Reserva de sala" e "Visita guiada" e recomeça a escolha
function mudarTipoSolicitacao(tipo) {
  tipoSolicitacao = tipo;
  dataSelecionada = null;
  horarioSelecionado = null;
  // Na visita guiada não tem sala para escolher: ela já fica "escolhida"
  salaSelecionada = tipo === "visita" ? VISITA_GUIADA.id : null;

  document.querySelectorAll("#reserva .tipo-botao").forEach((botao) => {
    botao.classList.toggle("ativo", botao.dataset.tipo === tipo);
  });
  document.getElementById("carrossel").classList.toggle("escondido", tipo === "visita");

  dica.textContent = tipo === "visita"
    ? "Selecione um dia no calendário para agendar a visita guiada."
    : "Selecione um dia no calendário para ver as salas disponíveis.";

  desenharCalendario();
  desenharSalas();
  atualizarFormulario();
}

function selecionarDia(textoData) {
  dataSelecionada = textoData;
  horarioSelecionado = null;

  // Se a sala escolhida antes não estiver livre no novo dia, desmarca
  if (tipoSolicitacao === "sala" && salaSelecionada && !salaDisponivel(textoData, salaSelecionada)) {
    salaSelecionada = null;
  }

  const data = formatarDataBR(textoData);

  if (textoParaData(textoData) < hoje) {
    dica.textContent = `${data} — este dia já passou, não é possível reservar.`;
  } else if (tipoSolicitacao === "visita") {
    const livres = HORARIOS_VISITA.filter((h) => horarioLivre(textoData, VISITA_GUIADA.id, h.id)).length;
    dica.textContent = livres === 0
      ? `${data} — todos os horários de visita já estão reservados.`
      : `${data} — ${livres} horário(s) de visita disponível(is).`;
  } else {
    const livres = SALAS.filter((sala) => salaDisponivel(textoData, sala.id)).length;
    dica.textContent = livres === 0
      ? `${data} — todas as salas já estão reservadas.`
      : `${data} — ${livres} sala(s) disponível(is). Escolha uma sala.`;
  }

  desenharCalendario();
  desenharSalas();
  atualizarFormulario();
}

function selecionarSala(salaId) {
  if (!dataSelecionada) {
    // Ainda não escolheu o dia: chama a atenção para a dica
    dica.classList.remove("chamar-atencao");
    void dica.offsetWidth; // reinicia a animação
    dica.classList.add("chamar-atencao");
    return;
  }

  salaSelecionada = salaId;
  horarioSelecionado = null;

  desenharSalas();
  atualizarFormulario();

  formulario.scrollIntoView({ behavior: "smooth", block: "nearest" });
}

function atualizarFormulario() {
  if (!dataSelecionada || !salaSelecionada) {
    formulario.classList.add("escondido");
    return;
  }

  formulario.classList.remove("escondido");
  resumo.innerHTML = tipoSolicitacao === "visita"
    ? `Solicitando <strong>visita guiada</strong> em <strong>${formatarDataBR(dataSelecionada)}</strong>`
    : `Solicitando <strong>${buscarSala(salaSelecionada).nome}</strong> em <strong>${formatarDataBR(dataSelecionada)}</strong>`;

  preencherComConta();
  desenharHorarios();
}

/*
  Se o usuário estiver logado, preenche o formulário com os dados da conta.
  Só preenche os campos vazios, para não apagar o que ele já digitou.
*/
function preencherComConta() {
  const usuario = usuarioLogado();
  const avisoConta = document.getElementById("avisoConta");

  if (!usuario) {
    avisoConta.innerHTML = `Tem conta? <button type="button" class="link" data-abrir-conta="entrar">Entre</button> para preencher seus dados automaticamente.`;
    return;
  }

  avisoConta.innerHTML = `Dados preenchidos a partir da sua conta. Para ver, use <button type="button" class="link" data-abrir-conta="perfil">Meus dados</button>.`
    + (usuario.parceiro ? `<br><strong>Sua empresa é parceira do InPETU hub:</strong> seus pedidos têm prioridade na análise.` : "");

  // O DDI só muda junto com o telefone (se o telefone ainda estiver vazio)
  if (document.getElementById("telefone").value === "") {
    document.getElementById("ddi").value = usuario.ddi || "+55";
  }

  // O banco guarda CPF/CNPJ e telefone só com números: aqui a máscara volta
  const valores = {
    nome: usuario.nome,
    documento: mascaraDocumento(usuario.documento),
    email: usuario.email,
    telefone: mascaraTelefone(usuario.telefone, usuario.ddi),
    origem: usuario.origem
  };

  Object.keys(valores).forEach((id) => {
    const campo = document.getElementById(id);
    if (campo.value === "") campo.value = valores[id] || "";
  });

  // Ele já autorizou o uso dos dados quando criou a conta
  document.getElementById("consentimento").checked = true;
}

/* =========================================================
   SELETOR DE HORÁRIO
   ========================================================= */

function desenharHorarios() {
  horarioLista.innerHTML = "";

  horariosDaSala(salaSelecionada).forEach((h) => {
    const item = document.createElement("li");
    item.innerHTML = `${h.inicio} &nbsp;-&nbsp; ${h.fim}`;

    if (!horarioLivre(dataSelecionada, salaSelecionada, h.id)) {
      item.classList.add("ocupado");
      item.title = "Horário já reservado";
    } else {
      if (h.id === horarioSelecionado) item.classList.add("escolhido");
      item.addEventListener("click", () => escolherHorario(h.id));
    }

    horarioLista.appendChild(item);
  });

  const escolhido = buscarHorario(horarioSelecionado);
  horarioTexto.innerHTML = escolhido
    ? `${escolhido.inicio} &nbsp;-&nbsp; ${escolhido.fim}`
    : "--:-- &nbsp;-&nbsp; --:--";
}

function abrirHorarios() {
  horario.classList.add("aberto");
  sombra.classList.remove("escondido");
}

function fecharHorarios() {
  horario.classList.remove("aberto");
  sombra.classList.add("escondido");
}

function escolherHorario(horarioId) {
  horarioSelecionado = horarioId;
  document.getElementById("erroHorario").textContent = "";
  desenharHorarios();
  fecharHorarios();
}

/* =========================================================
   MÁSCARAS DOS CAMPOS
   ========================================================= */

function apenasNumeros(texto) {
  return texto.replace(/\D/g, "");
}

// CPF: 000.000.000-00
function mascaraCpf(valor) {
  return apenasNumeros(valor).slice(0, 11)
    .replace(/(\d{3})(\d)/, "$1.$2")
    .replace(/(\d{3})(\d)/, "$1.$2")
    .replace(/(\d{3})(\d{1,2})$/, "$1-$2");
}

// CNPJ: 00.000.000/0000-00
function mascaraCnpj(valor) {
  return apenasNumeros(valor).slice(0, 14)
    .replace(/(\d{2})(\d)/, "$1.$2")
    .replace(/(\d{3})(\d)/, "$1.$2")
    .replace(/(\d{3})(\d)/, "$1/$2")
    .replace(/(\d{4})(\d{1,2})$/, "$1-$2");
}

// Campo que aceita os dois: até 11 números é CPF, depois vira CNPJ
function mascaraDocumento(valor) {
  return apenasNumeros(valor).length <= 11 ? mascaraCpf(valor) : mascaraCnpj(valor);
}

/*
  Telefone com o código do país (DDI):
  - Brasil (+55): (48) 3721-0000 ou (48) 99999-0000
  - Outros países: cada um tem um formato, então aceita só números e espaços
    do jeito que o cliente digitar (ex.: +1 202 555 0123)
*/
function mascaraTelefone(valor, ddi) {
  if (ddi && ddi !== "+55") {
    return valor.replace(/[^\d ]/g, "").replace(/ {2,}/g, " ").replace(/^ /, "");
  }

  const n = apenasNumeros(valor).slice(0, 11);

  if (n.length <= 10) {
    // (48) 3721-0000
    return n
      .replace(/(\d{2})(\d)/, "($1) $2")
      .replace(/(\d{4})(\d)/, "$1-$2");
  }

  // (48) 99999-0000
  return n
    .replace(/(\d{2})(\d)/, "($1) $2")
    .replace(/(\d{5})(\d)/, "$1-$2");
}

// Confere o tamanho do telefone. Retorna a mensagem de erro ou "" se estiver certo.
function erroTelefone(telefone, ddi) {
  const numeros = apenasNumeros(telefone);
  if (ddi === "+55") {
    return numeros.length < 10 ? "Informe um telefone com DDD." : "";
  }
  if (numeros.length < 6 || numeros.length > 14) {
    return "Informe o telefone completo, sem o código do país (6 a 14 números).";
  }
  return "";
}

// "+55 (48) 3721-0000" (contas e reservas antigas não tinham DDI: usa +55)
function telefoneCompleto(dados) {
  return `${dados.ddi || "+55"} ${dados.telefone}`;
}

// Coloca as opções de país nos campos de DDI
function preencherDdis() {
  document.querySelectorAll(".campo-ddi").forEach((select) => {
    select.innerHTML = DDIS.map((d) => `<option value="${d.codigo}">${d.codigo} ${d.pais}</option>`).join("");
  });
}

/* =========================================================
   VALIDAÇÃO E ENVIO DO FORMULÁRIO
   ========================================================= */

function mostrarErro(idCampo, mensagem) {
  const nomeErro = "erro" + idCampo.charAt(0).toUpperCase() + idCampo.slice(1);
  document.getElementById(nomeErro).textContent = mensagem;

  const campo = document.getElementById(idCampo).closest(".campo");
  if (campo) campo.classList.toggle("invalido", mensagem !== "");
}

/*
  Confere os dígitos verificadores do CPF (RNF07).
  Os 2 últimos números são calculados a partir dos 9 primeiros.
*/
function cpfValido(cpf) {
  // CPFs com todos os números iguais (111.111.111-11...) passam na conta, mas são inválidos
  if (cpf.length !== 11 || /^(\d)\1+$/.test(cpf)) return false;

  for (let posicao = 9; posicao <= 10; posicao++) {
    let soma = 0;
    for (let i = 0; i < posicao; i++) {
      soma += Number(cpf[i]) * (posicao + 1 - i);
    }
    const digito = (soma * 10) % 11 % 10;
    if (digito !== Number(cpf[posicao])) return false;
  }
  return true;
}

// Confere os dígitos verificadores do CNPJ (RNF07)
function cnpjValido(cnpj) {
  if (cnpj.length !== 14 || /^(\d)\1+$/.test(cnpj)) return false;

  const pesos = [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2];

  for (let posicao = 12; posicao <= 13; posicao++) {
    let soma = 0;
    // Para o 1º dígito usa os pesos a partir do 2º (5, 4, 3...); para o 2º, todos
    const pesosUsados = pesos.slice(13 - posicao);
    for (let i = 0; i < posicao; i++) {
      soma += Number(cnpj[i]) * pesosUsados[i];
    }
    const resto = soma % 11;
    const digito = resto < 2 ? 0 : 11 - resto;
    if (digito !== Number(cnpj[posicao])) return false;
  }
  return true;
}

// Valida um campo: se "temErro" for verdadeiro mostra a mensagem, senão limpa
function conferir(idCampo, temErro, mensagem) {
  mostrarErro(idCampo, temErro ? mensagem : "");
  return !temErro;
}

function validarFormulario() {
  const nome = document.getElementById("nome").value.trim();
  const documento = apenasNumeros(document.getElementById("documento").value);
  const email = document.getElementById("email").value.trim();
  const telefone = document.getElementById("telefone").value;
  const ddi = document.getElementById("ddi").value;
  const origem = document.getElementById("origem").value;
  const tematica = document.getElementById("tematica").value.trim();
  const consentimento = document.getElementById("consentimento").checked;

  const documentoOk = documento.length === 11 ? cpfValido(documento) : cnpjValido(documento);

  // Confere todos os campos (sem parar no primeiro erro) para mostrar todas as mensagens
  const resultados = [
    conferir("nome", nome.length < 3, "Informe o nome completo ou a razão social."),
    conferir("documento", !documentoOk, "CPF ou CNPJ inválido. Confira os números."),
    conferir("email", !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email), "Informe um e-mail válido."),
    conferir("telefone", erroTelefone(telefone, ddi) !== "", erroTelefone(telefone, ddi)),
    conferir("origem", origem === "", "Escolha como você conheceu o InPETU hub."),
    conferir("tematica", tematica.length < 10, "Descreva a temática com pelo menos 10 caracteres."),
    conferir("consentimento", !consentimento, "É preciso autorizar o uso dos dados para enviar a solicitação.")
  ];

  if (!horarioSelecionado) {
    document.getElementById("erroHorario").textContent = "Escolha um horário.";
    resultados.push(false);
  }

  return resultados.every(Boolean);
}

async function confirmarReserva(evento) {
  evento.preventDefault();

  if (!validarFormulario()) return;

  // Confere de novo se o horário ainda está livre
  if (!horarioLivre(dataSelecionada, salaSelecionada, horarioSelecionado)) {
    document.getElementById("erroHorario").textContent = "Esse horário acabou de ser reservado. Escolha outro.";
    horarioSelecionado = null;
    desenharHorarios();
    return;
  }

  const botaoEnviar = formulario.querySelector('button[type="submit"]');
  botaoEnviar.disabled = true;   // evita enviar duas vezes com clique duplo

  try {
    // O servidor grava no banco com status "em-analise" (RN07)
    await api("/api/reservas", "POST", {
      data: dataSelecionada,
      salaId: salaSelecionada,
      horarioId: horarioSelecionado,
      nome: document.getElementById("nome").value.trim(),
      documento: document.getElementById("documento").value,
      email: document.getElementById("email").value.trim(),
      ddi: document.getElementById("ddi").value,
      telefone: document.getElementById("telefone").value,
      origem: document.getElementById("origem").value,
      tematica: document.getElementById("tematica").value.trim(),
      consentimento: document.getElementById("consentimento").checked
    });
  } catch (erro) {
    botaoEnviar.disabled = false;

    if (erro.campo === "horario") {
      // Alguém reservou antes: atualiza os horários ocupados
      document.getElementById("erroHorario").textContent = erro.message;
      horarioSelecionado = null;
      await carregarMes(textoParaData(dataSelecionada), true).catch(() => {});
      desenharHorarios();
    } else if (erro.campo && document.getElementById(erro.campo)) {
      mostrarErro(erro.campo, erro.message);
    } else {
      mostrarAviso(erro.message);
    }
    return;
  }

  botaoEnviar.disabled = false;

  const usuario = usuarioLogado();
  const dataReservada = dataSelecionada;
  const h = buscarHorario(horarioSelecionado);
  const oQue = tipoSolicitacao === "visita" ? "Visita guiada" : buscarSala(salaSelecionada).nome;
  modalTexto.innerHTML = `
    <strong>${oQue}</strong><br>
    ${formatarDataBR(dataReservada)} das ${h.inicio} às ${h.fim}<br>
    Status: <strong>Em análise</strong>.<br>
    A equipe do InPETU hub vai analisar sua solicitação e entrar em contato.
    ${usuario ? "<br>Você pode acompanhar em <strong>Meus dados</strong>." : ""}
  `;
  modal.classList.remove("escondido");

  // Busca de novo o mês (agora com a nova solicitação), limpa o formulário
  // e volta para a tela da agenda, mostrando o dia reservado
  await carregarMes(textoParaData(dataReservada), true).catch(() => {});
  formulario.reset();
  fecharReserva(dataReservada);
}

// Sai do modo reserva e volta para a agenda normal (calendário + lista do dia)
function fecharReserva(textoData) {
  modoReserva = false;
  cartao.classList.remove("modo-reserva");
  areaBotaoReservar.classList.remove("escondido");
  reserva.classList.add("escondido");
  fecharHorarios();

  // Na próxima vez que clicar em "Reservar", começa do zero
  mudarTipoSolicitacao("sala");

  // Mostra o mês e a lista do dia da solicitação (ela aparece como "Em análise" para quem pediu)
  const data = textoParaData(textoData);
  mesAtual = new Date(data.getFullYear(), data.getMonth(), 1);
  mostrarReservasDoDia(textoData);
  window.scrollTo({ top: 0, behavior: "smooth" });
}

/* =========================================================
   UTILIDADES DE TELA
   ========================================================= */

// Evita que um nome digitado com "<" vire HTML na tela
function escaparHtml(texto) {
  const div = document.createElement("div");
  div.textContent = texto == null ? "" : texto;
  return div.innerHTML;
}

// Mensagem rápida no canto da tela
let tempoAviso = null;
function mostrarAviso(texto) {
  const aviso = document.getElementById("aviso");
  aviso.textContent = texto;
  aviso.classList.remove("escondido");
  clearTimeout(tempoAviso);
  tempoAviso = setTimeout(() => aviso.classList.add("escondido"), 2800);
}

// "2026-12-06T13:45:00.000Z" -> "06/12/2026 10:45"
function formatarDataHora(textoIso) {
  const d = new Date(textoIso);
  return d.toLocaleDateString("pt-BR") + " " + d.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });
}

// Texto curto de uma solicitação: "Coworking — 10/12/2026, 08:00 às 12:00"
function descreverSolicitacao(r) {
  const h = buscarHorario(r.horarioId);
  return `${buscarSala(r.salaId).nome} — ${formatarDataBR(r.data)}, ${h.inicio} às ${h.fim}`;
}

/* =========================================================
   USUÁRIOS E LOGIN (pelo servidor; a senha é conferida lá com bcrypt)
   ========================================================= */

let usuarioAtual = null;   // dados de quem está logado (vêm do servidor)

function usuarioLogado() {
  return usuarioAtual;
}

// Ao abrir a página: se tiver token guardado, pergunta ao servidor quem é
async function carregarSessao() {
  if (!localStorage.getItem(CHAVE_TOKEN)) return;

  try {
    const dados = await api("/api/eu");
    usuarioAtual = dados.usuario;
  } catch (erro) {
    // Token vencido (8 horas) ou inválido: sai da conta
    if (erro.status === 401) localStorage.removeItem(CHAVE_TOKEN);
    usuarioAtual = null;
  }
}

function primeiroNome(usuario) {
  // Para empresa mostra o nome do responsável, se tiver
  const nome = usuario.tipo === "empresa" && usuario.responsavel ? usuario.responsavel : usuario.nome;
  return nome.split(" ")[0];
}

// resposta = { token, usuario } que o servidor devolve no login/cadastro
function entrar(resposta) {
  localStorage.setItem(CHAVE_TOKEN, resposta.token);
  usuarioAtual = resposta.usuario;
  atualizarTopo();
  recarregarAgenda();   // as solicitações "em análise" dele passam a aparecer
}

function sair() {
  localStorage.removeItem(CHAVE_TOKEN);
  usuarioAtual = null;
  atualizarTopo();

  // Tira os dados da conta do formulário de reserva
  formulario.reset();
  recarregarAgenda();   // esconde de novo as solicitações "em análise" dele
  mostrarAviso("Você saiu da sua conta.");
}

// Redesenha tudo o que depende das reservas ou de quem está logado
function atualizarAgenda() {
  desenharCalendario();
  if (diaAgenda) mostrarReservasDoDia(diaAgenda);
  if (modoReserva) {
    desenharSalas();
    atualizarFormulario();
  }
}

/* ---------------- Botão da conta no cabeçalho ---------------- */

const btnConta = document.getElementById("btnConta");
const menuConta = document.getElementById("menuConta");

function atualizarTopo() {
  const usuario = usuarioLogado();

  btnConta.textContent = usuario ? `Olá, ${primeiroNome(usuario)}` : "Entrar";
  btnConta.classList.toggle("logado", Boolean(usuario));
  document.getElementById("menuContaNome").textContent = usuario ? usuario.email : "";
  document.getElementById("btnSupervisao").classList.toggle("escondido", !(usuario && usuario.superUsuario));

  menuConta.classList.add("escondido");
}

/* ---------------- Janela da conta (entrar / criar conta / meus dados) ---------------- */

const modalConta = document.getElementById("modalConta");
const formLogin = document.getElementById("formLogin");
const formCadastro = document.getElementById("formCadastro");

let modoConta = "entrar";   // "entrar", "cadastro" ou "perfil"
let tipoConta = "pessoa";   // "pessoa" ou "empresa"

function abrirConta(modo) {
  // "Meus dados" só faz sentido com alguém logado
  if (modo === "perfil" && !usuarioLogado()) modo = "entrar";

  menuConta.classList.add("escondido");
  modalConta.classList.remove("escondido");
  mostrarModoConta(modo);
}

function fecharConta() {
  modalConta.classList.add("escondido");
}

function mostrarModoConta(modo) {
  modoConta = modo;
  const perfil = modo === "perfil";

  // Limpa os formulários e as mensagens de erro
  formLogin.reset();
  formCadastro.reset();
  modalConta.querySelectorAll(".erro").forEach((erro) => (erro.textContent = ""));
  modalConta.querySelectorAll(".invalido").forEach((campo) => campo.classList.remove("invalido"));

  document.getElementById("abasConta").classList.toggle("escondido", perfil);
  document.querySelectorAll("#abasConta .tipo-botao").forEach((botao) => {
    botao.classList.toggle("ativo", botao.dataset.abaConta === modo);
  });

  formLogin.classList.toggle("escondido", modo !== "entrar");
  formCadastro.classList.toggle("escondido", modo === "entrar");

  const titulos = { entrar: "Entrar", cadastro: "Criar conta", perfil: "Meus dados" };
  document.getElementById("tituloConta").textContent = titulos[modo];

  // Diferenças entre "Criar conta" e "Meus dados"
  document.getElementById("campoSenhaAtual").classList.toggle("escondido", !perfil);
  document.getElementById("campoConsentimentoConta").classList.toggle("escondido", perfil);
  document.getElementById("rotuloCadSenha").textContent = perfil ? "Nova senha (opcional)" : "Senha";
  document.getElementById("btnSalvarConta").textContent = perfil ? "Salvar alterações" : "Criar conta";
  document.getElementById("minhasSolicitacoes").classList.toggle("escondido", !perfil);

  // O super usuário só pode ver os próprios dados, não alterar
  const bloqueado = perfil && usuarioLogado().superUsuario;
  formCadastro.querySelectorAll("input, select, button").forEach((elemento) => {
    elemento.disabled = bloqueado;
  });
  document.getElementById("avisoSuper").classList.toggle("escondido", !bloqueado);
  ["campoSenha", "campoSenha2", "areaSalvarConta"].forEach((id) => {
    document.getElementById(id).classList.toggle("escondido", bloqueado);
  });
  if (bloqueado) document.getElementById("campoSenhaAtual").classList.add("escondido");

  if (perfil) {
    const usuario = usuarioLogado();
    mudarTipoConta(usuario.tipo);
    document.getElementById("cadNome").value = usuario.nome;
    document.getElementById("cadDocumento").value = mascaraDocumento(usuario.documento);
    document.getElementById("cadResponsavel").value = usuario.responsavel || "";
    document.getElementById("cadEmail").value = usuario.email;
    document.getElementById("cadDdi").value = usuario.ddi || "+55";
    document.getElementById("cadTelefone").value = mascaraTelefone(usuario.telefone, usuario.ddi);
    document.getElementById("cadOrigem").value = usuario.origem || "";
    desenharMinhasSolicitacoes();
  } else {
    mudarTipoConta("pessoa");
  }
}

// Pessoa física (CPF) ou empresa (CNPJ + responsável)
function mudarTipoConta(tipo) {
  tipoConta = tipo;
  const empresa = tipo === "empresa";

  document.querySelectorAll("#tipoConta .tipo-botao").forEach((botao) => {
    botao.classList.toggle("ativo", botao.dataset.tipoConta === tipo);
  });

  document.getElementById("rotuloCadNome").textContent = empresa ? "Razão social" : "Nome completo";
  document.getElementById("rotuloCadDocumento").textContent = empresa ? "CNPJ" : "CPF";
  document.getElementById("campoResponsavel").classList.toggle("escondido", !empresa);

  // Ajusta o documento já digitado para a máscara certa
  const documento = document.getElementById("cadDocumento");
  documento.maxLength = empresa ? 18 : 14;
  documento.value = empresa ? mascaraCnpj(documento.value) : mascaraCpf(documento.value);
}

async function fazerLogin(evento) {
  evento.preventDefault();

  const email = document.getElementById("loginEmail").value.trim();
  const senha = document.getElementById("loginSenha").value;

  const ok = [
    conferir("loginEmail", email === "", "Informe seu e-mail."),
    conferir("loginSenha", senha === "", "Informe sua senha.")
  ].every(Boolean);
  if (!ok) return;

  try {
    // O servidor confere a senha (bcrypt) e devolve o token de login
    const resposta = await api("/api/login", "POST", { email: email, senha: senha });
    entrar(resposta);
    fecharConta();
    mostrarAviso(`Bem-vindo(a), ${primeiroNome(resposta.usuario)}!`);
  } catch (erro) {
    mostrarErro("loginSenha", erro.message);
  }
}

/*
  Confere os campos antes de enviar.
  CPF/CNPJ e e-mail repetidos (RN02) e a senha atual são conferidos pelo servidor.
*/
function validarConta() {
  const perfil = modoConta === "perfil";
  const empresa = tipoConta === "empresa";

  const nome = document.getElementById("cadNome").value.trim();
  const documento = apenasNumeros(document.getElementById("cadDocumento").value);
  const responsavel = document.getElementById("cadResponsavel").value.trim();
  const email = document.getElementById("cadEmail").value.trim();
  const telefone = document.getElementById("cadTelefone").value;
  const ddi = document.getElementById("cadDdi").value;
  const origem = document.getElementById("cadOrigem").value;
  const senhaAtual = document.getElementById("cadSenhaAtual").value;
  const senha = document.getElementById("cadSenha").value;
  const senha2 = document.getElementById("cadSenha2").value;
  const consentimento = document.getElementById("cadConsentimento").checked;

  const documentoOk = empresa ? cnpjValido(documento) : cpfValido(documento);
  const emailOk = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);

  // No "Meus dados" a senha é opcional: só confere se ele quiser trocar
  const trocandoSenha = !perfil || senha !== "";

  const resultados = [
    conferir("cadNome", nome.length < 3, empresa ? "Informe a razão social." : "Informe seu nome completo."),
    conferir("cadDocumento", !documentoOk, empresa ? "CNPJ inválido." : "CPF inválido."),
    conferir("cadResponsavel", empresa && responsavel.length < 3, "Informe o nome do responsável."),
    conferir("cadEmail", !emailOk, "Informe um e-mail válido."),
    conferir("cadTelefone", erroTelefone(telefone, ddi) !== "", erroTelefone(telefone, ddi)),
    conferir("cadOrigem", origem === "", "Escolha uma opção."),
    conferir("cadSenhaAtual", perfil && senha !== "" && senhaAtual === "", "Informe a senha atual para trocar a senha."),
    conferir("cadSenha", trocandoSenha && senha.length < 6, "A senha precisa ter pelo menos 6 caracteres."),
    conferir("cadSenha2", trocandoSenha && senha !== senha2, "As senhas não são iguais."),
    conferir("cadConsentimento", !perfil && !consentimento, "É preciso autorizar o uso dos dados.")
  ];

  return resultados.every(Boolean);
}

// "documento" (nome do campo no servidor) -> "cadDocumento" (id do input na janela da conta)
function campoDaConta(campo) {
  return "cad" + campo.charAt(0).toUpperCase() + campo.slice(1);
}

async function salvarConta(evento) {
  evento.preventDefault();

  // O super usuário não pode alterar os próprios dados (o servidor e o banco também bloqueiam)
  if (modoConta === "perfil" && usuarioLogado().superUsuario) return;

  if (!validarConta()) return;

  const empresa = tipoConta === "empresa";
  const senha = document.getElementById("cadSenha").value;

  const dados = {
    tipo: tipoConta,
    nome: document.getElementById("cadNome").value.trim(),
    documento: document.getElementById("cadDocumento").value,
    responsavel: empresa ? document.getElementById("cadResponsavel").value.trim() : "",
    email: document.getElementById("cadEmail").value.trim(),
    ddi: document.getElementById("cadDdi").value,
    telefone: document.getElementById("cadTelefone").value,
    origem: document.getElementById("cadOrigem").value
  };

  const botao = document.getElementById("btnSalvarConta");
  botao.disabled = true;

  try {
    if (modoConta === "cadastro") {
      dados.senha = senha;
      dados.consentimento = document.getElementById("cadConsentimento").checked;

      const resposta = await api("/api/cadastro", "POST", dados);
      entrar(resposta);
      fecharConta();
      mostrarAviso("Conta criada! Seus dados já vão preencher as próximas reservas.");
    } else {
      // Meus dados: a senha só é enviada se ele quiser trocar
      dados.senhaAtual = document.getElementById("cadSenhaAtual").value;
      dados.novaSenha = senha;

      const resposta = await api("/api/eu", "PUT", dados);
      usuarioAtual = resposta.usuario;
      atualizarTopo();
      fecharConta();
      mostrarAviso("Dados atualizados.");
    }
  } catch (erro) {
    if (erro.campo && document.getElementById(campoDaConta(erro.campo))) {
      mostrarErro(campoDaConta(erro.campo), erro.message);
    } else {
      mostrarAviso(erro.message);
    }
  } finally {
    botao.disabled = false;
  }
}

/* ---------------- Minhas solicitações (dentro do "Meus dados") ---------------- */

// Texto curto do pedido de alteração que aparece embaixo da solicitação
function textoAlteracao(r) {
  const alt = r.alteracao;
  if (!alt) return "";

  if (alt.status === "pendente") {
    return `<small class="alteracao-pendente">Alteração pedida para ${escaparHtml(descreverSolicitacao(alt))} — aguardando análise.</small>`;
  }
  if (alt.status === "recusada") {
    return `<small>Pedido de alteração recusado${alt.resposta ? `: ${escaparHtml(alt.resposta)}` : "."}</small>`;
  }
  return `<small>Alteração aprovada em ${formatarDataHora(alt.respondidaEm)}.</small>`;
}

let minhasReservas = [];   // "Minhas solicitações" que vieram do servidor

async function desenharMinhasSolicitacoes() {
  const lista = document.getElementById("listaMinhas");
  lista.innerHTML = `<li class="lista-vazia">Carregando...</li>`;

  try {
    // O servidor já devolve as mais recentes primeiro
    minhasReservas = (await api("/api/minhas-reservas")).reservas;
  } catch (erro) {
    lista.innerHTML = `<li class="lista-vazia">${escaparHtml(erro.message)}</li>`;
    return;
  }

  if (minhasReservas.length === 0) {
    lista.innerHTML = `<li class="lista-vazia">Você ainda não fez nenhuma solicitação.</li>`;
    return;
  }

  lista.innerHTML = minhasReservas.map((r) => {
    const status = r.status;
    const ativa = STATUS_ATIVOS.includes(status) && textoParaData(r.data) >= hoje;
    const alteracaoPendente = r.alteracao && r.alteracao.status === "pendente";

    let botoes = "";
    if (ativa) {
      if (!alteracaoPendente) {
        botoes += `<button type="button" class="link" data-acao="alterar" data-id="${r.id}">Pedir alteração</button>`;
      }
      botoes += `<button type="button" class="link link-perigo" data-acao="cancelar-cliente" data-id="${r.id}">Cancelar</button>`;
    }

    return `
      <li>
        <div>
          <strong>${escaparHtml(descreverSolicitacao(r))}</strong>
          ${r.motivo ? `<small>Motivo: ${escaparHtml(r.motivo)}</small>` : ""}
          ${ativa ? textoAlteracao(r) : ""}
        </div>
        <span class="lista-status status-${status}">${STATUS[status]}</span>
        ${botoes ? `<div class="minhas-botoes">${botoes}</div>` : ""}
      </li>
    `;
  }).join("");
}

/* =========================================================
   PEDIDO DE ALTERAÇÃO (o cliente pede, o super usuário permite ou recusa
   na página de gerenciamento)
   ========================================================= */

const modalAlteracao = document.getElementById("modalAlteracao");
const formAlteracao = document.getElementById("formAlteracao");
const altData = document.getElementById("altData");
const altSala = document.getElementById("altSala");
const altHorario = document.getElementById("altHorario");

let reservaEmAlteracao = null;   // a solicitação que o cliente quer alterar

function abrirAlteracao(id) {
  const r = minhasReservas.find((item) => item.id === String(id));
  if (!r) return;

  reservaEmAlteracao = r;
  formAlteracao.reset();
  formAlteracao.querySelectorAll(".erro").forEach((erro) => (erro.textContent = ""));
  formAlteracao.querySelectorAll(".invalido").forEach((campo) => campo.classList.remove("invalido"));

  document.getElementById("alteracaoAtual").innerHTML =
    `Reserva atual: <strong>${escaparHtml(descreverSolicitacao(r))}</strong>`;

  // Visita guiada não tem sala para trocar
  const visita = r.salaId === VISITA_GUIADA.id;
  document.getElementById("campoAltSala").classList.toggle("escondido", visita);
  altSala.innerHTML = SALAS.map((sala) => `<option value="${sala.id}">${sala.nome}</option>`).join("");
  if (!visita) altSala.value = r.salaId;

  altData.min = dataParaTexto(hoje);   // não deixa escolher um dia que já passou
  altData.value = r.data;
  desenharHorariosAlteracao();

  modalAlteracao.classList.remove("escondido");
}

function fecharAlteracao() {
  modalAlteracao.classList.add("escondido");
  reservaEmAlteracao = null;
}

function salaDaAlteracao() {
  return reservaEmAlteracao.salaId === VISITA_GUIADA.id ? VISITA_GUIADA.id : altSala.value;
}

// Monta a lista de horários da data/sala escolhidas (ocupados ficam desabilitados)
async function desenharHorariosAlteracao() {
  const r = reservaEmAlteracao;
  const data = altData.value;
  const salaId = salaDaAlteracao();

  if (!data) {
    altHorario.innerHTML = `<option value="">Escolha a data primeiro</option>`;
    return;
  }

  // Precisa das reservas daquele mês para saber o que está ocupado
  altHorario.innerHTML = `<option value="">Carregando horários...</option>`;
  try {
    await carregarMes(textoParaData(data));
  } catch (erro) {
    altHorario.innerHTML = `<option value="">Não foi possível carregar os horários</option>`;
    return;
  }

  // Se ele trocou a data/sala enquanto carregava, deixa a chamada mais nova desenhar
  if (!reservaEmAlteracao || altData.value !== data || salaDaAlteracao() !== salaId) return;

  const aberto = hubAberto(textoParaData(data));

  const opcoes = horariosDaSala(salaId).map((h) => {
    const atual = data === r.data && salaId === r.salaId && h.id === r.horarioId;
    const livre = aberto && horarioLivre(data, salaId, h.id, r.id);

    let texto = `${h.inicio} - ${h.fim}`;
    if (atual) texto += " (horário atual)";
    else if (!livre) texto += " (indisponível)";

    return `<option value="${h.id}" ${livre && !atual ? "" : "disabled"}>${texto}</option>`;
  });

  altHorario.innerHTML = `<option value="">Escolha o novo horário</option>` + opcoes.join("");
}

async function enviarAlteracao(evento) {
  evento.preventDefault();

  const r = reservaEmAlteracao;
  const data = altData.value;
  const salaId = salaDaAlteracao();
  const horarioId = altHorario.value;
  const motivo = document.getElementById("altMotivo").value.trim();

  const dataOk = data !== "" && textoParaData(data) >= hoje;
  const horarioOk = horarioId !== "" && dataOk && horarioLivre(data, salaId, horarioId, r.id);

  const resultados = [
    conferir("altData", !dataOk, "Escolha uma data a partir de hoje."),
    conferir("altHorario", !horarioOk, "Escolha um horário disponível."),
    conferir("altMotivo", motivo.length < 10, "Explique o motivo da alteração (pelo menos 10 caracteres).")
  ];
  if (!resultados.every(Boolean)) return;

  try {
    // O servidor confere se a reserva é dele e se o novo horário está livre.
    // A reserva continua no horário antigo até o super usuário responder.
    const resposta = await api(`/api/reservas/${r.id}/alteracao`, "POST", {
      data: data, salaId: salaId, horarioId: horarioId, motivo: motivo
    });
    fecharAlteracao();
    desenharMinhasSolicitacoes();
    mostrarAviso(resposta.aviso);
  } catch (erro) {
    const ids = { data: "altData", horario: "altHorario", motivo: "altMotivo" };
    if (ids[erro.campo]) {
      mostrarErro(ids[erro.campo], erro.message);
    } else {
      mostrarAviso(erro.message);
    }
  }
}

/* =========================================================
   CANCELAMENTO PELO PRÓPRIO CLIENTE
   ========================================================= */

const modalAcao = document.getElementById("modalAcao");
let idParaCancelar = null;   // solicitação esperando a confirmação

function pedirCancelamento(id) {
  const reservaAlvo = minhasReservas.find((r) => r.id === String(id));
  if (!reservaAlvo) return;

  idParaCancelar = reservaAlvo.id;
  document.getElementById("acaoTexto").innerHTML =
    `<strong>${escaparHtml(descreverSolicitacao(reservaAlvo))}</strong><br>O horário volta a ficar livre para outras pessoas.`;
  modalAcao.classList.remove("escondido");
}

function fecharAcao() {
  modalAcao.classList.add("escondido");
  idParaCancelar = null;
}

async function confirmarCancelamento() {
  try {
    // O servidor só cancela se a solicitação for de quem está logado
    const resposta = await api(`/api/reservas/${idParaCancelar}/cancelar`, "POST");
    mostrarAviso(resposta.aviso);
  } catch (erro) {
    mostrarAviso(erro.message);
  }

  fecharAcao();
  desenharMinhasSolicitacoes();
  recarregarAgenda();
}

/* =========================================================
   EVENTOS
   ========================================================= */

document.getElementById("mesAnterior").addEventListener("click", () => mudarMes(-1));
document.getElementById("mesSeguinte").addEventListener("click", () => mudarMes(1));

// Um único "ouvinte" para os 42 dias do calendário
containerDias.addEventListener("click", (evento) => {
  const botao = evento.target.closest(".dia");
  if (!botao || botao.disabled) return;

  if (modoReserva) {
    selecionarDia(botao.dataset.data);
  } else {
    mostrarReservasDoDia(botao.dataset.data);
  }
});
document.getElementById("carrosselAnterior").addEventListener("click", () => rolarCarrossel(-1));
document.getElementById("carrosselSeguinte").addEventListener("click", () => rolarCarrossel(1));

btnReservar.addEventListener("click", abrirReserva);

// Botões "Reserva de sala" / "Visita guiada"
document.querySelectorAll("#reserva .tipo-botao").forEach((botao) => {
  botao.addEventListener("click", () => mudarTipoSolicitacao(botao.dataset.tipo));
});

// Carrossel vertical da lista de salas do dia
listaAcima.addEventListener("click", () => moverListaDia(-1));
listaAbaixo.addEventListener("click", () => moverListaDia(1));

// A rodinha do mouse e o dedo no celular já rolam a janela sozinhos;
// aqui só atualizamos setas e contador enquanto ela rola
listaJanela.addEventListener("scroll", atualizarCarrosselVertical);

horarioBotao.addEventListener("click", () => {
  if (horario.classList.contains("aberto")) {
    fecharHorarios();
  } else {
    abrirHorarios();
  }
});

sombra.addEventListener("click", fecharHorarios);

document.addEventListener("keydown", (evento) => {
  if (evento.key === "Escape") {
    fecharHorarios();
    modal.classList.add("escondido");
    menuConta.classList.add("escondido");

    // Fecha a janela que estiver por cima primeiro
    if (!modalAcao.classList.contains("escondido")) {
      fecharAcao();
    } else if (!modalAlteracao.classList.contains("escondido")) {
      fecharAlteracao();
    } else {
      fecharConta();
    }
  }
});

document.getElementById("documento").addEventListener("input", (evento) => {
  evento.target.value = mascaraDocumento(evento.target.value);
});

// Telefone: a máscara depende do país escolhido no DDI
function ligarTelefone(idDdi, idTelefone) {
  const ddi = document.getElementById(idDdi);
  const telefone = document.getElementById(idTelefone);

  telefone.addEventListener("input", () => {
    telefone.value = mascaraTelefone(telefone.value, ddi.value);
  });
  ddi.addEventListener("change", () => {
    telefone.value = mascaraTelefone(telefone.value, ddi.value);
  });
}
ligarTelefone("ddi", "telefone");
ligarTelefone("cadDdi", "cadTelefone");

formulario.addEventListener("submit", confirmarReserva);

document.getElementById("modalFechar").addEventListener("click", () => {
  modal.classList.add("escondido");
});

// Menu do celular
document.getElementById("btnMenu").addEventListener("click", () => {
  document.getElementById("menu").classList.toggle("aberto");
});

/* ---------------- Conta e login ---------------- */

btnConta.addEventListener("click", (evento) => {
  evento.stopPropagation();
  if (usuarioLogado()) {
    menuConta.classList.toggle("escondido");
  } else {
    abrirConta("entrar");
  }
});

// Clicar fora do menu da conta fecha ele
document.addEventListener("click", (evento) => {
  if (!evento.target.closest("#conta")) menuConta.classList.add("escondido");
});

document.getElementById("btnMeusDados").addEventListener("click", () => abrirConta("perfil"));
document.getElementById("btnSair").addEventListener("click", sair);
document.getElementById("fecharConta").addEventListener("click", fecharConta);

// Abas "Entrar" / "Criar conta" e o link "Cadastre-se"
modalConta.querySelectorAll("[data-aba-conta]").forEach((botao) => {
  botao.addEventListener("click", () => mostrarModoConta(botao.dataset.abaConta));
});

// Pessoa física / Empresa
document.querySelectorAll("#tipoConta .tipo-botao").forEach((botao) => {
  botao.addEventListener("click", () => mudarTipoConta(botao.dataset.tipoConta));
});

// Links "Entre" e "Meus dados" dentro do formulário de reserva
document.getElementById("avisoConta").addEventListener("click", (evento) => {
  const botao = evento.target.closest("[data-abrir-conta]");
  if (botao) abrirConta(botao.dataset.abrirConta);
});

formLogin.addEventListener("submit", fazerLogin);
formCadastro.addEventListener("submit", salvarConta);

document.getElementById("cadDocumento").addEventListener("input", (evento) => {
  evento.target.value = tipoConta === "empresa" ? mascaraCnpj(evento.target.value) : mascaraCpf(evento.target.value);
});

// Botões "Pedir alteração" e "Cancelar" nas minhas solicitações
document.getElementById("listaMinhas").addEventListener("click", (evento) => {
  const botao = evento.target.closest("[data-acao]");
  if (!botao) return;

  if (botao.dataset.acao === "alterar") {
    abrirAlteracao(botao.dataset.id);
  } else {
    pedirCancelamento(botao.dataset.id);
  }
});

document.getElementById("acaoVoltar").addEventListener("click", fecharAcao);
document.getElementById("acaoConfirmar").addEventListener("click", confirmarCancelamento);

/* ---------------- Pedido de alteração ---------------- */

altData.addEventListener("change", desenharHorariosAlteracao);
altSala.addEventListener("change", desenharHorariosAlteracao);
formAlteracao.addEventListener("submit", enviarAlteracao);
document.getElementById("fecharAlteracao").addEventListener("click", fecharAlteracao);
document.getElementById("altVoltar").addEventListener("click", fecharAlteracao);

// Entrou ou saiu da conta em outra aba (ex.: na página de gerenciamento): recarrega
window.addEventListener("storage", (evento) => {
  if (evento.key === CHAVE_TOKEN) location.reload();
});

/* ---------------- INÍCIO ---------------- */

preencherDdis();
atualizarTopo();

// Primeiro descobre quem está logado (pelo token) e depois busca as reservas do mês
carregarSessao().then(() => {
  atualizarTopo();
  desenharCalendario();
});
