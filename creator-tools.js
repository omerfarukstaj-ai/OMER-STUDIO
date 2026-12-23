// OMER STUDIO - Reels Hazirlayici, video araclari ve AI arka plan silici
(() => {
    const $ = id => document.getElementById(id);
    const pages = { reels: $("reels-page"), "video-tools": $("video-tools-page"), background: $("background-page") };
    const allToolPages = [$("resizer-page"), $("converter-page"), $("library-page"), $("subtitles-page"), ...Object.values(pages)].filter(Boolean);
    const editor = document.querySelector(".editor"), timeline = document.querySelector(".timeline-panel"), topbar = document.querySelector(".topbar-actions");
    let ffmpegPromise = null;

    // Keep all existing editor modules; this final navigation pass only controls page visibility.
    document.querySelectorAll(".menu-item").forEach(button => button.addEventListener("click", () => {
        const tab = button.dataset.tab;
        document.querySelectorAll(".menu-item").forEach(item => item.classList.toggle("active", item === button));
        allToolPages.forEach(page => page.hidden = true);
        editor.hidden = true; timeline.hidden = true; topbar.hidden = false;
        if (tab === "photo" || tab === "video") {
            editor.hidden = false;
            if (typeof show === "function") show();
        } else if (tab === "media" || tab === "projects") {
            $("library-page").hidden = false;
            if (typeof renderLibrary === "function") renderLibrary(tab);
        } else if (tab === "resizer") {
            $("resizer-page").hidden = false;
        } else if (tab === "converter") {
            $("converter-page").hidden = false; topbar.hidden = true;
        } else if (tab === "subtitles") {
            $("subtitles-page").hidden = false; topbar.hidden = true;
        } else if (pages[tab]) {
            pages[tab].hidden = false; topbar.hidden = true;
        }
    }));

    function safeName(name, fallback) { return fallback + ((name.match(/\.[a-z0-9]+$/i) || [""])[0].toLowerCase() || ".mp4"); }
    function setLink(link, blob, filename) {
        if (link.dataset.url) URL.revokeObjectURL(link.dataset.url);
        const url = URL.createObjectURL(blob);
        link.dataset.url = url; link.href = url; link.download = filename; link.hidden = false;
    }
    function showProgress(id, value) {
        const bar = $(id); if (!bar) return;
        bar.hidden = false; bar.value = Math.max(0, Math.min(100, value));
    }
    async function getFFmpeg(target) {
        if (!ffmpegPromise) {
            ffmpegPromise = (async () => {
                if (!window.FFmpeg) await new Promise((resolve, reject) => {
                    const script = document.createElement("script");
                    script.src = "https://unpkg.com/@ffmpeg/ffmpeg@0.11.6/dist/ffmpeg.min.js";
                    script.onload = resolve; script.onerror = () => reject(new Error("FFmpeg yüklenemedi. İnternet bağlantını kontrol et."));
                    document.head.appendChild(script);
                });
                const api = window.FFmpeg;
                if (!api || !api.createFFmpeg || !api.fetchFile) throw new Error("FFmpeg başlatılamadı.");
                const engine = api.createFFmpeg({
                    log: false, corePath: "https://unpkg.com/@ffmpeg/core@0.11.0/dist/ffmpeg-core.js",
                    progress: ({ ratio }) => {
                        if (target && Number.isFinite(ratio)) {
                            if (target.progress) showProgress(target.progress, ratio * 100);
                            if (target.status) $(target.status).textContent = "Video işleniyor: %" + Math.round(ratio * 100);
                        }
                    }
                });
                await engine.load(); return { engine, api };
            })().catch(error => { ffmpegPromise = null; throw error; });
        }
        return ffmpegPromise;
    }
    async function putFile(engine, api, file, name) { engine.FS("writeFile", name, await api.fetchFile(file)); }
    function removeFs(engine, names) { names.forEach(name => { try { engine.FS("unlink", name); } catch {} }); }

    // REELS: 9:16 default, trim, centered crop or fit, optional title overlay.
    let reelsFile = null, reelsUrl = null;
    $("reels-input").addEventListener("change", event => {
        const file = event.target.files[0]; if (!file) return;
        if (!file.type.startsWith("video/")) { $("reels-status").textContent = "Lütfen video dosyası seç."; return; }
        reelsFile = file;
        if (reelsUrl) URL.revokeObjectURL(reelsUrl);
        reelsUrl = URL.createObjectURL(file);
        $("reels-preview").src = reelsUrl; $("reels-preview").hidden = false;
        $("reels-start").value = 0; $("reels-end").value = 30;
        $("reels-create").disabled = false; $("reels-download").hidden = true;
        $("reels-status").textContent = file.name + " yüklendi. Kesim aralığını ve kadrajı seç.";
        $("reels-preview").onloadedmetadata = () => {
            $("reels-end").value = Math.min(30, $("reels-preview").duration || 30).toFixed(1);
            $("reels-end").max = $("reels-preview").duration || 3600;
        };
    });
    $("reels-drop").addEventListener("dragover", e => { e.preventDefault(); $("reels-drop").classList.add("dragover"); });
    $("reels-drop").addEventListener("dragleave", () => $("reels-drop").classList.remove("dragover"));
    $("reels-drop").addEventListener("drop", e => {
        e.preventDefault(); $("reels-drop").classList.remove("dragover");
        const file = e.dataTransfer.files[0];
        if (file) { const dt = new DataTransfer(); dt.items.add(file); $("reels-input").files = dt.files; $("reels-input").dispatchEvent(new Event("change")); }
    });
    function makeTitleOverlay(title, width, height) {
        const text = title.trim(); if (!text) return null;
        const canvas = document.createElement("canvas"); canvas.width = width; canvas.height = height;
        const ctx = canvas.getContext("2d"), lines = [];
        ctx.font = "bold 58px Arial";
        let line = "";
        text.split(/\s+/).forEach(word => {
            const test = line ? line + " " + word : word;
            if (ctx.measureText(test).width > width - 100 && line) { lines.push(line); line = word; } else line = test;
        });
        if (line) lines.push(line);
        const lineHeight = 72, boxHeight = lines.length * lineHeight + 70, y = height - boxHeight - 130;
        ctx.fillStyle = "rgba(0,0,0,.58)"; ctx.fillRect(35, y, width - 70, boxHeight);
        ctx.font = "bold 58px Arial"; ctx.textAlign = "center"; ctx.textBaseline = "middle"; ctx.fillStyle = "#fff";
        lines.forEach((item, index) => ctx.fillText(item, width / 2, y + 40 + index * lineHeight + lineHeight / 2, width - 120));
        return canvas;
    }
    $("reels-create").addEventListener("click", async () => {
        if (!reelsFile) return;
        const button = $("reels-create"), start = Math.max(0, Number($("reels-start").value) || 0), end = Number($("reels-end").value);
        if (!Number.isFinite(end) || end <= start) { $("reels-status").textContent = "Bitiş zamanı başlangıçtan büyük olmalı."; return; }
        if (end - start > 180) { $("reels-status").textContent = "İlk sürümde tek işlem en fazla 180 saniye olabilir."; return; }
        button.disabled = true; $("reels-download").hidden = true; showProgress("reels-progress", 0);
        const inputName = "reels-source" + safeName(reelsFile.name, "source"), outputName = "omer-reels.mp4", tempNames = [inputName, outputName];
        try {
            $("reels-status").textContent = "Video motoru hazırlanıyor…";
            const { engine, api } = await getFFmpeg({ progress: "reels-progress", status: "reels-status" });
            await putFile(engine, api, reelsFile, inputName);
            const ratio = $("reels-ratio").value;
            const dims = ratio === "1:1" ? [1080,1080] : ratio === "4:5" ? [1080,1350] : [1080,1920];
            const w = dims[0], h = dims[1], fit = $("reels-fit").value;
            const scale = fit === "pad"
                ? "scale=" + w + ":" + h + ":force_original_aspect_ratio=decrease,pad=" + w + ":" + h + ":(ow-iw)/2:(oh-ih)/2"
                : "scale=" + w + ":" + h + ":force_original_aspect_ratio=increase,crop=" + w + ":" + h;
            const vf = scale + ",setsar=1,fps=30", overlay = makeTitleOverlay($("reels-title").value, w, h);
            const args = ["-ss", String(start), "-i", inputName, "-t", String(end-start)];
            if (overlay) {
                const overlayName = "reels-title.png", blob = await new Promise(resolve => overlay.toBlob(resolve, "image/png"));
                await putFile(engine, api, new File([blob], overlayName, { type: "image/png" }), overlayName);
                tempNames.push(overlayName);
                args.push("-loop", "1", "-i", overlayName, "-filter_complex", "[0:v]" + vf + "[base];[base][1:v]overlay=0:0:shortest=1[v]", "-map", "[v]", "-map", "0:a?");
            } else args.push("-vf", vf);
            args.push("-c:v", "libx264", "-preset", "ultrafast", "-crf", "23", "-pix_fmt", "yuv420p", "-c:a", "aac", "-b:a", "160k", "-movflags", "+faststart", outputName);
            await engine.run(...args);
            const bytes = engine.FS("readFile", outputName), blobOut = new Blob([bytes], { type: "video/mp4" });
            setLink($("reels-download"), blobOut, "omer-instagram-reels.mp4");
            $("reels-status").textContent = "Reels videosu hazır. Dosya boyutu: " + (blobOut.size / 1048576).toFixed(2) + " MB.";
            removeFs(engine, tempNames); showProgress("reels-progress", 100);
        } catch (error) {
            console.error(error); $("reels-status").textContent = error.message || "Reels videosu oluşturulamadı.";
            try { const { engine } = await getFFmpeg(); removeFs(engine, tempNames); } catch {}
        } finally { button.disabled = false; }
    });

    // CUT VIDEO
    let cutFile = null;
    $("cut-input").addEventListener("change", e => {
        cutFile = e.target.files[0] || null; $("cut-run").disabled = !cutFile; $("cut-download").hidden = true;
        $("cut-status").textContent = cutFile ? cutFile.name + " seçildi." : "Henüz video seçilmedi.";
    });
    $("cut-run").addEventListener("click", async () => {
        if (!cutFile) return;
        const start = Math.max(0, Number($("cut-start").value) || 0), end = Number($("cut-end").value);
        if (!Number.isFinite(end) || end <= start) { $("cut-status").textContent = "Bitiş zamanı başlangıçtan büyük olmalı."; return; }
        $("cut-run").disabled = true;
        const inputName = "cut-source" + safeName(cutFile.name, "source"), out = "omer-cut.mp4";
        try {
            const { engine, api } = await getFFmpeg({ status: "cut-status" });
            await putFile(engine, api, cutFile, inputName);
            await engine.run("-ss", String(start), "-i", inputName, "-t", String(end-start), "-c:v", "libx264", "-preset", "ultrafast", "-crf", "23", "-c:a", "aac", "-b:a", "128k", "-movflags", "+faststart", out);
            const bytes = engine.FS("readFile", out);
            setLink($("cut-download"), new Blob([bytes], { type: "video/mp4" }), "omer-kesilmis-video.mp4");
            $("cut-status").textContent = "Video kesildi ve MP4 olarak hazırlandı.";
            removeFs(engine, [inputName, out]);
        } catch (error) { $("cut-status").textContent = error.message || "Video kesilemedi."; }
        finally { $("cut-run").disabled = false; }
    });

    // MERGE VIDEO: concat demuxer requires compatible codecs/streams.
    let mergeFiles = [];
    $("merge-input").addEventListener("change", e => {
        mergeFiles = Array.from(e.target.files || []); $("merge-count").textContent = mergeFiles.length + " video seçildi.";
        $("merge-run").disabled = mergeFiles.length < 2; $("merge-download").hidden = true;
    });
    $("merge-run").addEventListener("click", async () => {
        if (mergeFiles.length < 2) return;
        $("merge-run").disabled = true;
        const names = mergeFiles.map((file, i) => "merge-" + i + safeName(file.name, ".mp4")), listName = "merge-list.txt", out = "omer-merged.mp4";
        try {
            const { engine, api } = await getFFmpeg({ status: "merge-status" });
            for (let i = 0; i < mergeFiles.length; i++) await putFile(engine, api, mergeFiles[i], names[i]);
            engine.FS("writeFile", listName, new TextEncoder().encode(names.map(name => "file '" + name + "'").join("\n")));
            await engine.run("-f", "concat", "-safe", "0", "-i", listName, "-c", "copy", "-movflags", "+faststart", out);
            const bytes = engine.FS("readFile", out);
            setLink($("merge-download"), new Blob([bytes], { type: "video/mp4" }), "omer-birlestirilmis-video.mp4");
            $("merge-status").textContent = "Videolar birleştirildi. Akış kopyalama yöntemi kullanıldı.";
            removeFs(engine, [...names, listName, out]);
        } catch (error) {
            $("merge-status").textContent = "Birleştirme başarısız. Videoların codec ve çözünürlükleri uyumlu olmalı. " + (error.message || "");
        } finally { $("merge-run").disabled = false; }
    });

    // COMPRESS VIDEO
    let compressFile = null;
    $("compress-input").addEventListener("change", e => {
        compressFile = e.target.files[0] || null; $("compress-run").disabled = !compressFile; $("compress-download").hidden = true;
        $("compress-status").textContent = compressFile ? compressFile.name + " · " + (compressFile.size / 1048576).toFixed(2) + " MB" : "Henüz video seçilmedi.";
    });
    $("compress-run").addEventListener("click", async () => {
        if (!compressFile) return;
        $("compress-run").disabled = true;
        const inputName = "compress-source" + safeName(compressFile.name, "source"), out = "omer-compressed.mp4", crf = $("compress-quality").value, size = $("compress-size").value;
        try {
            const { engine, api } = await getFFmpeg({ status: "compress-status" });
            await putFile(engine, api, compressFile, inputName);
            const args = ["-i", inputName];
            if (size !== "original") {
                const limit = Number(size);
                const expression = "scale='if(gte(iw,ih),min(iw," + limit + "),-2)':'if(gte(iw,ih),-2,min(ih," + limit + "))'";
                args.push("-vf", expression);
            }
            args.push("-c:v", "libx264", "-preset", "ultrafast", "-crf", crf, "-c:a", "aac", "-b:a", "128k", "-movflags", "+faststart", out);
            await engine.run(...args);
            const bytes = engine.FS("readFile", out), blob = new Blob([bytes], { type: "video/mp4" });
            setLink($("compress-download"), blob, "omer-sikistirilmis-video.mp4");
            const delta = (1 - blob.size / compressFile.size) * 100;
            $("compress-status").textContent = "Tamamlandı · " + (blob.size / 1048576).toFixed(2) + " MB (" + (delta >= 0 ? "%" + delta.toFixed(1) + " daha küçük" : "%" + Math.abs(delta).toFixed(1) + " daha büyük") + ").";
            removeFs(engine, [inputName, out]);
        } catch (error) { $("compress-status").textContent = error.message || "Sıkıştırma başarısız."; }
        finally { $("compress-run").disabled = false; }
    });

    // AI BACKGROUND REMOVER
    let backgroundFile = null, backgroundUrl = null, backgroundInputUrl = null;
    $("background-input").addEventListener("change", e => {
        backgroundFile = e.target.files[0] || null; if (!backgroundFile) return;
        if (!backgroundFile.type.startsWith("image/")) { $("background-status").textContent = "Lütfen bir fotoğraf seç."; return; }
        if (backgroundInputUrl) URL.revokeObjectURL(backgroundInputUrl);
        backgroundInputUrl = URL.createObjectURL(backgroundFile);
        $("background-original").src = backgroundInputUrl; $("background-original").hidden = false; $("background-original-empty").hidden = true;
        $("background-result").hidden = true; $("background-result-empty").hidden = false;
        $("background-run").disabled = false; $("background-download").hidden = true;
        $("background-status").textContent = backgroundFile.name + " seçildi.";
    });
    $("background-run").addEventListener("click", async () => {
        if (!backgroundFile) return;
        $("background-run").disabled = true; $("background-download").hidden = true;
        try {
            $("background-status").textContent = "Yapay zekâ modeli hazırlanıyor… İlk kullanımda model indirilecek.";
            const { removeBackground } = await import("https://cdn.jsdelivr.net/npm/@imgly/background-removal@1.7.0/+esm");
            const blob = await removeBackground(backgroundFile, {
                progress: (key, done, total) => {
                    const percent = total ? Math.round(done / total * 100) : 0;
                    $("background-status").textContent = (key.startsWith("fetch") ? "Model indiriliyor: %" : "Fotoğraf işleniyor: %") + percent;
                }
            });
            if (backgroundUrl) URL.revokeObjectURL(backgroundUrl);
            backgroundUrl = URL.createObjectURL(blob);
            $("background-result").src = backgroundUrl; $("background-result").hidden = false; $("background-result-empty").hidden = true;
            $("background-download").href = backgroundUrl; $("background-download").download = "omer-arka-plani-kaldirilmis.png"; $("background-download").hidden = false;
            $("background-status").textContent = "Arka plan kaldırıldı. Şeffaf PNG olarak indirebilirsin.";
        } catch (error) {
            console.error(error); $("background-status").textContent = "Arka plan kaldırılamadı: " + (error.message || "Bilinmeyen hata");
        } finally { $("background-run").disabled = false; }
    });
})();