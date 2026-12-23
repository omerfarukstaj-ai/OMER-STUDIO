// PIXORA STUDIO - Toplu boyutlandırma, Medyalarım ve Projelerim

// ---------- Toplu boyutlandırma ----------
let batch = [];
const q = id => document.getElementById(id);
function downloadBlob(blob, name) {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
async function resizeOne(file, index) {
    const w = Number(q("resize-width").value), h = Number(q("resize-height").value);
    if (![w, h].every(n => Number.isInteger(n) && n >= 1 && n <= 12000)) throw new Error("Ölçüler 1–12000 arasında tam sayı olmalı.");
    const img = await createImageBitmap(file);
    const crop = q("resize-mode").value === "crop", type = q("resize-format").value;
    const s = (crop ? Math.max : Math.min)(w / img.width, h / img.height);
    const c = document.createElement("canvas");
    c.width = crop ? w : Math.max(1, Math.round(img.width * s));
    c.height = crop ? h : Math.max(1, Math.round(img.height * s));
    const g = c.getContext("2d");
    if (type === "image/jpeg") { g.fillStyle = "#fff"; g.fillRect(0, 0, c.width, c.height); }
    g.drawImage(img, (c.width - img.width * s) / 2, (c.height - img.height * s) / 2, img.width * s, img.height * s);
    img.close();
    const blob = await new Promise(ok => c.toBlob(ok, type, 0.92));
    if (!blob || blob.type !== type) throw new Error("Dosya oluşturulamadı.");
    const ext = type.split("/")[1].replace("jpeg", "jpg");
    return { name: `${index + 1}-${file.name.replace(/\.[^.]+$/, "")}-${c.width}x${c.height}.${ext}`, blob };
}
const report = text => q("resize-status").textContent = text;
function renderBatch() {
    q("resizer-preview").innerHTML = batch.length ? "" : "<span>Fotoğraflar burada listelenecek.</span>";
    batch.forEach((file, i) => {
        const card = document.createElement("figure");
        const img = document.createElement("img");
        img.src = URL.createObjectURL(file);
        img.onload = () => URL.revokeObjectURL(img.src);
        const get = document.createElement("button"), del = document.createElement("button");
        get.textContent = "İndir";
        del.textContent = "Kaldır";
        get.onclick = async () => {
            try { const r = await resizeOne(file, i); downloadBlob(r.blob, r.name); }
            catch (e) { report(file.name + ": " + e.message); }
        };
        del.onclick = () => { batch.splice(i, 1); renderBatch(); };
        card.append(img, file.name, get, del);
        q("resizer-preview").appendChild(card);
    });
    q("resize-download-btn").disabled = !batch.length;
    report(batch.length ? batch.length + " fotoğraf hazır." : "Önce fotoğraf seç.");
}
q("resize-upload-btn").onclick = () => q("resize-input").click();
q("resize-input").onchange = e => {
    batch.push(...[...e.target.files].filter(f => f.type.startsWith("image/")));
    e.target.value = "";
    renderBatch();
};
const sizeLabel = () => q("resizer-dimensions").textContent = q("resize-width").value + " × " + q("resize-height").value + " px";
q("preset-size").onchange = e => {
    if (e.target.value !== "custom") [q("resize-width").value, q("resize-height").value] = e.target.value.split("x");
    sizeLabel();
};
q("resize-width").oninput = q("resize-height").oninput = () => { q("preset-size").value = "custom"; sizeLabel(); };
q("resize-download-btn").onclick = async () => {
    const button = q("resize-download-btn"), bar = q("resize-progress");
    button.disabled = true;
    bar.hidden = false;
    bar.max = batch.length;
    try {
        for (const [i, file] of [...batch].entries()) {
            report(`İndiriliyor: ${i + 1}/${batch.length}`);
            const r = await resizeOne(file, i);
            downloadBlob(r.blob, r.name);
            bar.value = i + 1;
            await new Promise(ok => setTimeout(ok, 500));
        }
        report("İndirmeler başlatıldı. Eksik dosya varsa tarayıcının çoklu indirme iznini ver veya tek tek indir.");
    } catch (e) { report("İşlem durdu: " + e.message); }
    button.disabled = false;
    bar.hidden = true;
};

// ---------- Projeler ----------
let projectId = null;
const projectName = document.querySelector(".project-name strong");
projectName.contentEditable = true;
projectName.title = "Adı değiştirmek için tıkla";
const projectStore = async () => (await dbReady).transaction("projects", "readwrite").objectStore("projects");
const request = r => new Promise((ok, fail) => { r.onsuccess = () => ok(r.result); r.onerror = () => fail(r.error); });
const saveButton = q("save-btn");
saveButton.onclick = async () => {
    projectId ||= crypto.randomUUID();
    try {
        await request((await projectStore()).put({
            id: projectId, name: projectName.textContent.trim() || "Adsız Proje", setup: { ...setup },
            clips: clips.map(({ media, el, thumb, ...settings }) => ({ ...settings, mediaId: media.id }))
        }));
        saveButton.textContent = "Kaydedildi";
    } catch { saveButton.textContent = "Kaydedilemedi"; }
    setTimeout(() => saveButton.textContent = "Projeyi kaydet", 2000);
};
async function openProject(p) {
    document.querySelector('[data-tab="video"]').click();
    clips = [];
    current = null;
    time = 0;
    Object.assign(setup, p.setup);
    audioCtx ||= new AudioContext();
    let missing = 0, next = 0;
    for (const { mediaId, ...settings } of p.clips) {
        const media = mediaFiles.find(m => m.id === mediaId);
        if (!media) { missing++; continue; }
        const c = await makeClip(media, settings);
        if (settings.pos === undefined) { c.pos = next; next += length(c); } // eski proje
        clips.push(c);
    }
    const song = mediaFiles.find(m => m.id === p.music); // eski proje müziği
    if (song) {
        const end = total();
        for (let pos = 0; pos < end;) {
            const c = await makeClip(song, { pos, vol: p.setup.musicVol });
            c.end = Math.min(c.max, end - pos);
            clips.push(c);
            pos += length(c);
        }
    }
    projectId = p.id;
    projectName.textContent = p.name;
    show();
    if (missing) status(missing + " klibin medyası silindiği için açılamadı.");
}

// ---------- Medyalarım / Projelerim sayfaları ----------
const library = q("library-page");
function row(title, actions) {
    const card = document.createElement("figure");
    card.append(title);
    actions.forEach(([label, action]) => {
        const b = document.createElement("button");
        b.textContent = label;
        b.onclick = action;
        card.appendChild(b);
    });
    return card;
}
async function renderLibrary(tab) {
    const projects = tab === "projects" ? await request((await projectStore()).getAll()) : [];
    library.innerHTML = "";
    const section = (title, cards, empty) => {
        library.insertAdjacentHTML("beforeend", `<h2>${title}</h2><div class="cards"></div>`);
        cards.length ? library.lastChild.append(...cards) : library.lastChild.textContent = empty;
    };
    if (tab === "projects") section("Kayıtlı projeler", projects.map(p => row(`${p.name} (${p.clips.length} klip)`, [
        ["Aç", () => openProject(p)],
        ["Sil", async () => { await request((await projectStore()).delete(p.id)); if (projectId === p.id) projectId = null; renderLibrary(tab); }]
    ])), "Henüz kayıtlı proje yok.");
    const media = mediaFiles.filter(m => tab === "media" || m.type.startsWith("image/"));
    section(tab === "media" ? "Medyalarım" : "Yüklenen fotoğraflar", media.map(m => {
        const card = row(m.name, [
            ["İndir", () => downloadBlob(m.file, m.name)],
            ["Sil", async () => {
                removeMedia(m);
                (await store()).delete(m.id);
                renderMedia();
                renderLibrary(tab);
            }]
        ]);
        if (m.type.startsWith("image/")) card.prepend(Object.assign(new Image(), { src: m.url }));
        return card;
    }), "Henüz medya yok.");
}
menuItems.forEach(b => b.addEventListener("click", () => {
    const tab = b.dataset.tab, isLibrary = tab === "media" || tab === "projects";
    library.hidden = !isLibrary;
    if (isLibrary) {
        editorPage.hidden = timelinePage.hidden = true;
        renderLibrary(tab);
    }
}));
renderBatch();
