// OMER STUDIO - Tarayici ici dosya donusturme
(() => {
 const page=document.getElementById("converter-page"); if(!page)return;
 const input=document.getElementById("converter-input"),drop=document.getElementById("converter-drop"),list=document.getElementById("converter-list"),count=document.getElementById("converter-count"),startBtn=document.getElementById("converter-start"),clearBtn=document.getElementById("converter-clear"),downloadAllBtn=document.getElementById("converter-download-all"),status=document.getElementById("converter-status");
 let items=[],ffmpeg=null,ffmpegLoading=null,activeIndex=-1,busy=false;
 const ext=name=>(name.split(".").pop()||"").toLowerCase();
 const sizeText=n=>n<1048576?(n/1024).toFixed(1)+" KB":(n/1048576).toFixed(2)+" MB";
 const images=["jpg","jpeg","png","webp","bmp","gif"],videos=["mp4","mov","webm","mkv","avi","m4v"],audios=["mp3","wav","ogg","m4a","aac","flac"];
 const kind=file=>{const e=ext(file.name);if(file.type.startsWith("image/")||images.includes(e))return"image";if(file.type.startsWith("video/")||videos.includes(e))return"video";if(file.type.startsWith("audio/")||audios.includes(e))return"audio";return"unknown";};
 const formats=file=>{const k=kind(file),e=ext(file.name);if(k==="image")return["png","jpg","webp"].filter(x=>x!==e);if(k==="audio")return["mp3","wav","ogg"].filter(x=>x!==e);if(k==="video")return["mp4","webm","gif","mp3","wav"].filter(x=>x!==e);return[];};
 const mime=f=>({jpg:"image/jpeg",png:"image/png",webp:"image/webp",mp3:"audio/mpeg",wav:"audio/wav",ogg:"audio/ogg",mp4:"video/mp4",webm:"video/webm",gif:"image/gif"})[f]||"application/octet-stream";
 const outName=(name,f)=>name.replace(/\.[^.]+$/,"")+"."+f;
 function render(){
  count.textContent=items.length?items.length+" dosya eklendi":"Henüz dosya eklenmedi";
  list.replaceChildren();
  if(!items.length){const e=document.createElement("div");e.className="converter-empty";e.textContent="Dönüştürmek istediğin dosyalar burada görünecek.";list.append(e);}
  items.forEach((item,i)=>{
   const row=document.createElement("div");row.className="converter-item";
   const fileBox=document.createElement("div");fileBox.className="converter-file";
   const icon=document.createElement("span");icon.className="converter-file-icon";icon.textContent=kind(item.file)==="video"?"▶":kind(item.file)==="audio"?"♫":"▧";
   const info=document.createElement("div");info.className="converter-file-info";
   const name=document.createElement("strong");name.textContent=item.file.name;
   const meta=document.createElement("small");meta.textContent=sizeText(item.file.size)+" · "+(ext(item.file.name).toUpperCase()||"DOSYA");
   info.append(name,meta);fileBox.append(icon,info);
   const select=document.createElement("select");select.setAttribute("aria-label",item.file.name+" çıktı formatı");
   const available=formats(item.file);available.forEach(f=>{const o=document.createElement("option");o.value=f;o.textContent=f.toUpperCase();select.append(o);});
   if(available.includes(item.format))select.value=item.format;else item.format=available[0]||"";
   select.disabled=busy||!available.length;
   select.addEventListener("change",()=>{if(item.blobUrl)URL.revokeObjectURL(item.blobUrl);item.blobUrl="";item.format=select.value;item.done=false;item.error="";render();});
   const actions=document.createElement("div");actions.className="converter-item-actions";
   if(item.blobUrl){const dl=document.createElement("button");dl.textContent="İndir";dl.onclick=()=>download(item);actions.append(dl);}
   const remove=document.createElement("button");remove.textContent="Kaldır";remove.disabled=busy;remove.onclick=()=>{if(item.blobUrl)URL.revokeObjectURL(item.blobUrl);items.splice(i,1);render();};actions.append(remove);
   row.append(fileBox,select,actions);
   if(item.progress!==undefined||item.state){const p=document.createElement("progress");p.max=100;p.value=item.progress||0;const s=document.createElement("div");s.className="converter-state";s.textContent=item.error?"Hata: "+item.error:item.done?"Dönüştürme tamamlandı":item.state||"Bekliyor";row.append(p,s);}
   list.append(row);
  });
  startBtn.disabled=busy||!items.some(x=>!x.done&&!x.error&&x.format);
  clearBtn.disabled=busy||!items.length;downloadAllBtn.disabled=busy||!items.some(x=>x.done&&x.blobUrl);
 }
 function addFiles(files){Array.from(files).forEach(file=>{if(kind(file)==="unknown")return;if(items.some(x=>x.file.name===file.name&&x.file.size===file.size&&x.file.lastModified===file.lastModified))return;items.push({file,format:formats(file)[0]||"",progress:0,state:"Dönüştürmeye hazır",done:false,error:"",blobUrl:""});});render();if(!items.length)status.textContent="Desteklenen görsel, video veya ses dosyası seç.";}
 input.addEventListener("change",()=>{addFiles(input.files);input.value="";});
 ["dragenter","dragover"].forEach(t=>drop.addEventListener(t,e=>{e.preventDefault();drop.classList.add("dragover");}));
 ["dragleave","drop"].forEach(t=>drop.addEventListener(t,e=>{e.preventDefault();drop.classList.remove("dragover");}));
 drop.addEventListener("drop",e=>addFiles(e.dataTransfer.files));
 downloadAllBtn.addEventListener("click",async()=>{for(const item of items){if(item.done&&item.blobUrl){download(item);await new Promise(resolve=>setTimeout(resolve,250));}}});
 clearBtn.addEventListener("click",()=>{items.forEach(x=>x.blobUrl&&URL.revokeObjectURL(x.blobUrl));items=[];render();status.textContent="Liste temizlendi.";});
 document.querySelectorAll(".menu-item").forEach(button=>button.addEventListener("click",()=>{const on=button.dataset.tab==="converter";page.hidden=!on;document.querySelector(".topbar-actions").hidden=on;if(on){document.querySelector(".editor").hidden=true;document.querySelector(".timeline-panel").hidden=true;document.getElementById("resizer-page").hidden=true;document.getElementById("library-page").hidden=true;document.querySelectorAll(".menu-item").forEach(x=>x.classList.toggle("active",x===button));}}));
 async function loadFFmpeg(){
  if(ffmpeg)return ffmpeg;if(ffmpegLoading)return ffmpegLoading;
  ffmpegLoading=(async()=>{
   if(!window.FFmpeg)await new Promise((resolve,reject)=>{const s=document.createElement("script");s.src="https://unpkg.com/@ffmpeg/ffmpeg@0.11.6/dist/ffmpeg.min.js";s.onload=resolve;s.onerror=()=>reject(new Error("FFmpeg yüklenemedi. İnternet bağlantını kontrol et."));document.head.append(s);});
   const api=window.FFmpeg||{};if(!api.createFFmpeg||!api.fetchFile)throw new Error("FFmpeg başlatılamadı.");
   ffmpeg=api.createFFmpeg({log:false,corePath:"https://unpkg.com/@ffmpeg/core@0.11.0/dist/ffmpeg-core.js",progress:({ratio})=>{if(activeIndex>=0&&items[activeIndex]){items[activeIndex].progress=Math.max(0,Math.min(99,Math.round((ratio||0)*100)));items[activeIndex].state="Dönüştürülüyor…";render();}}});
   await ffmpeg.load();return ffmpeg;
  })();try{return await ffmpegLoading;}catch(e){ffmpegLoading=null;ffmpeg=null;throw e;}
 }
 async function imageConvert(item){
  const bitmap=await createImageBitmap(item.file),canvas=document.createElement("canvas");canvas.width=bitmap.width;canvas.height=bitmap.height;
  const ctx=canvas.getContext("2d");if(item.format==="jpg"){ctx.fillStyle="#fff";ctx.fillRect(0,0,canvas.width,canvas.height);}ctx.drawImage(bitmap,0,0);bitmap.close?.();
  const blob=await new Promise((resolve,reject)=>canvas.toBlob(b=>b?resolve(b):reject(new Error("Görsel oluşturulamadı.")),mime(item.format),.92));
  if(blob.type!==mime(item.format))throw new Error("Tarayıcı bu görsel formatını desteklemiyor.");return blob;
 }
 async function mediaConvert(item,index){
  const engine=await loadFFmpeg(),api=window.FFmpeg,inputName="input_"+index+"."+ext(item.file.name),output="output_"+index+"."+item.format;
  try{
   engine.FS("writeFile",inputName,await api.fetchFile(item.file));let args;
   if(["mp3","wav","ogg"].includes(item.format)){
    if(item.format==="mp3")args=["-i",inputName,"-vn","-codec:a","libmp3lame","-q:a","2",output];
    else if(item.format==="wav")args=["-i",inputName,"-vn","-c:a","pcm_s16le",output];
    else args=["-i",inputName,"-vn","-c:a","libvorbis","-q:a","5",output];
   }else if(item.format==="mp4")args=["-i",inputName,"-c:v","libx264","-preset","ultrafast","-crf","23","-c:a","aac","-b:a","160k","-movflags","+faststart",output];
   else if(item.format==="webm")args=["-i",inputName,"-c:v","libvpx","-deadline","realtime","-cpu-used","5","-c:a","libopus",output];
   else if(item.format==="gif")args=["-i",inputName,"-vf","fps=12,scale=640:-1:flags=lanczos","-loop","0",output];
   else throw new Error("Bu dönüşüm desteklenmiyor.");
   item.state="Dönüştürülüyor…";render();await engine.run(...args);
   const data=engine.FS("readFile",output),blob=new Blob([data],{type:mime(item.format)});
   engine.FS("unlink",inputName);engine.FS("unlink",output);return blob;
  }catch(e){try{engine.FS("unlink",inputName);}catch{}try{engine.FS("unlink",output);}catch{}throw e;}
 }
 function download(item){if(!item.blobUrl)return;const a=document.createElement("a");a.href=item.blobUrl;a.download=outName(item.file.name,item.format);document.body.append(a);a.click();a.remove();}
 startBtn.addEventListener("click",async()=>{
  if(busy)return;busy=true;render();let done=0;
  for(let i=0;i<items.length;i++){const item=items[i];if(item.done||item.error||!item.format)continue;activeIndex=i;item.progress=0;item.error="";
   try{const blob=kind(item.file)==="image"?await imageConvert(item):await mediaConvert(item,i);if(item.blobUrl)URL.revokeObjectURL(item.blobUrl);item.blobUrl=URL.createObjectURL(blob);item.progress=100;item.done=true;item.state="Tamamlandı";done++;}
   catch(e){item.error=e&&e.message?e.message:"Bilinmeyen dönüştürme hatası";item.state="Dönüştürme başarısız";}
   render();
  }
  activeIndex=-1;busy=false;render();status.textContent=done+" dosya dönüştürüldü. Tamamlanan dosyaları İndir düğmesiyle kaydedebilirsin.";
 });
 render();
})();