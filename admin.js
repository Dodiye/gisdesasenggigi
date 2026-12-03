/* =====================================================================
   ADMIN, RIWAYAT, CETAK PETA RESMI, LAPORAN, EKSPOR/IMPOR,
   PETA OFFLINE, LOGIN & MODE PUBLIK
   ===================================================================== */

/* ---------- Aksi dari popup ---------- */
window.App = {
  editAttr(id){ map.closePopup(); const f = features.find(x => x.id === id); if (f && canEdit()) openForm(f.layer, {id}); },
  editGeom(id){ editGeom(id); },
  history(id){ map.closePopup(); showHistory(id); },
  remove(id){
    const f = features.find(x => x.id === id); if (!f || !isAdmin()) return;
    if (!confirm(`Hapus ${SCHEMA[f.layer].label.toLowerCase()} "${displayName(f)}"?\n\nData dipindahkan ke Tempat Sampah dan masih bisa dipulihkan oleh admin.`)) return;
    map.closePopup(); mutate({t:'delete', id}); toast('Dipindahkan ke Tempat Sampah');
  },
  lightbox(img){ if (!img.src || img.classList.contains('noimg')) return; $('#lightboxImg').src = img.src; $('#lightboxCap').textContent = img.dataset.cap || ''; $('#lightbox').classList.remove('hidden'); }
};
$('#lightbox').onclick = () => $('#lightbox').classList.add('hidden');

/* ---------- Riwayat ---------- */
const AKSI_LABEL = {'tambah':'➕ Ditambahkan', 'ubah':'✏️ Diubah', 'gabung':'🔗 Digabungkan (menerima bagian lain)', 'digabung':'🔗 Digabung ke data lain', 'hapus':'🗑️ Dihapus', 'pulihkan':'♻️ Dipulihkan', 'hapus permanen':'❌ Dihapus permanen'};
function diffText(e){
  const a = (e.data_lama && e.data_lama.props) || {}, b = (e.data_baru && e.data_baru.props) || {};
  if (e.aksi !== 'ubah' && e.aksi !== 'gabung') return '';
  const out = [];
  const layer = e.layer && SCHEMA[e.layer] ? e.layer : null;
  new Set([...Object.keys(a), ...Object.keys(b)]).forEach(k => {
    if (k === 'fotos'){ const na = (a.fotos||[]).length, nb = (b.fotos||[]).length; if (na !== nb) out.push(`<b>Foto</b>: ${na} → ${nb}`); return; }
    const va = fmtVal(a[k]), vb = fmtVal(b[k]);
    if (String(va) === String(vb)) return;
    const lbl = k.endsWith('_mask') ? (k.startsWith('nik') ? 'NIK' : 'No. HP') + ' (tersamar)' : (layer ? colLabel(layer, k) : k);
    out.push(`<b>${esc(lbl)}</b>: ${esc(va || '–')} → ${esc(vb || '–')}`);
  });
  if (JSON.stringify(e.data_lama?.geometry) !== JSON.stringify(e.data_baru?.geometry)) out.push('<b>Posisi/bentuk</b> diubah');
  return out.join('<br>');
}
async function showHistory(id){
  const f = features.find(x => x.id === id);
  openModal('Riwayat: ' + (f ? displayName(f) : ''), `<div class="modal-body" id="histBody">Memuat…</div>`, true);
  try {
    const {data, error} = await sb.from('riwayat').select('*').eq('feature_id', id).order('waktu', {ascending:false}).limit(200);
    if (error) throw error;
    $('#histBody').innerHTML = data.length ? data.map(e => `<div class="hist-item ${esc(e.aksi)}">
        <div class="h"><b>${AKSI_LABEL[e.aksi] || esc(e.aksi)}</b> · ${tglID(e.waktu)} · ${esc(e.oleh || '')}</div>
        <div class="d">${diffText(e)}</div>
        ${isAdmin() && e.data_baru && (e.aksi === 'ubah' || e.aksi === 'tambah' || e.aksi === 'gabung') ? `<button class="btn outline sm" style="margin-top:5px" data-restore="${e.id}">↩️ Kembalikan ke versi ini</button>` : ''}
      </div>`).join('') : '<p class="muted">Belum ada riwayat (data dibuat sebelum fitur riwayat aktif).</p>';
    $$('[data-restore]').forEach(b => b.onclick = () => {
      const e = data.find(x => String(x.id) === b.dataset.restore);
      if (!confirm(`Kembalikan data ke kondisi ${tglID(e.waktu)}?\n(NIK/HP tidak ikut berubah.)`)) return;
      mutate({t:'update', id, patch:{props:e.data_baru.props, geometry:e.data_baru.geometry}}); closeModal(); toast('Data dikembalikan ke versi terpilih');
    });
  } catch(e){ $('#histBody').innerHTML = `<p class="muted">${isNetErr(e) ? 'Riwayat hanya bisa dilihat saat online.' : 'Gagal memuat riwayat: ' + esc(e.message)}</p>`; }
}
$('#btnLog').onclick = async () => {
  openModal('Riwayat Perubahan (200 terakhir)', `<div class="modal-body"><select id="logFilter" class="input" style="margin-bottom:10px"><option value="">Semua aksi</option>${Object.keys(AKSI_LABEL).map(a => `<option value="${a}">${AKSI_LABEL[a]}</option>`).join('')}</select><div id="logBody">Memuat…</div></div>`, true);
  const load = async () => {
    try {
      let q = sb.from('riwayat').select('*').order('waktu', {ascending:false}).limit(200);
      if ($('#logFilter').value) q = q.eq('aksi', $('#logFilter').value);
      const {data, error} = await q; if (error) throw error;
      $('#logBody').innerHTML = data.length ? data.map(e => `<div class="hist-item ${esc(e.aksi)}">
        <div class="h"><b>${AKSI_LABEL[e.aksi] || esc(e.aksi)}</b> — ${SCHEMA[e.layer] ? SCHEMA[e.layer].icon + ' ' : ''}<b>${esc(e.nama || '(tanpa nama)')}</b></div>
        <div class="d">${tglID(e.waktu)} · ${esc(e.oleh || '')}${diffText(e) ? '<br>' + diffText(e) : ''}</div>
        <div style="margin-top:4px">${features.some(f => f.id === e.feature_id) ? `<button class="btn outline sm" data-go="${e.feature_id}">Lihat di peta</button>` : ''}
        ${e.aksi === 'hapus permanen' && e.data_lama ? `<button class="btn outline sm" data-recreate="${e.id}">♻️ Buat ulang</button>` : ''}</div></div>`).join('') : '<p class="muted">Tidak ada riwayat.</p>';
      $$('[data-go]').forEach(b => b.onclick = () => { closeModal(); zoomTo(b.dataset.go); });
      $$('[data-recreate]').forEach(b => b.onclick = () => { const e = data.find(x => String(x.id) === b.dataset.recreate);
        mutate({t:'insert', tmp:'tmp-' + uid(), row:{layer:e.layer, geometry:e.data_lama.geometry, props:e.data_lama.props}}); toast('Data dibuat ulang (NIK/HP perlu diisi lagi)'); closeModal(); });
    } catch(e){ $('#logBody').innerHTML = `<p class="muted">Gagal memuat: ${esc(e.message)}</p>`; }
  };
  $('#logFilter').onchange = load; load();
};

/* ---------- Tempat sampah ---------- */
$('#btnTrash').onclick = async () => {
  openModal('Tempat Sampah', `<div class="modal-body" id="trashBody">Memuat…</div>`, true);
  const load = async () => {
    try {
      const {data, error} = await sb.from(TABLE).select('*').not('deleted_at', 'is', null).order('deleted_at', {ascending:false}).limit(500);
      if (error) throw error;
      $('#trashBody').innerHTML = data.length ? `<p class="muted" style="margin-top:0">${data.length} data terhapus. Pulihkan untuk mengembalikan ke peta.</p>` + data.map(r => `<div class="list-row">
          <span>${SCHEMA[r.layer] ? SCHEMA[r.layer].icon : '•'}</span>
          <div class="grow"><b>${esc(r.props.nama || r.props.kk || '(tanpa nama)')}</b><small>${SCHEMA[r.layer] ? SCHEMA[r.layer].label : r.layer} · dihapus ${tglID(r.deleted_at)} oleh ${esc(r.deleted_by || '-')}</small></div>
          <button class="btn outline sm" data-res="${r.id}">♻️ Pulihkan</button>
          <button class="btn danger sm" data-perm-del="${r.id}">Hapus permanen</button></div>`).join('')
        : '<p class="muted">Tempat sampah kosong.</p>';
      $$('[data-res]').forEach(b => b.onclick = async () => {
        b.disabled = true;
        const {data:row, error} = await sb.from(TABLE).update({deleted_at:null}).eq('id', b.dataset.res).select().single();
        if (error) return dbErr(error, 'memulihkan');
        upsertLocal(fromRow(row)); render(); toast('Data dipulihkan'); load();
      });
      $$('[data-perm-del]').forEach(b => b.onclick = async () => {
        const r = data.find(x => x.id === b.dataset.permDel);
        if (!confirm(`Hapus PERMANEN "${r.props.nama || r.props.kk || ''}"?\nData, NIK/HP, dan fotonya tidak bisa dikembalikan lagi (kecuali dari riwayat, tanpa foto & NIK).`)) return;
        const {error} = await sb.from(TABLE).delete().eq('id', r.id);
        if (error) return dbErr(error, 'menghapus permanen');
        const paths = (r.props.fotos || []).map(x => x.p).filter(isPath).concat(isPath(r.props.foto) ? [r.props.foto] : []);
        if (paths.length) sb.storage.from(BUCKET).remove(paths).catch(() => {});
        toast('Dihapus permanen'); load();
      });
    } catch(e){ $('#trashBody').innerHTML = `<p class="muted">Gagal memuat: ${esc(e.message)}</p>`; }
  };
  load();
};

/* ---------- Panel admin: pengguna & cadangan ---------- */
async function loadAdminPanel(){
  if (!isAdmin()) return;
  const last = localStorage.getItem('webgis_lastbackup');
  $('#backupInfo').textContent = last ? `Cadangan terakhir dari perangkat ini: ${tglID(last)}.` : 'Belum pernah mengunduh cadangan dari perangkat ini.';
  try {
    const {data, error} = await sb.from('profiles').select('id,email,nama,role').order('email');
    if (error) throw error;
    $('#userList').innerHTML = data.map(u => `<div class="list-row"><div class="grow"><b>${esc(u.email)}</b>${u.id === USER.id ? '<small>(Anda)</small>' : ''}</div>
      <select class="input" style="width:auto" data-uid="${u.id}" ${u.id === USER.id ? 'disabled title="Tidak bisa mengubah peran sendiri"' : ''}>
        ${['admin','petugas','pimpinan'].map(r => `<option value="${r}" ${u.role === r ? 'selected' : ''}>${ROLE_LABEL[r]}</option>`).join('')}</select></div>`).join('');
    $$('[data-uid]').forEach(s => s.onchange = async () => {
      const {error} = await sb.from('profiles').update({role:s.value}).eq('id', s.dataset.uid);
      if (error){ dbErr(error, 'mengubah peran'); loadAdminPanel(); } else toast('Peran diperbarui (berlaku saat pengguna memuat ulang aplikasi)');
    });
  } catch(e){ $('#userList').textContent = isNetErr(e) ? 'Daftar pengguna hanya tersedia saat online.' : 'Gagal memuat: ' + e.message; }
}

$('#btnBackup').onclick = async () => {
  showLoading(true, 'Menyiapkan cadangan…');
  try {
    await fetchAllPrivate();
    const {data:hist} = await sb.from('riwayat').select('*').order('waktu', {ascending:false}).limit(5000);
    const {data:users} = await sb.from('profiles').select('email,role');
    const warga = typeof keluarga !== 'undefined' && keluarga.length ? {keluarga: keluarga.map(k => ({...k, no_kk: kkPriv[k.id] || ''})), penduduk: penduduk.map(p => ({...p, nik: nikPriv[p.id] || ''}))} : null;
    const fc = {type:'FeatureCollection', name:'Cadangan WebGIS ' + NAMA_DESA,
      cadangan:{dibuat:new Date().toISOString(), oleh:USER.email, catatan:'File ini berisi NIK & No. HP lengkap. Simpan di tempat aman.', pengguna:users || [], riwayat:hist || [], warga},
      features: features.filter(f => !String(f.id).startsWith('tmp')).map(f => ({type:'Feature', geometry:f.geometry,
        properties:{id:f.id, layer:f.layer, ...f.props, ...(privCache[f.id] ? {nik:privCache[f.id].nik, hp:privCache[f.id].hp} : {}), dibuat:f.created_at, diubah:f.updated_at, diubah_oleh:f.updated_by}}))};
    download(`cadangan_webgis_${today()}.json`, JSON.stringify(fc), 'application/json');
    localStorage.setItem('webgis_lastbackup', new Date().toISOString());
    loadAdminPanel(); toast('Cadangan diunduh. Simpan di Google Drive/flashdisk.');
  } catch(e){ dbErr(e, 'membuat cadangan'); }
  finally { showLoading(false); }
};
$('#btnReload').onclick = () => loadAll().then(() => toast('Data diperbarui dari server'));
$('#btnDummy').onclick = () => {
  if (!confirm('Tambahkan data contoh ke database?\nData contoh terlihat oleh semua petugas. Hapus lagi bila sudah tidak diperlukan.')) return;
  mutate({t:'insertMany', rows:dummyData().map(r => ({tmp:'tmp-' + uid(), row:r}))});
  map.setView(CFG.CENTER, CFG.ZOOM); toast('Data contoh ditambahkan');
};
$('#btnClear').onclick = async () => {
  const ketik = prompt(`Semua data (${features.length} objek) akan dipindahkan ke Tempat Sampah untuk SEMUA petugas.\nData masih bisa dipulihkan dari Tempat Sampah.\n\nKetik HAPUS untuk melanjutkan:`);
  if (ketik === null) return;
  if (ketik.trim().toUpperCase() !== 'HAPUS') return alert('Dibatalkan.');
  showLoading(true, 'Memindahkan ke Tempat Sampah…');
  try {
    const {error} = await sb.from(TABLE).update({deleted_at:new Date().toISOString()}).is('deleted_at', null);
    if (error) throw error;
    features = []; render(); toast('Semua data dipindahkan ke Tempat Sampah');
  } catch(e){ dbErr(e, 'menghapus data'); }
  finally { showLoading(false); }
};

/* ---------- Cetak peta resmi ---------- */
let mapHome = null, northCtl = null;
$('#btnPrintOfficial').onclick = () => {
  const vis = availLayers().filter(l => visible[l]).map(l => SCHEMA[l].label);
  openModal('Cetak Peta Resmi', `<form id="psForm"><div class="modal-body"><div class="form-grid">
    <div class="f"><label class="lb">Judul Peta</label><input class="input" name="judul" value="Peta ${vis.length === 1 ? vis[0] : 'Infrastruktur dan Wilayah'} ${esc(NAMA_DESA)}"></div>
    <div class="f"><label class="lb">Sub-judul</label><input class="input" name="sub" value="Kecamatan ${esc(CFG.KECAMATAN)}, Kabupaten ${esc(CFG.KABUPATEN)}, Provinsi ${esc(CFG.PROVINSI)}"></div>
    <div class="f half"><label class="lb">Ukuran Kertas</label><select class="input" name="kertas"><option>A4</option><option>A3</option></select></div>
    <div class="f half"><label class="lb">Orientasi</label><select class="input" name="ori"><option value="landscape">Mendatar (landscape)</option><option value="portrait">Tegak (portrait)</option></select></div>
    <div class="f"><label class="lb">Sumber Data</label><input class="input" name="sumber" value="Survei lapangan Pemerintah ${esc(NAMA_DESA)}; Peta dasar © Esri"></div>
    <div class="f"><label class="lb">Disusun oleh</label><input class="input" name="oleh" value="Pemerintah ${esc(NAMA_DESA)}"></div>
    <div class="info-box">Layer yang tampil saat ini akan dicetak: ${esc(vis.join(', ') || '-')}. Atur layer/filter dulu bila perlu.</div>
  </div></div><div class="modal-foot"><button type="button" class="btn outline" onclick="closeModal()">Batal</button><button class="btn" type="submit">Pratinjau</button></div></form>`);
  $('#psForm').onsubmit = e => { e.preventDefault(); const o = Object.fromEntries(new FormData(e.target)); closeModal(); enterPrintPreview(o); };
};
function enterPrintPreview(o){
  const sizes = {A4:[297,210], A3:[420,297]};
  let [w, h] = sizes[o.kertas] || sizes.A4; if (o.ori === 'portrait') [w, h] = [h, w];
  let st = $('#pageStyle'); if (!st){ st = document.createElement('style'); st.id = 'pageStyle'; document.head.appendChild(st); }
  st.textContent = `@page{size:${o.kertas} ${o.ori};margin:0}`;
  const page = $('#psPage'); page.style.width = w + 'mm'; page.style.height = h + 'mm';
  $('#psTitle').textContent = o.judul; $('#psSub').textContent = o.sub;
  $('#psSource').innerHTML = `Sumber: ${esc(o.sumber)}<br>Sistem koordinat: WGS 84 (EPSG:4326)`;
  $('#psMeta').innerHTML = `Disusun oleh: ${esc(o.oleh)}<br>Dicetak: ${tglID(new Date(), false)}`;
  const bounds = map.getBounds();
  const el = $('#map'); mapHome = {parent:el.parentNode, next:el.nextSibling};
  $('#psMapSlot').appendChild(el);
  northCtl = L.control({position:'topright'});
  northCtl.onAdd = () => { const d = L.DomUtil.create('div', 'north-arrow'); d.innerHTML = '<svg width="26" height="34" viewBox="0 0 26 34"><polygon points="13,2 22,30 13,24 4,30" fill="#0f172a"/><polygon points="13,2 13,24 4,30" fill="#fff" stroke="#0f172a"/></svg><div>U</div>'; return d; };
  northCtl.addTo(map);
  $('#legend')?.classList.remove('closed');
  $('#printSheet').classList.remove('hidden'); document.body.classList.add('printing');
  setTimeout(() => { map.invalidateSize(); map.fitBounds(bounds); }, 100);
}
function exitPrintPreview(){
  if (!mapHome) return;
  const el = $('#map'); mapHome.parent.insertBefore(el, mapHome.next); mapHome = null;
  if (northCtl){ map.removeControl(northCtl); northCtl = null; }
  $('#printSheet').classList.add('hidden'); document.body.classList.remove('printing');
  setTimeout(() => map.invalidateSize(), 100);
}
$('#psPrint').onclick = () => setTimeout(() => window.print(), 300);
$('#psClose').onclick = exitPrintPreview;

/* ---------- Laporan per wilayah (PDF via cetak browser) ---------- */
$('#btnReport').onclick = () => {
  const wil = features.filter(f => f.layer === 'batas').sort((a,b) => (TINGKAT_ORDER[a.props.tingkat]??9)-(TINGKAT_ORDER[b.props.tingkat]??9));
  const sec = [['ringkas','Ringkasan'],['prioritas','Infrastruktur rusak (prioritas perbaikan)'],['rtlh','Daftar rumah tidak layak huni'],['bantuan','Penerima bantuan'],['rentan','Warga rentan'],['fasum','Fasilitas umum & wisata'],['bencana','Kebencanaan & evakuasi']]
    .filter(([k]) => !PUBLIC_MODE || !['rtlh','bantuan','rentan'].includes(k));
  openModal('Laporan per Wilayah', `<form id="rpForm"><div class="modal-body"><div class="form-grid">
    <div class="f"><label class="lb">Wilayah</label><select class="input" name="wil"><option value="">Seluruh ${esc(NAMA_DESA)}</option>${wil.map(f => `<option value="${f.id}">${esc(f.props.tingkat||'')} — ${esc(displayName(f))}</option>`).join('')}</select>
      ${wil.length ? '' : '<div class="hint">Gambar batas dusun/RT dulu agar laporan bisa dibuat per wilayah.</div>'}</div>
    <div class="f"><label class="lb">Isi Laporan</label><div class="chips">${sec.map(([k,l]) => `<label class="chip"><input type="checkbox" name="sec" value="${k}" checked> ${l}</label>`).join('')}</div></div>
    <div class="f half"><label class="lb">Jabatan Penandatangan</label><input class="input" name="jabatan" value="Kepala Desa"></div>
    <div class="f half"><label class="lb">Nama Penandatangan</label><input class="input" name="ttd" placeholder="(kosongkan bila diisi tangan)"></div>
  </div></div><div class="modal-foot"><button type="button" class="btn outline" onclick="closeModal()">Batal</button><button class="btn" type="submit">📑 Buat Laporan</button></div></form>`);
  $('#rpForm').onsubmit = e => {
    e.preventDefault(); const fd = new FormData(e.target);
    const html = buildReport({wil:fd.get('wil'), sec:fd.getAll('sec'), jabatan:fd.get('jabatan'), ttd:fd.get('ttd')});
    const w = window.open('', '_blank');
    if (!w) return alert('Jendela laporan diblokir browser. Izinkan pop-up untuk situs ini lalu coba lagi.');
    w.document.open(); w.document.write(html); w.document.close();
    closeModal();
  };
};
function buildReport(o){
  const W = o.wil ? features.find(f => f.id === o.wil) : null;
  const poly = W ? W.geometry.coordinates : null;
  const inside = f => !poly || featInside(f, poly);
  const sel = l => features.filter(f => f.layer === l && inside(f));
  const lenOf = f => poly ? lengthInside(f, poly) : featLength(f);
  const has = k => o.sec.includes(k);
  const T = (heads, rows) => rows.length ? `<table><thead><tr>${heads.map(h => `<th>${h}</th>`).join('')}</tr></thead><tbody>${rows.map(r => `<tr>${r.map(c => `<td>${c}</td>`).join('')}</tr>`).join('')}</tbody></table>` : '<p class="nil">Tidak ada data.</p>';
  const jalan = sel('jalan'), jemb = sel('jembatan'), rumah = PUBLIC_MODE ? [] : sel('rumah'), fas = sel('fasilitas'), wis = sel('wisata'),
        rawan = sel('rawan'), evak = sel('evakuasi'), tk = sel('titik_kumpul'), sungai = sel('sungai');
  const jiwa = rumah.reduce((s,f) => s + (Number(f.props.jiwa)||0), 0);
  const rtlh = rumah.filter(f => f.props.status === 'Tidak Layak Huni');
  const km = k => jalan.filter(f => !k || f.props.kondisi === k).reduce((s,f) => s + lenOf(f), 0)/1000;
  const nama = W ? `${W.props.tingkat || ''} ${displayName(W)}`.trim() : `Seluruh ${NAMA_DESA}`;
  let n = 0; const sub = t => `<h2>${++n}. ${t}</h2>`;
  let b = '';
  if (has('ringkas')){
    const rows = [
      ['Luas wilayah', W ? fmt(featArea(W)/10000, 2) + ' ha' : (features.find(f => f.layer === 'batas' && f.props.tingkat === 'Desa') ? fmt(featArea(features.find(f => f.layer === 'batas' && f.props.tingkat === 'Desa'))/10000, 2) + ' ha' : '-')],
      ['Panjang jalan', `${fmt(km(),2)} km (baik ${fmt(km('Baik'),2)} · sedang ${fmt(km('Sedang'),2)} · rusak ${fmt(km('Rusak'),2)} km)`],
      ['Jembatan', `${jemb.length} unit (rusak ${jemb.filter(f => f.props.kondisi === 'Rusak').length})`],
      ['Sungai / saluran', `${sungai.length} ruas, ${sungai.filter(f => f.props.rawan_banjir === 'Ya').length} rawan banjir`],
      ['Fasilitas umum', `${fas.length} unit (rusak ${fas.filter(f => f.props.kondisi === 'Rusak').length})`],
      ['Usaha / objek wisata', `${wis.length} (${fmt(wis.reduce((s,f) => s + (Number(f.props.kamar)||0), 0))} kamar)`],
      ['Titik kumpul evakuasi', `${tk.length} lokasi, kapasitas ${fmt(tk.reduce((s,f) => s + (Number(f.props.kapasitas)||0), 0))} orang`]];
    if (!PUBLIC_MODE) rows.splice(1, 0, ['Rumah / Kepala Keluarga', `${rumah.length} KK, ${fmt(jiwa)} jiwa`], ['Rumah tidak layak huni', `${rtlh.length} rumah`],
      ['Rumah tanpa listrik', `${rumah.filter(f => f.props.listrik === 'Tidak').length} rumah`], ['KK penerima bantuan', `${rumah.filter(f => (f.props.bantuan||[]).length).length} KK`], ['KK dengan warga rentan', `${rumah.filter(f => (f.props.rentan||[]).length).length} KK`]);
    b += sub('Ringkasan') + `<table class="kv">${rows.map(r => `<tr><th>${r[0]}</th><td>${esc(r[1])}</td></tr>`).join('')}</table>`;
  }
  if (has('prioritas')){
    b += sub('Infrastruktur Rusak — Prioritas Perbaikan');
    b += '<h3>Jalan rusak</h3>' + T(['No','Nama Jalan','Jenis','Lebar (m)','Panjang (m)','Keterangan'], jalan.filter(f => f.props.kondisi === 'Rusak').sort((a,b) => lenOf(b)-lenOf(a)).map((f,i) => [i+1, esc(f.props.nama), esc(f.props.jenis||'-'), f.props.lebar||'-', fmt(lenOf(f)), esc(f.props.keterangan||'')]));
    b += '<h3>Jembatan rusak</h3>' + T(['No','Nama Jembatan','Material','Panjang (m)','Tahun','Keterangan'], jemb.filter(f => f.props.kondisi === 'Rusak').map((f,i) => [i+1, esc(f.props.nama), esc(f.props.material||'-'), f.props.panjang||'-', f.props.tahun||'-', esc(f.props.keterangan||'')]));
    b += '<h3>Fasilitas umum rusak</h3>' + T(['No','Nama','Jenis','Keterangan'], fas.filter(f => f.props.kondisi === 'Rusak').map((f,i) => [i+1, esc(f.props.nama), esc(f.props.jenis||'-'), esc(f.props.keterangan||'')]));
  }
  if (has('rtlh') && !PUBLIC_MODE){
    b += sub(`Daftar Rumah Tidak Layak Huni (${rtlh.length})`) + T(['No','Kepala Keluarga','RT/RW','Alamat','Jiwa','Bantuan Diterima','Warga Rentan'],
      rtlh.sort((a,b) => String(a.props.rt+a.props.rw).localeCompare(String(b.props.rt+b.props.rw), 'id', {numeric:true})).map((f,i) => [i+1, esc(f.props.kk), `${esc(f.props.rt||'-')}/${esc(f.props.rw||'-')}`, esc(f.props.alamat||''), f.props.jiwa||'-', esc(fmtVal(f.props.bantuan)||'Belum ada'), esc(fmtVal(f.props.rentan)||'-')]));
  }
  if (has('bantuan') && !PUBLIC_MODE){
    b += sub('Penerima Bantuan') + T(['Program','Jumlah KK'], OPS_BANTUAN.map(p => [p, rumah.filter(f => (f.props.bantuan||[]).includes(p)).length]));
    const blm = rtlh.filter(f => !(f.props.bantuan||[]).length);
    b += `<h3>Rumah tidak layak huni yang belum menerima bantuan (${blm.length})</h3>` + T(['No','Kepala Keluarga','RT/RW','Jiwa'], blm.map((f,i) => [i+1, esc(f.props.kk), `${esc(f.props.rt||'-')}/${esc(f.props.rw||'-')}`, f.props.jiwa||'-']));
  }
  if (has('rentan') && !PUBLIC_MODE){
    b += sub('Warga Rentan') + T(['Kategori','Jumlah KK'], OPS_RENTAN.map(p => [p, rumah.filter(f => (f.props.rentan||[]).includes(p)).length]));
    const tinggi = sel('rawan').filter(z => z.props.risiko === 'Tinggi');
    const prior = rumah.filter(r => (r.props.rentan||[]).length && tinggi.some(z => inPolygon(r.geometry.coordinates, z.geometry.coordinates)));
    b += `<h3>KK rentan di zona risiko tinggi — prioritas evakuasi (${prior.length})</h3>` + T(['No','Kepala Keluarga','RT/RW','Kerentanan','Zona'], prior.map((f,i) => [i+1, esc(f.props.kk), `${esc(f.props.rt||'-')}/${esc(f.props.rw||'-')}`, esc(fmtVal(f.props.rentan)), esc(tinggi.filter(z => inPolygon(f.geometry.coordinates, z.geometry.coordinates)).map(z => z.props.nama).join(', '))]));
  }
  if (has('fasum')){
    b += sub('Fasilitas Umum & Pariwisata') + '<h3>Fasilitas umum</h3>' + T(['No','Nama','Jenis','Kondisi','Pengelola'], fas.map((f,i) => [i+1, esc(f.props.nama), esc(f.props.jenis||'-'), esc(f.props.kondisi||'-'), esc(f.props.pengelola||'')]))
      + '<h3>Pariwisata</h3>' + T(['No','Nama','Jenis','Kamar','Kontak'], wis.map((f,i) => [i+1, esc(f.props.nama), esc(f.props.jenis||'-'), f.props.kamar||'-', esc(f.props.kontak||'')]));
  }
  if (has('bencana')){
    const kap = tk.reduce((s,f) => s + (Number(f.props.kapasitas)||0), 0);
    b += sub('Kebencanaan & Evakuasi') + '<h3>Zona rawan bencana</h3>' + T(['No','Nama Zona','Jenis','Risiko','Luas (ha)'].concat(PUBLIC_MODE ? [] : ['Rumah','Jiwa']),
        rawan.map((f,i) => { const w = isiWilayah(f); return [i+1, esc(f.props.nama), esc(f.props.jenis||'-'), esc(f.props.risiko||'-'), fmt(featArea(f)/10000,2)].concat(PUBLIC_MODE ? [] : [w.rumah, w.jiwa]); }))
      + '<h3>Titik kumpul</h3>' + T(['No','Nama','Jenis Lokasi','Kapasitas'], tk.map((f,i) => [i+1, esc(f.props.nama), esc(f.props.jenis||'-'), f.props.kapasitas||'-']))
      + '<h3>Jalur evakuasi</h3>' + T(['No','Nama Jalur','Jenis','Tujuan','Panjang (m)'], evak.map((f,i) => [i+1, esc(f.props.nama), esc(f.props.jenis||'-'), esc(f.props.tujuan||''), fmt(lenOf(f))]))
      + (PUBLIC_MODE ? '' : `<p class="note">Kapasitas titik kumpul: <b>${fmt(kap)}</b> orang · jumlah jiwa terdata: <b>${fmt(jiwa)}</b> ${kap < jiwa ? `→ <b style="color:#b91c1c">kurang ${fmt(jiwa-kap)} orang</b>` : '→ mencukupi'}.</p>`);
  }
  const tgl = tglID(new Date(), false);
  return `<!DOCTYPE html><html lang="id"><head><meta charset="utf-8"><title>Laporan ${esc(nama)}</title><style>
    @page{size:A4;margin:16mm 14mm}body{font-family:"Times New Roman",serif;font-size:11pt;color:#000;margin:0}
    .kop{text-align:center;border-bottom:3px double #000;padding-bottom:6px;margin-bottom:12px}.kop .a{font-size:12pt;font-weight:bold}.kop .b{font-size:15pt;font-weight:bold}.kop .c{font-size:10pt}
    h1{font-size:13pt;text-align:center;margin:10px 0 2px;text-transform:uppercase}.meta{text-align:center;font-size:10pt;margin-bottom:14px}
    h2{font-size:12pt;margin:16px 0 6px;border-bottom:1px solid #000}h3{font-size:11pt;margin:10px 0 4px}
    table{width:100%;border-collapse:collapse;font-size:10pt;margin-bottom:6px;page-break-inside:auto}th,td{border:1px solid #000;padding:3px 5px;text-align:left;vertical-align:top}th{background:#e5e7eb}
    table.kv th{width:38%;background:#f3f4f6}tr{page-break-inside:avoid}.nil{font-style:italic;color:#444;margin:2px 0 8px}.note{font-size:10pt}
    .ttd{margin-top:30px;display:flex;justify-content:flex-end}.ttd div{text-align:center;width:60mm}.ttd .sp{height:22mm}
    .bar{position:sticky;top:0;background:#0f766e;color:#fff;padding:8px 12px;font-family:sans-serif;display:flex;gap:10px;align-items:center}.bar button{padding:6px 12px;font-weight:bold;cursor:pointer}
    @media print{.bar{display:none}}.wrap{padding:10px 4mm}</style></head><body>
    <div class="bar"><span style="flex:1">Laporan siap. Tekan <b>Cetak / Simpan PDF</b> lalu pilih "Simpan sebagai PDF".</span><button onclick="print()">🖨️ Cetak / Simpan PDF</button></div>
    <div class="wrap"><div class="kop"><div class="a">PEMERINTAH KABUPATEN ${esc(CFG.KABUPATEN.toUpperCase())}</div><div class="a">KECAMATAN ${esc(CFG.KECAMATAN.toUpperCase())}</div><div class="b">${esc(NAMA_DESA.toUpperCase())}</div><div class="c">Provinsi ${esc(CFG.PROVINSI)}</div></div>
    <h1>Laporan Data Wilayah</h1><div class="meta">${esc(nama)} · Keadaan per ${tgl}</div>
    ${b}
    <p class="note" style="margin-top:14px">Sumber: Sistem Informasi Geografis ${esc(NAMA_DESA)} (hasil survei lapangan). Panjang dan luas dihitung otomatis dari peta.${features.some(f => f.props.osm_id) ? ' Sebagian data bersumber dari © kontributor OpenStreetMap (ODbL).' : ''}</p>
    <div class="ttd"><div>${esc(NAMA_DESA.replace(/^Desa\s+/i,''))}, ${tgl}<br>${esc(o.jabatan || 'Kepala Desa')}<div class="sp"></div><b><u>${esc(o.ttd || '(.................................)')}</u></b></div></div></div></body></html>`;
}

/* ---------- Ekspor ---------- */
function selectedFeatures(){ const l = $('#exportLayer').value; return (l === 'all' ? features : features.filter(f => f.layer === l)).filter(f => availLayers().includes(f.layer)); }
function suffix(){ const l = $('#exportLayer').value; return l === 'all' ? 'semua' : l; }
function privOut(f, k){ return isAdmin() && privCache[f.id] ? privCache[f.id][k] || '' : f.props[k + '_mask'] || ''; }
$('#btnExportGeo').onclick = async () => {
  const sel = selectedFeatures(); if (!sel.length) return toast('Tidak ada data untuk diekspor');
  const links = {};
  if ($('#exportFoto').checked && !PUBLIC_MODE){
    const paths = sel.flatMap(f => getFotos(f).map(x => x.p)).filter(isPath);
    if (paths.length){ showLoading(true, 'Menyiapkan link foto…');
      try { const {data, error} = await sb.storage.from(BUCKET).createSignedUrls(paths, 7*24*3600); if (error) throw error; data.forEach(d => { if (d.signedUrl) links[d.path] = d.signedUrl; }); }
      catch(e){ dbErr(e, 'membuat link foto'); } finally { showLoading(false); } }
  }
  const fc = {type:'FeatureCollection', name:'Data GIS ' + NAMA_DESA, features: sel.map(f => {
    const p = {id:f.id, layer:f.layer};
    SCHEMA[f.layer].fields.forEach(fd => {
      if (fd.t === 'photos'){ if ($('#exportFoto').checked && !PUBLIC_MODE) p.fotos = getFotos(f).map(x => links[x.p] || x.p).join(' | '); return; }
      if (fd.t === 'private'){ p[fd.k] = privOut(f, fd.k); return; }
      p[fd.k] = fmtVal(f.props[fd.k]);
    });
    if (f.geometry.type === 'LineString') p.panjang_m = Math.round(featLength(f));
    if (f.geometry.type === 'Polygon') p.luas_ha = Math.round(featArea(f)/100)/100;
    if (f.updated_at) p.diubah = f.updated_at;
    return {type:'Feature', properties:p, geometry:f.geometry};
  })};
  download(`gis_${today()}_${suffix()}.geojson`, JSON.stringify(fc), 'application/geo+json');
  toast(`${fc.features.length} data diekspor`);
};
function rowsFor(layer){
  return features.filter(f => f.layer === layer).map(f => {
    const r = {};
    SCHEMA[layer].fields.forEach(fd => { const lbl = fd.l.replace(/ \(.*\)$/,'');
      r[lbl] = fd.t === 'photos' ? getFotos(f).length + ' foto' : fd.t === 'private' ? privOut(f, fd.k) : fmtVal(f.props[fd.k]); });
    if (f.geometry.type === 'LineString') r['Panjang (m)'] = Math.round(featLength(f));
    else if (f.geometry.type === 'Polygon'){ r['Luas (ha)'] = Math.round(featArea(f)/100)/100; if (!PUBLIC_MODE){ const w = isiWilayah(f); r['Jumlah Rumah'] = w.rumah; r['Jumlah Jiwa'] = w.jiwa; r['Rumah Tidak Layak Huni'] = w.rtlh; } }
    else { r['Lintang'] = f.geometry.coordinates[1]; r['Bujur'] = f.geometry.coordinates[0]; }
    if (f.updated_at && !PUBLIC_MODE){ r['Diperbarui'] = tglID(f.updated_at); r['Oleh'] = f.updated_by || ''; }
    return r;
  });
}
const exportLayers = () => { const l = $('#exportLayer').value; return l === 'all' ? availLayers() : [l]; };
$('#btnExportXlsx').onclick = () => {
  if (typeof XLSX === 'undefined') return alert('Library Excel belum termuat (perlu internet). Gunakan Ekspor CSV.');
  const wb = XLSX.utils.book_new(); let n = 0;
  exportLayers().forEach(l => { const rows = rowsFor(l); n += rows.length;
    XLSX.utils.book_append_sheet(wb, rows.length ? XLSX.utils.json_to_sheet(rows) : XLSX.utils.aoa_to_sheet([['Belum ada data']]), SCHEMA[l].label.slice(0,31)); });
  if (!n) return toast('Tidak ada data untuk diekspor');
  XLSX.writeFile(wb, `laporan_gis_${today()}_${suffix()}.xlsx`); toast('File Excel diunduh');
};
$('#btnExportCsv').onclick = () => {
  let n = 0;
  exportLayers().forEach(l => { const rows = rowsFor(l); if (!rows.length) return; n += rows.length;
    const heads = Object.keys(rows[0]), q = v => `"${String(v ?? '').replace(/"/g,'""')}"`;
    download(`${l}_${today()}.csv`, '﻿' + [heads.map(q).join(';'), ...rows.map(r => heads.map(h => q(r[h])).join(';'))].join('\r\n'), 'text/csv;charset=utf-8'); });
  toast(n ? 'File CSV diunduh' : 'Tidak ada data untuk diekspor');
};

/* ---------- Impor ---------- */
function inferLayer(geom, p){
  if (p.layer && SCHEMA[p.layer]) return p.layer;
  if (geom.type === 'Polygon') return p.risiko ? 'rawan' : 'batas';
  if (geom.type === 'Point'){ if (p.kk || p.jiwa || p.rt) return 'rumah'; if (p.kapasitas) return 'titik_kumpul'; if (p.kamar || EMOJI_WISATA[p.jenis]) return 'wisata'; if (EMOJI_FASILITAS[p.jenis]) return 'fasilitas'; return 'jembatan'; }
  if (/evakuasi/i.test((p.nama||'') + (p.jenis||''))) return 'evakuasi';
  return (p.rawan_banjir || /sungai|kali|saluran/i.test((p.jenis||'') + ' ' + (p.nama||''))) ? 'sungai' : 'jalan';
}
$('#importFile').onchange = e => {
  const file = e.target.files[0]; if (!file) return;
  const r = new FileReader();
  r.onload = () => {
    try {
      const gj = JSON.parse(r.result);
      const list = gj.type === 'FeatureCollection' ? gj.features : gj.type === 'Feature' ? [gj] : [];
      const as = $('#importAs').value; let skip = 0; const rows = [];
      list.forEach(ft => {
        const g = ft.geometry, p = {...(ft.properties || {})};
        if (!g){ skip++; return; }
        const parts = g.type === 'MultiLineString' ? g.coordinates.map(c => ({type:'LineString', coordinates:c}))
          : g.type === 'MultiPoint' ? g.coordinates.map(c => ({type:'Point', coordinates:c}))
          : g.type === 'MultiPolygon' ? g.coordinates.map(c => ({type:'Polygon', coordinates:c}))
          : ['LineString','Point','Polygon'].includes(g.type) ? [g] : [];
        if (!parts.length){ skip++; return; }
        parts.forEach(geom => {
          const c2 = c => c.slice(0,2);
          geom = {type:geom.type, coordinates: geom.type === 'Point' ? c2(geom.coordinates) : geom.type === 'Polygon' ? geom.coordinates.map(r => r.map(c2)) : geom.coordinates.map(c2)};
          const layer = as === 'auto' ? inferLayer(geom, p) : as;
          const need = {Line:'LineString', Point:'Point', Polygon:'Polygon'}[SCHEMA[layer].geom];
          if (geom.type !== need){ skip++; return; }
          const props = {}, priv = {};
          SCHEMA[layer].fields.forEach(fd => {
            const v = p[fd.k];
            if (fd.t === 'private'){ const s = String(v ?? '').trim(); if (s && !s.includes('*')){ priv[fd.k] = s; props[fd.k + '_mask'] = fd.k === 'nik' ? maskNik(s) : maskHp(s); } else props[fd.k + '_mask'] = s.includes('*') ? s : ''; return; }
            if (fd.t === 'multi'){ props[fd.k] = Array.isArray(v) ? v : String(v ?? '').split(',').map(x => x.trim()).filter(Boolean); return; }
            if (fd.t === 'photos'){
              let arr = Array.isArray(v) ? v : (typeof v === 'string' && v ? v.split('|').map(x => ({p:x.trim(), t:''})) : []);
              if (p.foto && typeof p.foto === 'string') arr.push({p:p.foto, t:''});
              props.fotos = arr.map(x => typeof x === 'string' ? {p:x, t:''} : x).filter(x => x && x.p && (isPath(x.p) || x.p.startsWith('data:')));
              return; }
            props[fd.k] = v ?? '';
          });
          if (!props.nama && !props.kk){ const nm = p.name || p.NAMA || p.Nama || p.NAMOBJ || ''; if (layer === 'rumah') props.kk = nm; else props.nama = nm; }
          rows.push({tmp:'tmp-' + uid(), row:{layer, geometry:geom, props}, priv});
        });
      });
      if (!rows.length) return alert(`Tidak ada data yang bisa diimpor${skip ? ` (${skip} dilewati)` : ''}.`);
      const count = {}; rows.forEach(x => count[x.row.layer] = (count[x.row.layer]||0) + 1);
      if (!confirm(`Tambahkan ${rows.length} data ke database?\n\n${Object.entries(count).map(([l,n]) => `• ${SCHEMA[l].label}: ${n}`).join('\n')}${skip ? `\n\n(${skip} dilewati karena jenis geometri tidak cocok)` : ''}`)) return;
      mutate({t:'insertMany', rows});
      const all = Object.values(featureLayers); if (all.length) map.fitBounds(L.featureGroup(all).getBounds(), {padding:[40,40]});
      toast(`${rows.length} data diimpor${navigator.onLine ? '' : ' (dikirim saat ada sinyal)'}`);
    } catch(err){ alert('File tidak valid. Pastikan formatnya GeoJSON.\n' + err.message); }
    finally { e.target.value = ''; }
  };
  r.readAsText(file);
};

/* ---------- Peta offline & gambar ---------- */
function tileXY(lat, lng, z){ const n = 2**z, x = Math.floor((lng+180)/360*n), r = lat*Math.PI/180, y = Math.floor((1 - Math.log(Math.tan(r) + 1/Math.cos(r))/Math.PI)/2*n); return [x, y]; }
$('#btnOfflineTiles').onclick = async () => {
  if (!('serviceWorker' in navigator) || location.protocol !== 'https:') return alert('Peta offline hanya bisa dipakai saat aplikasi dibuka lewat alamat https:// (misalnya GitHub Pages).');
  if (!navigator.serviceWorker.controller) return alert('Fitur offline sedang disiapkan. Muat ulang halaman sekali, lalu coba lagi.');
  const b = map.getBounds(), z0 = Math.max(13, map.getZoom() - 1), z1 = Math.min(19, map.getZoom() + 3);
  const urls = [];
  for (let z=z0; z<=z1; z++){ const [x0, y0] = tileXY(b.getNorth(), b.getWest(), z), [x1, y1] = tileXY(b.getSouth(), b.getEast(), z);
    for (let x=x0; x<=x1; x++) for (let y=y0; y<=y1; y++) urls.push(currentBaseUrl.replace('{z}', z).replace('{x}', x).replace('{y}', y)); }
  if (urls.length > 3000) return alert(`Area terlalu luas (${urls.length} potongan peta). Perbesar (zoom in) peta ke area kerja lalu coba lagi.`);
  if (!confirm(`Simpan ${urls.length} potongan peta (±${Math.ceil(urls.length*0.025)} MB) untuk area ini, zoom ${z0}–${z1}?`)) return;
  let done = 0, fail = 0; showLoading(true, 'Menyimpan peta offline…');
  const worker = async () => { while (urls.length){ const u = urls.shift(); try { await fetch(u, {mode:'cors'}); } catch(e){ fail++; } done++; if (done % 20 === 0) $('#loadingText').textContent = `Menyimpan peta offline… ${done}`; } };
  await Promise.all(Array.from({length:6}, worker));
  showLoading(false); toast(`Peta offline tersimpan (${done - fail} potongan${fail ? `, ${fail} gagal` : ''})`, 4000);
};
let shooter = null;
try { if (L.simpleMapScreenshoter) shooter = L.simpleMapScreenshoter({hidden:true, mimeType:'image/png'}).addTo(map); } catch(e){}
$('#btnShot').onclick = () => {
  if (!shooter) return alert('Fitur simpan gambar belum termuat (perlu internet). Gunakan Cetak Peta Resmi.');
  toast('Membuat gambar peta…');
  shooter.takeScreen('blob', {}).then(blob => { download(`peta_${today()}.png`, blob); toast('Gambar peta diunduh'); }).catch(err => alert('Gagal membuat gambar: ' + err));
};
if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(e => console.warn('SW', e));

/* ---------- Login, peran, mode publik ---------- */
let currentUid = null;
async function loadRole(){
  try {
    const {data, error} = await sb.from('profiles').select('role').eq('id', USER.id).maybeSingle();
    if (error) throw error;
    const r = (data && data.role) || 'none';
    localStorage.setItem(ROLE_KEY, JSON.stringify({id:USER.id, role:r}));
    return r;
  } catch(e){
    const c = JSON.parse(localStorage.getItem(ROLE_KEY) || 'null');
    if (c && c.id === USER.id) return c.role;
    if (/profiles/.test(e.message || '')) alert('Database belum diperbarui ke versi 2.\nJalankan file setup-supabase-v2.sql di Supabase → SQL Editor.');
    return 'none';
  }
}
async function enterApp(session){
  if (currentUid === session.user.id) return;
  currentUid = session.user.id;
  USER = session.user; PUBLIC_MODE = false;
  loadQueue();
  $('#loginScreen').classList.add('hidden');
  ROLE = await loadRole();
  applyRoleUI();
  if (ROLE === 'none') alert('Akun Anda belum memiliki peran.\nMinta admin menetapkan peran Anda di menu Admin → Pengguna.');
  await loadAll();
  subscribeRealtime(); flush();
  if (typeof loadWarga === 'function') loadWarga();
  if (isAdmin()){ const last = localStorage.getItem('webgis_lastbackup'); if (!last || Date.now() - new Date(last) > 7*864e5) setTimeout(() => toast('💾 Pengingat: sudah lebih dari 7 hari sejak cadangan terakhir. Buka menu Admin → Unduh Cadangan.', 6000), 2500); }
}
function enterPublic(){
  PUBLIC_MODE = true; USER = null; ROLE = 'publik'; currentUid = null; queue = [];
  if (channel){ sb.removeChannel(channel); channel = null; }
  $('#loginScreen').classList.add('hidden');
  applyRoleUI(); loadAll();
}
function showLogin(){
  if (typeof keluarga !== 'undefined'){ keluarga = []; penduduk = []; kkPriv = {}; nikPriv = {}; }
  currentUid = null; USER = null; ROLE = 'none'; PUBLIC_MODE = false; privCache = {}; queue = [];
  if (channel){ sb.removeChannel(channel); channel = null; }
  features = []; applyRoleUI(); render();
  $('#loginPass').value = '';
  $('#loginScreen').classList.remove('hidden');
}

buildSidebar(); render();
if (!sb){
  $('#loginBox').classList.add('setup-box');
  $('#loginBox').innerHTML = !CONFIGURED ? `<div style="font-size:34px">⚙️</div><h2>Aplikasi belum disambungkan ke database</h2>
    <p>Buka file <code>config.js</code> dengan Notepad, lalu isi:</p>
    <p><code>SUPABASE_URL: 'ISI_PROJECT_URL'</code><br><code>SUPABASE_KEY: 'ISI_ANON_KEY'</code></p>
    <p>Nilainya ada di Supabase → <b>Project Settings → API</b>. Simpan, unggah ulang ke GitHub, lalu muat ulang halaman.</p>`
    : `<div style="font-size:34px">📡</div><h2>Tidak bisa memuat aplikasi</h2><p>Library Supabase gagal dimuat. Periksa koneksi internet lalu muat ulang halaman.</p>`;
} else {
  if (new URLSearchParams(location.search).has('publik')) enterPublic();
  sb.auth.onAuthStateChange((event, session) => {
    setTimeout(() => {
      if (PUBLIC_MODE && event !== 'SIGNED_IN') return;
      if (session) enterApp(session); else if (event === 'SIGNED_OUT' || event === 'INITIAL_SESSION') showLogin();
    }, 0);
  });
  $('#loginForm').onsubmit = async e => {
    e.preventDefault();
    const btn = $('#loginBtn'); btn.disabled = true; btn.textContent = 'Memeriksa…'; $('#loginErr').textContent = '';
    const {error} = await sb.auth.signInWithPassword({email:$('#loginEmail').value.trim(), password:$('#loginPass').value});
    btn.disabled = false; btn.textContent = 'Masuk';
    if (error) $('#loginErr').textContent = /Invalid login/i.test(error.message) ? 'Email atau kata sandi salah.'
      : /Email not confirmed/i.test(error.message) ? 'Email belum dikonfirmasi. Minta admin mencentang "Auto Confirm User".'
      : isNetErr(error) ? 'Tidak ada koneksi internet.' : error.message;
    else if (PUBLIC_MODE){ PUBLIC_MODE = false; history.replaceState(null, '', location.pathname); }
  };
  $('#btnPublic').onclick = () => { history.replaceState(null, '', location.pathname + '?publik'); enterPublic(); };
  $('#btnLoginPublic').onclick = () => { $('#loginScreen').classList.remove('hidden'); };
  $('#btnLogout').onclick = async () => {
    const n = queue.length;
    if (!confirm(n ? `Masih ada ${n} perubahan yang belum terkirim.\nPerubahan tetap tersimpan di perangkat ini dan akan dikirim saat Anda masuk lagi dengan akun yang sama.\n\nKeluar sekarang?` : 'Keluar dari aplikasi?')) return;
    await sb.auth.signOut();
  };
}
window.__appReady = true;
