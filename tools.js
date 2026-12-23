// OMER STUDIO - Fotoğraf, video ve ses araçları (app.js üzerine eklenir)
const showInfo = renderProperties;
const panel = () => document.getElementById("properties-content");
const $ = id => document.getElementById(id);
let runExport = null, stopJob = null;

const FILTERS = { none: "Yok", "sepia(.5) contrast(.9) brightness(1.05)": "Vintage",
    "contrast(1.2) saturate(.8) hue-rotate(-8deg)": "Cinematic", "grayscale(1)": "Siyah-Beyaz",
    "saturate(1.6)": "Canlı" };
const canFilter = "filter" in CanvasRenderingContext2D.prototype;

const range = (id, label, min, max, val, step = 1) =>
    `<label>${label}<input type="range" id="${id}" min="${min}" max="${max}" value="${val}" step="${step}"></label>`;
const select = (id, label, options) =>
    `<label>${label}<select id="${id}">${Object.entries(options).map(([v, t]) => `<option value="${v}">${t}</option>`).join("")}</select></label>`;
const colorControls = () => canFilter
    ? range("t-bright", "Parlaklık", 0, 200, 100) + range("t-contrast", "Kontrast", 0, 200, 100) +
      range("t-sat", "Doygunluk", 0, 200, 100) + select("t-filter", "Filtre", FILTERS)
    : "<p>Bu tarayıcı renk filtrelerini desteklemiyor.</p>";
function cssFilter() {
    if (!$("t-bright")) return "none";
    const f = $("t-filter").value;
    return `brightness(${$("t-bright").value}%) contrast(${$("t-contrast").value}%) saturate(${$("t-sat").value}%)` + (f === "none" ? "" : " " + f);
}

function save(blob, ext) {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = selectedMedia.name.replace(/\.[^.]+$/, "") + "-omer." + ext;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
function status(text) { if ($("t-status")) $("t-status").textContent = text; }
function tools(html, label, action) {
    panel().innerHTML = `<div class="tool-form">${html}<button class="export-btn" id="t-export">${label}</button><p id="t-status" role="status"></p></div>`;
    runExport = async () => {
        try { await action(); } catch (e) { status("İşlem başarısız: " + e.message); }
    };
    $("t-export").onclick = runExport;
}

// ---------- FOTOĞRAF ----------
function photoTools(media) {
    const img = new Image(), canvas = document.createElement("canvas");
    let turn = 0, flipX = 1, flipY = 1;
    previewArea.replaceChildren(canvas);
    const work = document.createElement("canvas");
    tools(cutoutHTML() + "<details open><summary>Renk ve filtre</summary>" + colorControls() + "</details>" +
        "<details open><summary>Kırp, döndür, boyutlandır</summary>" + select("t-crop", "Kırpma (ortadan)", { 0: "Orijinal", 1: "1:1", 1.7778: "16:9", 0.5625: "9:16", 1.3333: "4:3" }) +
        `<label>Genişlik (px, boşsa orijinal)<input type="number" id="t-width" min="1" max="8000"></label>
        <div class="row"><button id="t-rot">Döndür</button><button id="t-fx">Yatay çevir</button><button id="t-fy">Dikey çevir</button></div></details>
        <details><summary>Yazı</summary><label>Yazı<input type="text" id="t-text"></label><label>Yazı rengi<input type="color" id="t-color" value="#ffffff"></label>` +
        range("t-size", "Yazı boyutu", 2, 25, 8) + range("t-y", "Yazı yüksekliği", 5, 95, 85) + `</details>
        <details><summary>Arka plan (saydam fotoğraflar)</summary><label class="row"><input type="checkbox" id="t-bgon">Arka plan rengi uygula</label><label>Renk<input type="color" id="t-bg" value="#ffffff"></label></details>` +
        select("t-format", "Format", { png: "PNG", jpeg: "JPG", webp: "WEBP" }),
        "Fotoğrafı indir", async () => {
            const format = $("t-format").value;
            canvas.toBlob(b => b && b.type === "image/" + format
                ? save(b, format === "jpeg" ? "jpg" : format)
                : status("Bu format oluşturulamadı."), "image/" + format, 0.92);
        });
    function draw() {
        if (!img.naturalWidth) return;
        const w = cut.src.width, h = cut.src.height, side = turn % 180 !== 0;
        work.width = side ? h : w;
        work.height = side ? w : h;
        let c = work.getContext("2d");
        c.translate(work.width / 2, work.height / 2);
        c.scale(flipX, flipY);
        c.rotate(turn * Math.PI / 180);
        c.filter = cssFilter();
        c.drawImage(cut.src, -w / 2, -h / 2);
        const ratio = +$("t-crop").value || work.width / work.height;
        const sw = Math.min(work.width, work.height * ratio), sh = sw / ratio;
        canvas.width = Math.min(8000, Math.round(+$("t-width").value || sw));
        canvas.height = Math.max(1, Math.round(canvas.width / ratio));
        c = canvas.getContext("2d");
        if ($("t-bgon").checked || $("t-format").value === "jpeg") {
            c.fillStyle = $("t-bgon").checked ? $("t-bg").value : "#fff";
            c.fillRect(0, 0, canvas.width, canvas.height);
        }
        const back = cut.backdrop;
        if (back) {
            const s = Math.max(canvas.width / back.width, canvas.height / back.height);
            c.drawImage(back, (canvas.width - back.width * s) / 2, (canvas.height - back.height * s) / 2, back.width * s, back.height * s);
        }
        c.drawImage(work, (work.width - sw) / 2, (work.height - sh) / 2, sw, sh, 0, 0, canvas.width, canvas.height);
        c.font = `bold ${canvas.width * $("t-size").value / 100}px sans-serif`;
        c.fillStyle = $("t-color").value;
        c.textAlign = "center";
        c.fillText($("t-text").value, canvas.width / 2, canvas.height * $("t-y").value / 100);
    }
    const cut = setupCutout(img, canvas, draw, (x, y) => {
        const ratio = +$("t-crop").value || work.width / work.height;
        const sw = Math.min(work.width, work.height * ratio), sh = sw / ratio;
        const dx = ((work.width - sw) / 2 + x * sw / canvas.width - work.width / 2) * flipX;
        const dy = ((work.height - sh) / 2 + y * sh / canvas.height - work.height / 2) * flipY;
        const a = -turn * Math.PI / 180;
        return { x: dx * Math.cos(a) - dy * Math.sin(a) + cut.src.width / 2, y: dx * Math.sin(a) + dy * Math.cos(a) + cut.src.height / 2 };
    });
    $("t-rot").onclick = () => { turn = (turn + 90) % 360; draw(); };
    $("t-fx").onclick = () => { flipX *= -1; draw(); };
    $("t-fy").onclick = () => { flipY *= -1; draw(); };
    panel().oninput = e => { cut.input(e); draw(); };
    img.onload = () => { cut.rebuild(); draw(); };
    img.onerror = () => status("Fotoğraf açılamadı.");
    img.src = media.url;
}

// ---------- ORTAK: kesme alanları ----------
const trimFields = () => `<label>Başlangıç (sn)<input type="number" id="t-start" min="0" step="0.1" value="0"></label>
    <label>Bitiş (sn)<input type="number" id="t-end" min="0" step="0.1"></label>`;
function trimRange(duration) {
    const start = Number($("t-start").value), end = Number($("t-end").value);
    if (!(start >= 0 && end > start && end <= duration + 0.1)) throw new Error("Başlangıç ve bitiş değerlerini kontrol et.");
    return [start, Math.min(end, duration)];
}

// ---------- SES ----------
function audioTools(media) {
    const audio = document.createElement("audio");
    audio.controls = true;
    audio.src = media.url;
    previewArea.replaceChildren(audio);
    audio.onloadedmetadata = () => { $("t-end").value = audio.duration.toFixed(1); };
    tools(trimFields() + range("t-vol", "Ses seviyesi (%)", 0, 200, 100) +
        range("t-in", "Fade in (sn)", 0, 10, 0, 0.5) + range("t-out", "Fade out (sn)", 0, 10, 0, 0.5),
        "WAV olarak indir", async () => {
            status("Hazırlanıyor...");
            const ctx = new AudioContext();
            const src = await ctx.decodeAudioData(await media.file.arrayBuffer());
            ctx.close();
            const [start, end] = trimRange(src.duration), length = Math.floor((end - start) * src.sampleRate);
            const off = new OfflineAudioContext(src.numberOfChannels, length, src.sampleRate);
            const node = off.createBufferSource(), gain = off.createGain(), fade = off.createGain();
            const len = end - start, fin = Math.min(+$("t-in").value, len / 2), fout = Math.min(+$("t-out").value, len / 2);
            node.buffer = src;
            gain.gain.value = $("t-vol").value / 100;
            if (fin) { fade.gain.setValueAtTime(0, 0); fade.gain.linearRampToValueAtTime(1, fin); }
            if (fout) { fade.gain.setValueAtTime(1, len - fout); fade.gain.linearRampToValueAtTime(0, len); }
            node.connect(gain).connect(fade).connect(off.destination);
            node.start(0, start, len);
            save(wav(await off.startRendering()), "wav");
            status("WAV dosyası indirildi.");
        });
}
function wav(buffer) {
    const ch = buffer.numberOfChannels, size = buffer.length * ch * 2, v = new DataView(new ArrayBuffer(44 + size));
    const text = (o, s) => [...s].forEach((c, i) => v.setUint8(o + i, c.charCodeAt(0)));
    text(0, "RIFF"); v.setUint32(4, 36 + size, true); text(8, "WAVEfmt ");
    v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, ch, true);
    v.setUint32(24, buffer.sampleRate, true); v.setUint32(28, buffer.sampleRate * ch * 2, true);
    v.setUint16(32, ch * 2, true); v.setUint16(34, 16, true); text(36, "data"); v.setUint32(40, size, true);
    const data = [...Array(ch)].map((_, i) => buffer.getChannelData(i));
    for (let i = 0, o = 44; i < buffer.length; i++)
        for (const d of data) { v.setInt16(o, Math.max(-1, Math.min(1, d[i])) * 32767, true); o += 2; }
    return new Blob([v], { type: "audio/wav" });
}

// ---------- VİDEO ----------
function videoTools(media) {
    const video = document.createElement("video");
    video.controls = true;
    video.playsInline = true;
    video.src = media.url;
    previewArea.replaceChildren(video);
    video.onloadedmetadata = () => { $("t-end").value = video.duration.toFixed(1); };
    tools(trimFields() + select("t-speed", "Hız", { 1: "1x", 0.25: "0.25x", 0.5: "0.5x", 1.5: "1.5x", 2: "2x", 4: "4x" }) +
        range("t-vol", "Ses seviyesi (%)", 0, 200, 100) + colorControls() +
        select("t-ratio", "Oran", { "16:9": "16:9", "9:16": "9:16", "1:1": "1:1" }) +
        select("t-res", "Çözünürlük", { 720: "720p", 1080: "1080p" }),
        "Videoyu dışa aktar", () => exportVideo(media, video));
    const apply = () => {
        video.playbackRate = +$("t-speed").value;
        video.volume = Math.min(1, $("t-vol").value / 100);
        video.style.filter = cssFilter();
    };
    panel().oninput = apply;
}
async function exportVideo(media, preview) {
    if (stopJob) return;
    if (!window.MediaRecorder || !HTMLCanvasElement.prototype.captureStream) throw new Error("Tarayıcın video dışa aktarmayı desteklemiyor.");
    const [start, end] = trimRange(preview.duration);
    const type = ["video/mp4", "video/webm"].find(t => MediaRecorder.isTypeSupported(t));
    const [rw, rh] = $("t-ratio").value.split(":").map(Number), short = +$("t-res").value;
    const canvas = document.createElement("canvas"), c = canvas.getContext("2d");
    canvas.width = Math.round(short * Math.max(1, rw / rh));
    canvas.height = Math.round(short * Math.max(1, rh / rw));
    const filter = cssFilter(), speed = +$("t-speed").value, volume = $("t-vol").value / 100;
    const video = document.createElement("video"), ctx = new AudioContext();
    let timer, cancelled = false;
    try {
        preview.pause();
        video.src = media.url;
        video.playsInline = true;
        await new Promise((ok, fail) => { video.onloadeddata = ok; video.onerror = () => fail(new Error("Video açılamadı.")); });
        if (start > 0) await new Promise(ok => { video.onseeked = ok; video.currentTime = start; });
        const gain = ctx.createGain(), dest = ctx.createMediaStreamDestination();
        gain.gain.value = volume;
        ctx.createMediaElementSource(video).connect(gain).connect(dest);
        const draw = () => {
            const s = Math.max(canvas.width / video.videoWidth, canvas.height / video.videoHeight);
            const w = video.videoWidth * s, h = video.videoHeight * s;
            if (canFilter) c.filter = filter;
            c.drawImage(video, (canvas.width - w) / 2, (canvas.height - h) / 2, w, h);
        };
        draw();
        const stream = canvas.captureStream(30);
        dest.stream.getAudioTracks().forEach(t => stream.addTrack(t));
        const recorder = new MediaRecorder(stream, { mimeType: type, videoBitsPerSecond: short > 720 ? 8e6 : 5e6 });
        const chunks = [], done = new Promise(ok => recorder.onstop = ok);
        recorder.ondataavailable = e => chunks.push(e.data);
        video.playbackRate = speed;
        await ctx.resume();
        await video.play();
        recorder.start();
        stopJob = () => { cancelled = true; recorder.stop(); };
        timer = setInterval(() => {
            draw();
            status(`Kaydediliyor: %${Math.min(100, Math.round((video.currentTime - start) / (end - start) * 100))} (sekmeyi açık tut)`);
            if ((video.currentTime >= end || video.ended) && recorder.state === "recording") recorder.stop();
        }, 1000 / 30);
        await done;
        if (!cancelled) {
            save(new Blob(chunks, { type }), type.split("/")[1]);
            status("Video indirildi.");
        }
    } finally {
        clearInterval(timer);
        video.pause();
        ctx.close();
        stopJob = null;
    }
}

// ---------- app.js ile bağlantı ----------
renderPreview = () => {};
renderProperties = () => {
    if (stopJob) stopJob();
    previewArea.querySelectorAll("video,audio").forEach(m => m.pause());
    panel().oninput = null;
    const type = selectedMedia.type;
    if (type.startsWith("image/")) photoTools(selectedMedia);
    else if (type.startsWith("audio/")) audioTools(selectedMedia);
    else videoTools(selectedMedia);
};

const player = () => previewArea.querySelector("video,audio");
const clock = s => [s / 60, s % 60].map(n => String(Math.floor(n || 0)).padStart(2, "0")).join(":");
$("play-btn").onclick = () => { const p = player(); if (p) p.paused ? p.play() : p.pause(); };
["timeupdate", "loadedmetadata", "emptied"].forEach(ev => previewArea.addEventListener(ev, () => {
    $("current-time").textContent = clock(player()?.currentTime);
    $("duration").textContent = clock(player()?.duration);
}, true));
document.querySelector(".topbar .export-btn").onclick = () => runExport ? runExport() : mediaInput.click();

// Sürükle-bırak
document.addEventListener("dragover", e => e.preventDefault());
document.addEventListener("drop", e => {
    e.preventDefault();
    if (!e.dataTransfer.files.length || editorPage.hidden) return;
    addFiles(e.dataTransfer.files);
});
