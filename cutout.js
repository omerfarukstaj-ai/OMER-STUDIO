// OMER STUDIO - Fotoğrafta arka plan kaldırma (AI + Keylight + fırça)
const AI_URL = "https://cdn.jsdelivr.net/npm/@imgly/background-removal@1.7.0/+esm";

function cutoutHTML() {
    const images = mediaFiles.filter(m => m.type.startsWith("image/") && m !== selectedMedia);
    return `<details open><summary>Arka planı kaldır</summary>
        <button id="ai-run">Otomatik kaldır (AI)</button>
        <p>İlk kullanımda model internetten indirilir; fotoğraf cihazından çıkmaz.</p>
        <label class="row"><input type="checkbox" id="k-on">Keylight açık</label>
        <label>Kaldırılacak renk<input type="color" id="k-color" value="#00ff00"></label>
        <div class="row"><button data-k="#00ff00">Yeşil</button><button data-k="#0000ff">Mavi</button><button id="k-pick">Damlalık</button></div>` +
        range("k-tol", "Tolerans", 0, 100, 30) + range("k-soft", "Kenar yumuşatma", 0, 100, 10) + range("k-spill", "Renk taşmasını azaltma", 0, 100, 50) +
        select("b-mode", "Fırça", { "": "Kapalı", erase: "Sil", restore: "Geri getir" }) + range("b-size", "Fırça boyutu (%)", 1, 20, 5) +
        `<div class="row"><button id="b-undo">Fırçayı geri al</button><button id="cut-reset">Orijinale dön</button></div>` +
        select("t-bgimg", "Arka plan görseli", { "": "Yok", ...Object.fromEntries(images.map(m => [m.id, escapeHTML(m.name)])) }) + "</details>";
}

function setupCutout(img, canvas, redraw, toSource) {
    const src = document.createElement("canvas"), x = src.getContext("2d");
    let ai = null, strokes = [], picking = false, painting = false, backdrop = null;
    const stroke = s => {
        x.save();
        x.beginPath();
        x.arc(s.x, s.y, s.r, 0, Math.PI * 2);
        if (s.restore) { x.clip(); x.drawImage(img, 0, 0, src.width, src.height); }
        else { x.globalCompositeOperation = "destination-out"; x.fill(); }
        x.restore();
    };
    const rebuild = () => {
        src.width = img.naturalWidth;
        src.height = img.naturalHeight;
        x.drawImage(ai || img, 0, 0, src.width, src.height);
        if ($("k-on").checked) {
            if (!gl) return status("Bu tarayıcıda Keylight için WebGL yok.");
            const out = keyed({ el: src, keyColor: $("k-color").value, tol: +$("k-tol").value, soft: +$("k-soft").value, spill: +$("k-spill").value }, src.width, src.height);
            x.clearRect(0, 0, src.width, src.height);
            x.drawImage(out, 0, 0);
        }
        strokes.forEach(stroke);
    };
    const refresh = () => { rebuild(); redraw(); };
    panel().querySelectorAll("[data-k]").forEach(b => b.onclick = () => { $("k-color").value = b.dataset.k; $("k-on").checked = true; refresh(); });
    $("k-pick").onclick = () => { picking = true; $("k-on").checked = false; refresh(); status("Fotoğrafta kaldırılacak renge tıkla."); };
    $("b-undo").onclick = () => { strokes.pop(); refresh(); };
    $("cut-reset").onclick = () => { ai = null; strokes = []; $("k-on").checked = false; refresh(); };
    $("ai-run").onclick = async () => {
        const button = $("ai-run");
        button.disabled = true;
        status("Model yükleniyor...");
        try {
            const { removeBackground } = await import(AI_URL);
            const blob = await removeBackground(selectedMedia.file, { progress: (key, done, all) => status(`${key.startsWith("fetch") ? "İndiriliyor" : "İşleniyor"}: %${Math.round(done / all * 100)}`) });
            if (!button.isConnected) return;
            ai = await createImageBitmap(blob);
            $("t-format").value = "png";
            refresh();
            status("Arka plan kaldırıldı.");
        } catch (e) { status("Otomatik kaldırma çalışmadı: " + e.message); }
        button.disabled = false;
    };
    const paint = e => {
        const box = canvas.getBoundingClientRect();
        const p = toSource((e.clientX - box.left) * canvas.width / box.width, (e.clientY - box.top) * canvas.height / box.height);
        const s = { ...p, r: src.width * $("b-size").value / 200, restore: $("b-mode").value === "restore" };
        strokes.push(s);
        stroke(s);
        redraw();
    };
    canvas.style.touchAction = "none";
    canvas.onpointerdown = e => {
        if (picking) {
            const box = canvas.getBoundingClientRect();
            const d = canvas.getContext("2d").getImageData((e.clientX - box.left) * canvas.width / box.width, (e.clientY - box.top) * canvas.height / box.height, 1, 1).data;
            $("k-color").value = "#" + [...d].slice(0, 3).map(v => v.toString(16).padStart(2, "0")).join("");
            $("k-on").checked = true;
            picking = false;
            status("Renk seçildi.");
            return refresh();
        }
        if ($("b-mode").value) { painting = true; canvas.setPointerCapture(e.pointerId); paint(e); }
    };
    canvas.onpointermove = e => painting && paint(e);
    canvas.onpointerup = () => painting = false;
    return {
        src, rebuild,
        get backdrop() { return backdrop; },
        input(e) {
            if (e.target.id.startsWith("k-")) rebuild();
            if (e.target.id === "t-bgimg") {
                const m = mediaFiles.find(m => m.id === e.target.value);
                backdrop = null;
                if (m) { const b = new Image(); b.onload = () => { backdrop = b; redraw(); }; b.src = m.url; }
            }
        }
    };
}
