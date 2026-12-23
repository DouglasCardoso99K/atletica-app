const $ = id => document.getElementById(id);
// O \u2060 impede o celular de quebrar a linha entre o sinal de menos e o R$.
const real = v => v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' }).replace('-', '-\u2060');
// Na tela, dívida é negativa e crédito é positivo (na planilha é o contrário).
const mostrar = (el, saldo) => {
  el.textContent = real(0 - saldo);
  el.style.color = saldo > 0 ? '#fca5a5' : saldo < 0 ? '#86efac' : '';
};
const aviso = t => { $('aviso').textContent = t; };
let codigo = new URLSearchParams(location.search).get('c') || localStorage.getItem('codigo') || '';

async function api(acao, extra) {
  // Sem cabeçalho de propósito: o Apps Script não responde à pré-verificação (CORS).
  const r = await fetch(CONFIG.api, { method: 'POST', body: JSON.stringify({ acao, codigo, ...extra }) });
  const j = await r.json();
  if (j.erro) throw new Error(j.erro);
  return j;
}

function tela(logado) {
  $('entrar').hidden = logado;
  $('painel').hidden = !logado;
  if (!logado) {
    $('abas').hidden = $('vendas').hidden = $('despesas').hidden = true;
    document.querySelector('main').classList.remove('largo');
    aba = 'painel';
  }
}

// Abas (só para responsáveis): Mensalidades, Vendas e Despesas.
let aba = 'painel';
function abrir(nome) {
  aba = nome;
  for (const id of ['painel', 'vendas', 'despesas']) $(id).hidden = id !== nome;
  for (const b of $('abas').children) b.setAttribute('aria-selected', b.dataset.aba === nome);
}

async function carregar() {
  if (!codigo) return tela(false);
  aviso('Carregando...');
  try {
    const s = await api('status');
    localStorage.setItem('codigo', codigo);
    history.replaceState(null, '', location.pathname);
    $('ola').textContent = 'Oi, ' + s.nome + '!';
    const saldo = s.saldo ?? s.total;
    mostrar($('total'), saldo);
    $('detalhe').textContent = saldo > 0
      ? 'Mês atual: ' + real(0 - s.atual) + ' · Anteriores: ' + real(0 - s.anteriores)
      : saldo < 0 ? 'Você está em dia e tem crédito.' : 'Você está em dia.';
    $('pix').textContent = s.pix;
    tela(true);
    aviso('');
    document.querySelector('main').classList.toggle('largo', s.responsavel);
    $('abas').hidden = !s.financas;
    abrir(s.financas ? aba : 'painel');
    $('chefia').hidden = !s.responsavel;
    $('quemdeve').hidden = !s.responsavel;
    if (s.responsavel) await Promise.all([listar(), dividas()]);
  } catch (e) { tela(false); aviso(e.message); }
}

const criar = (tag, props) => Object.assign(document.createElement(tag), props);

async function listar() {
  const { lista } = await api('pendentes');
  $('pendentes').replaceChildren(...lista.map(item));
  if (!lista.length) $('pendentes').textContent = 'Nenhum no momento.';
}

// O erro fica no próprio cartão para não derrubar a tela do membro.
async function dividas() {
  const caixa = $('devedores');
  try {
    const { lista } = await api('devedores');
    const linha = (nome, valor, classe) => {
      const l = criar('div', { className: 'linha' + (classe || '') });
      const quanto = criar('span');
      mostrar(quanto, valor);
      l.append(criar('span', { textContent: nome }), quanto);
      return l;
    };
    const grupo = (titulo, membros) => membros.length
      ? [linha(titulo + ' (' + membros.length + ')', membros.reduce((t, m) => t + m.saldo, 0), ' titulo'),
         ...membros.map(m => linha(m.nome, m.saldo))]
      : [];
    const devem = lista.filter(m => m.saldo > 0);
    caixa.replaceChildren(...grupo('Ativos', devem.filter(m => m.ativo)), ...grupo('Saíram', devem.filter(m => !m.ativo)),
      ...grupo('Com crédito', lista.filter(m => m.saldo < 0)));
    if (!lista.length) caixa.textContent = 'Ninguém está devendo.';
  } catch (e) { caixa.textContent = 'Não deu para carregar: ' + e.message; }
}

function item(c) {
  const caixa = criar('div', { className: 'item' });
  const valor = criar('input', { inputMode: 'decimal', placeholder: 'Valor pago (ex.: 15,00)' });
  valor.setAttribute('aria-label', 'Valor pago por ' + c.nome);
  const conferir = async aprovado => {
    if (aprovado && !valor.value.trim()) return aviso('Digite o valor que aparece no extrato.');
    if (!confirm((aprovado ? 'Aprovar R$ ' + valor.value + ' de ' : 'Recusar o comprovante de ') + c.nome + '?')) return;
    caixa.querySelectorAll('button').forEach(b => b.disabled = true);
    try {
      await api('conferir', { id: c.id, valor: valor.value, aprovado });
      await carregar();
      aviso(aprovado ? 'Pagamento lançado.' : 'Comprovante recusado.');
    } catch (e) {
      aviso(e.message);
      caixa.querySelectorAll('button').forEach(b => b.disabled = false);
    }
  };
  caixa.append(criar('div', { textContent: c.nome + ' · ' + c.data + ' · saldo ' + real(0 - c.saldo) }));
  if (String(c.arquivo).startsWith('https://'))
    caixa.append(criar('a', { href: c.arquivo, target: '_blank', rel: 'noopener', textContent: 'Ver comprovante' }));
  caixa.append(valor,
    criar('button', { type: 'button', textContent: 'Aprovar', onclick: () => conferir(true) }),
    criar('button', { type: 'button', textContent: 'Recusar', className: 'recusar', onclick: () => conferir(false) }));
  return caixa;
}

$('atualizar').onclick = () => Promise.all([listar(), dividas()]).catch(e => aviso(e.message));
$('entrar').onsubmit = e => { e.preventDefault(); codigo = $('codigo').value.trim().toLowerCase(); carregar(); };
$('sair').onclick = () => { localStorage.removeItem('codigo'); codigo = ''; tela(false); };
$('copiar').onclick = () => navigator.clipboard.writeText($('pix').textContent)
  .then(() => aviso('Chave copiada.'), () => aviso('Copie a chave à mão.'));

$('copiarcodigo').onclick = () => navigator.clipboard.writeText(codigo)
  .then(() => aviso('Código copiado.'), () => aviso('Seu código: ' + codigo));

// Vendas e despesas
async function financas() {
  const f = await api('financas');
  const c = f.caixa;
  document.querySelectorAll('.caixa').forEach(e => {
    e.textContent = c ? real(c.total) : '—';
    e.style.color = c && c.total < 0 ? '#fca5a5' : '';
  });
  document.querySelectorAll('.composicao').forEach(e => e.textContent = c
    ? 'Inicial ' + real(c.inicial) + ' · Mensalidades ' + real(c.mensalidades) +
      ' · Vendas ' + real(c.vendas) + ' · Despesas ' + real(c.despesas)
    : 'Falta informar o saldo inicial na aba Caixa da planilha.');
  for (const nome of ['vendas', 'despesas']) {
    const caixa = $('l-' + nome);
    caixa.replaceChildren(...f[nome].map(x => {
      const l = criar('div', { className: 'linha' });
      const texto = criar('span', { textContent: x.data + ' · ' + x.texto + ' ' });
      if (String(x.nota).startsWith('https://'))
        texto.append(criar('a', { href: x.nota, target: '_blank', rel: 'noopener', textContent: 'nota' }));
      l.append(texto, criar('span', { textContent: real(x.valor) }));
      return l;
    }));
    if (!f[nome].length) caixa.textContent = 'Nada registrado ainda.';
  }
}

for (const b of $('abas').children) b.onclick = () => {
  abrir(b.dataset.aba);
  aviso('');
  if (aba !== 'painel') financas().catch(e => aviso(e.message));
};

const lerArquivo = f => new Promise((ok, erro) => {
  const l = new FileReader();
  l.onload = () => ok(l.result.split(',')[1]); l.onerror = erro; l.readAsDataURL(f);
});

for (const [form, acao, feito] of [['novavenda', 'venda', 'Venda salva.'], ['novadespesa', 'despesa', 'Despesa salva.']]) {
  $(form).onsubmit = async e => {
    e.preventDefault();
    const dados = Object.fromEntries(new FormData($(form)));
    const f = acao === 'despesa' && $('d-nota').files[0];
    if (f && f.size > 5 * 1024 * 1024) return aviso('Arquivo maior que 5 MB.');
    const botao = $(form).querySelector('button');
    botao.disabled = true; // evita lançar duas vezes
    aviso('Salvando...');
    try {
      if (f) Object.assign(dados, { tipo: f.type, dados: await lerArquivo(f) });
      await api(acao, dados);
      $(form).reset();
      aviso(feito);
      await financas().catch(() => aviso(feito + ' A lista não atualizou; abra a aba de novo.'));
    } catch (err) { aviso(err.message + ' Confira a lista antes de repetir.'); }
    botao.disabled = false;
  };
}

$('enviar').onclick = async () => {
  const f = $('arquivo').files[0];
  if (!f) return aviso('Escolha o arquivo primeiro.');
  if (f.size > 5 * 1024 * 1024) return aviso('Arquivo maior que 5 MB.');
  $('enviar').disabled = true;
  aviso('Enviando...');
  try {
    await api('comprovante', { tipo: f.type, dados: await lerArquivo(f) });
    $('arquivo').value = '';
    aviso('Comprovante enviado. O pagamento aparece depois da conferência.');
  } catch (e) { aviso(e.message); }
  $('enviar').disabled = false;
};

const script = src => new Promise((ok, erro) => {
  const s = document.createElement('script');
  s.src = src; s.onload = ok; s.onerror = () => erro(new Error('Sem conexão.'));
  document.head.append(s);
});

$('avisar').onclick = async () => {
  try {
    if (!('Notification' in window) || !('serviceWorker' in navigator))
      return aviso('No iPhone: Compartilhar > Adicionar à Tela de Início, abra pelo ícone e tente de novo.');
    if (await Notification.requestPermission() !== 'granted')
      return aviso('Notificações bloqueadas (' + Notification.permission + '). Libere nas configurações do aparelho.');
    aviso('Ativando...');
    const base = 'https://www.gstatic.com/firebasejs/10.12.2/firebase-';
    await script(base + 'app-compat.js');
    await script(base + 'messaging-compat.js');
    if (!firebase.apps.length) firebase.initializeApp(CONFIG.firebase);
    await navigator.serviceWorker.register('firebase-messaging-sw.js');
    const token = await firebase.messaging().getToken({
      vapidKey: CONFIG.vapid, serviceWorkerRegistration: await navigator.serviceWorker.ready
    });
    await api('aparelho', { token });
    aviso('Lembretes ativados neste aparelho.');
  } catch (e) { aviso('Não deu para ativar: ' + e.message); }
};

// Botão "Instalar app": Android e computador abrem a instalação; iPhone mostra o passo a passo.
let convite = null;
const noIphone = /iphone|ipad|ipod/i.test(navigator.userAgent) ||
  (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const instalado = matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
if (noIphone && !instalado) $('instalar').hidden = false;
addEventListener('beforeinstallprompt', e => {
  e.preventDefault(); convite = e; $('instalar').hidden = false;
});
addEventListener('appinstalled', () => { $('instalar').hidden = true; });
$('instalar').onclick = async () => {
  if (!convite) return aviso('No Safari: toque em Compartilhar e depois em Adicionar à Tela de Início.');
  convite.prompt();
  await convite.userChoice;
  convite = null;
  $('instalar').hidden = true;
};

// O iPhone só mostra a reação ao toque (:active) se houver um ouvinte de toque.
addEventListener('touchstart', () => {}, { passive: true });

carregar();
