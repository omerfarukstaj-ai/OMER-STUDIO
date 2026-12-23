// OMER STUDIO - Geri al/yinele, otomatik kayıt ve klavye kısayolları
let past = [], future = [], signature = "[]", clipboard = null, pointerDown = false, historyOf = null;
const snapshot = () => clips.map(c => ({ c, s: { ...c } }));
const sign = () => JSON.stringify(clips.map(({ el, thumb, media, ...rest }) => [media.id, rest]));
let present = [];

function record() {
    if (pointerDown || recorder) return;
    if (historyOf !== projectId) { historyOf = projectId; past = []; future = []; present = snapshot(); signature = sign(); return; }
    const next = sign();
    if (next === signature) return;
    past.push(present);
    if (past.length > 100) past.shift();
    future = [];
    present = snapshot();
    signature = next;
    autosave();
}
function restore(from, to) {
    record();
    if (!from.length || recorder) return;
    pause();
    to.push(present);
    const uid = clips.indexOf(current);
    clips = from.pop().filter(({ c }) => mediaFiles.includes(c.media)).map(({ c, s }) => Object.assign(c, s));
    current = clips.includes(current) ? current : clips[Math.min(uid, clips.length - 1)] || null;
    present = snapshot();
    signature = sign();
    time = Math.min(time, total());
    if (mode === "video") show();
    autosave();
}
const undo = () => restore(past, future), redo = () => restore(future, past);
async function autosave() {
    if (!clips.length) return;
    try {
        (await projectStore()).put({
            id: "autosave", name: "Otomatik kayıt", setup: { ...setup },
            clips: clips.map(({ media, el, thumb, ...settings }) => ({ ...settings, mediaId: media.id }))
        });
    } catch { /* depolama dolu olabilir */ }
}
addEventListener("pointerdown", () => pointerDown = true, true);
addEventListener("pointerup", () => { pointerDown = false; setTimeout(record, 50); }, true);
setInterval(record, 500);

// ---------- Önizlemede seçili klibi sürükleme ----------
cv.style.touchAction = "none";
cv.onpointerdown = e => {
    const c = current;
    if (!c || isAudio(c) || recorder) return;
    const box = cv.getBoundingClientRect(), x = e.clientX, y = e.clientY, px = c.posX, py = c.posY;
    follow(ev => {
        c.posX = Math.round(px + (ev.clientX - x) / box.width * 100);
        c.posY = Math.round(py + (ev.clientY - y) / box.height * 100);
        draw();
    }, videoPanel);
};

// ---------- Kısayollar ----------
const SHORTCUTS = [["Boşluk", "Oynat / duraklat"], ["S veya Ctrl+B", "Klibi böl"], ["Delete", "Klibi sil"], ["Shift+Delete", "Boşluk bırakmadan sil"], ["Ctrl+Z", "Geri al"],
    ["Ctrl+Y veya Ctrl+Shift+Z", "Yinele"], ["Ctrl+C / Ctrl+V", "Kopyala / oynatma çizgisine yapıştır"], ["Ctrl+D", "Çoğalt"],
    ["← →", "Bir kare geri / ileri"], ["Shift+← →", "1 saniye geri / ileri"], ["Home / End", "Başa / sona git"],
    ["+ / −", "Zaman çizgisini yakınlaştır / uzaklaştır"], ["N", "Snap aç / kapat"], ["Ctrl+S", "Projeyi kaydet"], ["Ctrl+E", "Dışa aktar"], ["Esc", "Seçimi kaldır / dışa aktarmayı iptal et"]];
const help = document.createElement("dialog");
help.className = "help";
help.innerHTML = `<h3>Klavye kısayolları</h3><table>${SHORTCUTS.map(([k, t]) => `<tr><th>${k}</th><td>${t}</td></tr>`).join("")}</table><form method="dialog"><button class="secondary-btn">Kapat</button></form>`;
document.body.appendChild(help);
[["↶", "Geri al (Ctrl+Z)", undo], ["↷", "Yinele (Ctrl+Y)", redo], ["⌨", "Kısayollar (?)", () => help.showModal()]].forEach(([text, title, action]) => {
    const b = document.createElement("button");
    b.className = "secondary-btn";
    b.textContent = text;
    b.title = title;
    b.onclick = action;
    saveButton.before(b);
});
const seek = t => { pause(); time = Math.max(0, Math.min(total(), t)); draw(); };
const zoom = f => { pps = Math.max(10, Math.min(150, pps * f)); renderTimeline(); };
async function paste() {
    if (!clipboard || !mediaFiles.includes(clipboard.media)) return;
    pause();
    const c = await copyClip(clipboard, { ...clipboard.settings, pos: time });
    place(c);
    current = c;
    show();
}
document.addEventListener("keydown", e => {
    const key = e.key.toLowerCase(), ctrl = e.ctrlKey || e.metaKey, t = e.target;
    const typing = t.isContentEditable || t.matches("textarea, select, input:not([type=range]):not([type=checkbox])");
    const run = action => { e.preventDefault(); if (t.matches("button, input[type=range]")) t.blur(); action(); };
    if (ctrl && key === "s") return run(() => saveButton.click());
    if (help.open || typing) return;
    if (ctrl && key === "e") return run(() => runExport?.());
    if (key === "?") return run(() => help.showModal());
    if (mode !== "video" || editorPage.hidden) return;
    if (recorder) { if (key === "escape") run(pause); else if (key === " ") e.preventDefault(); return; }
    if (ctrl) {
        if (key === "z") run(e.shiftKey ? redo : undo);
        else if (key === "y") run(redo);
        else if (key === "b") run(split);
        else if (key === "d") run(duplicate);
        else if (key === "c" && current) run(() => { const { media, el, kind, thumb, ...settings } = current; clipboard = { media, settings }; });
        else if (key === "v") run(paste);
        return;
    }
    if (t.matches("input[type=range]") && key.startsWith("arrow")) return;
    const step = e.shiftKey ? 1 : 1 / setup.fps;
    const actions = {
        " ": () => timer ? pause() : play(), s: split, delete: remove, backspace: remove,
        arrowleft: () => seek(time - step), arrowright: () => seek(time + step),
        home: () => seek(0), end: () => seek(total()), "+": () => zoom(1.25), "=": () => zoom(1.25), "-": () => zoom(0.8),
        n: () => { snap = !snap; renderTimeline(); }, escape: () => { current = null; show(); }
    };
    if (actions[key]) run(actions[key]);
});
