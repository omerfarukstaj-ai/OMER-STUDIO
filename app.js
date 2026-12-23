
// ========================================
// PIXORA STUDIO - MEDIA MANAGER
// ========================================

const mediaInput = document.getElementById("media-input");
const uploadBtn = document.getElementById("upload-btn");
const mediaList = document.getElementById("media-list");
const previewArea = document.getElementById("preview-area");

const totalFiles = document.getElementById("total-files");

let mediaFiles = [];
let selectedMedia = null;
let previewUrl = null;

// Dosya boyutunu okunabilir hale getirir.
function formatSize(bytes) {
    if (bytes < 1024) return bytes + " B";
    if (bytes < 1024 * 1024) {
        return (bytes / 1024).toFixed(1) + " KB";
    }

    return (bytes / (1024 * 1024)).toFixed(2) + " MB";
}

// Dosya seçme penceresini açar.
uploadBtn.addEventListener("click", () => {
    mediaInput.click();
});

// Dosyalar seçildiğinde çalışır.
mediaInput.addEventListener("change", (event) => {
    addFiles(event.target.files);
    // Aynı dosyanın tekrar seçilebilmesini sağlar.
    mediaInput.value = "";
});

function addFiles(list) {

    const files = Array.from(list);

    files.forEach(file => {

        if (!file.type.startsWith("image/") &&
            !file.type.startsWith("video/") &&
            !file.type.startsWith("audio/")) {
            return;
        }

        const media = {
            id: crypto.randomUUID(),
            file: file,
            name: file.name,
            type: file.type,
            size: file.size,
            url: URL.createObjectURL(file)
        };

        mediaFiles.push(media);

    });

    renderMedia();
}

// Medya listesini oluşturur.
function renderMedia() {

    if (totalFiles) totalFiles.textContent = mediaFiles.length;

    if (mediaFiles.length === 0) {

        mediaList.innerHTML = `
            <div class="empty-media">
                <span>▧</span>
                <p>Henüz medya eklenmedi.</p>
                <small>Fotoğraf veya video yükle.</small>
            </div>
        `;

        return;
    }

    mediaList.innerHTML = "";

    mediaFiles.forEach(media => {

        const item = document.createElement("div");

        item.className = "media-item";

        if (selectedMedia?.id === media.id) {
            item.classList.add("selected");
        }

        const icon = media.type.startsWith("image/")
            ? "🖼️"
            : media.type.startsWith("audio/") ? "🎵" : "🎬";

        item.innerHTML = `
            <div class="media-icon">${icon}</div>

            <div class="media-info">
                <strong title="${escapeHTML(media.name)}">
                    ${escapeHTML(media.name)}
                </strong>

                <small>${formatSize(media.size)}</small>
            </div>
        `;

        item.addEventListener("click", () => {
            selectMedia(media.id);
        });

        mediaList.appendChild(item);

    });

}

// HTML özel karakterlerini güvenli hale getirir.
function escapeHTML(value) {
    return value.replace(/[&<>"']/g, character => ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#039;"
    })[character]);
}

// Seçilen medyayı önizlemeye gönderir.
function selectMedia(id) {

    const media = mediaFiles.find(item => item.id === id);

    if (!media) return;

    selectedMedia = media;

    renderMedia();
    renderPreview();
    renderProperties();

}

// Önizleme alanı.
function renderPreview() {

    if (previewUrl) {
        URL.revokeObjectURL(previewUrl);
        previewUrl = null;
    }

    previewArea.innerHTML = "";

    previewUrl = URL.createObjectURL(selectedMedia.file);

    if (selectedMedia.type.startsWith("image/")) {

        const image = document.createElement("img");

        image.src = previewUrl;

        image.style.maxWidth = "100%";
        image.style.maxHeight = "100%";
        image.style.objectFit = "contain";

        previewArea.appendChild(image);

    } else {

        const video = document.createElement("video");

        video.src = previewUrl;
        video.controls = true;
        video.preload = "metadata";

        video.style.maxWidth = "100%";
        video.style.maxHeight = "100%";

        previewArea.appendChild(video);

    }

}

// Özellikler paneli.
function renderProperties() {

    const properties = document.getElementById("properties-content");

    properties.innerHTML = `
        <div style="padding:18px">

            <h3 style="font-size:13px;margin-bottom:15px">
                Medya Bilgileri
            </h3>

            <p class="property-label">Dosya adı</p>
            <p class="property-value">
                ${escapeHTML(selectedMedia.name)}
            </p>

            <p class="property-label">Dosya boyutu</p>
            <p class="property-value">
                ${formatSize(selectedMedia.size)}
            </p>

            <p class="property-label">Dosya türü</p>
            <p class="property-value">
                ${escapeHTML(selectedMedia.type)}
            </p>

        </div>
    `;

}

// Başlangıç.
renderMedia();



// ========================================
// PHOTO RESIZER
// ========================================
const menuItems = document.querySelectorAll(".menu-item");
const editorPage = document.querySelector(".editor");
const timelinePage = document.querySelector(".timeline-panel");
const resizerPage = document.getElementById("resizer-page");

menuItems.forEach(button => {
    button.addEventListener("click", () => {
        const showResizer = button.dataset.tab === "resizer";
        menuItems.forEach(item => item.classList.toggle("active", item === button));
        editorPage.hidden = showResizer;
        timelinePage.hidden = showResizer;
        resizerPage.hidden = !showResizer;
    });
});

const resizeInput = document.getElementById("resize-input");
const resizeUploadBtn = document.getElementById("resize-upload-btn");
const resizeWidth = document.getElementById("resize-width");
const resizeHeight = document.getElementById("resize-height");
const resizeFormat = document.getElementById("resize-format");
const resizePreview = document.getElementById("resizer-preview");
const resizeDimensions = document.getElementById("resizer-dimensions");
const resizeDownloadBtn = document.getElementById("resize-download-btn");
const resizeStatus = document.getElementById("resize-status");
const presetSize = document.getElementById("preset-size");
let resizeImage = null;
let resizeImageUrl = null;

resizeUploadBtn.addEventListener("click", () => resizeInput.click());
resizeInput.addEventListener("change", () => {
    const file = resizeInput.files[0];
    if (!file) return;
    if (resizeImageUrl) URL.revokeObjectURL(resizeImageUrl);
    resizeImageUrl = URL.createObjectURL(file);
    resizeImage = new Image();
    resizeImage.onload = () => {
        resizePreview.innerHTML = "";
        const preview = document.createElement("img");
        preview.src = resizeImageUrl;
        preview.alt = "Seçilen fotoğraf";
        resizePreview.appendChild(preview);
        resizeStatus.textContent = file.name + " yüklendi.";
        resizeDownloadBtn.disabled = false;
    };
    resizeImage.onerror = () => {
        resizeStatus.textContent = "Fotoğraf açılamadı. Başka bir dosya dene.";
        resizeDownloadBtn.disabled = true;
    };
    resizeImage.src = resizeImageUrl;
    resizeInput.value = "";
});

presetSize.addEventListener("change", () => {
    if (presetSize.value === "custom") return;
    const [w, h] = presetSize.value.split("x").map(Number);
    resizeWidth.value = w;
    resizeHeight.value = h;
    updateResizeDimensions();
});
resizeWidth.addEventListener("input", () => { presetSize.value = "custom"; updateResizeDimensions(); });
resizeHeight.addEventListener("input", () => { presetSize.value = "custom"; updateResizeDimensions(); });

function updateResizeDimensions() {
    resizeDimensions.textContent = (resizeWidth.value || 0) + " × " + (resizeHeight.value || 0) + " px";
}

resizeDownloadBtn.addEventListener("click", () => {
    if (!resizeImage || !resizeImage.naturalWidth) return;
    const width = Number(resizeWidth.value), height = Number(resizeHeight.value);
    if (!Number.isInteger(width) || !Number.isInteger(height) || width < 1 || height < 1 || width > 12000 || height > 12000) {
        resizeStatus.textContent = "Genişlik ve yükseklik 1–12000 arasında tam sayı olmalı.";
        return;
    }
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext("2d");
    const scale = Math.max(width / resizeImage.naturalWidth, height / resizeImage.naturalHeight);
    const sw = width / scale, sh = height / scale;
    const sx = (resizeImage.naturalWidth - sw) / 2, sy = (resizeImage.naturalHeight - sh) / 2;
    context.fillStyle = "#ffffff";
    context.fillRect(0, 0, width, height);
    context.drawImage(resizeImage, sx, sy, sw, sh, 0, 0, width, height);
    const format = resizeFormat.value;
    const extension = format === "image/jpeg" ? "jpg" : "png";
    canvas.toBlob(blob => {
        if (!blob) { resizeStatus.textContent = "Dosya oluşturulamadı. Daha küçük bir ölçü dene."; return; }
        const url = URL.createObjectURL(blob);
        const link = document.createElement("a");
        link.href = url;
        link.download = "pixora-" + width + "x" + height + "." + extension;
        link.click();
        URL.revokeObjectURL(url);
        resizeStatus.textContent = "Fotoğraf " + width + " × " + height + " olarak indirildi.";
    }, format, format === "image/jpeg" ? 0.92 : undefined);
});
updateResizeDimensions();
