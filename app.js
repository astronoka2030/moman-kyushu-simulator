const $ = id => document.getElementById(id);
let data = [], timer, audio, selected, frame, textTimer;
const reduced = matchMedia('(prefers-reduced-motion: reduce)');
const hideBoot = () => { $('boot').hidden = true; };
$('bootSkip').onclick = hideBoot;
const dialog = $('detail');

const activeSounds = new Set();
const RADAR_MS = 3000;
const SCAN_MS = 1600;

function stopSounds() {
  for (const oscillator of activeSounds) {
    try { oscillator.stop(); } catch {}
  }
  activeSounds.clear();
}

function tone(from, to = from, duration = .12, delay = 0, volume = .035, type = 'sine') {
  if (!$('sound').checked) return;
  try {
    audio ??= new (window.AudioContext || window.webkitAudioContext)();
    if (audio.state === 'suspended') audio.resume().catch(() => {});
    const o = audio.createOscillator();
    const g = audio.createGain();
    const start = audio.currentTime + delay;
    const end = start + duration;
    o.type = type;
    o.frequency.setValueAtTime(from, start);
    o.frequency.exponentialRampToValueAtTime(to, end);
    g.gain.setValueAtTime(.0001, start);
    g.gain.exponentialRampToValueAtTime(volume, start + Math.min(.025, duration / 3));
    g.gain.exponentialRampToValueAtTime(.0001, end);
    o.connect(g);
    g.connect(audio.destination);
    activeSounds.add(o);
    o.onended = () => { activeSounds.delete(o); o.disconnect(); g.disconnect(); };
    o.start(start);
    o.stop(end + .01);
  } catch {}
}

function beep() { tone(880, 1100, .12); }

function radarSound(delay = 0) {
  tone(220, 1450, RADAR_MS / 1000, delay, .065, 'triangle');
  for (let i = 0; i < 6; i++) {
    tone(620 + i * 120, 680 + i * 120, .055, delay + i * .48, .045);
  }
}

function radarCompleteSound(delay = 0) {
  tone(1047, 1047, .12, delay, .055);
  tone(1568, 1568, .22, delay + .10, .045);
}

function analysisCompleteSound() {
  tone(660, 1320, .22, 0, .025, 'triangle');
  tone(1047, 1047, .32, .20, .025);
  tone(1568, 1568, .38, .20, .018);
}

$('sound').addEventListener('change', () => {
  if (!$('sound').checked) stopSounds();
});

function finish(instant = false) {
  clearTimeout(timer);
  if (instant) stopSounds();
  $('phase').textContent = instant ? 'ANALYSIS COMPLETE' : 'ANALYZING…';
  $('result').hidden = false;
  $('skip').disabled = instant;
  clearTimeout(textTimer);
  drawRadar(selected, instant, () => {
    $('phase').textContent = 'READING ANALYSIS…';
    if (instant || reduced.matches) revealText(true);
    else textTimer = setTimeout(() => revealText(false), 300);
  });
}

function open(p) {
  stopSounds();
  clearTimeout(textTimer);
  selected = p;
  cancelAnimationFrame(frame);
  clearTimeout(timer);
  for (const k of ['name', 'type', 'tags']) $(k).textContent = p[k];
  $('type').textContent = p.type + (p.status ? ` / ${p.status}メンバー` : '');
  $('desc').textContent = p.description;
  $('details').replaceChildren();
  for (const [label, value] of Object.entries(p.details || {})) {
    const h = document.createElement('h3');
    const text = document.createElement('p');
    h.textContent = label;
    text.textContent = value;
    $('details').append(h, text);
  }
  dialog.classList.remove('complete');
  $('phase').textContent = 'SCANNING…';
  $('result').hidden = true;
  $('analysisText').hidden = true;
  $('save').hidden = true;
  dialog.scrollTop = 0;
  $('skip').disabled = false;
  $('scan').style.animation = 'none';
  void $('scan').offsetWidth;
  $('scan').style.animation = '';
  dialog.showModal();
  // Schedule the full sound sequence during the original tap.
  tone(880, 1100, .12);
  tone(880, 1100, .12, .35);
  tone(880, 1100, .12, .70);
  if (!reduced.matches && p.scores?.some(v => Number.isInteger(v) && v >= 1 && v <= 5)) {
    radarSound(SCAN_MS / 1000);
    radarCompleteSound((SCAN_MS + RADAR_MS) / 1000);
  }
  timer = setTimeout(() => finish(false), SCAN_MS);
}

function render() {
  const q = $('q').value.toLowerCase();
  $('grid').replaceChildren();
  const matches = data.filter(p => [p.name, p.type, p.tags, p.description, p.status || '現役'].join(' ').toLowerCase().includes(q));
  for (const status of ['現役', '引退', '移籍']) {
    const members = matches.filter(p => (p.status || '現役') === status);
    if (!members.length) continue;
    const heading = document.createElement('h3');
    heading.style.gridColumn = '1 / -1';
    heading.textContent = `${status}メンバー / ${members.length}名`;
    $('grid').append(heading);
    for (const p of members) {
      const b = document.createElement('button');
      b.className = 'card';
      const n = document.createElement('strong'), s = document.createElement('span');
      n.textContent = p.name;
      s.textContent = p.type;
      b.append(n, s);
      b.onclick = () => open(p);
      $('grid').append(b);
    }
  }
}

$('q').oninput = render;
$('skip').onclick = () => finish(true);
$('close').onclick = () => dialog.close();
dialog.addEventListener('close', () => {
  stopSounds();
  clearTimeout(timer);
  cancelAnimationFrame(frame);
  clearTimeout(textTimer);
});

fetch('data.json?v=20261129-6')
  .then(r => {
    if (!r.ok) throw Error();
    return r.json();
  })
  .then(d => {
    data = d;
    $('status').textContent = `DATABASE ONLINE / ${d.length}名`;
    render();
    $('bootText').textContent = `${d.length}名のデータを読み込みました`;
    $('bootBar').style.width = '100%';
    setTimeout(hideBoot, reduced.matches ? 0 : 900);
  })
  .catch(() => {
    hideBoot();
    $('status').textContent = '読み込み失敗：Webサーバー上で開いてください。';
  });

function drawRadar(person, instant = false, done = () => {}) {
  cancelAnimationFrame(frame);
  const axes = ['交流', '情報共有', '提案', 'ユーモア', '気遣い', '実務報告'];
  const values = axes.map((_, i) => {
    const v = person?.scores?.[i];
    return Number.isInteger(v) && v >= 1 && v <= 5 ? v : null;
  });
  const point = (i, r) => [
    170 + Math.sin(i * Math.PI / 3) * r,
    125 - Math.cos(i * Math.PI / 3) * r
  ];
  const polygon = radii => radii.map((r, i) => point(i, r).join(',')).join(' ');
  let grid = '';
  for (let r = 1; r <= 5; r++) {
    grid += `<polygon points="${polygon(Array(6).fill(r * 18))}" fill="none" stroke="#36536b"/>`;
  }
  axes.forEach((label, i) => {
    const [x, y] = point(i, 90);
    const [lx, ly] = point(i, 110);
    grid += `<line x1="170" y1="125" x2="${x}" y2="${y}" stroke="#36536b"/>`;
    grid += `<text x="${lx}" y="${ly + 4}" text-anchor="middle" fill="#d4e4f2" font-size="12">${label}</text>`;
  });
  const complete = values.every(v => v !== null);
  $('scores').replaceChildren();
  const cells = axes.map(label => {
    const row = document.createElement('div');
    row.className = 'score';
    const name = document.createElement('span');
    name.textContent = label;
    const value = document.createElement('strong');
    row.append(name, value);
    $('scores').append(row);
    return value;
  });
  $('scoreNote').textContent = complete
    ? '発言内容に基づく暫定的な参考値。能力や性格の優劣ではありません。'
    : '発言内容に基づく暫定的な参考値。材料不足は未判定（図形上は0点）。';
  function paint(t) {
    let shape = `<polygon points="${polygon(values.map(v => (v ?? 0) * 18 * t))}" fill="#54d6c5" fill-opacity=".23" stroke="#79dcd3" stroke-width="2"/>`;
    values.forEach((v, i) => {
      cells[i].textContent = v === null ? '0/5（未判定）' : `${Math.round(v * t)}/5`;
      {
        const [x, y] = point(i, (v ?? 0) * 18 * t);
        shape += `<circle cx="${x}" cy="${y}" r="3" fill="#aaffee"/>`;
      }
    });
    $('radar').innerHTML = grid + shape;
  }
  if (instant || values.every(v => v === null) || matchMedia('(prefers-reduced-motion: reduce)').matches) {
    paint(1);
    done();
    return;
  }
  const start = performance.now();
  function step(now) {
    const t = Math.min(1, (now - start) / RADAR_MS);
    paint(t * t * (3 - 2 * t));
    if (t < 1) frame = requestAnimationFrame(step);
    else if (dialog.open) done();
  }
  paint(0);
  frame = requestAnimationFrame(step);
}

function revealText(instant) {
  clearTimeout(textTimer);
  const nodes = [...$('analysisText').querySelectorAll('h3, p')];
  const full = ['会話の特徴', selected.tags, '人物像', selected.description,
    ...Object.entries(selected.details || {}).flat()];
  nodes.forEach((node, i) => {
    node.classList.remove('typing');
    node.textContent = instant ? full[i] : '';
    node.hidden = !instant;
  });
  $('analysisText').hidden = false;
  function complete() {
    dialog.classList.add('complete');
    $('phase').textContent = 'ANALYSIS COMPLETE';
    $('skip').disabled = true;
    $('save').hidden = false;
    if (!instant) analysisCompleteSound();
  }
  if (instant) { complete(); return; }
  let i = 0, j = 0;
  function step() {
    if (!dialog.open) return;
    if (i >= nodes.length) { complete(); return; }
    const node = nodes[i];
    const chars = Array.from(String(full[i] ?? ''));
    node.hidden = false;
    node.classList.add('typing');
    j++;
    node.textContent = chars.slice(0, j).join('');
    if (j % 4 === 1) tone(1050, 850, .025, 0, .018, 'triangle');
    if (j >= chars.length) {
      node.classList.remove('typing');
      i++; j = 0;
      textTimer = setTimeout(step, 300);
    } else textTimer = setTimeout(step, 30);
  }
  step();
}

$('save').onclick = async () => {
  const p = selected;
  if (!p) return;
  const canvas = document.createElement('canvas');
  canvas.width = 900;
  const lines = [p.tags, p.description, ...Object.entries(p.details || {}).map(([k,v]) => k + '：' + v), '発言内容に基づく暫定的な参考値。性格診断ではありません。'];
  const measure = canvas.getContext('2d');
  measure.font = '28px sans-serif';
  const wrapped = lines.map(line => {
    const out = [];
    let part = '';
    for (const ch of line) {
      if (measure.measureText(part + ch).width > 790) { out.push(part); part = ''; }
      part += ch;
    }
    out.push(part);
    return out;
  });
  canvas.height = Math.max(1300, 990 + wrapped.reduce((n, a) => n + a.length * 40 + 15, 0));
  const c = canvas.getContext('2d');
  c.fillStyle = '#101e30';
  c.fillRect(0, 0, 900, canvas.height);
  c.strokeStyle = '#79dcd3';
  c.strokeRect(20, 20, 860, canvas.height - 40);
  c.fillStyle = '#79dcd3';
  c.font = '26px sans-serif';
  c.fillText('NONAME / PERSONALITY SCANNER', 50, 80);
  c.fillStyle = '#ffffff';
  c.font = 'bold 54px sans-serif';
  c.fillText(p.name, 50, 155);
  c.font = '32px sans-serif';
  c.fillText(p.type, 50, 205);
  if (!$('skip').disabled) finish(true);
  drawRadar(p, true);
  const svg = $('radar').cloneNode(true);
  svg.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
  svg.setAttribute('width', '680');
  svg.setAttribute('height', '500');
  const url = URL.createObjectURL(new Blob([new XMLSerializer().serializeToString(svg)], {type:'image/svg+xml'}));
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    c.drawImage(img, 110, 220, 680, 500);
  } finally { URL.revokeObjectURL(url); }
  const axes = ['交流','情報共有','提案','ユーモア','気遣い','実務報告'];
  c.font = '28px sans-serif';
  axes.forEach((a,i) => c.fillText(a + '  ' + (p.scores[i] == null ? '0/5（未判定）' : p.scores[i] + '/5'), 55 + (i%2)*430, 755 + Math.floor(i/2)*42));
  let y = 925;
  for (const group of wrapped) {
    for (const line of group) { c.fillText(line, 55, y); y += 40; }
    y += 15;
  }
  canvas.toBlob(blob => {
    if (!blob) return;
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = p.name + '.png';
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  });
};
