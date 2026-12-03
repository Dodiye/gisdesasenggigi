/* =====================================================================
   INTI: utilitas, perhitungan geometri, koneksi Supabase,
   antrean offline, foto, dan data pribadi.
   ===================================================================== */
const TABLE = 'features', BUCKET = 'foto';
const QUEUE_KEY = 'webgis_queue_v2', CACHE_KEY = 'webgis_cache_v2', ROLE_KEY = 'webgis_role_v2';

/* ---------- Utilitas ---------- */
const $  = s => document.querySelector(s);
const $$ = s => Array.from(document.querySelectorAll(s));
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const fmt = (n, d=0) => (Number(n)||0).toLocaleString('id-ID', {maximumFractionDigits:d});
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2,8);
const isMobile = () => window.innerWidth <= 768;
const today = () => new Date().toISOString().slice(0,10).replace(/-/g,'');
const tglID = (d, jam=true) => d ? new Date(d).toLocaleString('id-ID', jam ? {day:'numeric', month:'short', year:'numeric', hour:'2-digit', minute:'2-digit'} : {day:'numeric', month:'long', year:'numeric'}) : '';
function toast(msg, ms=2800){
  const t = $('#toast'); t.textContent = msg; t.classList.add('show');
  clearTimeout(toast._t); toast._t = setTimeout(() => t.classList.remove('show'), ms);
}
function download(name, content, type){
  const blob = content instanceof Blob ? content : new Blob([content], {type});
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 3000);
}
function showLoading(on, text){ $('#loading').classList.toggle('hidden', !on); if (text) $('#loadingText').textContent = text; }
const debounce = (fn, ms) => { let t; return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); }; };

/* ---------- Geometri ---------- */
function dist(a, b){ // [lng,lat] → meter
  const R = 6371008.8, r = Math.PI/180;
  const dLat = (b[1]-a[1])*r, dLng = (b[0]-a[0])*r;
  const h = Math.sin(dLat/2)**2 + Math.cos(a[1]*r)*Math.cos(b[1]*r)*Math.sin(dLng/2)**2;
  return 2*R*Math.asin(Math.sqrt(h));
}
function lineLength(c){ let s = 0; for (let i=1;i<c.length;i++) s += dist(c[i-1], c[i]); return s; }
function ringArea(ring){
  const R = 6378137, rad = Math.PI/180; let a = 0;
  for (let i=0;i<ring.length;i++){ const p1 = ring[i], p2 = ring[(i+1)%ring.length];
    a += (p2[0]-p1[0])*rad * (2 + Math.sin(p1[1]*rad) + Math.sin(p2[1]*rad)); }
  return Math.abs(a*R*R/2);
}
function polyArea(c){ return c.length ? Math.max(0, ringArea(c[0]) - c.slice(1).reduce((s,r) => s + ringArea(r), 0)) : 0; }
function featLength(f){ return f.geometry.type === 'LineString' ? lineLength(f.geometry.coordinates) : 0; }
function featArea(f){ return f.geometry.type === 'Polygon' ? polyArea(f.geometry.coordinates) : 0; }
function inRing(pt, ring){
  let inside = false;
  for (let i=0, j=ring.length-1; i<ring.length; j=i++){
    const [xi, yi] = ring[i], [xj, yj] = ring[j];
    if (((yi > pt[1]) !== (yj > pt[1])) && (pt[0] < (xj-xi)*(pt[1]-yi)/(yj-yi) + xi)) inside = !inside;
  }
  return inside;
}
function inPolygon(pt, c){ return inRing(pt, c[0]) && !c.slice(1).some(h => inRing(pt, h)); }
function pointOf(f){ // titik wakil untuk uji "berada di dalam wilayah"
  const g = f.geometry;
  if (g.type === 'Point') return g.coordinates;
  if (g.type === 'LineString') return g.coordinates[Math.floor(g.coordinates.length/2)];
  const r = g.coordinates[0]; return [r.reduce((s,c) => s+c[0], 0)/r.length, r.reduce((s,c) => s+c[1], 0)/r.length];
}
// panjang garis yang berada di dalam poligon (per segmen, uji titik tengah)
function lengthInside(f, poly){
  const c = f.geometry.coordinates; let s = 0;
  for (let i=1;i<c.length;i++){ const m = [(c[i-1][0]+c[i][0])/2, (c[i-1][1]+c[i][1])/2]; if (inPolygon(m, poly)) s += dist(c[i-1], c[i]); }
  return s;
}
function featInside(f, poly){
  if (f.geometry.type === 'LineString') return lengthInside(f, poly) > 0;
  if (f.geometry.type === 'Polygon') return f.geometry.coordinates[0].some(p => inPolygon(p, poly)) || inPolygon(pointOf(f), poly);
  return inPolygon(f.geometry.coordinates, poly);
}
function isiWilayah(f){
  if (f.geometry.type !== 'Polygon') return {rumah:0, jiwa:0, rtlh:0, rentan:0, jembatan:0};
  const poly = f.geometry.coordinates;
  const rs = features.filter(r => r.layer === 'rumah' && inPolygon(r.geometry.coordinates, poly));
  return {rumah:rs.length, jiwa:rs.reduce((s,r) => s + (Number(r.props.jiwa)||0), 0),
    rtlh:rs.filter(r => r.props.status === 'Tidak Layak Huni').length,
    rentan:rs.filter(r => (r.props.rentan||[]).length).length,
    jembatan:features.filter(x => x.layer === 'jembatan' && inPolygon(x.geometry.coordinates, poly)).length};
}

/* ---------- Tampilan nilai ---------- */
function displayName(f){ return f.props.nama || f.props.kk || '(tanpa nama)'; }
function fieldDef(layer, k){ return SCHEMA[layer].fields.find(x => x.k === k); }
function colLabel(layer, k){
  const special = {panjang_m:'Panjang (m)', luas_ha:'Luas (ha)', jml_rumah:'Jml Rumah', jml_jiwa:'Jml Jiwa'};
  if (special[k]) return special[k];
  const f = fieldDef(layer, k); return f ? f.l.replace(/ \(.*\)$/,'') : k;
}
function getVal(f, k){
  if (k === 'panjang_m') return Math.round(featLength(f));
  if (k === 'luas_ha') return Math.round(featArea(f)/100)/100;
  if (k === 'jml_rumah') return isiWilayah(f).rumah;
  if (k === 'jml_jiwa') return isiWilayah(f).jiwa;
  return f.props[k];
}
function fmtVal(v){ return Array.isArray(v) ? v.join(', ') : (v ?? ''); }
const maskNik = t => { t = String(t||''); return !t ? '' : t.length <= 8 ? '*'.repeat(t.length) : t.slice(0,4) + '*'.repeat(t.length-8) + t.slice(-4); };
const maskHp  = t => { t = String(t||''); return !t ? '' : t.length <= 7 ? '*'.repeat(t.length) : t.slice(0,4) + '*'.repeat(t.length-7) + t.slice(-3); };

/* ---------- Status pengguna ---------- */
let features = [];
let ROLE = 'none', USER = null, PUBLIC_MODE = false;
let privCache = {};          // {feature_id: {nik, hp}} — hanya terisi untuk admin
const isAdmin = () => ROLE === 'admin';
const canEdit = () => ROLE === 'admin' || ROLE === 'petugas';
const ROLE_LABEL = {admin:'Admin', petugas:'Petugas', pimpinan:'Pimpinan (lihat saja)', publik:'Publik', none:'Tanpa peran'};

/* ---------- Supabase ---------- */
const CONFIGURED = !String(CFG.SUPABASE_URL).startsWith('ISI_') && !String(CFG.SUPABASE_KEY).startsWith('ISI_');
const sb = (CONFIGURED && window.supabase) ? window.supabase.createClient(CFG.SUPABASE_URL, CFG.SUPABASE_KEY) : null;

function fromRow(r){
  const p = r.props || {};
  if (p.foto && !p.fotos){ p.fotos = [{p:p.foto, t:r.updated_at || ''}]; } // kompatibel versi 1
  delete p.foto;
  return {id:r.id, layer:r.layer, geometry:r.geometry, props:p,
    created_at:r.created_at, updated_at:r.updated_at, created_by:r.created_by, updated_by:r.updated_by};
}
function upsertLocal(f){ const i = features.findIndex(x => x.id === f.id); if (i >= 0) features[i] = f; else features.push(f); }
const isNetErr = e => !navigator.onLine || /Failed to fetch|NetworkError|network|Load failed|fetch failed|timeout/i.test((e && (e.message || e.details)) || String(e));
function dbErr(e, aksi){
  console.error(e);
  let m = (e && e.message) || String(e);
  if (/JWT|token|session|refresh/i.test(m)) m = 'Sesi login habis. Silakan keluar lalu masuk lagi.';
  else if (isNetErr(e)) m = 'Tidak ada koneksi internet.';
  else if (/row-level security|permission|not allowed|Unauthorized|Tidak diizinkan|Hanya admin/i.test(m)) m = 'Akun Anda tidak punya izin untuk tindakan ini. ' + (/Hanya admin/.test(m) ? m : '');
  else if (/Bucket not found/i.test(m)) m = 'Bucket foto belum dibuat. Jalankan skrip setup SQL.';
  else if (/gabungkan_fitur/i.test(m) && /does not exist|Could not find/i.test(m)) m = 'Fitur gabung belum aktif di database. Jalankan file update-v2.1-gabung.sql di Supabase → SQL Editor.';
  else if (/function .* does not exist|relation .* does not exist|column .* does not exist/i.test(m)) m = 'Database belum diperbarui ke versi 2. Jalankan file setup-supabase-v2.sql di Supabase.\n(' + m + ')';
  alert(`Gagal ${aksi}.\n${m}`);
}

/* ---------- Foto (Supabase Storage, bucket privat) ---------- */
const fotoCache = {};
const isPath = p => !!p && !/^(data:|https?:|blob:)/.test(p);
function getFotos(f){ return Array.isArray(f.props.fotos) ? f.props.fotos.filter(x => x && x.p) : []; }
function dataUrlToBlob(d){
  const [h, b] = d.split(','); const mime = (h.match(/:(.*?);/) || [])[1] || 'image/jpeg';
  const bin = atob(b); const arr = new Uint8Array(bin.length);
  for (let i=0;i<bin.length;i++) arr[i] = bin.charCodeAt(i);
  return new Blob([arr], {type:mime});
}
async function uploadFoto(dataUrl){
  const id = (window.crypto && crypto.randomUUID) ? crypto.randomUUID() : uid();
  const path = `${new Date().toISOString().slice(0,7)}/${id}.jpg`;
  const {error} = await sb.storage.from(BUCKET).upload(path, dataUrlToBlob(dataUrl), {contentType:'image/jpeg', upsert:false});
  if (error) throw error;
  fotoCache[path] = {url:dataUrl, exp:Date.now() + 3.5e6};
  return path;
}
async function prepareFotos(props){
  if (!props || !Array.isArray(props.fotos)) return props;
  for (const ft of props.fotos){ if (ft.p && ft.p.startsWith('data:')){ ft.p = await uploadFoto(ft.p); saveQueue(); } }
  return props;
}
async function fotoUrl(path){
  if (!path) return '';
  if (!isPath(path)) return path;
  if (!sb || PUBLIC_MODE) return '';
  const c = fotoCache[path]; if (c && c.exp > Date.now()) return c.url;
  try {
    const {data, error} = await sb.storage.from(BUCKET).createSignedUrl(path, 3600);
    if (error) return '';
    fotoCache[path] = {url:data.signedUrl, exp:Date.now() + 3.5e6};
    return data.signedUrl;
  } catch(e){ return ''; }
}
function fillFotos(root){
  if (!root) return;
  root.querySelectorAll('img[data-foto]').forEach(async img => {
    const p = img.dataset.foto; const u = await fotoUrl(p);
    if (img.dataset.foto === p){ if (u) img.src = u; else { img.alt = navigator.onLine ? 'Foto tidak dapat dimuat' : 'Foto tersedia saat online'; img.classList.add('noimg'); } }
  });
}

/* ---------- Data pribadi (NIK, HP) ---------- */
async function savePriv(items){
  if (!items.length) return;
  const {error} = await sb.rpc('simpan_data_pribadi', {items});
  if (error) throw error;
  if (isAdmin()) items.forEach(it => { const c = privCache[it.id] || {}; if ('nik' in it) c.nik = it.nik; if ('hp' in it) c.hp = it.hp; privCache[it.id] = c; });
}
async function fetchAllPrivate(){
  if (!isAdmin()) return;
  const all = [], step = 1000;
  for (let from=0;;from+=step){
    const {data, error} = await sb.from('data_pribadi').select('feature_id,nik,hp').range(from, from+step-1);
    if (error) throw error;
    all.push(...data); if (data.length < step) break;
  }
  privCache = {}; all.forEach(r => privCache[r.feature_id] = {nik:r.nik || '', hp:r.hp || ''});
}
async function checkNikDup(nik, exceptId){
  if (!sb || !navigator.onLine) return null;
  try {
    const {data, error} = await sb.rpc('cek_nik', {p_nik:nik, p_kecuali: exceptId && !String(exceptId).startsWith('tmp') ? exceptId : null});
    return error ? null : !!data;
  } catch(e){ return null; }
}

/* ---------- Antrean offline ----------
   Semua perubahan masuk antrean dulu, langsung tampil di peta,
   lalu dikirim ke server. Jika tidak ada sinyal, tetap tersimpan
   di perangkat dan dikirim otomatis saat sinyal kembali. */
let queue = [];
const qKey = () => QUEUE_KEY + '_' + (USER ? USER.id : 'anon');   // antrean per akun
function loadQueue(){ try { queue = JSON.parse(localStorage.getItem(qKey()) || '[]'); } catch(e){ queue = []; } updateQueueBadge(); }
let queueWarned = false;
function saveQueue(){
  if (!USER) return;
  try { localStorage.setItem(qKey(), JSON.stringify(queue)); }
  catch(e){ if (!queueWarned){ queueWarned = true; alert('Memori perangkat hampir penuh (biasanya karena banyak foto belum terkirim).\nCari sinyal agar data terkirim, dan jangan tutup aplikasi sebelum terkirim.'); } }
  updateQueueBadge();
}
function updateQueueBadge(){
  const n = queue.reduce((s,op) => s + (op.t === 'insertMany' ? op.rows.length : 1), 0);
  const b = $('#queueBadge'); if (!b) return;
  b.textContent = n ? `${n} menunggu dikirim` : '';
  b.classList.toggle('hidden', !n);
}
function applyLocal(op){
  if (op.t === 'insert') upsertLocal({id:op.tmp, layer:op.row.layer, geometry:op.row.geometry, props:op.row.props, _pending:true});
  else if (op.t === 'insertMany') op.rows.forEach(r => upsertLocal({id:r.tmp, layer:r.row.layer, geometry:r.row.geometry, props:r.row.props, _pending:true}));
  else if (op.t === 'update'){
    const f = features.find(x => x.id === op.id); if (!f) return;
    if (op.patch.props) f.props = op.patch.props;
    if (op.patch.geometry) f.geometry = op.patch.geometry;
    f._pending = true;
  }
  else if (op.t === 'delete') features = features.filter(x => x.id !== op.id);
  else if ((op.t === 'link' || op.t === 'unlink') && typeof keluarga !== 'undefined')
    keluarga.forEach(k => { if (op.keluarga.includes(k.id)) k.rumah_id = op.t === 'link' ? op.id : null; });
}
function mutate(op){
  if ((op.t === 'update' || op.t === 'delete') && String(op.id).startsWith('tmp')){
    // perubahan pada data yang belum terkirim → gabungkan dengan antrean tambah
    for (const q of queue){
      const target = q.t === 'insert' && q.tmp === op.id ? q : (q.t === 'insertMany' ? q.rows.find(r => r.tmp === op.id) : null);
      if (!target) continue;
      if (op.t === 'update'){
        if (op.patch.props) target.row.props = op.patch.props;
        if (op.patch.geometry) target.row.geometry = op.patch.geometry;
        if (op.priv) target.priv = {...(target.priv || {}), ...op.priv};
      } else {
        if (q.t === 'insert') queue = queue.filter(x => x !== q); else q.rows = q.rows.filter(r => r !== target);
      }
      applyLocal(op); saveQueue(); render(); return;
    }
  }
  queue.push(op); saveQueue(); applyLocal(op); render(); flush();
}
function swapId(tmp, real){
  const hasReal = features.some(x => x.id === real);
  if (hasReal) features = features.filter(x => x.id !== tmp);
  else { const f = features.find(x => x.id === tmp); if (f) f.id = real; }
  queue.forEach(op => {
    if (op.id === tmp) op.id = real;
    if (op.t === 'priv') op.items.forEach(it => { if (it.id === tmp) it.id = real; });
  });
  if (typeof keluarga !== 'undefined') keluarga.forEach(k => { if (k.rumah_id === tmp) k.rumah_id = real; });
  if (typeof onIdSwapped === 'function') onIdSwapped(tmp, real);
}
let flushing = false;
async function flush(){
  updateQueueBadge();
  if (flushing || !sb || PUBLIC_MODE || !USER || !queue.length || !navigator.onLine) return;
  flushing = true; let reload = false, sent = 0;
  setSync('wait');
  try {
    while (queue.length){
      const op = queue[0];
      // execOp bisa mengganti queue[0] dengan langkah lanjutan (simpan NIK); keduanya selesai di sini
      try { await execOp(op); queue.shift(); sent++; saveQueue(); }
      catch(e){
        if (isNetErr(e)) break;
        dbErr(e, 'mengirim perubahan'); queue.shift(); saveQueue(); reload = true;
      }
    }
  } finally { flushing = false; updateQueueBadge(); setSync(navigator.onLine && realtimeOk ? 'on' : (navigator.onLine ? 'wait' : 'off')); }
  if (reload) await loadAll();
  else if (sent){ saveCache(); render(); if (sent > 1 || wasOffline) toast(`✅ ${sent} perubahan terkirim ke server`); wasOffline = false; }
}
async function execOp(op){
  if (op.t === 'insert'){
    await prepareFotos(op.row.props);
    const {data, error} = await sb.from(TABLE).insert(op.row).select().single();
    if (error) throw error;
    swapId(op.tmp, data.id); upsertLocal(fromRow(data));
    if (op.priv && Object.keys(op.priv).length){
      queue[0] = {t:'priv', items:[{id:data.id, ...op.priv}]}; saveQueue();
      await execOp(queue[0]);
    }
  } else if (op.t === 'insertMany'){
    op.privDone = op.privDone || [];
    while (op.rows.length){
      const chunk = op.rows.slice(0, 200);
      for (const r of chunk) await prepareFotos(r.row.props);
      const {data, error} = await sb.from(TABLE).insert(chunk.map(r => r.row)).select();
      if (error) throw error;
      data.forEach((d, i) => { swapId(chunk[i].tmp, d.id); upsertLocal(fromRow(d)); if (chunk[i].priv && Object.keys(chunk[i].priv).length) op.privDone.push({id:d.id, ...chunk[i].priv}); });
      op.rows = op.rows.slice(chunk.length); saveQueue();
    }
    if (op.privDone.length){ queue[0] = {t:'priv', items:op.privDone}; saveQueue(); await execOp(queue[0]); }
  } else if (op.t === 'update'){
    if (op.patch.props) await prepareFotos(op.patch.props);
    const {data, error} = await sb.from(TABLE).update(op.patch).eq('id', op.id).select().single();
    if (error) throw error;
    upsertLocal(fromRow(data));
    if (op.priv && Object.keys(op.priv).length){
      queue[0] = {t:'priv', items:[{id:op.id, ...op.priv}]}; saveQueue();
      await execOp(queue[0]);
    }
  } else if (op.t === 'priv'){
    await savePriv(op.items);
  } else if (op.t === 'link' || op.t === 'unlink'){
    const {error} = await sb.from('keluarga').update({rumah_id: op.t === 'link' ? op.id : null}).in('id', op.keluarga);
    if (error) throw error;
  } else if (op.t === 'delete'){
    const {error} = await sb.from(TABLE).update({deleted_at:new Date().toISOString()}).eq('id', op.id);
    if (error) throw error;
  }
}

/* ---------- Cache data untuk dibuka tanpa sinyal ---------- */
const saveCache = debounce(() => {
  if (PUBLIC_MODE || !USER) return;
  try {
    const data = features.filter(f => !String(f.id).startsWith('tmp')).map(({_pending, ...f}) => f);
    localStorage.setItem(CACHE_KEY, JSON.stringify({at:new Date().toISOString(), email:USER.email, features:data}));
  } catch(e){ /* penuh: abaikan, data tetap ada di server */ }
}, 1500);
function loadCache(){
  try { const c = JSON.parse(localStorage.getItem(CACHE_KEY) || 'null'); return c && USER && c.email === USER.email ? c : null; }
  catch(e){ return null; }
}

/* ---------- Memuat data ---------- */
async function loadAll(){
  if (!sb) return;
  showLoading(true, 'Memuat data…');
  try {
    const cols = PUBLIC_MODE ? 'id,layer,geometry,props,created_at,updated_at' : '*';
    const all = [], step = 1000;
    for (let from=0;;from+=step){
      const {data, error} = await sb.from(TABLE).select(cols).is('deleted_at', null).order('created_at').range(from, from+step-1);
      if (error) throw error;
      all.push(...data); if (data.length < step) break;
    }
    features = all.map(fromRow);
    if (!PUBLIC_MODE){ queue.forEach(applyLocal); if (isAdmin()) await fetchAllPrivate().catch(e => console.warn(e)); }
    saveCache(); render();
  } catch(e){
    if (isNetErr(e) && !PUBLIC_MODE){
      const c = loadCache();
      if (c){ features = c.features.map(f => ({...f})); queue.forEach(applyLocal); render(); toast(`📴 Offline — menampilkan data tersimpan (${tglID(c.at)})`, 4500); }
      else toast('📴 Offline dan belum ada data tersimpan di perangkat ini', 4500);
    } else dbErr(e, 'memuat data');
  } finally { showLoading(false); }
}

/* ---------- Sinkron realtime ---------- */
let channel = null, realtimeOk = false, wasOffline = false;
function setSync(state){
  const d = $('#syncDot'); if (!d) return;
  d.className = 'sync' + (state === 'on' ? ' on' : state === 'off' ? ' off' : '');
  d.title = {on:'Tersambung — data sinkron otomatis', off:'Offline — perubahan disimpan di perangkat dan dikirim saat ada sinyal', wait:'Menyambung…'}[state] || '';
}
const scheduleRender = debounce(() => { if (typeof editGeomId !== 'undefined' && editGeomId) { pendingRender = true; return; } render(); saveCache(); }, 250);
function subscribeRealtime(){
  if (!sb || PUBLIC_MODE) return;
  if (channel) sb.removeChannel(channel);
  setSync('wait');
  channel = sb.channel('features-sync')
    .on('postgres_changes', {event:'*', schema:'public', table:TABLE}, payload => {
      if (payload.eventType === 'DELETE' || (payload.new && payload.new.deleted_at)) features = features.filter(x => x.id !== (payload.old && payload.old.id || payload.new.id));
      else upsertLocal(fromRow(payload.new));
      scheduleRender();
    })
    .subscribe(status => {
      if (status === 'SUBSCRIBED'){ realtimeOk = true; setSync('on'); if (wasOffline) loadAll(); flush(); }
      else if (['CHANNEL_ERROR','TIMED_OUT','CLOSED'].includes(status)){ realtimeOk = false; setSync('off'); wasOffline = true; }
    });
}
window.addEventListener('offline', () => { realtimeOk = false; wasOffline = true; setSync('off'); toast('📴 Sinyal terputus — data tetap bisa diisi dan akan dikirim otomatis'); });
window.addEventListener('online', () => { toast('📶 Tersambung kembali'); if (sb && USER && !PUBLIC_MODE){ subscribeRealtime(); flush(); } });
setInterval(() => { if (queue.length) flush(); }, 30000);
