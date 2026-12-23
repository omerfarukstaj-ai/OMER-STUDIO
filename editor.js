// OMER STUDIO - Ayrı Fotoğraf/Video sayfaları, zaman çizelgesi ve medya saklama
let mode = "photo", clips = [], current = null, time = 0, timer = null, recorder = null, audioCtx;
const setup = { res: 720, ratio: "16:9", musicVol: 80, fps: 30, mbps: 8 };
const cv = document.createElement("canvas"), g = cv.getContext("2d");
const timeline = document.querySelector(".timeline-content");

// ---------- Saklama (IndexedDB) ----------
const dbReady = new Promise((ok, fail) => {
    const r = indexedDB.open("pixora", 2);
    r.onupgradeneeded = () => ["media", "projects"].forEach(n => {
        if (!r.result.objectStoreNames.contains(n)) r.result.createObjectStore(n, { keyPath: "id" });
    });
    r.onsuccess = () => ok(r.result);
    r.onerror = () => fail(r.error);
});
const store = async () => (await dbReady).transaction("media", "readwrite").objectStore("media");
const addOnly = addFiles;
addFiles = list => {
    const n = mediaFiles.length;
    addOnly(list);
    mediaFiles.slice(n).forEach(async m => (await store()).put({ id: m.id, file: m.file }));
};

// ---------- Medya paneli ----------
const listMedia = renderMedia;
renderMedia = () => {
    listMedia();
    mediaList.querySelectorAll(".media-item").forEach((item, i) => {
        const m = mediaFiles[i];
        item.hidden = mode === "photo" && !m.type.startsWith("image/");
        item.draggable = true;
        item.ondragstart = e => e.dataTransfer.setData("media", m.id);
        const del = document.createElement("button");
        del.textContent = "×";
        del.className = "del";
        del.title = "Sil";
        del.onclick = async e => {
            e.stopPropagation();
            removeMedia(m);
            (await store()).delete(m.id);
            renderMedia();
            show();
        };
        item.appendChild(del);
    });
};
const pick = selectMedia;
selectMedia = id => {
    const m = mediaFiles.find(x => x.id === id);
    if (mode === "video") addClip(m);
    else if (m.type.startsWith("image/")) pick(id);
};

// ---------- Klipler ve katmanlar ----------
const TRACKS = ["V3", "V2", "V1", "A1", "A2"];
let pps = 40, snap = true;
const kindOf = m => m.type.split("/")[0];
const isAudio = c => c.kind === "audio";
const length = c => c.kind === "image" ? c.dur : (c.end - c.start) / c.speed;
const total = () => Math.max(0, ...clips.map(c => c.pos + length(c)));
const event = (el, name) => new Promise(ok => { el[name] = ok; el.onerror = ok; });
function removeMedia(m) {
    pause();
    mediaFiles = mediaFiles.filter(x => x !== m);
    clips = clips.filter(c => c.media !== m);
    if (!clips.includes(current)) current = null;
    if (selectedMedia === m) selectedMedia = null;
}
function element(media) {
    const kind = media.type.split("/")[0];
    const el = document.createElement(kind === "image" ? "img" : kind);
    el.src = media.url;
    el.playsInline = true;
    el.preload = "auto";
    if (kind !== "image") {
        audioCtx ||= new AudioContext();
        el.gain = audioCtx.createGain();
        audioCtx.createMediaElementSource(el).connect(el.gain).connect(audioCtx.destination);
    }
    return el;
}
async function makeClip(media, settings = {}) {
    const kind = kindOf(media), el = element(media);
    await event(el, kind === "image" ? "onload" : "onloadeddata");
    const max = kind !== "image" && isFinite(el.duration) ? el.duration : 10;
    const c = { media, el, kind, track: kind === "audio" ? "A1" : "V1", pos: 0, dur: 3, start: 0, end: max, max, speed: 1, vol: 100,
        filter: "none", bright: 100, contrast: 100, sat: 100, text: "", textColor: "#ffffff", textSize: 8, textY: 85,
        scale: 100, posX: 0, posY: 0, rot: 0, opacity: 100, fx: "none", trans: "none", tdur: 0.6, fadeIn: 0, fadeOut: 0, keyOn: false, keyColor: "#00ff00", tol: 30, soft: 10, spill: 50, ...settings };
    if (kind === "video") { el.onseeked = () => draw(); c.thumb = frame(el); }
    if (kind === "image") c.thumb = media.url;
    if (kind === "audio") waveform(c);
    return c;
}
function frame(el) {
    const t = document.createElement("canvas");
    t.width = 96; t.height = 54;
    t.getContext("2d").drawImage(el, 0, 0, 96, 54);
    return t.toDataURL();
}
async function waveform(c) {
    try {
        const data = (await audioCtx.decodeAudioData(await c.media.file.arrayBuffer())).getChannelData(0);
        const t = document.createElement("canvas"), x = t.getContext("2d");
        t.width = 600; t.height = 40; x.fillStyle = "#7ee0c3";
        const step = Math.floor(data.length / 600);
        for (let i = 0; i < 600; i++) {
            let peak = 0;
            for (let j = 0; j < step; j += 20) peak = Math.max(peak, Math.abs(data[i * step + j]));
            x.fillRect(i, 20 - peak * 20, 1, peak * 40 + 1);
        }
        c.thumb = t.toDataURL();
        renderTimeline();
    } catch { /* dalga formu çıkarılamadı */ }
}
// Aynı katmanda çakışmayı önler: klibi ilk boş yere kaydırır.
function place(c) {
    for (const o of clips.filter(o => o !== c && o.track === c.track).sort((a, b) => a.pos - b.pos))
        if (c.pos < o.pos + length(o) - 0.001 && c.pos + length(c) > o.pos + 0.001) c.pos = o.pos + length(o);
}
async function addClip(media, track, pos) {
    if (recorder || !media) return;
    pause();
    audioCtx ||= new AudioContext();
    const c = await makeClip(media);
    if (track && track.startsWith("A") === isAudio(c)) c.track = track;
    c.pos = pos ?? Math.max(0, ...clips.filter(o => o.track === c.track).map(o => o.pos + length(o)));
    place(c);
    clips.push(c);
    current = c;
    show();
}
async function copyClip(c, changes) {
    const { media, el, kind, thumb, ...settings } = c;
    const copy = await makeClip(media, { ...settings, ...changes });
    clips.push(copy);
    return copy;
}
async function split() {
    const c = current, local = c ? time - c.pos : 0;
    if (!c || local < 0.1 || local > length(c) - 0.1) return status("Bölmek için oynatma çizgisini seçili klibin içine getir.");
    pause();
    const cutAt = c.start + local * c.speed;
    const right = await copyClip(c, c.kind === "image" ? { pos: time, dur: c.dur - local } : { pos: time, start: cutAt });
    if (c.kind === "image") c.dur = local; else c.end = cutAt;
    current = right;
    show();
}
async function duplicate() {
    if (!current) return;
    pause();
    const copy = await copyClip(current, { pos: current.pos + length(current) });
    place(copy);
    current = copy;
    show();
}
function remove() {
    if (!current) return;
    pause();
    clips = clips.filter(c => c !== current);
    current = null;
    show();
}

// ---------- Keylight (WebGL) ----------
const glCanvas = document.createElement("canvas"), gl = glCanvas.getContext("webgl");
if (gl) {
    const program = gl.createProgram();
    [[gl.VERTEX_SHADER, "attribute vec2 p;varying vec2 v;void main(){v=vec2(p.x+1.,1.-p.y)/2.;gl_Position=vec4(p,0,1);}"],
    [gl.FRAGMENT_SHADER, `precision mediump float;varying vec2 v;uniform sampler2D s;uniform vec3 key;uniform float tol,soft,spill;
    vec3 ycc(vec3 c){float y=dot(c,vec3(.299,.587,.114));return vec3(y,(c.b-y)*.565,(c.r-y)*.713);}
    void main(){vec4 t=texture2D(s,v);vec3 c=t.rgb,a=ycc(c),k=ycc(key);
    float w=length(k.yz)>.1?.15:1.;float d=length(vec3((a.x-k.x)*w,a.yz-k.yz));
    float al=smoothstep(tol,tol+soft+.001,d)*t.a;
    if(length(k.yz)>.1){if(key.g>=key.r&&key.g>=key.b)c.g=mix(c.g,min(c.g,max(c.r,c.b)),spill);
    else if(key.b>=key.r)c.b=mix(c.b,min(c.b,max(c.r,c.g)),spill);else c.r=mix(c.r,min(c.r,max(c.g,c.b)),spill);}
    gl_FragColor=vec4(c*al,al);}`]].forEach(([type, source]) => {
        const shader = gl.createShader(type);
        gl.shaderSource(shader, source);
        gl.compileShader(shader);
        gl.attachShader(program, shader);
    });
    gl.linkProgram(program);
    gl.useProgram(program);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
    [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T].forEach(p => gl.texParameteri(gl.TEXTURE_2D, p, gl.CLAMP_TO_EDGE));
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    var uniform = n => gl.getUniformLocation(program, n);
}
function keyed(c, w, h) {
    glCanvas.width = w; glCanvas.height = h;
    gl.viewport(0, 0, w, h);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, c.el);
    gl.uniform3f(uniform("key"), ...[1, 3, 5].map(i => parseInt(c.keyColor.substr(i, 2), 16) / 255));
    gl.uniform1f(uniform("tol"), c.tol / 200);
    gl.uniform1f(uniform("soft"), c.soft / 200);
    gl.uniform1f(uniform("spill"), c.spill / 100);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    return glCanvas;
}

// ---------- Oynatma ----------
const off = new Set();
const TRANSITIONS = { none: "Yok", dissolve: "Çözülme", black: "Siyahtan", slide: "Yandan kay", up: "Alttan kay", zoom: "Yakınlaş", wipe: "Silme" };
const EFFECTS = { none: "Yok", zoomin: "Yavaş yaklaş", zoomout: "Yavaş uzaklaş", shake: "Sarsıntı", blur: "Bulanık", vignette: "Vinyet", mirror: "Ayna", flip: "Dikey çevir" };
function compose(c, local, fade) {
    const w = c.el.videoWidth || c.el.naturalWidth, h = c.el.videoHeight || c.el.naturalHeight;
    if (!w) return;
    const p = c.trans !== "none" && c.tdur > 0 ? Math.min(1, local / c.tdur) : 1;
    if (p < 1 && c.trans !== "black") {
        const prev = clips.find(o => o !== c && o.track === c.track && Math.abs(o.pos + length(o) - c.pos) < 0.05);
        if (prev) compose({ ...prev, trans: "none" }, length(prev), 1);
    }
    g.save();
    if (c.trans === "slide") g.translate((1 - p) * cv.width, 0);
    if (c.trans === "up") g.translate(0, (1 - p) * cv.height);
    if (c.trans === "wipe") { g.beginPath(); g.rect(0, 0, cv.width * p, cv.height); g.clip(); }
    g.globalAlpha = fade * (["dissolve", "black", "zoom"].includes(c.trans) ? p : 1);
    const progress = local / length(c);
    let z = c.trans === "zoom" ? 0.5 + p / 2 : 1;
    if (c.fx === "zoomin") z *= 1 + 0.25 * progress;
    if (c.fx === "zoomout") z *= 1.25 - 0.25 * progress;
    const jitter = c.fx === "shake" ? cv.width * 0.01 : 0;
    const s = Math.min(cv.width / w, cv.height / h) * c.scale / 100 * z, dw = w * s, dh = h * s;
    g.save();
    g.globalAlpha *= c.opacity / 100;
    g.translate(cv.width * (0.5 + c.posX / 100) + Math.sin(local * 47) * jitter, cv.height * (0.5 + c.posY / 100) + Math.cos(local * 61) * jitter);
    g.rotate(c.rot * Math.PI / 180);
    g.scale(c.fx === "mirror" ? -1 : 1, c.fx === "flip" ? -1 : 1);
    g.filter = `brightness(${c.bright}%) contrast(${c.contrast}%) saturate(${c.sat}%)` + (c.fx === "blur" ? ` blur(${cv.width / 150}px)` : "") + (c.filter === "none" ? "" : " " + c.filter);
    g.drawImage(c.keyOn && gl ? keyed(c, w, h) : c.el, -dw / 2, -dh / 2, dw, dh);
    g.restore();
    if (c.fx === "vignette") {
        const shade = g.createRadialGradient(cv.width / 2, cv.height / 2, cv.height * 0.3, cv.width / 2, cv.height / 2, cv.width * 0.65);
        shade.addColorStop(0, "transparent");
        shade.addColorStop(1, "#000c");
        g.fillStyle = shade;
        g.fillRect(0, 0, cv.width, cv.height);
    }
    if (c.text) {
        g.font = `bold ${cv.width * c.textSize / 100}px sans-serif`;
        g.textAlign = "center";
        g.fillStyle = c.textColor;
        g.fillText(c.text, cv.width / 2, cv.height * c.textY / 100);
    }
    g.restore();
}
function draw() {
    g.filter = "none";
    g.fillStyle = "#000";
    g.fillRect(0, 0, cv.width, cv.height);
    const active = c => time >= c.pos && time < c.pos + length(c) || (c.pos + length(c) === total() && time >= total());
    [...clips].sort((a, b) => TRACKS.indexOf(b.track) - TRACKS.indexOf(a.track)).forEach(c => {
        if (!active(c)) { if (c.kind !== "image") c.el.pause(); return; }
        const local = time - c.pos;
        const fade = Math.max(0, Math.min(1, c.fadeIn ? local / c.fadeIn : 1, c.fadeOut ? (length(c) - local) / c.fadeOut : 1));
        if (c.kind !== "image") {
            const want = c.start + (time - c.pos) * c.speed;
            c.el.playbackRate = c.speed;
            c.el.gain.gain.value = off.has(c.track) ? 0 : c.vol / 100 * fade;
            if (Math.abs(c.el.currentTime - want) > (timer ? 0.3 * c.speed : 0.05)) c.el.currentTime = want;
            if (timer && c.el.paused) c.el.play().catch(() => {});
        }
        if (!isAudio(c) && !off.has(c.track)) compose(c, local, fade);
    });
    $("current-time").textContent = clock(time);
    $("duration").textContent = clock(total());
    const head = document.getElementById("playhead");
    if (head) head.style.left = 36 + time * pps + "px";
}
function pause() {
    clearInterval(timer);
    timer = null;
    clips.forEach(c => c.kind !== "image" && c.el.pause());
    if (recorder?.state === "recording") recorder.stop();
    $("play-btn").textContent = "▶";
}
async function play() {
    if (!clips.length) return;
    audioCtx ||= new AudioContext();
    await audioCtx.resume();
    if (time >= total()) time = 0;
    clips.forEach(c => { if (c.kind !== "image" && c.pos > time) c.el.currentTime = c.start; });
    let last = performance.now();
    timer = setInterval(() => {
        const now = performance.now();
        time = Math.min(total(), time + (now - last) / 1000);
        last = now;
        draw();
        if (time >= total()) pause();
    }, 1000 / setup.fps);
    $("play-btn").textContent = "❚❚";
}

// ---------- Zaman çizgisi ----------
function renderTimeline() {
    const scroll = timeline.querySelector(".tl-scroll")?.scrollLeft || 0;
    const seconds = Math.ceil(total()) + 10, step = pps < 25 ? 5 : 1;
    timeline.innerHTML = `<div class="tl-bar"><button id="tl-split">Böl</button><button id="tl-copy">Çoğalt</button><button id="tl-del">Sil</button>
        <label><input type="checkbox" id="tl-snap" ${snap ? "checked" : ""}> Snap</label>
        <label>Yakınlaştır <input type="range" id="tl-zoom" min="10" max="150" value="${pps}"></label></div>
        <div class="tl-scroll"><div class="tl-body" style="width:${36 + seconds * pps}px"><div class="ruler">${
        Array.from({ length: Math.ceil(seconds / step) }, (_, i) => `<span style="left:${36 + i * step * pps}px">${i * step}s</span>`).join("")}</div>${
        TRACKS.map(t => `<div class="lane" data-track="${t}"><b>${t}</b></div>`).join("")}<div id="playhead"></div></div></div>`;
    clips.forEach(c => {
        const el = document.createElement("div");
        el.className = `clip ${c.kind}` + (c === current ? " selected" : "");
        el.style.left = 36 + c.pos * pps + "px";
        el.style.width = length(c) * pps + "px";
        if (c.thumb) el.style.backgroundImage = `url(${c.thumb})`;
        el.innerHTML = `<i data-edge="l"></i><span>${escapeHTML(c.media.name)}</span><i data-edge="r"></i>`;
        el.onpointerdown = e => drag(e, c, el);
        timeline.querySelector(`[data-track="${c.track}"]`).appendChild(el);
    });
    $("tl-split").onclick = split;
    $("tl-copy").onclick = duplicate;
    $("tl-del").onclick = remove;
    $("tl-snap").onchange = e => snap = e.target.checked;
    $("tl-zoom").onchange = e => { pps = +e.target.value; renderTimeline(); };
    const ruler = timeline.querySelector(".ruler");
    ruler.onpointerdown = e => {
        pause();
        const seek = ev => { time = Math.max(0, Math.min(total(), (ev.clientX - ruler.getBoundingClientRect().left - 36) / pps)); draw(); };
        seek(e);
        follow(seek);
    };
    timeline.querySelectorAll(".lane").forEach(lane => lane.onclick = e => { if (e.target === lane) { current = null; show(); } });
    timeline.querySelector(".tl-scroll").scrollLeft = scroll;
    document.querySelector(".timeline-header span").textContent = clock(total());
    draw();
}
function follow(move, done = () => {}) {
    const up = () => { removeEventListener("pointermove", move); removeEventListener("pointerup", up); done(); };
    addEventListener("pointermove", move);
    addEventListener("pointerup", up);
}
function drag(e, c, el) {
    e.preventDefault();
    pause();
    const edge = e.target.dataset.edge, x = e.clientX, o = { pos: c.pos, start: c.start, end: c.end, dur: c.dur };
    const points = [0, time, ...clips.filter(k => k !== c).flatMap(k => [k.pos, k.pos + length(k)])];
    const near = v => (snap && points.find(p => Math.abs(p - v) * pps < 8)) ?? v;
    current = c;
    follow(ev => {
        const d = (ev.clientX - x) / pps, len = c.kind === "image" ? o.dur : (o.end - o.start) / c.speed;
        if (edge === "r") {
            const right = near(o.pos + len + d), n = Math.max(0.2, right - o.pos);
            if (c.kind === "image") c.dur = n; else c.end = Math.min(c.max, o.start + n * c.speed);
        } else if (edge === "l") {
            let delta = Math.max(-o.pos, Math.min(len - 0.2, near(o.pos + d) - o.pos));
            if (c.kind !== "image") { delta = Math.max(delta, -o.start / c.speed); c.start = o.start + delta * c.speed; }
            else c.dur = o.dur - delta;
            c.pos = o.pos + delta;
        } else {
            let p = near(o.pos + d);
            if (p === o.pos + d) p = near(o.pos + d + len) - len;
            c.pos = Math.max(0, p);
            const lane = document.elementFromPoint(ev.clientX, ev.clientY)?.closest(".lane");
            if (lane && lane.dataset.track.startsWith("A") === isAudio(c)) { c.track = lane.dataset.track; lane.appendChild(el); }
        }
        el.style.left = 36 + c.pos * pps + "px";
        el.style.width = length(c) * pps + "px";
    }, () => { place(c); show(); });
}
document.addEventListener("drop", e => {
    const id = e.dataTransfer.getData("media");
    if (!id) return;
    const lane = e.target.closest(".lane");
    if (mode === "video" && e.target.closest(".timeline-panel, .preview-panel"))
        addClip(mediaFiles.find(x => x.id === id), lane?.dataset.track, lane ? Math.max(0, (e.clientX - lane.getBoundingClientRect().left - 36) / pps) : undefined);
    else if (mode === "photo" && e.target.closest(".preview-panel")) selectMedia(id);
});

// ---------- Klip özellikleri ----------
const num = (id, label, value) => `<label>${label}<input type="number" id="${id}" min="0" step="0.1" value="${+value.toFixed(2)}"></label>`;
const color = (id, label, value) => `<label>${label}<input type="color" id="${id}" value="${value}"></label>`;
const group = (title, body, open) => `<details ${open ? "open" : ""}><summary>${title}</summary>${body}</details>`;
function videoPanel() {
    const c = current, type = ["video/mp4", "video/webm"].find(t => window.MediaRecorder?.isTypeSupported(t));
    let html = "";
    if (!c) html = group("Proje", select("v-res", "Çözünürlük", { 720: "720p", 1080: "1080p", 1440: "1440p", 2160: "4K" }) +
        select("v-ratio", "Oran", { "16:9": "16:9", "9:16": "9:16", "1:1": "1:1" }) +
        select("v-fps", "FPS", { 24: "24", 30: "30", 60: "60" }) + select("v-mbps", "Kalite (bit hızı)", { 4: "Düşük (4 Mbps)", 8: "Orta (8 Mbps)", 16: "Yüksek (16 Mbps)", 40: "4K için (40 Mbps)" }), true) + "<p>Ayarlamak için bir klip seç.</p>";
    else {
        const timing = c.kind === "image" ? num("dur", "Süre (sn)", c.dur)
            : num("start", "Başlangıç (sn)", c.start) + num("end", "Bitiş (sn)", c.end) +
              select("speed", "Hız", { 0.25: "0.25x", 0.5: "0.5x", 1: "1x", 1.5: "1.5x", 2: "2x", 4: "4x" }) + range("vol", "Ses (%)", 0, 200, c.vol);
        const fades = num("fadeIn", "Fade in / geçiş (sn)", c.fadeIn) + num("fadeOut", "Fade out / geçiş (sn)", c.fadeOut);
        html = group({ video: "Video", image: "Fotoğraf", audio: "Ses" }[c.kind] + " klibi", timing + fades, true);
        if (!isAudio(c)) html += group("Dönüştür", range("scale", "Boyut (%)", 10, 300, c.scale) + range("posX", "Yatay konum", -100, 100, c.posX) +
                range("posY", "Dikey konum", -100, 100, c.posY) + range("rot", "Döndürme", -180, 180, c.rot) + range("opacity", "Opaklık", 0, 100, c.opacity) + "<p>Önizlemede sürükleyerek de taşıyabilirsin.</p>") +
            group("Geçiş ve efekt", select("trans", "Giriş geçişi", TRANSITIONS) + num("tdur", "Geçiş süresi (sn)", c.tdur) + select("fx", "Efekt", EFFECTS)) +
            group("Renk ve filtre", range("bright", "Parlaklık", 0, 200, c.bright) + range("contrast", "Kontrast", 0, 200, c.contrast) +
                range("sat", "Doygunluk", 0, 200, c.sat) + select("filter", "Filtre", FILTERS)) +
            group("Metin", `<label>Metin<input type="text" id="text" value="${escapeHTML(c.text)}"></label>` + color("textColor", "Renk", c.textColor) +
                range("textSize", "Boyut", 2, 25, c.textSize) + range("textY", "Yükseklik", 5, 95, c.textY)) +
            group("Keylight (arka plan kaldırma)", gl ? `<label class="row"><input type="checkbox" id="keyOn" ${c.keyOn ? "checked" : ""}>Keylight açık</label>` +
                color("keyColor", "Kaldırılacak renk", c.keyColor) + `<div class="row"><button data-key="#00ff00">Yeşil ekran</button><button data-key="#0000ff">Mavi ekran</button></div>` +
                range("tol", "Tolerans", 0, 100, c.tol) + range("soft", "Kenar yumuşatma", 0, 100, c.soft) + range("spill", "Renk taşmasını azaltma", 0, 100, c.spill) +
                "<p>Arka plan için fotoğraf veya videoyu alt katmana (V1) koy, bu klibi V2’ye taşı.</p>" : "<p>Bu tarayıcıda WebGL yok.</p>", c.keyOn);
    }
    tools(html, type ? `Videoyu dışa aktar (${type.includes("mp4") ? "MP4" : "WebM"})` : "Video dışa aktarma desteklenmiyor", exportTimeline);
    $("t-export").disabled = !type;
    if (!c) { $("v-res").value = setup.res; $("v-ratio").value = setup.ratio; $("v-fps").value = setup.fps; $("v-mbps").value = setup.mbps; }
    else if (!isAudio(c)) ["filter", "trans", "fx"].forEach(id => $(id).value = c[id]);
    if (c && c.kind !== "image") $("speed").value = c.speed;
    panel().oninput = e => {
        const { id, value, checked } = e.target;
        pause();
        if (id === "v-fps" || id === "v-mbps") { setup[id.slice(2)] = +value; return; }
        if (id === "v-res" || id === "v-ratio") {
            setup[id === "v-res" ? "res" : "ratio"] = id === "v-res" ? +value : value;
            size();
            return draw();
        }
        const n = +value;
        if (id === "keyOn") c.keyOn = checked;
        else if (["filter", "trans", "fx", "text", "textColor", "keyColor"].includes(id)) c[id] = value;
        else if (id === "start") { if (value && n >= 0 && n < c.end) c.start = n; }
        else if (id === "end") { if (n > c.start && n <= c.max + 0.01) c.end = n; }
        else if (id === "dur") { if (n > 0) c.dur = n; }
        else c[id] = n;
        if (["start", "end", "dur", "speed"].includes(id)) { place(c); renderTimeline(); } else draw();
    };
    panel().querySelectorAll("[data-key]").forEach(b => b.onclick = () => { c.keyColor = b.dataset.key; c.keyOn = true; videoPanel(); draw(); });
}
function size() {
    const [w, h] = setup.ratio.split(":").map(Number);
    cv.width = Math.round(setup.res * Math.max(1, w / h));
    cv.height = Math.round(setup.res * Math.max(1, h / w));
}
async function exportTimeline() {
    if (recorder) return;
    if (!clips.length) throw new Error("Zaman çizelgesine klip ekle.");
    if (!window.MediaRecorder || !cv.captureStream) throw new Error("Tarayıcın video dışa aktarmayı desteklemiyor.");
    pause();
    time = 0;
    audioCtx ||= new AudioContext();
    const type = ["video/mp4", "video/webm"].find(t => MediaRecorder.isTypeSupported(t));
    const dest = audioCtx.createMediaStreamDestination();
    const gains = clips.filter(x => x.el.gain).map(x => x.el.gain);
    gains.forEach(n => n.connect(dest));
    const stream = cv.captureStream(setup.fps);
    dest.stream.getAudioTracks().forEach(t => stream.addTrack(t));
    const chunks = [];
    recorder = new MediaRecorder(stream, { mimeType: type, videoBitsPerSecond: setup.mbps * 1e6 });
    recorder.ondataavailable = e => chunks.push(e.data);
    recorder.onstop = () => {
        const complete = time >= total() - 0.1;
        gains.forEach(n => n.disconnect(dest));
        recorder = null;
        if (!complete) return status("Dışa aktarma iptal edildi.");
        const a = document.createElement("a");
        a.href = URL.createObjectURL(new Blob(chunks, { type }));
        a.download = "omer-video." + type.split("/")[1];
        a.click();
        status("Video indirildi.");
    };
    draw();
    recorder.start();
    panel().querySelector(".tool-form").insertAdjacentHTML("beforeend", `<progress id="x-bar" max="1" value="0"></progress><button id="x-cancel">İptal et</button>`);
    $("x-cancel").onclick = pause;
    const progress = setInterval(() => {
        if (!recorder) { clearInterval(progress); $("x-bar")?.remove(); $("x-cancel")?.remove(); return; }
        if ($("x-bar")) $("x-bar").value = time / total();
        status(`Dışa aktarılıyor: %${Math.round(time / total() * 100)} (sekmeyi açık tut)`);
    }, 250);
    await play();
}

// ---------- Sayfalar ----------
const photoPanel = renderProperties;
function show() {
    const video = mode === "video";
    timelinePage.hidden = !video || editorPage.hidden;
    $("play-btn").parentNode.hidden = !video;
    document.querySelector(".preview-toolbar span:last-child").textContent = video ? setup.ratio : "";
    if (video) {
        size();
        previewArea.replaceChildren(cv);
        videoPanel();
        renderTimeline();
        draw();
    } else if (selectedMedia?.type.startsWith("image/")) {
        photoPanel();
    } else {
        runExport = null;
        panel().oninput = null;
        previewArea.innerHTML = "<p>Soldan bir fotoğraf seç veya buraya sürükle.</p>";
        panel().innerHTML = "";
    }
}
renderProperties = () => show();
$("play-btn").onclick = () => timer ? pause() : play();
menuItems.forEach(b => b.addEventListener("click", () => {
    pause();
    if (b.dataset.tab === "photo" || b.dataset.tab === "video") mode = b.dataset.tab;
    renderMedia();
    show();
}));

(async () => {
    const r = (await store()).getAll();
    r.onsuccess = () => {
        r.result.forEach(({ id, file }) => mediaFiles.push({ id, file, name: file.name, type: file.type, size: file.size, url: URL.createObjectURL(file) }));
        renderMedia();
    };
})();
show();
