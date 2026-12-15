// Börü konseyi: karakterler, muhalif, farklı modeller ve sesler
(function () {
  const SES_AYAR = { sokrates: [0.85, 0.92], tesla: [1.15, 1.08], gazali: [0.75, 0.88], fatih: [0.65, 0.95], muhalif: [1.35, 1.05], platon: [0.95, 0.9], "iskender": [0.8, 1.1], "atatürk": [0.7, 0.95] };
  const VARSAYILAN_UYELER = [
    "Sokrates | gemini-3.1-flash-lite | Soru sorarak düşündürür, varsayımları sorgular, mantık hatalarını gösterir.",
    "Tesla | gemini-3.1-flash-lite | Bilim ve mühendislik gözüyle bakar, deneye, merağa ve hayal gücüne önem verir.",
    "Gazali | gemini-3.1-flash-lite | Niyeti, ahlakı ve kendini sorgulamayı öne çıkarır, şüpheden kesine gider; dinî hüküm vermez.",
    "Fatih | gemini-3.1-flash-lite | Strateji, hazırlık ve büyük hedef odaklı bir liderdir; riskleri ve planı değerlendirir."
  ].join("\n");
  const MUHALIF_SATIRI = "Muhalif | gemini-3.1-flash-lite | Konseyin şüpheci muhalefetidir: kullanıcının fikrine ve diğer üyelerin görüşlerine itiraz eder, riskleri, zayıf noktaları ve karşı kanıtları gösterir. İtirazını dürüstçe ve gerçek bilgiyle yapar, sırf karşı çıkmak için bilgi uydurmaz.";
  const ld = k => { try { return localStorage.getItem(k) || ""; } catch (e) { return ""; } };
  const muhalifMi = u => /muhalif/i.test(u.ad);

  // ---- Ayarlar ekranına yeni kutular ----
  const alan = (etiket, el) => { const l = document.createElement("label"); l.textContent = etiket; $("save").before(l, el); };
  const k = document.createElement("input");
  k.id = "claudekey"; k.type = "text"; k.placeholder = "sk-ant-..."; k.autocomplete = "off"; k.spellcheck = false;
  k.style.webkitTextSecurity = "disc"; k.value = ld("br_claude");
  alan("Claude (Anthropic) anahtarı (isteğe bağlı)", k);
  const t = document.createElement("textarea");
  t.id = "konseyuyeler"; t.rows = 7; t.spellcheck = false; t.value = ld("br_uyeler") || VARSAYILAN_UYELER;
  t.style.cssText = "width:100%;padding:10px;border-radius:8px;border:1px solid #2a3b5c;background:#0b1220;color:#e6f1ff;font:inherit;font-size:13px";
  alan("Konsey üyeleri (her satır: Ad | model | karakter)", t);
  $("save").addEventListener("click", () => { try { localStorage.setItem("br_claude", k.value.trim()); localStorage.setItem("br_uyeler", t.value.trim()); } catch (e) {} });
  const kutu1 = document.createElement("label");
  kutu1.innerHTML = '<input type="checkbox" id="konseymod"> 🏛️ Konsey modu';
  const kutu2 = document.createElement("label");
  kutu2.innerHTML = '<input type="checkbox" id="uyeses"> 🎭 Karakterler konuşsun';
  const satir = document.querySelector(".row");
  satir.style.flexWrap = "wrap"; satir.style.justifyContent = "center";
  satir.appendChild(kutu1); satir.appendChild(kutu2);
  $("konseymod").checked = ld("br_konseymod") === "1";
  $("konseymod").onchange = () => { try { localStorage.setItem("br_konseymod", $("konseymod").checked ? "1" : "0"); } catch (e) {} };
  $("uyeses").checked = ld("br_uyeses") !== "0";
  $("uyeses").onchange = () => { try { localStorage.setItem("br_uyeses", $("uyeses").checked ? "1" : "0"); } catch (e) {} };

  // ---- Üyeler ----
  function uyeler() {
    const l = (ld("br_uyeler") || VARSAYILAN_UYELER).split("\n").map(s => s.split("|").map(x => x.trim()))
      .filter(p => p.length >= 3 && p[0]).map(p => ({ ad: p[0], model: p[1], kisilik: p.slice(2).join("|") }));
    if (!l.some(muhalifMi)) { const p = MUHALIF_SATIRI.split("|").map(x => x.trim()); l.push({ ad: p[0], model: p[1], kisilik: p.slice(2).join("|") }); }
    return l;
  }
  function uyeSistemi(u) {
    const notlar = NOTES.length ? "\nKullanıcının kalıcı notları:\n- " + NOTES.join("\n- ") : "";
    if (muhalifMi(u)) return "Sen konseyin muhalif üyesisin. " + u.kisilik + " Kullanıcıyla düzgün ve akıcı Türkçeyle konuş, en fazla 80 kelime yaz, madde işareti kullanma. Gerçek dışı bilgi uydurma, itirazın makul ve dürüst olsun." + notlar;
    return "Sen " + u.ad + " karakterinden ilham alan bir bilgesin; onun adına konuşmaz, yöntemini ve bakışını taşırsın. " + u.kisilik +
      " Kullanıcıyla düzgün ve akıcı Türkçeyle konuş, en fazla 80 kelime yaz, madde işareti kullanma. Emin olmadığın bilgiyi ya da sözü o kişiye atfetme." + notlar;
  }

  // ---- Modeller (Gemini ve Claude) ----
  async function geminiCagir(model, sistem, mesajlar, maxTok) {
    const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(KEY)}`, {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ systemInstruction: { parts: [{ text: sistem }] }, contents: mesajlar.map(m => ({ role: m.role === "assistant" ? "model" : "user", parts: [{ text: m.text }] })), generationConfig: { maxOutputTokens: maxTok } })
    });
    const j = await r.json();
    if (!r.ok) throw new Error((j.error && j.error.message) || r.status);
    return (j.candidates?.[0]?.content?.parts || []).map(p => p.text || "").join("").trim() || "(boş cevap)";
  }
  async function claudeCagir(model, sistem, mesajlar, maxTok) {
    const key = ld("br_claude");
    if (!key) throw new Error("Claude anahtarı girilmemiş");
    const r = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: { "content-type": "application/json", "x-api-key": key, "anthropic-version": "2023-06-01", "anthropic-dangerous-direct-browser-access": "true" },
      body: JSON.stringify({ model, max_tokens: maxTok, system: sistem, messages: mesajlar.map(m => ({ role: m.role === "assistant" ? "assistant" : "user", content: m.text })) })
    });
    const j = await r.json();
    if (!r.ok) throw new Error((j.error && j.error.message) || r.status);
    return (j.content || []).map(p => p.text || "").join("").trim() || "(boş cevap)";
  }
  function modelCagir(model, sistem, mesajlar, maxTok) {
    return /^claude/i.test(model) ? claudeCagir(model, sistem, mesajlar, maxTok) : geminiCagir(model, sistem, mesajlar, maxTok);
  }
  const _gem = gemini;
  gemini = async function (useSearch) {
    if (!/^claude/i.test(MODEL)) return _gem(useSearch);
    const m = history.slice(-20).map(h => ({ role: h.role === "model" ? "assistant" : "user", text: h.parts[0].text }));
    while (m.length && m[0].role !== "user") m.shift();
    const metin = await claudeCagir(MODEL, SYSTEM + hafizaMetni(), m, 1000);
    return { candidates: [{ content: { parts: [{ text: metin }] } }] };
  };

  // ---- Geçmiş ----
  function gecmiseEkle(rol, metin) {
    const son = history[history.length - 1];
    if (son && son.role === rol) son.parts[0].text += "\n" + metin;
    else history.push({ role: rol, parts: [{ text: metin }] });
  }
  function uyeMesajlari(soru) {
    const m = history.slice(-6).map(h => ({ role: h.role === "model" ? "assistant" : "user", text: h.parts[0].text }));
    while (m.length && m[0].role !== "user") m.shift();
    const son = m[m.length - 1];
    if (son && son.role === "user") son.text += "\n" + soru; else m.push({ role: "user", text: soru });
    return m;
  }

  // ---- Sesler ----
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

  // ---- Tek karakter ----
  async function tekUye(u, soru) {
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
  }

  // ---- Konsey ----
  async function konsey(soru, u) {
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
    s1.forEach((s, n) => goster(ilk[n], s));
    const diger = ilk.filter(i => metinler[i]).map(i => u[i].ad + ": " + metinler[i]).join("\n\n");
    const muh = u.map((x, i) => i).filter(i => muhalifMi(u[i]));
    if (muh.length) {
      const mM = mesajlar.map(m => ({ role: m.role, text: m.text }));
      mM[mM.length - 1].text += diger ? "\n\nDiğer üyelerin görüşleri:\n" + diger + "\n\nGörevin: Bu görüşlere ve kullanıcının fikrine dürüstçe itiraz et." : "\n\nGörevin: Kullanıcının fikrine dürüstçe itiraz et.";
      const s2 = await Promise.allSettled(muh.map(i => modelCagir(u[i].model, uyeSistemi(u[i]), mM, 800)));
      s2.forEach((s, n) => goster(muh[n], s));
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
  }

  // ---- Mesajları yönlendir ----
  const _ask2 = ask;
  ask = async function (text) {
    text = (text || "").trim(); if (!text) return;
    const ml = text.toLocaleLowerCase("tr");
    if (/^(hatırla|unutma|aklında tut|not al|hafızayı|notlarımı|notlarım)|özet.*(oku|dinle|anlat)|(oku|dinle|anlat).*özet|günün özeti|bugünkü özet/.test(ml)) return _ask2(text);
    if (!KEY) return _ask2(text);
    const u = uyeler();
    const hedef = u.find(x => { const a = x.ad.toLocaleLowerCase("tr"); return ml.startsWith(a + ",") || ml.startsWith(a + ":"); });
    if (hedef) return tekUye(hedef, text.slice(hedef.ad.length + 1).trim());
    const zorla = /^konsey\b[:,]?\s*/.exec(ml);
    if (zorla) return konsey(text.slice(zorla[0].length).trim() || text, u);
    if ($("konseymod").checked) return konsey(text, u);
    return _ask2(text);
  };
})();
