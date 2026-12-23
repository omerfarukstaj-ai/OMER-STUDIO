// OMER STUDIO - Metin katmanı, seslendirme, kare dondurma, boşluksuz silme ve katman gizle/sustur
let voice = null;
const toBlob = canvas => new Promise(ok => canvas.toBlob(ok, "image/png"));
function importFile(file) {
    addFiles([file]);
    return mediaFiles.at(-1);
}
async function addText() {
    const blank = Object.assign(document.createElement("canvas"), { width: 1280, height: 720 });
    blank.getContext("2d");
    const media = importFile(new File([await toBlob(blank)], "Metin.png", { type: "image/png" }));
    const start = time;
    await addClip(media, "V3", start);
    Object.assign(current, { text: "Metnini yaz", textY: 55, textSize: 8 });
    time = start;
    show();
    panel().querySelector("#text")?.closest("details").setAttribute("open", "");
}
async function toggleVoice() {
    if (voice) return voice.stop();
    try {
        const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        const chunks = [], start = time;
        voice = new MediaRecorder(stream);
        voice.ondataavailable = e => chunks.push(e.data);
        voice.onstop = async () => {
            stream.getTracks().forEach(t => t.stop());
            const type = voice.mimeType.split(";")[0];
            voice = null;
            pause();
            await addClip(importFile(new File(chunks, "Seslendirme." + type.split("/")[1], { type })), "A2", start);
        };
        voice.start();
        renderTimeline();
        if (clips.length) play();
    } catch { voice = null; status("Mikrofon açılamadı. Tarayıcı iznini kontrol et."); }
}
async function freeze() {
    const c = current, at = time;
    if (!c || c.kind !== "video" || at < c.pos || at > c.pos + length(c)) return status("Oynatma çizgisini seçili videonun üzerine getir.");
    pause();
    const frameCanvas = Object.assign(document.createElement("canvas"), { width: c.el.videoWidth, height: c.el.videoHeight });
    frameCanvas.getContext("2d").drawImage(c.el, 0, 0);
    const media = importFile(new File([await toBlob(frameCanvas)], "Dondurulmus-kare.png", { type: "image/png" }));
    if (at > c.pos + 0.1 && at < c.pos + length(c) - 0.1) await split();
    const from = at <= c.pos + 0.1 ? c.pos : at;
    clips.filter(o => o.track === c.track && o.pos >= from - 0.01).forEach(o => o.pos += 2);
    const { media: _, el, kind, thumb, ...settings } = c;
    const still = await makeClip(media, { ...settings, pos: from, dur: 2, trans: "none", fadeIn: 0, fadeOut: 0 });
    clips.push(still);
    current = still;
    show();
}
function rippleDelete() {
    const c = current;
    if (!c) return;
    const gap = length(c);
    remove();
    clips.filter(o => o.track === c.track && o.pos > c.pos).forEach(o => o.pos = Math.max(0, o.pos - gap));
    show();
}
const baseTimeline = renderTimeline;
renderTimeline = () => {
    baseTimeline();
    const bar = timeline.querySelector(".tl-bar");
    [["+ Metin", addText], [voice ? "■ Kaydı bitir" : "Seslendirme", toggleVoice], ["Kareyi dondur", freeze], ["Boşluksuz sil", rippleDelete]].forEach(([label, action]) => {
        const b = document.createElement("button");
        b.textContent = label;
        b.onclick = action;
        bar.appendChild(b);
    });
    timeline.querySelectorAll(".lane").forEach(lane => {
        const track = lane.dataset.track, label = lane.querySelector("b");
        label.title = track.startsWith("A") ? "Sustur / aç" : "Gizle / göster";
        label.classList.toggle("off", off.has(track));
        label.onclick = () => { off.has(track) ? off.delete(track) : off.add(track); renderTimeline(); };
    });
};
document.addEventListener("keydown", e => {
    if (mode !== "video" || recorder || !e.shiftKey || e.key !== "Delete" || e.target.matches("input, textarea")) return;
    e.stopImmediatePropagation();
    rippleDelete();
}, true);
show();
