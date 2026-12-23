// Atlética Feitiçeira — servidor do app (Google Apps Script, dentro da planilha)
const PIX = 'central.feiticeiros@gmail.com';
const PASTA = 'Comprovantes Atlética';
const ABA_APP = 'App';               // Nome | Código | Aparelho (notificação) | Último lembrete | Responsável (SIM)
const ABA_COMP = 'Comprovantes App'; // Data | Nome | Arquivo | Situação | ID | Valor | Conferido por | Conferido em
const CAB_COMP = ['Data', 'Nome', 'Arquivo', 'Situação', 'ID', 'Valor', 'Conferido por', 'Conferido em'];
const MAX_VALOR = 1000;
const MAX_CAIXA = 100000;             // maior venda ou despesa aceita de uma vez
const ABA_VENDAS = 'Vendas';          // Data | Item | Quantidade | Valor | Pagamento | Registrado por
const CAB_VENDAS = ['Data', 'Item', 'Quantidade', 'Valor', 'Pagamento', 'Registrado por'];
const ABA_DESP = 'Despesas';          // Data | Descrição | Categoria | Valor | Nota | Registrado por
const CAB_DESP = ['Data', 'Descrição', 'Categoria', 'Valor', 'Nota', 'Registrado por'];
const PAGAMENTOS = ['PIX', 'Dinheiro', 'Cartão'];
const CATEGORIAS = ['Material', 'Evento', 'Uniforme', 'Transporte', 'Alimentação', 'Outros'];
const MAX_BYTES = 5 * 1024 * 1024;
const MAX_POR_DIA = 5;
const TIPOS = { 'image/jpeg': 'jpg', 'image/png': 'png', 'application/pdf': 'pdf' };

function onOpen() {
  SpreadsheetApp.getUi().createMenu('Atlética App')
    .addItem('1. Preparar / atualizar membros', 'preparar')
    .addItem('2. Ligar lembrete do dia 25', 'ligarLembrete')
    .addItem('Enviar lembrete agora', 'enviarLembretes')
    .addToUi();
}

function aba_(nome, cabecalho) {
  const ss = SpreadsheetApp.getActive();
  let s = ss.getSheetByName(nome);
  if (!s) { s = ss.insertSheet(nome); s.appendRow(cabecalho); s.setFrozenRows(1); }
  return s;
}

// Lê a aba Controle pelo nome das colunas.
function membros_() {
  const v = SpreadsheetApp.getActive().getSheetByName('Controle').getDataRange().getValues();
  const col = n => {
    const i = v[0].indexOf(n);
    if (i < 0) throw new Error('Coluna não encontrada na aba Controle: ' + n);
    return i;
  };
  const nome = col('Nome'), sit = col('Situação'), saldo = col('Saldo'), mens = col('Mensalidade');
  return v.slice(1).filter(l => l[nome]).map(l => ({
    nome: String(l[nome]).trim(), ativo: l[sit] === 'Ativo',
    saldo: Math.round((Number(l[saldo]) || 0) * 100) / 100, mensalidade: Number(l[mens]) || 0
  }));
}

function preparar() {
  const s = aba_(ABA_APP, ['Nome', 'Código', 'Aparelho', 'Último lembrete', 'Responsável']);
  aba_(ABA_COMP, CAB_COMP);
  aba_(ABA_VENDAS, CAB_VENDAS);
  aba_(ABA_DESP, CAB_DESP);
  const ja = s.getDataRange().getValues().map(l => l[0]);
  membros_().filter(m => m.ativo && ja.indexOf(m.nome) < 0).forEach(m => {
    const codigo = Utilities.getUuid().replace(/-/g, '').slice(0, 12);
    s.appendRow([m.nome, "'" + codigo, '', '', '']);
  });
}

function achar_(codigo) {
  if (!/^[0-9a-f]{12}$/.test(codigo || '')) return null;
  const s = SpreadsheetApp.getActive().getSheetByName(ABA_APP);
  const v = s.getDataRange().getValues();
  for (let i = 1; i < v.length; i++) {
    if (String(v[i][1]) !== codigo) continue;
    const m = membros_().find(x => x.nome === v[i][0]);
    const chefe = String(v[i][4] || '').trim().toUpperCase() === 'SIM';
    return m && m.ativo ? { m: m, linha: i + 1, aba: s, chefe: chefe } : null;
  }
  return null;
}

function situacao_(m) {
  const devendo = Math.max(m.saldo, 0);
  const atual = Math.min(m.mensalidade, devendo);
  return { nome: m.nome, saldo: m.saldo, total: devendo, atual: atual, anteriores: devendo - atual, pix: PIX };
}

function json_(o) {
  return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON);
}

function doPost(e) {
  try {
    const p = JSON.parse(e.postData.contents);
    const quem = achar_(p.codigo);
    if (!quem) return json_({ erro: 'Código inválido. Peça o seu ao diretor de finanças.' });
    if (p.acao === 'status') return json_(Object.assign(situacao_(quem.m), { responsavel: quem.chefe, financas: quem.chefe }));
    if (p.acao === 'pendentes' || p.acao === 'conferir' || p.acao === 'devedores') {
      if (!quem.chefe) return json_({ erro: 'Só responsáveis pelas finanças.' });
      if (p.acao === 'devedores') return json_(devedores_());
      return json_(p.acao === 'pendentes' ? pendentes_() : comComTrava_(() => conferir_(quem.m.nome, p)));
    }
    if (p.acao === 'financas' || p.acao === 'venda' || p.acao === 'despesa') {
      if (!quem.chefe) return json_({ erro: 'Só responsáveis pelas finanças.' });
      if (p.acao === 'financas') return json_(financas_());
      return json_(comComTrava_(() => (p.acao === 'venda' ? venda_ : despesa_)(quem.m.nome, p)));
    }
    if (p.acao === 'aparelho') {
      const t = String(p.token || '');
      if (!/^[\w:\-]{20,400}$/.test(t)) return json_({ erro: 'Aparelho inválido.' });
      quem.aba.getRange(quem.linha, 3).setValue(t);
      return json_({ ok: true });
    }
    if (p.acao === 'comprovante') return json_(comComTrava_(() => salvar_(quem.m, p)));
    return json_({ erro: 'Pedido desconhecido.' });
  } catch (err) {
    console.error(err);
    return json_({ erro: 'Não deu certo. Tente de novo ou mande pelo WhatsApp.' });
  }
}

function comComTrava_(f) {
  const t = LockService.getScriptLock();
  t.waitLock(20000);
  try { return f(); } finally { t.releaseLock(); }
}

// Confere o arquivo e devolve os bytes, ou o erro.
function arquivo_(p) {
  const ext = TIPOS[p.tipo];
  if (!ext) return { erro: 'Envie foto (JPG/PNG) ou PDF.' };
  const bytes = Utilities.base64Decode(String(p.dados || ''));
  if (!bytes.length || bytes.length > MAX_BYTES) return { erro: 'Arquivo vazio ou maior que 5 MB.' };
  return { ext: ext, bytes: bytes };
}

function guardar_(a, tipo, nome) {
  const pastas = DriveApp.getFoldersByName(PASTA);
  const pasta = pastas.hasNext() ? pastas.next() : DriveApp.createFolder(PASTA);
  return pasta.createFile(Utilities.newBlob(a.bytes, tipo, nome + '.' + a.ext)).getUrl();
}

function salvar_(m, p) {
  const a = arquivo_(p);
  if (a.erro) return a;
  const s = aba_(ABA_COMP, CAB_COMP);
  const hoje = Utilities.formatDate(new Date(), 'America/Sao_Paulo', 'yyyy-MM-dd');
  const nHoje = s.getDataRange().getValues().slice(1).filter(l =>
    l[1] === m.nome && l[0] instanceof Date &&
    Utilities.formatDate(l[0], 'America/Sao_Paulo', 'yyyy-MM-dd') === hoje).length;
  if (nHoje >= MAX_POR_DIA) return { erro: 'Limite de envios de hoje atingido.' };
  const url = guardar_(a, p.tipo, hoje + ' ' + m.nome);
  s.appendRow([new Date(), m.nome, url, 'A conferir', Utilities.getUuid(), '', '', '']);
  return { ok: true };
}

function pendentes_() {
  const saldos = {};
  membros_().forEach(m => saldos[m.nome] = m.saldo);
  const v = aba_(ABA_COMP, CAB_COMP).getDataRange().getValues();
  return { lista: v.slice(1).filter(l => l[3] === 'A conferir').map(l => ({
    id: l[4], nome: l[1], arquivo: l[2], saldo: saldos[l[1]] || 0,
    data: Utilities.formatDate(new Date(l[0]), 'America/Sao_Paulo', 'dd/MM HH:mm')
  })) };
}

// Quem está devendo (do maior para o menor) e quem tem crédito.
function devedores_() {
  return { lista: membros_().filter(m => m.saldo !== 0).sort((a, b) => b.saldo - a.saldo)
    .map(m => ({ nome: m.nome, saldo: m.saldo, ativo: m.ativo })) };
}

// Aprova (lança o valor no mês atual da aba Controle) ou recusa um comprovante.
function conferir_(quem, p) {
  const s = aba_(ABA_COMP, CAB_COMP);
  const v = s.getDataRange().getValues();
  const i = v.findIndex((l, n) => n > 0 && l[4] === p.id);
  if (i < 0 || v[i][3] !== 'A conferir') return { erro: 'Esse comprovante já foi conferido.' };
  let valor = '';
  if (p.aprovado === true) {
    valor = Math.round(Number(String(p.valor || '').replace(',', '.')) * 100) / 100;
    if (!(valor > 0 && valor <= MAX_VALOR)) return { erro: 'Digite o valor pago, como 15,00.' };
    const erro = lancar_(v[i][1], valor);
    if (erro) return { erro: erro };
  }
  s.getRange(i + 1, 4).setValue(p.aprovado === true ? 'Aprovado' : 'Recusado');
  s.getRange(i + 1, 6).setValue(valor);
  s.getRange(i + 1, 7).setValue(quem);
  s.getRange(i + 1, 8).setValue(new Date());
  return { ok: true };
}

function lancar_(nome, valor) {
  const s = SpreadsheetApp.getActive().getSheetByName('Controle');
  const v = s.getDataRange().getValues();
  const mes = d => Utilities.formatDate(d, 'America/Sao_Paulo', 'yyyy-MM');
  const agora = mes(new Date());
  const coluna = v[0].findIndex(c => c instanceof Date && mes(c) === agora);
  if (coluna < 0) return 'Falta a coluna deste mês na aba Controle. Nada foi lançado.';
  const linha = v.findIndex((l, n) => n > 0 && String(l[v[0].indexOf('Nome')]).trim() === nome);
  if (linha < 0) return 'Membro não encontrado na aba Controle. Nada foi lançado.';
  s.getRange(linha + 1, coluna + 1).setValue((Number(v[linha][coluna]) || 0) + valor);
  return '';
}

function dinheiro_(t) {
  const v = Math.round(Number(String(t || '').replace(',', '.')) * 100) / 100;
  return v > 0 && v <= MAX_CAIXA ? v : 0;
}

// Texto digitado nunca vira fórmula na planilha.
function texto_(t) {
  const s = String(t || '').trim().slice(0, 100);
  return /^[=+\-@]/.test(s) ? "'" + s : s;
}

function venda_(quem, p) {
  const item = texto_(p.item), qtd = Number(p.quantidade), valor = dinheiro_(p.valor);
  if (!item) return { erro: 'Diga o que foi vendido.' };
  if (!(Number.isInteger(qtd) && qtd > 0 && qtd <= 1000)) return { erro: 'Quantidade inválida.' };
  if (!valor) return { erro: 'Digite o valor total, como 25,00.' };
  if (PAGAMENTOS.indexOf(p.pagamento) < 0) return { erro: 'Escolha a forma de pagamento.' };
  aba_(ABA_VENDAS, CAB_VENDAS).appendRow([new Date(), item, qtd, valor, p.pagamento, quem]);
  return { ok: true };
}

function despesa_(quem, p) {
  const desc = texto_(p.descricao), valor = dinheiro_(p.valor);
  if (!desc) return { erro: 'Diga com o que foi o gasto.' };
  if (!valor) return { erro: 'Digite o valor, como 25,00.' };
  if (CATEGORIAS.indexOf(p.categoria) < 0) return { erro: 'Escolha a categoria.' };
  let nota = '';
  if (p.dados) {
    const a = arquivo_(p);
    if (a.erro) return a;
    const hoje = Utilities.formatDate(new Date(), 'America/Sao_Paulo', 'yyyy-MM-dd');
    nota = guardar_(a, p.tipo, hoje + ' despesa');
  }
  aba_(ABA_DESP, CAB_DESP).appendRow([new Date(), desc, p.categoria, valor, nota, quem]);
  return { ok: true };
}

// Caixa (aba Caixa) e os últimos lançamentos.
function financas_() {
  const r = SpreadsheetApp.getActive().getSheetByName('Caixa');
  let caixa = null;
  if (r) {
    const v = r.getDataRange().getValues();
    const valor = nome => (v.find(l => l[0] === nome) || [])[1];
    if (valor('Saldo inicial') !== '') caixa = {
      total: Number(valor('Caixa')) || 0, inicial: Number(valor('Saldo inicial')) || 0,
      mensalidades: Number(valor('Mensalidades recebidas depois')) || 0,
      vendas: Number(valor('Vendas')) || 0, despesas: Number(valor('Despesas')) || 0
    };
  }
  const ultimos = (nome, cab, f) => aba_(nome, cab).getDataRange().getValues().slice(1)
    .filter(l => l[1]).slice(-10).reverse()
    .map(l => Object.assign({ data: Utilities.formatDate(new Date(l[0]), 'America/Sao_Paulo', 'dd/MM') }, f(l)));
  return {
    caixa: caixa,
    vendas: ultimos(ABA_VENDAS, CAB_VENDAS, l => ({ texto: l[2] + '× ' + l[1] + ' (' + l[4] + ')', valor: l[3] })),
    despesas: ultimos(ABA_DESP, CAB_DESP, l => ({ texto: l[1] + ' (' + l[2] + ')', valor: l[3], nota: l[4] }))
  };
}

function ligarLembrete() {
  ScriptApp.getProjectTriggers()
    .filter(t => t.getHandlerFunction() === 'enviarLembretes')
    .forEach(t => ScriptApp.deleteTrigger(t));
  ScriptApp.newTrigger('enviarLembretes').timeBased().onMonthDay(25).atHour(12).create();
}

function enviarLembretes() {
  const s = SpreadsheetApp.getActive().getSheetByName(ABA_APP);
  const v = s.getDataRange().getValues();
  const porNome = {};
  membros_().forEach(m => porNome[m.nome] = m);
  const acesso = tokenGoogle_();
  const prop = PropertiesService.getScriptProperties();
  const url = 'https://fcm.googleapis.com/v1/projects/' + prop.getProperty('PROJETO') + '/messages:send';
  const app = prop.getProperty('APP_URL');
  for (let i = 1; i < v.length; i++) {
    const m = porNome[v[i][0]], aparelho = v[i][2];
    if (!m || !m.ativo || m.saldo <= 0 || !aparelho) continue;
    const r = UrlFetchApp.fetch(url, {
      method: 'post', contentType: 'application/json', muteHttpExceptions: true,
      headers: { Authorization: 'Bearer ' + acesso },
      payload: JSON.stringify({ message: { token: aparelho, webpush: {
        notification: {
          title: 'Mensalidade da Atlética',
          body: 'Você tem R$ ' + m.saldo.toFixed(2).replace('.', ',') + ' em aberto. Toque para pagar.',
          icon: app + 'icone-192.png'
        },
        fcm_options: { link: app }
      } } })
    });
    if (r.getResponseCode() === 200) s.getRange(i + 1, 4).setValue(new Date());
    else if (r.getResponseCode() === 404) s.getRange(i + 1, 3).setValue(''); // app desinstalado
    else console.error(m.nome, r.getResponseCode(), r.getContentText());
  }
}

// Troca a chave da conta de serviço (guardada nas Propriedades do script) por um acesso temporário.
function tokenGoogle_() {
  const prop = PropertiesService.getScriptProperties();
  const conta = JSON.parse(prop.getProperty('CONTA_SERVICO'));
  const b64 = x => Utilities.base64EncodeWebSafe(x).replace(/=+$/, '');
  const agora = Math.floor(Date.now() / 1000);
  const base = b64(JSON.stringify({ alg: 'RS256', typ: 'JWT' })) + '.' + b64(JSON.stringify({
    iss: conta.client_email, scope: 'https://www.googleapis.com/auth/firebase.messaging',
    aud: 'https://oauth2.googleapis.com/token', iat: agora, exp: agora + 3600
  }));
  const jwt = base + '.' + b64(Utilities.computeRsaSha256Signature(base, conta.private_key));
  const r = UrlFetchApp.fetch('https://oauth2.googleapis.com/token', {
    method: 'post',
    payload: { grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion: jwt }
  });
  return JSON.parse(r.getContentText()).access_token;
}
