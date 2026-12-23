// PIXORA STUDIO - Ayrı Fotoğraf/Video sayfaları, zaman çizelgesi ve medya saklama
let mode = "photo", clips = [], current = null, music = null, time = 0, timer = null, recorder = null, audioCtx;
const setup = { res: 720, ratio: "16:9", musicVol: 80 };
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
            pause();
            mediaFiles = mediaFiles.filter(x => x !== m);
            clips = clips.filter(c => c.media !== m);
            if (music?.media === m) music = null;
            if (!clips.includes(current)) current = null;
            (await store()).delete(m.id);
            if (selectedMedia === m) selectedMedia = null;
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

// ---------- Klipler ----------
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
const length = c => c.video ? (c.end - c.start) / c.speed : c.dur;
const total = () => clips.reduce((s, c) => s + length(c), 0);
async function addClip(media, index = clips.length) {
    if (recorder) return;
    pause();
    const el = element(media);
    if (media.type.startsWith("audio/")) {
        music = { media, el };
    } else {
        const video = media.type.startsWith("video/");
        await new Promise(ok => { el[video ? "onloadeddata" : "onload"] = ok; el.onerror = ok; });
        const end = video && isFinite(el.duration) ? el.duration : 10;
        current = { media, el, video, dur: 3, start: 0, end, max: end, speed: 1, vol: 100, filter: "none", bright: 100 };
        clips.splice(index, 0, current);
        if (video) el.onseeked = () => draw();
    }
    show();
}

// ---------- Oynatma ----------
function active() {
    let from = 0;
    for (const c of clips) {
        if (time < from + length(c)) return [c, time - from];
        from += length(c);
    }
    const last = clips.at(-1);
    return last ? [last, length(last)] : [null, 0];
}
function draw() {
    g.filter = "none";
    g.fillStyle = "#000";
    g.fillRect(0, 0, cv.width, cv.height);
    const [c, local] = active();
    clips.forEach(x => { if (x.video && x !== c) x.el.pause(); });
    if (c) {
        if (c.video) {
            const want = c.start + local * c.speed;
            c.el.playbackRate = c.speed;
            c.el.gain.gain.value = c.vol / 100;
            if (Math.abs(c.el.currentTime - want) > (timer ? 0.3 * c.speed : 0.05)) c.el.currentTime = want;
            if (timer && c.el.paused) c.el.play().catch(() => {});
        }
        const w = c.el.videoWidth || c.el.naturalWidth, h = c.el.videoHeight || c.el.naturalHeight;
        const s = Math.min(cv.width / w, cv.height / h);
        g.filter = `brightness(${c.bright}%)` + (c.filter === "none" ? "" : " " + c.filter);
        if (w) g.drawImage(c.el, (cv.width - w * s) / 2, (cv.height - h * s) / 2, w * s, h * s);
    }
    $("current-time").textContent = clock(time);
    $("duration").textContent = clock(total());
    if ($("t-seek")) { $("t-seek").max = total(); $("t-seek").value = time; }
}
function pause() {
    clearInterval(timer);
    timer = null;
    clips.forEach(c => c.video && c.el.pause());
    music?.el.pause();
    if (recorder?.state === "recording") recorder.stop();
    $("play-btn").textContent = "▶";
}
async function play() {
    if (!clips.length) return;
    audioCtx ||= new AudioContext();
    await audioCtx.resume();
    if (time >= total()) time = 0;
    if (music) {
        music.el.currentTime = time % (music.el.duration || 1);
        music.el.loop = true;
        music.el.gain.gain.value = setup.musicVol / 100;
        music.el.play();
    }
    let last = performance.now();
    timer = setInterval(() => {
        const now = performance.now();
        time = Math.min(total(), time + (now - last) / 1000);
        last = now;
        draw();
        if (time >= total()) pause();
    }, 1000 / 30);
    $("play-btn").textContent = "❚❚";
}

// ---------- Zaman çizelgesi ----------
function renderTimeline() {
    timeline.innerHTML = `<input type="range" id="t-seek" min="0" step="0.05" aria-label="Zaman"><div class="clips"></div>`;
    const row = timeline.lastChild;
    clips.forEach((c, i) => {
        const b = document.createElement("button");
        b.className = "clip" + (c === current ? " selected" : "");
        b.style.width = Math.max(70, length(c) * 30) + "px";
        b.textContent = `${i + 1}. ${c.media.name} (${length(c).toFixed(1)} sn)`;
        b.draggable = true;
        b.ondragstart = e => e.dataTransfer.setData("clip", i);
        b.onclick = () => { pause(); current = c; time = clips.slice(0, i).reduce((s, x) => s + length(x), 0) + 0.01; show(); };
        row.appendChild(b);
    });
    if (!clips.length) row.textContent = "Medyaya tıkla veya buraya sürükle.";
    if (music) row.insertAdjacentHTML("afterend", `<small>Müzik: ${escapeHTML(music.media.name)}</small>`);
    $("t-seek").oninput = e => { const t = +e.target.value; pause(); time = t; draw(); };
    document.querySelector(".timeline-header span").textContent = clock(total());
}
function move(from, to) {
    if (to < 0 || to >= clips.length) return;
    clips.splice(to, 0, clips.splice(from, 1)[0]);
    show();
}
document.addEventListener("drop", e => {
    const id = e.dataTransfer.getData("media"), from = e.dataTransfer.getData("clip");
    const target = e.target.closest(".clip"), index = target ? [...target.parentNode.children].indexOf(target) : clips.length;
    if (from && e.target.closest(".timeline-panel")) move(+from, Math.min(index, clips.length - 1));
    if (!id) return;
    const m = mediaFiles.find(x => x.id === id);
    if (mode === "video" && e.target.closest(".timeline-panel, .preview-panel")) addClip(m, index);
    else if (mode === "photo" && e.target.closest(".preview-panel")) selectMedia(id);
});

// ---------- Video ayarları ----------
const field = (id, label, value, max) => `<label>${label}<input type="number" id="${id}" min="0" step="0.1" max="${max}" value="${value}"></label>`;
function videoPanel() {
    const c = current;
    let html = `<details open><summary>Proje</summary>` +
        select("v-res", "Çözünürlük", { 720: "720p", 1080: "1080p", 1440: "1440p", 2160: "4K" }) +
        select("v-ratio", "Oran", { "16:9": "16:9", "9:16": "9:16", "1:1": "1:1" }) + `</details>`;
    if (c) html += `<details open><summary>Seçili klip</summary>` +
        (c.video ? field("c-start", "Başlangıç (sn)", c.start.toFixed(1), c.max) + field("c-end", "Bitiş (sn)", c.end.toFixed(1), c.max) +
            select("c-speed", "Hız", { 0.25: "0.25x", 0.5: "0.5x", 1: "1x", 1.5: "1.5x", 2: "2x", 4: "4x" }) + range("c-vol", "Ses (%)", 0, 200, c.vol)
            : field("c-dur", "Ekranda kalma süresi (sn)", c.dur, 600)) +
        select("c-filter", "Filtre", FILTERS) + range("c-bright", "Parlaklık", 0, 200, c.bright) +
        `<div class="row"><button id="c-left">← Öne al</button><button id="c-right">Sona al →</button><button id="c-del">Kaldır</button></div></details>`;
    html += `<details open><summary>Müzik</summary>` + (music ? range("m-vol", "Müzik sesi (%)", 0, 200, setup.musicVol) + `<button class="secondary-btn" id="m-del">Müziği kaldır</button>`
        : "<p>Medya panelinden bir ses dosyasına tıkla.</p>") + "</details>";
    tools(html, "Videoyu dışa aktar", exportTimeline);
    $("v-res").value = setup.res;
    $("v-ratio").value = setup.ratio;
    if (c) { $("c-filter").value = c.filter; if (c.video) $("c-speed").value = c.speed; }
    panel().oninput = e => {
        const { id, value } = e.target;
        pause();
        if (id === "v-res") setup.res = +value;
        if (id === "v-ratio") setup.ratio = value;
        if (id === "m-vol") setup.musicVol = +value;
        if (id.startsWith("v-")) size();
        if (c) {
            const n = +value;
            if (id === "c-start" && n >= 0 && n < c.end) c.start = n;
            if (id === "c-end" && n > c.start && n <= c.max + 0.1) c.end = n;
            if (id === "c-dur" && n > 0) c.dur = n;
            if (id === "c-speed") c.speed = n;
            if (id === "c-vol") c.vol = n;
            if (id === "c-bright") c.bright = n;
            if (id === "c-filter") c.filter = value;
        }
        time = Math.min(time, total());
        renderTimeline();
        draw();
    };
    if (c) {
        $("c-left").onclick = () => move(clips.indexOf(c), clips.indexOf(c) - 1);
        $("c-right").onclick = () => move(clips.indexOf(c), clips.indexOf(c) + 1);
        $("c-del").onclick = () => { pause(); clips.splice(clips.indexOf(c), 1); current = clips[0] || null; time = 0; show(); };
    }
    if (music) $("m-del").onclick = () => { pause(); music = null; show(); };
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
    const gains = [...clips, music].filter(x => x?.el.gain).map(x => x.el.gain);
    gains.forEach(n => n.connect(dest));
    const stream = cv.captureStream(30);
    dest.stream.getAudioTracks().forEach(t => stream.addTrack(t));
    const chunks = [];
    recorder = new MediaRecorder(stream, { mimeType: type, videoBitsPerSecond: setup.res * 8000 });
    recorder.ondataavailable = e => chunks.push(e.data);
    recorder.onstop = () => {
        const complete = time >= total() - 0.1;
        gains.forEach(n => n.disconnect(dest));
        recorder = null;
        if (!complete) return status("Dışa aktarma iptal edildi.");
        const a = document.createElement("a");
        a.href = URL.createObjectURL(new Blob(chunks, { type }));
        a.download = "pixora-video." + type.split("/")[1];
        a.click();
        status("Video indirildi.");
    };
    draw();
    recorder.start();
    status("Kaydediliyor, sekmeyi açık tut.");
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
