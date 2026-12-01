/* 上色遊戲：點一個封閉區域就填色。區域從線稿圖現算（連通的白色），作品只記「區域 → 顏色」，存在 localStorage，不上傳。 */
(() => {
  const cfg = JSON.parse(document.getElementById("c-data").textContent), T = cfg.t;
  const desk = document.getElementById("desk"), cv = desk.querySelector("canvas"), g = cv.getContext("2d", { willReadFrequently: true });
  const $ = (s) => desk.querySelector(s);
  const COLORS = ["#F4A93B","#FFD84D","#E5392E","#FF8FA3","#B05CC8","#2F4FB5","#5AB7E8","#2FA866","#9ED65A",
                  "#F27A2A","#FFE3C2","#B98B62","#7A4A2B","#8A8FA0","#2B2B33","#7FE0C8","#C9B6F2","#FFFFFF"];
  const MIN = 240, WHITE = "#FFFFFF";
  let page = null, W = 0, H = 0, owner, lab, size, boxes, list, bg, line, fills = {}, undo = [], color = COLORS[0], cur = -1, celebrated = false;

  const key = () => "lioncall-color-" + page.id + "-" + page.v;
  const load = () => { try { return JSON.parse(localStorage.getItem(key())) || {}; } catch { return {}; } };
  const save = () => { try { localStorage.setItem(key(), JSON.stringify(fills)); } catch {} };

  function analyse(img) {
    W = cv.width = img.naturalWidth; H = cv.height = img.naturalHeight; cv.parentElement.style.setProperty("--r", W / H);
    g.globalCompositeOperation = "source-over"; g.fillStyle = "#fff"; g.fillRect(0, 0, W, H); g.drawImage(img, 0, 0);
    const d = g.getImageData(0, 0, W, H).data, N = W * H, white = new Uint8Array(N);
    for (let i = 0; i < N; i++) white[i] = d[i * 4] > 128 ? 1 : 0;
    lab = new Uint16Array(N); size = [0]; boxes = [null]; const st = new Int32Array(N); let n = 0;
    for (let s = 0; s < N; s++) if (white[s] && !lab[s]) {
      n++; let top = 0, c = 0, x0 = W, x1 = 0, y0 = H, y1 = 0; st[top++] = s; lab[s] = n;
      while (top) { const p = st[--top], x = p % W, y = (p - x) / W; c++;
        if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
        if (x > 0 && white[p-1] && !lab[p-1]) { lab[p-1] = n; st[top++] = p-1; }
        if (x < W-1 && white[p+1] && !lab[p+1]) { lab[p+1] = n; st[top++] = p+1; }
        if (y > 0 && white[p-W] && !lab[p-W]) { lab[p-W] = n; st[top++] = p-W; }
        if (y < H-1 && white[p+W] && !lab[p+W]) { lab[p+W] = n; st[top++] = p+W; } }
      size.push(c); boxes.push([x0, y0, x1, y1]);
    }
    // 顏色往線條底下多鋪 3 px，線條邊緣才不會露白
    owner = lab.slice();
    for (let k = 0; k < 3; k++) { const prev = owner.slice();
      for (let i = W; i < N - W; i++) if (!prev[i]) owner[i] = prev[i-1] || prev[i+1] || prev[i-W] || prev[i+W]; }
    bg = lab[0];
    // 每個區域裡「離邊最遠」的點，鍵盤游標停在那裡
    list = [];
    for (let r = 1; r <= n; r++) if (size[r] >= MIN) { const b = boxes[r]; let best = -1, bx = 0, by = 0; const cx = (b[0]+b[2])/2, cy = (b[1]+b[3])/2;
      for (let y = b[1]; y <= b[3]; y += 3) { let run = 0; for (let x = b[0]; x <= b[2] + 1; x++) { if (x <= b[2] && lab[y*W+x] === r) run++; else if (run) {
        const mx = x - (run >> 1) - 1, score = Math.min(run, 60) - Math.hypot(mx-cx, y-cy) * .12; if (score > best || best === -1) { best = score; bx = mx; by = y; } run = 0; } } }
      list.push({ r, x: bx, y: by }); }
    line = document.createElement("canvas"); line.width = W; line.height = H; line.getContext("2d").drawImage(img, 0, 0);
  }
  function paint() {
    const im = g.createImageData(W, H), o = im.data, rgb = { };
    for (const r in fills) { const v = parseInt(fills[r].slice(1), 16); rgb[r] = [v >> 16, v >> 8 & 255, v & 255]; }
    const tab = new Uint32Array(size.length).fill(0xFFFFFFFF);
    for (const r in rgb) tab[r] = (255 << 24 | rgb[r][2] << 16 | rgb[r][1] << 8 | rgb[r][0]) >>> 0;
    const o32 = new Uint32Array(o.buffer); for (let i = 0; i < o32.length; i++) o32[i] = owner[i] ? tab[owner[i]] : 0xFFFFFFFF;
    g.globalCompositeOperation = "source-over"; g.putImageData(im, 0, 0);
    g.globalCompositeOperation = "multiply"; g.drawImage(line, 0, 0); g.globalCompositeOperation = "source-over";
    $("[data-a=undo]").disabled = !undo.length; $("[data-a=clear]").disabled = !Object.keys(fills).length;
  }
  function fill(r) {
    if (!r) return; const old = fills[r] || WHITE; if (old === color) return;
    undo.push([[r, old]]); if (undo.length > 200) undo.shift();
    if (color === WHITE) delete fills[r]; else fills[r] = color;
    save(); paint();
    if (!celebrated && list.every((z) => z.r === bg || fills[z.r])) { celebrated = true; $(".d-done").hidden = false; say(T.done); }
  }
  // 點在線上或點在很小的格子旁邊：找手指附近最近的區域
  function pick(x, y) {
    const at = (a, b) => a >= 0 && b >= 0 && a < W && b < H ? lab[b*W+a] : 0, hit = at(x, y);
    if (hit && size[hit] >= MIN && hit !== bg) return hit;
    const R = Math.round(11 * W / cv.getBoundingClientRect().width); let best = 0, bd = 1e9;
    for (let dy = -R; dy <= R; dy += 2) for (let dx = -R; dx <= R; dx += 2) { const q = at(x+dx, y+dy), d = dx*dx + dy*dy;
      if (q && d <= R*R && d < bd && !(hit && q === hit)) { if (hit && (hit !== bg || d > R*R/6)) continue; best = q; bd = d; } }
    return hit || best;
  }
  const say = (s) => { $(".d-live").textContent = s; };
  function dot() { let el = $(".d-dot"); if (cur < 0) { el.hidden = true; return; } const z = list[cur]; el.hidden = false; el.style.left = z.x / W * 100 + "%"; el.style.top = z.y / H * 100 + "%"; el.style.background = color;
    const c = fills[z.r]; say(T.region.replace("{i}", cur + 1).replace("{n}", list.length) + (c ? " " + T.names[COLORS.indexOf(c)] : "")); }

  cv.addEventListener("click", (e) => { const b = cv.getBoundingClientRect(); cur = -1; dot(); fill(pick(Math.floor((e.clientX-b.left)/b.width*W), Math.floor((e.clientY-b.top)/b.height*H))); });
  cv.addEventListener("keydown", (e) => {
    const dir = { ArrowLeft: [-1,0], ArrowRight: [1,0], ArrowUp: [0,-1], ArrowDown: [0,1] }[e.key];
    if (dir) { e.preventDefault(); if (cur < 0) cur = 0; else { const a = list[cur]; let best = -1, bs = 1e9;
      list.forEach((z, i) => { if (i === cur) return; const dx = z.x-a.x, dy = z.y-a.y, f = dx*dir[0]+dy*dir[1], s = Math.abs(dx*dir[1])+Math.abs(dy*dir[0]); if (f > 0 && s <= f * 1.5) { const sc = f + s * 1.6; if (sc < bs) { bs = sc; best = i; } } });
      if (best >= 0) cur = best; } dot(); }
    else if (e.key === "Enter" || e.key === " ") { e.preventDefault(); if (cur < 0) cur = 0; fill(list[cur].r); dot(); }
  });
  desk.addEventListener("keydown", (e) => { if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "z") { e.preventDefault(); act.undo(); } });
  cv.addEventListener("blur", () => { cur = -1; dot(); });

  const balls = $(".d-balls");
  COLORS.forEach((c, i) => { const b = document.createElement("button"); b.type = "button"; b.style.setProperty("--k", c); b.setAttribute("role", "radio"); b.setAttribute("aria-label", T.names[i]); if (c === WHITE) b.className = "er"; b.onclick = () => choose(i); balls.append(b); });
  function choose(i, focus) { color = COLORS[i]; [...balls.children].forEach((b, k) => { b.setAttribute("aria-checked", k === i); b.tabIndex = k === i ? 0 : -1; }); if (focus) balls.children[i].focus(); }
  balls.addEventListener("keydown", (e) => { const i = COLORS.indexOf(color), n = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key]; if (n) { e.preventDefault(); choose((i + n + COLORS.length) % COLORS.length, true); } });
  choose(0);

  function sheet() {   // A4 比例的成品：作品＋下方一行網址
    const s = document.createElement("canvas"); s.width = 1240; s.height = 1754; const c = s.getContext("2d");
    c.fillStyle = "#fff"; c.fillRect(0, 0, 1240, 1754); const w = 1160, h = w * H / W; c.drawImage(cv, 40, 40, w, h);
    c.fillStyle = "#333"; c.font = "600 26px ui-rounded, sans-serif"; c.textAlign = "center"; c.fillText(T.credit, 620, 1690); return s;
  }
  const act = {
    undo() { const u = undo.pop(); if (!u) return; for (const [r, c] of u) if (c === WHITE) delete fills[r]; else fills[r] = c; save(); paint(); },
    clear(b) { if (!b.classList.contains("ask")) { b.classList.add("ask"); b.lastChild.textContent = T.sure; setTimeout(() => { b.classList.remove("ask"); b.lastChild.textContent = T.clear; }, 3000); return; }
      b.classList.remove("ask"); b.lastChild.textContent = T.clear; undo.push(Object.entries(fills)); fills = {}; celebrated = false; save(); paint(); },
    zoom(b) { const on = !$(".d-paper").classList.contains("zoom"); $(".d-paper").classList.toggle("zoom", on); b.setAttribute("aria-pressed", on); if (on) { const s = $(".d-stage"); s.scrollLeft = (s.scrollWidth - s.clientWidth) / 2; s.scrollTop = (s.scrollHeight - s.clientHeight) / 4; } },
    save() { sheet().toBlob(async (bl) => { const f = new File([bl], page.id + ".png", { type: "image/png" });
      if (matchMedia("(pointer: coarse)").matches && navigator.canShare && navigator.canShare({ files: [f] })) { try { await navigator.share({ files: [f] }); } catch {} return; }
      const a = document.createElement("a"); a.href = URL.createObjectURL(bl); a.download = f.name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 4000); }, "image/png"); },
    print() { const im = document.querySelector("#sheet img"); im.onload = () => { document.body.classList.add("p-sheet"); window.print(); }; im.src = sheet().toDataURL("image/png"); },
    prev() { step(-1); }, next() { step(1); }, close() { desk.close(); },
    ref() { $(".d-big").hidden = false; }, unref() { $(".d-big").hidden = true; }, keep() { $(".d-done").hidden = true; },
  };
  addEventListener("afterprint", () => document.body.classList.remove("p-sheet"));
  desk.addEventListener("click", (e) => { const b = e.target.closest("[data-a]"); if (b) act[b.dataset.a](b); });
  const step = (n) => open(cfg.pages[(cfg.pages.indexOf(page) + n + cfg.pages.length) % cfg.pages.length].id);

  async function open(id) {
    const p = cfg.pages.find((q) => q.id === id); if (!p) return;
    const img = new Image(); img.src = p.img; await img.decode();
    page = p; analyse(img); fills = load(); undo = []; cur = -1; celebrated = list.every((z) => z.r === bg || fills[z.r]);
    $(".d-top h2").textContent = p.title; $(".d-ref img").src = p.ref; $(".d-big img").src = p.cheer; $(".d-done img").src = p.cheer; $(".d-done").hidden = true; $(".d-big").hidden = true; $(".d-paper").classList.remove("zoom"); $("[data-a=zoom]").setAttribute("aria-pressed", false);
    cv.setAttribute("aria-label", p.title + T.canvas); dot(); paint();
    if (!desk.open) { desk.showModal(); document.documentElement.classList.add("c-lock"); cv.focus({ preventScroll: true }); }
    if (!window.gtag) history.replaceState(null, "", "#" + id);   // 開了統計就不改網址，免得記下孩子打開哪一張
  }
  desk.addEventListener("close", () => { document.documentElement.classList.remove("c-lock"); if (!window.gtag) history.replaceState(null, "", location.pathname); });
  document.addEventListener("click", (e) => { const b = e.target.closest("[data-color]"); if (b) open(b.dataset.color); });
  document.querySelectorAll(".c-filter button").forEach((b) => b.onclick = () => { document.querySelectorAll(".c-filter button").forEach((x) => x.setAttribute("aria-pressed", x === b));
    document.querySelectorAll(".c-card").forEach((c) => c.hidden = b.dataset.f !== "all" && c.dataset.level !== b.dataset.f);
    document.querySelectorAll(".c-theme").forEach((s) => s.hidden = !s.querySelector(".c-card:not([hidden])")); });
  if (location.hash.length > 1) open(location.hash.slice(1));
  // 家長同意才載入 Google Analytics；只記頁面，不記著色內容
  const box = document.querySelector(".c-consent"), KEY = "lioncall-parent-count";
  const get = () => { try { return localStorage.getItem(KEY); } catch { return null; } }, put = (v) => { try { localStorage.setItem(KEY, v); } catch {} };
  const ga = () => { const s = document.createElement("script"); s.async = true; s.src = "https://www.googletagmanager.com/gtag/js?id=" + cfg.ga; document.head.append(s);
    window.dataLayer = window.dataLayer || []; window.gtag = function () { dataLayer.push(arguments); }; gtag("js", new Date());
    gtag("config", cfg.ga, { allow_google_signals: false, allow_ad_personalization_signals: false, page_location: location.origin + location.pathname });
    document.addEventListener("click", (e) => { const a = e.target.closest && e.target.closest("a[href*='apps.apple.com/']"); if (a) gtag("event", "download_click", { link_url: a.href, link_text: "coloring" }); }, true); };
  const show = () => { const on = get() === "yes"; box.querySelector(".off").hidden = on; box.querySelector(".on").hidden = !on; };
  box.addEventListener("click", (e) => { const b = e.target.closest("button"); if (!b) return;
    if (b.dataset.g === "yes") { put("yes"); if (!window.gtag) ga(); show(); }
    else { put("no"); window["ga-disable-" + cfg.ga] = true; document.cookie.split(";").map((c) => c.split("=")[0].trim()).filter((c) => c.startsWith("_ga")).forEach((c) => { for (const d of ["", ";domain=" + location.hostname, ";domain=.github.io"]) document.cookie = c + "=;max-age=0;path=/" + d; }); location.reload(); } });
  show(); if (get() === "yes") ga();
})();
