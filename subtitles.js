// OMER STUDIO - Otomatik Türkçe Altyazı
(() => {
    const page = document.getElementById("subtitles-page");
    if (!page) return;

    const input = document.getElementById("subtitle-input");
    const drop = document.getElementById("subtitle-upload");
    const video = document.getElementById("subtitle-video-preview");
    const videoWrap = document.getElementById("subtitle-video-wrap");
    const fileName = document.getElementById("subtitle-file-name");
    const generate = document.getElementById("subtitle-generate");
    const progress = document.getElementById("subtitle-progress");
    const status = document.getElementById("subtitle-status");
    const results = document.getElementById("subtitle-results");
    const list = document.getElementById("subtitle-list");
    const count = document.getElementById("subtitle-count");
    const addButton = document.getElementById("subtitle-add");
    const srtButton = document.getElementById("subtitle-srt");
    const vttButton = document.getElementById("subtitle-vtt");

    let file = null;
    let videoUrl = null;
    let segments = [];
    let busy = false;
    let transcriberPromise = null;

    function setStatus(message) { status.textContent = message; }
    function safeTime(value) {
        const n = Math.max(0, Number(value) || 0);
        const hours = Math.floor(n / 3600);
        const minutes = Math.floor((n % 3600) / 60);
        const seconds = Math.floor(n % 60);
        const millis = Math.floor((n - Math.floor(n)) * 1000);
        return [hours, minutes, seconds].map(x => String(x).padStart(2, "0")).join(":") +
            (millis >= 0 ? "," + String(millis).padStart(3, "0") : "");
    }
    function render() {
        list.replaceChildren();
        segments.forEach((segment, index) => {
            const row = document.createElement("div");
            row.className = "subtitle-row";
            const start = document.createElement("input");
            start.type = "number"; start.min = "0"; start.step = "0.1";
            start.value = Number(segment.start).toFixed(1); start.title = "Başlangıç (saniye)";
            start.setAttribute("aria-label", "Başlangıç zamanı");
            const end = document.createElement("input");
            end.type = "number"; end.min = "0"; end.step = "0.1";
            end.value = Number(segment.end).toFixed(1); end.title = "Bitiş (saniye)";
            end.setAttribute("aria-label", "Bitiş zamanı");
            const text = document.createElement("textarea");
            text.value = segment.text; text.setAttribute("aria-label", "Altyazı metni");
            const remove = document.createElement("button");
            remove.type = "button"; remove.textContent = "×"; remove.title = "Satırı sil";
            start.addEventListener("change", () => { segment.start = Math.max(0, Number(start.value) || 0); });
            end.addEventListener("change", () => { segment.end = Math.max(segment.start, Number(end.value) || 0); });
            text.addEventListener("input", () => { segment.text = text.value; });
            remove.addEventListener("click", () => { segments.splice(index, 1); render(); });
            row.append(start, end, text, remove);
            list.appendChild(row);
        });
        count.textContent = segments.length + " satır";
        results.hidden = segments.length === 0;
    }
    function chooseFile(selected) {
        const candidate = selected && selected[0];
        if (!candidate || !candidate.type.startsWith("video/")) {
            setStatus("Lütfen desteklenen bir video dosyası seç.");
            return;
        }
        if (videoUrl) URL.revokeObjectURL(videoUrl);
        file = candidate;
        videoUrl = URL.createObjectURL(file);
        video.src = videoUrl;
        videoWrap.hidden = false;
        fileName.textContent = file.name;
        generate.disabled = false;
        segments = [];
        render();
        progress.hidden = true;
        setStatus("Video hazır. Türkçe altyazı oluşturabilirsin.");
    }
    input.addEventListener("change", () => { chooseFile(input.files); input.value = ""; });
    ["dragenter", "dragover"].forEach(type => drop.addEventListener(type, event => {
        event.preventDefault(); drop.classList.add("dragover");
    }));
    ["dragleave", "drop"].forEach(type => drop.addEventListener(type, event => {
        event.preventDefault(); drop.classList.remove("dragover");
    }));
    drop.addEventListener("drop", event => chooseFile(event.dataTransfer.files));

    async function getTranscriber() {
        if (!transcriberPromise) {
            transcriberPromise = (async () => {
                setStatus("Altyazı yapay zekâ motoru hazırlanıyor. İlk kullanımda model indirilecek…");
                const { pipeline, env } = await import("https://cdn.jsdelivr.net/npm/@huggingface/transformers@3.7.2");
                env.allowRemoteModels = true;
                env.allowLocalModels = false;
                return pipeline("automatic-speech-recognition", "onnx-community/whisper-tiny", {
                    device: "wasm",
                    dtype: "q8",
                    progress_callback: info => {
                        if (info.status === "progress" && Number.isFinite(info.progress)) {
                            progress.hidden = false;
                            progress.value = Math.max(0, Math.min(100, info.progress));
                            setStatus("Yapay zekâ modeli indiriliyor: %" + Math.round(info.progress));
                        } else if (info.status === "done") {
                            setStatus("Yapay zekâ modeli hazır.");
                        }
                    }
                });
            })().catch(error => {
                transcriberPromise = null;
                throw error;
            });
        }
        return transcriberPromise;
    }
    let ffmpegPromise = null;
    async function getFFmpeg() {
        if (!ffmpegPromise) {
            ffmpegPromise = (async () => {
                if (!window.FFmpeg) {
                    await new Promise((resolve, reject) => {
                        const script = document.createElement("script");
                        script.src = "https://unpkg.com/@ffmpeg/ffmpeg@0.11.6/dist/ffmpeg.min.js";
                        script.onload = resolve;
                        script.onerror = () => reject(new Error("Ses çıkarma motoru yüklenemedi. İnternet bağlantını kontrol et."));
                        document.head.appendChild(script);
                    });
                }
                const api = window.FFmpeg;
                if (!api || !api.createFFmpeg || !api.fetchFile) throw new Error("FFmpeg başlatılamadı.");
                const engine = api.createFFmpeg({
                    log: false,
                    corePath: "https://unpkg.com/@ffmpeg/core@0.11.0/dist/ffmpeg-core.js"
                });
                await engine.load();
                return { engine, api };
            })().catch(error => {
                ffmpegPromise = null;
                throw error;
            });
        }
        return ffmpegPromise;
    }
    async function decodeAudio(videoFile) {
        setStatus("Video ses parçası hazırlanıyor…");
        const { engine, api } = await getFFmpeg();
        const extension = (videoFile.name.match(/\\.[a-z0-9]+$/i) || [".mp4"])[0].toLowerCase();
        const inputName = "subtitle-input" + extension;
        const outputName = "subtitle-audio.f32";
        try {
            engine.FS("writeFile", inputName, await api.fetchFile(videoFile));
            await engine.run("-i", inputName, "-vn", "-ac", "1", "-ar", "16000",
                "-acodec", "pcm_f32le", "-f", "f32le", outputName);
            const bytes = engine.FS("readFile", outputName);
            const copy = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
            const audio = new Float32Array(copy);
            const duration = audio.length / 16000;
            if (!audio.length) throw new Error("Videoda çözümlenebilir bir ses parçası bulunamadı.");
            if (duration > 900) throw new Error("İlk sürümde en fazla 15 dakikalık videolar destekleniyor.");
            return { audio, duration };
        } catch (error) {
            if (error && error.message && /15 dakikalık|ses parçası/.test(error.message)) throw error;
            throw new Error("Videonun sesi çıkarılamadı. MP4 veya WEBM gibi desteklenen bir format dene.");
        } finally {
            try { engine.FS("unlink", inputName); } catch {}
            try { engine.FS("unlink", outputName); } catch {}
        }
    }
    function normalizeChunks(output) {
        const chunks = Array.isArray(output.chunks) ? output.chunks : [];
        return chunks.map(chunk => {
            const stamp = chunk.timestamp || chunk.timestamps;
            if (!Array.isArray(stamp) || !Number.isFinite(stamp[0])) return null;
            const start = Math.max(0, stamp[0]);
            const end = Number.isFinite(stamp[1]) ? Math.max(start, stamp[1]) : start + 4;
            const text = String(chunk.text || "").trim();
            return text ? { start, end, text } : null;
        }).filter(Boolean);
    }
    generate.addEventListener("click", async () => {
        if (!file || busy) return;
        busy = true; generate.disabled = true; progress.hidden = false; progress.value = 0;
        try {
            setStatus("Video sesi hazırlanıyor…");
            const decoded = await decodeAudio(file);
            const model = await getTranscriber();
            setStatus("Türkçe konuşma algılanıyor. Bu işlem videonun uzunluğuna göre sürebilir…");
            const output = await model({ array: decoded.audio, sampling_rate: 16000 }, {
                language: "turkish",
                task: "transcribe",
                return_timestamps: true,
                chunk_length_s: 30,
                stride_length_s: 5
            });
            segments = normalizeChunks(output);
            if (!segments.length && output.text) {
                segments = [{ start: 0, end: decoded.duration, text: output.text.trim() }];
            }
            if (!segments.length) throw new Error("Konuşma algılanamadı. Videoda anlaşılır konuşma olduğundan emin ol.");
            segments.forEach(segment => {
                segment.start = Math.max(0, Math.min(decoded.duration, segment.start));
                segment.end = Math.max(segment.start + 0.1, Math.min(decoded.duration, segment.end));
            });
            render();
            progress.value = 100;
            setStatus(segments.length + " altyazı satırı oluşturuldu. Metinleri kontrol edip düzenleyebilirsin.");
        } catch (error) {
            console.error("Altyazı oluşturma hatası:", error);
            setStatus(error && error.message ? error.message : "Altyazı oluşturulamadı. Daha sonra tekrar dene.");
        } finally {
            busy = false; generate.disabled = !file;
        }
    });
    addButton.addEventListener("click", () => {
        segments.push({ start: 0, end: 2, text: "Yeni altyazı" });
        render();
    });
    function exportFile(format) {
        const sorted = [...segments].sort((a, b) => a.start - b.start);
        const content = format === "srt"
            ? sorted.map((s, i) => (i + 1) + "\n" + safeTime(s.start) + " --> " + safeTime(s.end) + "\n" + s.text.trim()).join("\n\n")
            : "WEBVTT\n\n" + sorted.map(s => safeTime(s.start).replace(",", ".") + " --> " + safeTime(s.end).replace(",", ".") + "\n" + s.text.trim()).join("\n\n");
        const blob = new Blob([content], { type: format === "srt" ? "application/x-subrip;charset=utf-8" : "text/vtt;charset=utf-8" });
        const url = URL.createObjectURL(blob);
        const anchor = document.createElement("a");
        anchor.href = url; anchor.download = (file ? file.name.replace(/\.[^.]+$/, "") : "altyazi") + "." + format;
        anchor.click();
        URL.revokeObjectURL(url);
    }
    srtButton.addEventListener("click", () => exportFile("srt"));
    vttButton.addEventListener("click", () => exportFile("vtt"));

    document.querySelectorAll(".menu-item").forEach(button => button.addEventListener("click", () => {
        const active = button.dataset.tab === "subtitles";
        page.hidden = !active;
        if (active) {
            document.querySelector(".editor").hidden = true;
            document.querySelector(".timeline-panel").hidden = true;
            document.getElementById("resizer-page").hidden = true;
            document.getElementById("converter-page").hidden = true;
            document.getElementById("library-page").hidden = true;
        }
        document.querySelector(".topbar-actions").hidden = button.dataset.tab === "converter" || active;
    }));
})();
