const $ = id => document.getElementById(id);
let KEY = "", MODEL = "gemini-3.1-flash-lite";
let OZET = null, ozetToken = 0;
try { KEY = localStorage.getItem("jv_key") || ""; MODEL = localStorage.getItem("jv_model") || MODEL; const u = localStorage.getItem("jv_ozurl"); if (u) $("ozurl").value = u; } catch(e) {}
$("key").value = KEY; $("model").value = MODEL;
if (!KEY) $("settings").style.display = "block";

$("gear").onclick = () => { const s = $("settings"); s.style.display = s.style.display === "block" ? "none" : "block"; };
$("save").onclick = () => {
  KEY = $("key").value.trim(); MODEL = $("model").value.trim() || "gemini-3.1-flash-lite";
  try { localStorage.setItem("jv_key", KEY); localStorage.setItem("jv_model", MODEL); localStorage.setItem("jv_ozurl", $("ozurl").value.trim()); } catch(e) {}
  loadOzet();
  $("settings").style.display = "none"; say("Ayarlar kaydedildi.", true);
};

function add(text, cls) {
  const d = document.createElement("div"); d.className = "m " + cls; d.textContent = text;
  $("log").appendChild(d); $("log").scrollTop = 1e9; return d;
}
function setState(x) { $("orb").className = x; }
function say(text, silent) { add(text, "s"); }

// ---- Konuşma (ses çıkışı) ----
function speak(text, done) {
  const synth = window.speechSynthesis;
  if (!synth) { done && done(); return; }
  ozetToken++;
  synth.cancel();
  const clean = text.replace(/[*#_`>]/g, "").replace(/\[\d+\]/g, "");
  const u = new SpeechSynthesisUtterance(clean);
  u.lang = "tr-TR"; u.rate = 1.0;
  const v = synth.getVoices().find(v => v.lang && v.lang.toLowerCase().startsWith("tr"));
  if (v) u.voice = v;
  u.onstart = () => setState('talk');
  u.onend = () => { setState('idle'); done && done(); };
  u.onerror = () => { setState('idle'); done && done(); };
  synth.speak(u);
}

// ---- Dinleme (ses girişi) ----
const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
let rec = null, listening = false;
function listen() {
  if (!SR) { $("status").textContent = "Bu tarayıcı sesli dinlemeyi desteklemiyor. Chrome kullan."; return; }
  if (listening) return;
  ozetToken++; window.speechSynthesis && window.speechSynthesis.cancel();
  rec = new SR(); rec.lang = "tr-TR"; rec.interimResults = false; rec.continuous = false;
  rec.onstart = () => { listening = true; setState('listen'); $("mic").classList.add("on"); $("status").textContent = "Dinliyorum..."; };
  rec.onend = () => { listening = false; if ($("orb").className === 'listen') setState('idle'); $("mic").classList.remove("on"); if ($("status").textContent === "Dinliyorum...") $("status").textContent = ""; };
  rec.onerror = e => { $("status").textContent = e.error === "not-allowed" ? "Mikrofon izni ver." : ""; };
  rec.onresult = e => { const t = e.results[0][0].transcript; ask(t); };
  try { rec.start(); } catch(e) {}
}
function stopListen() { try { rec && rec.stop(); } catch(e) {} }
$("mic").onclick = () => { listening ? stopListen() : listen(); };

// ---- Beyin (Gemini + Google Arama) ----
// ---- Hafıza (bu cihazda kalıcı) ----
let MSGS = [], NOTES = [];
try { MSGS = JSON.parse(localStorage.getItem("br_msgs") || "[]"); NOTES = JSON.parse(localStorage.getItem("br_notes") || "[]"); } catch(e) {}
function saveMem() {
  try { localStorage.setItem("br_msgs", JSON.stringify(MSGS.slice(-2000))); localStorage.setItem("br_notes", JSON.stringify(NOTES)); } catch(e) {}
}
function remember(role, text) {
  MSGS.push({ r: role, t: text.slice(0, 1500), d: new Date().toLocaleDateString("tr-TR") });
  saveMem();
}
function hafizaMetni() {
  let s = "";
  if (NOTES.length) s += "\n\nKullanıcının kalıcı notları (asla unutma):\n- " + NOTES.join("\n- ");
  const us = MSGS.filter(m => m.r === "user").map(m => m.d + ": " + m.t);
  let past = "", i = us.length;
  while (i > 0 && past.length < 12000) { i--; past = us[i] + "\n" + past; }
  if (past) s += "\n\nKullanıcının önceki konuşmalarda söyledikleri (eskiden yeniye, hepsini hatırla):\n" + past;
  return s;
}
function baslangicGecmisi() {
  const h = [];
  MSGS.slice(-20).forEach(m => {
    const last = h[h.length - 1];
    if (last && last.role === m.r) last.parts[0].text += "\n" + m.t;
    else h.push({ role: m.r, parts: [{ text: m.t }] });
  });
  while (h.length && h[0].role !== "user") h.shift();
  return h;
}
const history = baslangicGecmisi();
const SYSTEM = "Sen Börü adında, Türkçe konuşan kişisel bir yapay zeka asistanısın. Kullanıcının söylediği hiçbir şeyi unutma, aşağıdaki notlara ve önceki konuşmalara dayan. Cevapların sesli okunacak: kısa, akıcı, doğal cümleler kur; madde işareti, yıldız ve başlık kullanma. Kullanıcı bir konu verirse Google aramasıyla güncel bilgiyi araştır ve en önemli noktaları özetle. Gerekirse kaynakların adını söyle. Uzun özet istenirse biraz daha detaylı anlat.";

async function gemini(useSearch) {
  const body = {
    systemInstruction: { parts: [{ text: SYSTEM + hafizaMetni() + (OZET ? "\n\nKullanıcının bugünkü haber özeti (sorarsa buna dayan):\n" + ozetMetni().slice(0, 15000) : "") }] },
    contents: history.slice(-20)
  };
  if (useSearch) body.tools = [{ google_search: {} }];
  const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${MODEL}:generateContent?key=${encodeURIComponent(KEY)}`, {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body)
  });
  const j = await r.json();
  if (!r.ok) { const e = new Error((j.error && j.error.message) || r.status); e.code = r.status; throw e; }
  return j;
}

async function ask(text) {
  text = (text || "").trim(); if (!text) return;
  const tl = text.toLocaleLowerCase("tr");
  const mm = tl.match(/^(hatırla|unutma|aklında tut|not al)\s*[:,-]?\s*(.+)/);
  const sayDone = o => { add(o, "a"); remember("model", o); speak(o, () => { if ($("auto").checked) listen(); }); };
  if (mm) { const note = text.slice(text.length - mm[2].length); NOTES.push(note); saveMem(); add(text, "u"); remember("user", text); sayDone("Tamam, aklımda: " + note); return; }
  if (/^(hafızayı|notlarımı) (göster|oku|say)|^notlarım/.test(tl)) { add(text, "u"); sayDone(NOTES.length ? "Notların: " + NOTES.map((n, i) => (i + 1) + ". " + n).join(". ") : "Henüz kayıtlı notun yok."); return; }
  if (/^hafızayı (temizle|sil)/.test(tl)) { add(text, "u"); if (confirm("Börü'nün tüm hafızası silinsin mi?")) { MSGS = []; NOTES = []; history.length = 0; saveMem(); say("Hafıza temizlendi."); } return; }
  if (OZET && /özet.*(oku|dinle|anlat)|(oku|dinle|anlat).*özet|günün özeti|bugünkü özet/.test(text.toLocaleLowerCase("tr"))) { add(text, "u"); readOzet(); return; }
  if (!KEY) { $("settings").style.display = "block"; say("Önce ayarlardan API anahtarını gir."); return; }
  add(text, "u"); remember("user", text);
  const lastH = history[history.length - 1];
  if (lastH && lastH.role === "user") lastH.parts[0].text += "\n" + text;
  else history.push({ role: "user", parts: [{ text }] });
  const wait = add("Araştırıyorum...", "a"); setState('think'); $("status").textContent = "Düşünüyor...";
  try {
    let j;
    try { j = await gemini(true); }
    catch (e) {
      if ([400, 403, 429].includes(e.code)) { j = await gemini(false); say("İnternet araması şu an kullanılamadı, aramasız cevapladım."); }
      else throw e;
    }
    const out = (j.candidates?.[0]?.content?.parts || []).map(p => p.text || "").join("").trim() || "Cevap alamadım.";
    history.push({ role: "model", parts: [{ text: out }] }); remember("model", out);
    wait.textContent = out; $("log").scrollTop = 1e9; $("status").textContent = "";
    speak(out, () => { if ($("auto").checked) listen(); });
  } catch (e) {
    setState('idle'); wait.textContent = "Hata: " + e.message; $("status").textContent = "";
  }
}
// ---- Günlük özet ----
function ozetMetni() {
  if (!OZET || !OZET.bolumler) return "";
  return OZET.bolumler.map(b => b.baslik + ". " + b.ozet).join("\n\n");
}
function parcala(t) {
  const out = [];
  t.split(/\n+/).forEach(line => {
    let cur = "";
    line.split(/(?<=[.!?])\s+/).forEach(s => {
      if (cur && (cur + " " + s).length > 220) { out.push(cur); cur = s; }
      else cur = cur ? cur + " " + s : s;
    });
    if (cur.trim()) out.push(cur);
  });
  return out;
}
function readOzet() {
  const synth = window.speechSynthesis;
  if (!synth || !OZET) return;
  stopListen();
  const my = ++ozetToken;
  synth.cancel();
  const parts = parcala("İşte günün özeti. " + ozetMetni());
  const v = synth.getVoices().find(v => v.lang && v.lang.toLowerCase().startsWith("tr"));
  let i = 0;
  const next = () => {
    if (my !== ozetToken) return;
    if (i >= parts.length) { setState("idle"); return; }
    const u = new SpeechSynthesisUtterance(parts[i++].replace(/[*#_`>]/g, ""));
    u.lang = "tr-TR"; if (v) u.voice = v;
    u.onstart = () => { if (my === ozetToken) setState("talk"); };
    u.onend = next; u.onerror = next;
    synth.speak(u);
  };
  next();
}
function stopOzet() { ozetToken++; window.speechSynthesis && window.speechSynthesis.cancel(); setState("idle"); }
async function loadOzet() {
  const url = $("ozurl").value.trim(); if (!url) return;
  try {
    const r = await fetch(url + (url.includes("?") ? "&" : "?") + "t=" + Date.now());
    if (!r.ok) throw new Error(r.status);
    OZET = await r.json();
    $("oztxt").textContent = "📰 Günün özeti hazır (" + (OZET.tarih || "") + ")";
    $("ozplay").style.display = "";
  } catch (e) {
    OZET = null;
    $("oztxt").textContent = "Günlük özet okunamadı (" + e.message + ")";
    $("ozplay").style.display = "none";
  }
  $("ozet").style.display = "flex";
}
$("ozplay").onclick = readOzet;
$("ozstop").onclick = stopOzet;

$("send").onclick = () => { const v = $("txt").value; $("txt").value = ""; ask(v); };
$("txt").addEventListener("keydown", e => { if (e.key === "Enter") $("send").click(); });
if (window.speechSynthesis) window.speechSynthesis.getVoices();
if (MSGS.length) { add("— önceki konuşmalarımız —", "s"); MSGS.slice(-10).forEach(m => add(m.t, m.r === "user" ? "u" : "a")); }
if ("serviceWorker" in navigator) navigator.serviceWorker.register("sw.js");
loadOzet();
let KISILIK = "";
fetch("kisilik.txt?t=" + Date.now()).then(r => r.ok ? r.text() : "").then(t => { KISILIK = t.trim(); }).catch(() => {});
const _hm = hafizaMetni;
hafizaMetni = () => (KISILIK ? "\n\n" + KISILIK : "") + _hm();
// ---- Yedek (özel GitHub reposuna) ----
const YEDEK_YOL = "hafiza/boru-hafizasi.json";
let yedekZaman = null, yedekte = false;
function yedekAlan(id, etiket, ph, gizli) {
  const l = document.createElement("label"); l.textContent = etiket;
  const i = document.createElement("input"); i.id = id; i.type = "text"; i.placeholder = ph;
  i.autocomplete = "off"; i.spellcheck = false; i.autocapitalize = "off";
  if (gizli) i.style.webkitTextSecurity = "disc";
  try { i.value = localStorage.getItem("br_" + id) || ""; } catch (e) {}
  $("save").before(l, i);
}
yedekAlan("ghtoken", "GitHub yedek anahtarı (github_pat_...)", "github_pat_...", true);
yedekAlan("ghrepo", "Yedek repo (kullanıcı/repo)", "onursakoglu-hue/boru-hafiza", false);
function ghAyar() {
  let t = "", r = "";
  try { t = localStorage.getItem("br_ghtoken") || ""; r = localStorage.getItem("br_ghrepo") || ""; } catch (e) {}
  return t && r ? { t, r } : null;
}
function ghIstek(yontem, govde, ham) {
  const a = ghAyar();
  return fetch(`https://api.github.com/repos/${a.r}/contents/${YEDEK_YOL}` + (yontem === "GET" ? "?t=" + Date.now() : ""), {
    method: yontem,
    headers: { "Authorization": "Bearer " + a.t, "Accept": ham ? "application/vnd.github.raw+json" : "application/vnd.github+json" },
    body: govde ? JSON.stringify(govde) : undefined
  });
}
async function yedekle(goster) {
  if (!ghAyar() || yedekte) return;
  yedekte = true;
  try {
    const g = await ghIstek("GET");
    let sha;
    if (g.ok) sha = (await g.json()).sha;
    else if (g.status !== 404) throw new Error("GitHub " + g.status);
    const veri = JSON.stringify({ guncelleme: new Date().toISOString(), notlar: NOTES, mesajlar: MSGS });
    const p = await ghIstek("PUT", { message: "Börü hafıza yedeği", content: btoa(unescape(encodeURIComponent(veri))), sha });
    if (!p.ok) throw new Error("GitHub " + p.status);
    if (goster) say("Hafıza yedeklendi.");
  } catch (e) { if (goster) say("Yedekleme hatası: " + e.message); }
  yedekte = false;
}
$("save").addEventListener("click", () => {
  try { localStorage.setItem("br_ghtoken", $("ghtoken").value.trim()); localStorage.setItem("br_ghrepo", $("ghrepo").value.trim()); } catch (e) {}
  yedekle(true);
});
const _sm = saveMem;
saveMem = () => { _sm(); clearTimeout(yedekZaman); yedekZaman = setTimeout(() => { yedekZaman = null; yedekle(false); }, 60000); };
document.addEventListener("visibilitychange", () => { if (document.hidden && yedekZaman) { clearTimeout(yedekZaman); yedekZaman = null; yedekle(false); } });
async function geriYukle() {
  if (!ghAyar() || MSGS.length || NOTES.length) return;
  try {
    const r = await ghIstek("GET", null, true);
    if (!r.ok) return;
    const d = await r.json();
    MSGS = d.mesajlar || []; NOTES = d.notlar || [];
    _sm();
    history.length = 0; baslangicGecmisi().forEach(x => history.push(x));
    say("Hafızan yedekten geri yüklendi.");
  } catch (e) {}
}
geriYukle();
// ---- Gece öğrenme notları ----
let OGRENILEN = "";
async function ogrenilenYukle() {
  const a = ghAyar(); if (!a) return;
  try {
    const r = await fetch(`https://api.github.com/repos/${a.r}/contents/hafiza/ogrenilenler.md?t=` + Date.now(), { headers: { "Authorization": "Bearer " + a.t, "Accept": "application/vnd.github.raw+json" } });
    if (r.ok) OGRENILEN = (await r.text()).slice(0, 6000);
  } catch (e) {}
}
ogrenilenYukle();
const _hm2 = hafizaMetni;
hafizaMetni = () => (OGRENILEN ? "\n\nBörü'nün gece öğrenme notları (kullanıcıyı tanıma ve gelişim planı):\n" + OGRENILEN : "") + _hm2();
/*
// ---- Muhalefet ve farklı sesler ----
const SES_AYAR = { sokrates: [0.85, 0.92], tesla: [1.15, 1.08], gazali: [0.75, 0.88], fatih: [0.65, 0.95], muhalif: [1.35, 1.05], platon: [0.95, 0.9], "iskender": [0.8, 1.1], "atatürk": [0.7, 0.95] };
const MUHALIF_SATIRI = "Muhalif | gemini-3.1-flash-lite | Konseyin şüpheci muhalefetidir: kullanıcının fikrine ve diğer üyelerin görüşlerine itiraz eder, riskleri, zayıf noktaları ve karşı kanıtları gösterir. İtirazını dürüstçe ve gerçek bilgiyle yapar, sırf karşı çıkmak için bilgi uydurmaz.";
const muhalifMi = u => /muhalif/i.test(u.ad);
const _uyeler = uyeler;
uyeler = function () {
  const l = _uyeler();
  if (!l.some(muhalifMi)) { const p = MUHALIF_SATIRI.split("|").map(x => x.trim()); l.push({ ad: p[0], model: p[1], kisilik: p.slice(2).join("|") }); }
  return l;
};
const _us = uyeSistemi;
uyeSistemi = function (u) {
  if (!muhalifMi(u)) return _us(u);
  return "Sen konseyin muhalif üyesisin. " + u.kisilik + " Kullanıcıyla düzgün ve akıcı Türkçeyle konuş, en fazla 80 kelime yaz, madde işareti kullanma. Gerçek dışı bilgi uydurma, itirazın makul ve dürüst olsun." +
    (NOTES.length ? "\nKullanıcının kalıcı notları:\n- " + NOTES.join("\n- ") : "");
};
(function () {
  const kutu = document.createElement("label");
  kutu.innerHTML = '<input type="checkbox" id="uyeses"> 🎭 Karakterler konuşsun';
  document.querySelector(".row").appendChild(kutu);
  $("uyeses").checked = ld("br_uyeses") !== "0";
  $("uyeses").onchange = () => { try { localStorage.setItem("br_uyeses", $("uyeses").checked ? "1" : "0"); } catch (e) {} };
})();
function sesAyari(ad, i) {
  return SES_AYAR[ad.toLocaleLowerCase("tr")] || [0.7 + (i * 0.23) % 0.8, 0.95 + (i % 3) * 0.05];
}
function uyeSesi(i) {
  const tr = (window.speechSynthesis ? speechSynthesis.getVoices() : []).filter(v => /^tr/i.test(v.lang));
  if (!tr.length) return null;
  if (i < 0 || tr.length === 1) return tr[0];
  return tr[1 + (i % (tr.length - 1))];
}
function sirayla(liste, bitti) {
  const synth = window.speechSynthesis;
  if (!synth) { bitti && bitti(); return; }
  const my = ++ozetToken;
  synth.cancel();
  const parcalar = [];
  liste.forEach(p => parcala((p.on || "") + p.metin.replace(/[*#_`>]/g, "")).forEach(c => parcalar.push({ c, ses: p.ses, perde: p.perde, hiz: p.hiz })));
  let i = 0;
  const siradaki = () => {
    if (my !== ozetToken) return;
    if (i >= parcalar.length) { setState("idle"); bitti && bitti(); return; }
    const p = parcalar[i++];
    const u = new SpeechSynthesisUtterance(p.c);
    u.lang = "tr-TR"; if (p.ses) u.voice = p.ses; u.pitch = p.perde; u.rate = p.hiz;
    u.onstart = () => { if (my === ozetToken) setState("talk"); };
    u.onend = siradaki; u.onerror = siradaki;
    synth.speak(u);
  };
  siradaki();
}
tekUye = async function (u, soru) {
  if (!soru) return;
  const mesajlar = uyeMesajlari(soru);
  add(u.ad + ", " + soru, "u"); remember("user", u.ad + ", " + soru); gecmiseEkle("user", u.ad + ", " + soru);
  const bekle = add(u.ad + " düşünüyor...", "a"); setState("think");
  try {
    const c = await modelCagir(u.model, uyeSistemi(u), mesajlar, 800);
    bekle.textContent = u.ad + ": " + c; remember("model", u.ad + ": " + c); gecmiseEkle("model", u.ad + ": " + c);
    const i = uyeler().findIndex(x => x.ad === u.ad), a = sesAyari(u.ad, i);
    sirayla([{ metin: c, ses: uyeSesi(i), perde: a[0], hiz: a[1] }], () => { if ($("auto").checked) listen(); });
  } catch (e) { setState("idle"); bekle.textContent = u.ad + " cevap veremedi (" + e.message + ")"; }
};
konsey = async function (soru, u) {
  if (!u.length) { say("Konsey üyesi tanımlı değil, ayarlardan ekle."); return; }
  const mesajlar = uyeMesajlari(soru);
  add(soru, "u"); remember("user", soru); gecmiseEkle("user", soru);
  setState("think"); $("status").textContent = "Konsey toplanıyor...";
  const balonlar = u.map(x => add(x.ad + " düşünüyor...", "a"));
  const metinler = new Array(u.length).fill(null);
  const goster = (i, s) => {
    if (s.status === "fulfilled") { balonlar[i].textContent = u[i].ad + ": " + s.value; metinler[i] = s.value; }
    else balonlar[i].textContent = u[i].ad + " cevap veremedi (" + s.reason.message + ")";
  };
  const ilk = u.map((x, i) => i).filter(i => !muhalifMi(u[i]));
  const s1 = await Promise.allSettled(ilk.map(i => modelCagir(u[i].model, uyeSistemi(u[i]), mesajlar, 800)));
  s1.forEach((s, k) => goster(ilk[k], s));
  const diger = ilk.filter(i => metinler[i]).map(i => u[i].ad + ": " + metinler[i]).join("\n\n");
  const muh = u.map((x, i) => i).filter(i => muhalifMi(u[i]));
  if (muh.length) {
    const mM = mesajlar.map(m => ({ role: m.role, text: m.text }));
    mM[mM.length - 1].text += diger ? "\n\nDiğer üyelerin görüşleri:\n" + diger + "\n\nGörevin: Bu görüşlere ve kullanıcının fikrine dürüstçe itiraz et." : "\n\nGörevin: Kullanıcının fikrine dürüstçe itiraz et.";
    const s2 = await Promise.allSettled(muh.map(i => modelCagir(u[i].model, uyeSistemi(u[i]), mM, 800)));
    s2.forEach((s, k) => goster(muh[k], s));
  }
  const gorusler = u.map((x, i) => metinler[i] ? x.ad + ": " + metinler[i] : null).filter(Boolean);
  if (!gorusler.length) { setState("idle"); $("status").textContent = ""; return; }
  $("status").textContent = "Börü değerlendiriyor...";
  const sonuc = add("Börü değerlendiriyor...", "a");
  try {
    const istek = "Kullanıcının sorusu: " + soru + "\n\nKonsey üyelerinin görüşleri:\n" + gorusler.join("\n\n") +
      "\n\nGörevin: Bu görüşleri, özellikle muhalif üyenin itirazlarını ciddiye alarak değerlendirip kullanıcı için tek, net ve dürüst bir sonuca bağla. Üyeler ayrışıyorsa bunu açıkça söyle ve hangisinin neden daha güçlü olduğunu belirt. Sesli okunacak, en fazla 120 kelime.";
    const c = await modelCagir(MODEL, SYSTEM + hafizaMetni(), [{ role: "user", text: istek }], 900);
    sonuc.textContent = "Börü: " + c; remember("model", c); gecmiseEkle("model", c);
    $("status").textContent = "";
    const liste = [];
    if ($("uyeses").checked) u.forEach((x, i) => { if (metinler[i]) { const a = sesAyari(x.ad, i); liste.push({ on: x.ad + ". ", metin: metinler[i], ses: uyeSesi(i), perde: a[0], hiz: a[1] }); } });
    liste.push({ on: "Sonuç. ", metin: c, ses: uyeSesi(-1), perde: 1, hiz: 1 });
    sirayla(liste, () => { if ($("auto").checked) listen(); });
  } catch (e) { setState("idle"); $("status").textContent = ""; sonuc.textContent = "Börü değerlendiremedi (" + e.message + ")"; }
};
*/
