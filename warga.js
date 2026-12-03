/* =====================================================================
   DATA KELUARGA & ANGGOTA (Dukcapil)
   - Admin mengimpor data Dukcapil (Excel/CSV) → daftar keluarga & anggota
   - Petugas tinggal mem-pin lokasi rumah tiap keluarga
   - NIK & No. KK lengkap hanya untuk admin; petugas melihat tersamar
   - Pimpinan hanya melihat angka rekap (statistik)
   ===================================================================== */
let keluarga = [], penduduk = [], kkPriv = {}, nikPriv = {};
let wargaNotReady = false, demoData = null;
const WARGA_CACHE = 'webgis_warga_v1';
const OPS_HUBUNGAN = ['Kepala Keluarga','Suami','Istri','Anak','Menantu','Cucu','Orang Tua','Mertua','Famili Lain','Pembantu','Lainnya'];
const OPS_PENDIDIKAN = ['Tidak/Belum Sekolah','Belum Tamat SD/Sederajat','Tamat SD/Sederajat','SLTP/Sederajat','SLTA/Sederajat','Diploma I/II','Akademi/Diploma III/S. Muda','Diploma IV/Strata I','Strata II','Strata III'];
const OPS_AGAMA = ['Islam','Kristen','Katolik','Hindu','Buddha','Khonghucu','Kepercayaan'];
const OPS_KAWIN = ['Belum Kawin','Kawin','Cerai Hidup','Cerai Mati'];
const OPS_DISAB = ['Tidak','Fisik','Netra','Rungu/Wicara','Mental/Jiwa','Intelektual','Ganda'];
const OPS_KERJA = ['Belum/Tidak Bekerja','Mengurus Rumah Tangga','Pelajar/Mahasiswa','Pensiunan','Petani/Pekebun','Nelayan/Perikanan','Peternak','Pedagang','Wiraswasta','Karyawan Swasta','Karyawan Honorer','Buruh Harian Lepas','Buruh Tani/Perkebunan','Pegawai Negeri Sipil','TNI','Polri','Guru','Tukang','Sopir','Pemandu Wisata','Lainnya'];
const HUB_ORDER = h => { const i = OPS_HUBUNGAN.indexOf(h); return i < 0 ? 99 : i; };

const umurDari = t => { if (!t) return null; const d = new Date(t), n = new Date(); if (isNaN(d)) return null;
  let a = n.getFullYear() - d.getFullYear(); if (n.getMonth() < d.getMonth() || (n.getMonth() === d.getMonth() && n.getDate() < d.getDate())) a--; return a; };
const anggotaOf = kid => penduduk.filter(p => p.keluarga_id === kid).sort((a,b) => HUB_ORDER(a.hubungan) - HUB_ORDER(b.hubungan) || String(a.tgl_lahir||'').localeCompare(String(b.tgl_lahir||'')));
const rumahAda = id => !!id && features.some(f => f.id === id);
const normTxt = s => String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
const padRt = v => { v = String(v ?? '').trim(); return /^\d{1,2}$/.test(v) ? v.padStart(2, '0') : v; };
function autoRentan(members){
  const r = new Set();
  members.forEach(p => { const u = umurDari(p.tgl_lahir); if (u !== null && u >= 60) r.add('Lansia'); if (u !== null && u < 5) r.add('Balita'); if (p.disabilitas && p.disabilitas !== 'Tidak') r.add('Disabilitas'); });
  return [...r];
}
const kkShow = k => isAdmin() && kkPriv[k.id] ? kkPriv[k.id] : (k.kk_mask || '-');
const nikShow = p => isAdmin() && nikPriv[p.id] ? nikPriv[p.id] : (p.nik_mask || '-');

/* ---------- Memuat data ---------- */
async function fetchAllRows(table, cols){
  const all = [], step = 1000;
  for (let from=0;;from+=step){
    const {data, error} = await sb.from(table).select(cols).range(from, from+step-1);
    if (error) throw error;
    all.push(...data); if (data.length < step) break;
  }
  return all;
}
async function loadWarga(){
  if (!sb || PUBLIC_MODE || !USER) return;
  fetchDemo();
  if (!canEdit()){ keluarga = []; penduduk = []; return; }
  try {
    const [k, p] = await Promise.all([fetchAllRows('keluarga', '*'), fetchAllRows('penduduk', '*')]);
    keluarga = k; penduduk = p; wargaNotReady = false;
    if (isAdmin()){
      const [kp, pp] = await Promise.all([fetchAllRows('keluarga_pribadi', 'keluarga_id,no_kk'), fetchAllRows('penduduk_pribadi', 'penduduk_id,nik')]);
      kkPriv = {}; kp.forEach(r => kkPriv[r.keluarga_id] = r.no_kk || '');
      nikPriv = {}; pp.forEach(r => nikPriv[r.penduduk_id] = r.nik || '');
    }
    queue.forEach(op => { if (op.t === 'link' || op.t === 'unlink') applyLocal(op); });
    try { localStorage.setItem(WARGA_CACHE + '_' + USER.id, JSON.stringify({at:new Date().toISOString(), keluarga, penduduk})); } catch(e){}
  } catch(e){
    if (isNetErr(e)){
      try { const c = JSON.parse(localStorage.getItem(WARGA_CACHE + '_' + USER.id) || 'null'); if (c){ keluarga = c.keluarga; penduduk = c.penduduk; queue.forEach(op => { if (op.t === 'link' || op.t === 'unlink') applyLocal(op); }); } } catch(_){}
    } else if (/keluarga|penduduk/.test(e.message || '') && /does not exist|Could not find/i.test(e.message || '')) wargaNotReady = true;
    else dbErr(e, 'memuat data warga');
  }
  renderWarga(); render();
}
async function fetchDemo(){
  if (!sb || PUBLIC_MODE || !USER || !navigator.onLine) return;
  try { const {data, error} = await sb.rpc('statistik_penduduk'); if (!error){ demoData = data; renderStats(); } } catch(e){}
}
function onTabOpen(tab){ if (tab === 'warga') renderWarga(); if (tab === 'statistik' && USER && !PUBLIC_MODE) fetchDemo(); }

/* ---------- Tab Warga ---------- */
let wgLimit = 50;
function renderWarga(){
  const box = $('#wargaBox'); if (!box || !canEdit()) return;
  if (wargaNotReady){ box.innerHTML = `<div class="warn-box">Fitur data warga belum aktif di database.<br>Jalankan file <b>update-v2.2-warga.sql</b> di Supabase → SQL Editor, lalu muat ulang aplikasi.</div>`; return; }
  const jiwa = penduduk.length, mapped = keluarga.filter(k => rumahAda(k.rumah_id)).length;
  const rts = [...new Set(keluarga.map(k => `${k.rt||'-'}/${k.rw||'-'}`))].sort((a,b) => a.localeCompare(b, 'id', {numeric:true}));
  const keepQ = $('#wgSearch') ? $('#wgSearch').value : '', keepS = $('#wgStatus') ? $('#wgStatus').value : 'belum', keepR = $('#wgRt') ? $('#wgRt').value : '';
  box.className = '';
  box.innerHTML = `<h3 style="margin-top:2px">Data Keluarga</h3>
    <div class="cards">
      <div class="card"><div class="v">${fmt(keluarga.length)}</div><div class="l">Kepala keluarga (KK)</div></div>
      <div class="card"><div class="v">${fmt(jiwa)}</div><div class="l">Jiwa</div></div>
      <div class="card"><div class="v">${fmt(mapped)}</div><div class="l">KK sudah dipetakan</div></div>
      <div class="card"><div class="v">${fmt(keluarga.length - mapped)}</div><div class="l">KK belum dipetakan</div></div>
    </div>
    ${keluarga.length ? bar('Kemajuan pemetaan rumah', mapped, keluarga.length, '#16a34a', Math.round(mapped / keluarga.length * 100) + '%') : ''}
    <div class="btn-row">
      <button class="btn outline" id="wgAdd">➕ Tambah Keluarga</button>
      ${isAdmin() ? '<button class="btn" id="wgImport">📥 Impor Dukcapil</button>' : '<span></span>'}
    </div>
    <h3>Cari &amp; Pilih Keluarga</h3>
    <input id="wgSearch" class="input" placeholder="Nama kepala/anggota, alamat…" value="${esc(keepQ)}">
    <div class="wg-ctrl">
      <select id="wgStatus" class="input"><option value="belum">Belum dipetakan</option><option value="sudah">Sudah dipetakan</option><option value="semua">Semua</option></select>
      <select id="wgRt" class="input"><option value="">Semua RT/RW</option>${rts.map(r => `<option value="${esc(r)}">RT/RW ${esc(r)}</option>`).join('')}</select>
    </div>
    <div id="wgList"></div>
    ${!keluarga.length ? `<p class="muted">Belum ada data keluarga. ${isAdmin() ? 'Klik <b>Impor Dukcapil</b> untuk memasukkan data dari file Excel/CSV.' : 'Minta admin mengimpor data Dukcapil.'}</p>` : ''}`;
  $('#wgStatus').value = keepS; $('#wgRt').value = keepR;
  $('#wgAdd').onclick = () => openKeluargaForm();
  if ($('#wgImport')) $('#wgImport').onclick = openImportDukcapil;
  $('#wgSearch').oninput = () => { wgLimit = 50; renderWargaList(); };
  $('#wgStatus').onchange = $('#wgRt').onchange = () => { wgLimit = 50; renderWargaList(); };
  renderWargaList();
}
function renderWargaList(){
  const q = normTxt($('#wgSearch').value), st = $('#wgStatus').value, rt = $('#wgRt').value;
  let list = keluarga.filter(k => {
    const m = rumahAda(k.rumah_id);
    if (st === 'belum' && m) return false; if (st === 'sudah' && !m) return false;
    if (rt && `${k.rt||'-'}/${k.rw||'-'}` !== rt) return false;
    if (q){ const hay = normTxt([k.kepala, k.alamat, k.dusun, ...anggotaOf(k.id).map(p => p.nama)].join(' ')); if (!q.split(' ').every(w => hay.includes(w))) return false; }
    return true;
  }).sort((a,b) => `${a.rw}${a.rt}${a.kepala}`.localeCompare(`${b.rw}${b.rt}${b.kepala}`, 'id', {numeric:true}));
  const total = list.length; list = list.slice(0, wgLimit);
  $('#wgList').innerHTML = (total ? `<div class="muted" style="margin-bottom:4px">${fmt(total)} keluarga</div>` : '<div class="muted">Tidak ada keluarga yang cocok.</div>') +
    list.map(k => { const n = anggotaOf(k.id).length, m = rumahAda(k.rumah_id), lost = k.rumah_id && !m;
      return `<div class="list-row" data-kid="${k.id}" style="cursor:pointer"><div class="grow"><b>${esc(k.kepala)}</b><small>RT ${esc(k.rt||'-')}/RW ${esc(k.rw||'-')}${k.alamat ? ' · ' + esc(k.alamat) : ''} · ${n} jiwa</small></div>
        <span class="wg-status ${m ? 'on' : lost ? 'lost' : 'off'}">${m ? '📍 Dipetakan' : lost ? '⚠️ Rumah dihapus' : '⚪ Belum'}</span></div>`; }).join('') +
    (total > wgLimit ? `<button class="btn outline full" id="wgMore">Tampilkan lebih banyak (${fmt(total - wgLimit)} lagi)</button>` : '');
  $$('#wgList [data-kid]').forEach(el => el.onclick = () => openKeluarga(el.dataset.kid));
  if ($('#wgMore')) $('#wgMore').onclick = () => { wgLimit += 100; renderWargaList(); };
}

/* ---------- Detail keluarga ---------- */
function openKeluarga(id){
  const k = keluarga.find(x => x.id === id); if (!k) return toast('Data keluarga tidak ditemukan');
  const ang = anggotaOf(id), m = rumahAda(k.rumah_id);
  const head = `<table class="kv">
    <tr><td>Kepala Keluarga</td><td><b>${esc(k.kepala)}</b></td></tr>
    <tr><td>No. KK ${isAdmin() ? '🔓' : '🔒'}</td><td>${esc(kkShow(k))}</td></tr>
    <tr><td>Alamat</td><td>${esc([k.alamat, k.dusun].filter(Boolean).join(', ') || '-')}</td></tr>
    <tr><td>RT / RW</td><td>${esc(k.rt || '-')} / ${esc(k.rw || '-')}</td></tr>
    <tr><td>Sumber data</td><td>${k.sumber === 'dukcapil' ? 'Dukcapil' : 'Input manual'}</td></tr>
    <tr><td>Lokasi rumah</td><td>${m ? '<span class="wg-status on">📍 Sudah dipetakan</span>' : k.rumah_id ? '<span class="wg-status lost">⚠️ Titik rumah sudah dihapus</span>' : '<span class="wg-status off">⚪ Belum dipetakan</span>'}</td></tr></table>`;
  const rows = ang.map((p, i) => `<tr data-pid="${p.id}"><td>${i+1}</td><td><b>${esc(p.nama)}</b></td><td>${esc(nikShow(p))}</td><td>${esc(p.hubungan || '-')}</td><td>${esc(p.jk || '-')}</td><td>${umurDari(p.tgl_lahir) ?? '-'}</td><td>${esc(p.pendidikan || '-')}</td><td>${esc(p.pekerjaan || '-')}</td></tr>`).join('');
  const loc = m ? `<button class="btn outline" id="kfGo">🗺️ Lihat Rumah di Peta</button><button class="btn outline" id="kfUnlink">🔓 Lepas dari Titik Rumah</button>`
    : `<button class="btn" id="kfGps">📍 Pin di Lokasi Saya (GPS)</button><button class="btn outline" id="kfMap">🗺️ Pin di Peta</button><button class="btn outline" id="kfPick" style="grid-column:span 2">🔗 Pilih Rumah yang Sudah Ada di Peta</button>`;
  openModal('Keluarga ' + k.kepala, `<div class="modal-body">${head}
    <div class="btn-row">${loc}</div>
    <h3>Anggota Keluarga (${ang.length})</h3>
    <div class="tbl-wrap" style="max-height:none"><table class="dt"><thead><tr><th>#</th><th>Nama</th><th>NIK${isAdmin() ? '' : ' 🔒'}</th><th>Hubungan</th><th>JK</th><th>Umur</th><th>Pendidikan</th><th>Pekerjaan</th></tr></thead>
      <tbody>${rows || '<tr><td colspan="8" class="muted">Belum ada anggota.</td></tr>'}</tbody></table></div>
    <p class="muted">Klik baris anggota untuk mengubah.</p>
  </div><div class="modal-foot">
    ${isAdmin() ? '<button class="btn danger" id="kfDel">🗑️ Hapus KK</button>' : ''}
    <button class="btn outline" id="kfEdit">✏️ Ubah Data KK</button>
    <button class="btn" id="kfAddM">➕ Tambah Anggota</button></div>`, true);
  $$('[data-pid]').forEach(tr => tr.onclick = () => openAnggotaForm(id, tr.dataset.pid));
  $('#kfAddM').onclick = () => openAnggotaForm(id);
  $('#kfEdit').onclick = () => openKeluargaForm(id);
  if ($('#kfDel')) $('#kfDel').onclick = () => hapusKeluarga(id);
  const prefill = () => { const a = anggotaOf(id); return {kk:k.kepala, rt:k.rt || '', rw:k.rw || '', alamat:[k.alamat, k.dusun].filter(Boolean).join(', '), jiwa:a.length || '', rentan:autoRentan(a), bantuan:[], fotos:[]}; };
  if (m){
    $('#kfGo').onclick = () => { closeModal(); zoomTo(k.rumah_id); };
    $('#kfUnlink').onclick = () => { if (!confirm(`Lepaskan keluarga ${k.kepala} dari titik rumahnya?\nTitik rumah di peta tidak dihapus.`)) return;
      const old = k.rumah_id; mutate({t:'unlink', keluarga:[id]}); syncRumah(old); toast('Keluarga dilepas dari titik rumah'); openKeluarga(id); };
  } else {
    $('#kfGps').onclick = () => { closeModal();
      getPosition((lat, lng, acc) => { if (acc > 50) toast(`⚠️ Akurasi GPS rendah (±${Math.round(acc)} m). Periksa posisi titik.`, 4000);
        map.setView([lat, lng], 18); if (isMobile()) setSidebar(false);
        openForm('rumah', {geometry:{type:'Point', coordinates:[lng, lat]}, prefill:prefill(), linkKeluarga:[id]}); }); };
    $('#kfMap').onclick = () => { closeModal(); startDraw('rumah'); pinCtx = {ids:[id], prefill:prefill()};
      $('#drawMsg').textContent = `Ketuk lokasi rumah keluarga ${k.kepala} di peta`; };
    $('#kfPick').onclick = () => { closeModal(); cancelAll(); if (!visible.rumah) setLayerVisible('rumah', true);
      pickMode = {layer:'rumah', onPick: rid => linkKeluarga([id], rid)}; if (isMobile()) setSidebar(false); render();
      showBar(`Ketuk titik rumah untuk keluarga ${k.kepala}`, 'point'); };
  }
}
function linkKeluarga(ids, rid){
  mutate({t:'link', id:rid, keluarga:ids}); syncRumah(rid);
  const f = features.find(x => x.id === rid);
  toast(`🔗 Keluarga dihubungkan ke rumah ${f ? displayName(f) : ''}`); renderWarga();
}
// Perbarui isian rumah (jumlah jiwa, warga rentan, nama KK) dari data anggota
function syncRumah(rid){
  const f = features.find(x => x.id === rid); if (!f || !canEdit()) return;
  const fams = keluarga.filter(k => k.rumah_id === rid); if (!fams.length) return;
  const members = fams.flatMap(k => anggotaOf(k.id));
  const auto = autoRentan(members), manual = (f.props.rentan || []).filter(x => !['Lansia','Balita','Disabilitas'].includes(x));
  const rentan = OPS_RENTAN.filter(o => auto.includes(o) || manual.includes(o));
  const props = {...f.props, jiwa: members.length || f.props.jiwa, rentan,
    kk: fams[0].kepala + (fams.length > 1 ? ` (+${fams.length - 1} KK)` : ''), rt: f.props.rt || fams[0].rt || '', rw: f.props.rw || fams[0].rw || ''};
  if (JSON.stringify(props) !== JSON.stringify(f.props)) mutate({t:'update', id:rid, patch:{props}});
}

/* ---------- Popup rumah: info keluarga ---------- */
function keluargaPopupHtml(rid){
  if (!canEdit() || PUBLIC_MODE || wargaNotReady) return '';
  const fams = keluarga.filter(k => k.rumah_id === rid);
  if (!fams.length) return keluarga.length ? `<div class="fam-box">Belum terhubung ke data KK. <a href="#" onclick="App.linkKKToRumah('${rid}');return false">🔗 Hubungkan KK</a></div>` : '';
  const n = fams.reduce((s,k) => s + anggotaOf(k.id).length, 0);
  return `<div class="fam-box">👪 <b>${fams.length} KK · ${n} jiwa</b> (data kependudukan) — <a href="#" onclick="App.keluargaRumah('${rid}');return false">lihat anggota</a></div>`;
}
App.keluargaRumah = function(rid){
  map.closePopup();
  const fams = keluarga.filter(k => k.rumah_id === rid);
  if (fams.length === 1) return openKeluarga(fams[0].id);
  openModal('Keluarga di Rumah Ini', `<div class="modal-body">${fams.map(k => `<div class="list-row" data-kid="${k.id}" style="cursor:pointer"><div class="grow"><b>${esc(k.kepala)}</b><small>${anggotaOf(k.id).length} jiwa</small></div><span>›</span></div>`).join('')}
    <button class="btn outline full" id="frAdd">🔗 Tambah KK lain ke rumah ini</button></div>`);
  $$('[data-kid]').forEach(el => el.onclick = () => openKeluarga(el.dataset.kid));
  $('#frAdd').onclick = () => App.linkKKToRumah(rid);
};
App.linkKKToRumah = function(rid){
  map.closePopup();
  const f = features.find(x => x.id === rid); if (!f) return;
  const draw = () => {
    const q = normTxt($('#lkSearch').value);
    let list = keluarga.filter(k => !rumahAda(k.rumah_id));
    if (q) list = list.filter(k => normTxt([k.kepala, k.alamat, ...anggotaOf(k.id).map(p => p.nama)].join(' ')).includes(q));
    // utamakan yang nama & RT-nya mirip
    const score = k => (normTxt(k.kepala) === normTxt(f.props.kk) ? 0 : 2) + (padRt(k.rt) === padRt(f.props.rt) ? 0 : 1);
    list.sort((a,b) => score(a) - score(b));
    $('#lkList').innerHTML = list.slice(0, 40).map(k => `<div class="list-row" data-kid="${k.id}" style="cursor:pointer"><div class="grow"><b>${esc(k.kepala)}</b><small>RT ${esc(k.rt||'-')}/RW ${esc(k.rw||'-')} · ${anggotaOf(k.id).length} jiwa${k.alamat ? ' · ' + esc(k.alamat) : ''}</small></div><span class="btn outline sm">Pilih</span></div>`).join('') || '<p class="muted">Tidak ada KK belum terpetakan yang cocok.</p>';
    $$('#lkList [data-kid]').forEach(el => el.onclick = () => { closeModal(); linkKeluarga([el.dataset.kid], rid); });
  };
  openModal('Hubungkan KK ke rumah ' + displayName(f), `<div class="modal-body"><input id="lkSearch" class="input" placeholder="Cari nama kepala/anggota…" value="${esc(f.props.kk || '')}"><div id="lkList" style="margin-top:8px"></div></div>`);
  $('#lkSearch').oninput = draw; draw();
};

/* ---------- Form anggota ---------- */
function selectHtml(name, opts, val, empty='— Pilih —'){ return `<select class="input" name="${name}"><option value="">${empty}</option>${opts.map(o => `<option${o === val ? ' selected' : ''}>${esc(o)}</option>`).join('')}${val && !opts.includes(val) ? `<option selected>${esc(val)}</option>` : ''}</select>`; }
function openAnggotaForm(kid, pid){
  const k = keluarga.find(x => x.id === kid), p = pid ? penduduk.find(x => x.id === pid) : {};
  const nikVal = pid && isAdmin() ? (nikPriv[pid] || '') : '';
  openModal((pid ? 'Ubah' : 'Tambah') + ' Anggota — KK ' + k.kepala, `<form id="agForm" novalidate><div class="modal-body"><div class="form-grid">
    <div class="f"><label class="lb">Nama Lengkap <span class="req">*</span></label><input class="input" name="nama" value="${esc(p.nama || '')}"></div>
    <div class="f"><label class="lb">NIK (16 digit)<span class="lock">🔒 data pribadi</span></label><input class="input" name="nik" inputmode="numeric" maxlength="16" value="${esc(nikVal)}" placeholder="${!isAdmin() && p.nik_mask ? 'Tersimpan: ' + esc(p.nik_mask) + ' — kosongkan jika tidak diubah' : ''}">${isAdmin() ? '' : '<div class="hint">Hanya admin yang dapat melihat NIK lengkap.</div>'}</div>
    <div class="f half"><label class="lb">Hubungan dalam Keluarga</label>${selectHtml('hubungan', OPS_HUBUNGAN, p.hubungan)}</div>
    <div class="f half"><label class="lb">Jenis Kelamin</label>${selectHtml('jk', ['L','P'], p.jk)}</div>
    <div class="f half"><label class="lb">Tanggal Lahir</label><input class="input" type="date" name="tgl_lahir" value="${esc(p.tgl_lahir || '')}"></div>
    <div class="f half"><label class="lb">Agama</label>${selectHtml('agama', OPS_AGAMA, p.agama)}</div>
    <div class="f half"><label class="lb">Status Perkawinan</label>${selectHtml('status_kawin', OPS_KAWIN, p.status_kawin)}</div>
    <div class="f half"><label class="lb">Disabilitas</label>${selectHtml('disabilitas', OPS_DISAB, p.disabilitas)}</div>
    <div class="f"><label class="lb">Pendidikan Terakhir</label>${selectHtml('pendidikan', OPS_PENDIDIKAN, p.pendidikan)}</div>
    <div class="f"><label class="lb">Pekerjaan</label><input class="input" name="pekerjaan" list="dlKerja" value="${esc(p.pekerjaan || '')}"><datalist id="dlKerja">${OPS_KERJA.map(o => `<option value="${esc(o)}">`).join('')}</datalist></div>
    <div class="f"><label class="lb">Keterangan</label><textarea class="input" name="keterangan" rows="2">${esc(p.keterangan || '')}</textarea></div>
  </div></div><div class="modal-foot">
    ${pid && isAdmin() ? '<button type="button" class="btn danger" id="agDel">Hapus</button>' : ''}
    <button type="button" class="btn outline" id="agBack">Kembali</button><button class="btn" type="submit">💾 Simpan</button></div></form>`);
  $('#agBack').onclick = () => openKeluarga(kid);
  if ($('#agDel')) $('#agDel').onclick = () => hapusAnggota(kid, pid);
  $('#agForm').onsubmit = e => { e.preventDefault(); simpanAnggota(kid, pid, new FormData(e.target)); };
}
async function simpanAnggota(kid, pid, fd){
  if (!navigator.onLine) return alert('Mengubah data anggota memerlukan koneksi internet.');
  const v = k => String(fd.get(k) ?? '').trim();
  const row = {nama:v('nama'), hubungan:v('hubungan'), jk:v('jk'), tgl_lahir:v('tgl_lahir') || null, agama:v('agama'), status_kawin:v('status_kawin'),
    disabilitas:v('disabilitas'), pendidikan:v('pendidikan'), pekerjaan:v('pekerjaan'), keterangan:v('keterangan')};
  if (!row.nama) return alert('Nama wajib diisi.');
  const nik = v('nik').replace(/\s/g, '');
  if (nik && !/^\d{16}$/.test(nik)) return alert('NIK harus 16 digit angka.');
  if (row.tgl_lahir && (umurDari(row.tgl_lahir) < 0 || umurDari(row.tgl_lahir) > 120)) return alert('Tanggal lahir tidak wajar.');
  const willSetNik = isAdmin() ? nik !== (pid ? nikPriv[pid] || '' : '') : !!nik;
  if (willSetNik && nik){
    const {data:dup, error:e0} = await sb.rpc('cek_nik_penduduk', {p_nik:nik, p_kecuali:pid || null});
    if (!e0 && dup) return alert('NIK ini sudah terdaftar pada anggota lain. Periksa kembali NIK-nya.');
  }
  showLoading(true, 'Menyimpan…');
  try {
    let saved;
    if (pid){ const {data, error} = await sb.from('penduduk').update(row).eq('id', pid).select().single(); if (error) throw error; saved = data; }
    else { const {data, error} = await sb.from('penduduk').insert({...row, keluarga_id:kid}).select().single(); if (error) throw error; saved = data; }
    const changeNik = isAdmin() ? nik !== (nikPriv[saved.id] || '') : !!nik;
    if (changeNik){
      const {error} = await sb.rpc('simpan_nik_penduduk', {items:[{id:saved.id, nik}]});
      if (error){ upsertPenduduk(saved); error.message = (error.message || '') + (pid ? '' : '\n(Data anggota tersimpan tanpa NIK — buka lagi untuk memperbaiki NIK.)'); throw error; }
      saved.nik_mask = maskNik(nik); if (isAdmin()) nikPriv[saved.id] = nik;
    }
    upsertPenduduk(saved);
    const k = keluarga.find(x => x.id === kid);
    if (row.hubungan === 'Kepala Keluarga' && k && k.kepala !== row.nama){
      const {error} = await sb.from('keluarga').update({kepala:row.nama}).eq('id', kid); if (!error) k.kepala = row.nama;
    }
    if (k && k.rumah_id) syncRumah(k.rumah_id);
    toast('Data anggota disimpan'); openKeluarga(kid); renderWarga();
  } catch(e){ dbErr(e, 'menyimpan anggota'); }
  finally { showLoading(false); }
}
function upsertPenduduk(p){ const i = penduduk.findIndex(x => x.id === p.id); if (i >= 0) penduduk[i] = p; else penduduk.push(p); }
async function hapusAnggota(kid, pid){
  const p = penduduk.find(x => x.id === pid);
  if (!confirm(`Hapus anggota "${p.nama}"?\n(misalnya karena pindah atau meninggal). Tindakan ini tidak bisa dibatalkan.`)) return;
  const {error} = await sb.from('penduduk').delete().eq('id', pid);
  if (error) return dbErr(error, 'menghapus anggota');
  penduduk = penduduk.filter(x => x.id !== pid); delete nikPriv[pid];
  const k = keluarga.find(x => x.id === kid); if (k && k.rumah_id) syncRumah(k.rumah_id);
  toast('Anggota dihapus'); openKeluarga(kid); renderWarga();
}

/* ---------- Form keluarga ---------- */
function openKeluargaForm(kid){
  const k = kid ? keluarga.find(x => x.id === kid) : {};
  const kkVal = kid && isAdmin() ? (kkPriv[kid] || '') : '';
  openModal(kid ? 'Ubah Data KK' : 'Tambah Keluarga', `<form id="kkForm" novalidate><div class="modal-body"><div class="form-grid">
    <div class="f"><label class="lb">Nama Kepala Keluarga <span class="req">*</span></label><input class="input" name="kepala" value="${esc(k.kepala || '')}"></div>
    <div class="f"><label class="lb">No. KK (16 digit)<span class="lock">🔒 data pribadi</span></label><input class="input" name="no_kk" inputmode="numeric" maxlength="16" value="${esc(kkVal)}" placeholder="${!isAdmin() && k.kk_mask ? 'Tersimpan: ' + esc(k.kk_mask) + ' — kosongkan jika tidak diubah' : ''}"></div>
    <div class="f"><label class="lb">Alamat</label><input class="input" name="alamat" value="${esc(k.alamat || '')}"></div>
    <div class="f"><label class="lb">Dusun</label><input class="input" name="dusun" value="${esc(k.dusun || '')}"></div>
    <div class="f half"><label class="lb">RT</label><input class="input" name="rt" value="${esc(k.rt || '')}"></div>
    <div class="f half"><label class="lb">RW</label><input class="input" name="rw" value="${esc(k.rw || '')}"></div>
    <div class="f"><label class="lb">Keterangan</label><textarea class="input" name="keterangan" rows="2">${esc(k.keterangan || '')}</textarea></div>
    ${kid ? '' : '<div class="info-box">Kepala keluarga otomatis dicatat sebagai anggota pertama. Anggota lain bisa ditambahkan setelah disimpan.</div>'}
  </div></div><div class="modal-foot"><button type="button" class="btn outline" id="kkBack">${kid ? 'Kembali' : 'Batal'}</button><button class="btn" type="submit">💾 Simpan</button></div></form>`);
  $('#kkBack').onclick = () => kid ? openKeluarga(kid) : closeModal();
  $('#kkForm').onsubmit = async e => {
    e.preventDefault(); const fd = new FormData(e.target), v = n => String(fd.get(n) ?? '').trim();
    if (!navigator.onLine) return alert('Menyimpan data keluarga memerlukan koneksi internet.');
    const row = {kepala:v('kepala'), alamat:v('alamat'), dusun:v('dusun'), rt:padRt(v('rt')), rw:padRt(v('rw')), keterangan:v('keterangan')};
    if (!row.kepala) return alert('Nama kepala keluarga wajib diisi.');
    const kk = v('no_kk').replace(/\s/g, ''); if (kk && !/^\d{16}$/.test(kk)) return alert('No. KK harus 16 digit angka.');
    showLoading(true, 'Menyimpan…');
    try {
      let saved;
      if (kid){ const {data, error} = await sb.from('keluarga').update(row).eq('id', kid).select().single(); if (error) throw error; saved = data; }
      else {
        const {data, error} = await sb.from('keluarga').insert({...row, sumber:'manual'}).select().single(); if (error) throw error; saved = data;
        const {data:kp, error:e2} = await sb.from('penduduk').insert({keluarga_id:saved.id, nama:row.kepala, hubungan:'Kepala Keluarga'}).select().single();
        if (!e2) upsertPenduduk(kp);
      }
      if (isAdmin() ? kk !== (kkPriv[saved.id] || '') : !!kk){
        const {error} = await sb.rpc('simpan_no_kk', {items:[{id:saved.id, no_kk:kk}]});
        if (error){ upsertKeluarga(saved); throw error; }
        saved.kk_mask = maskNik(kk); if (isAdmin()) kkPriv[saved.id] = kk;
      }
      upsertKeluarga(saved); if (saved.rumah_id) syncRumah(saved.rumah_id);
      toast('Data keluarga disimpan'); openKeluarga(saved.id); renderWarga();
    } catch(err){ dbErr(err, 'menyimpan data keluarga'); }
    finally { showLoading(false); }
  };
}
function upsertKeluarga(k){ const i = keluarga.findIndex(x => x.id === k.id); if (i >= 0) keluarga[i] = {...keluarga[i], ...k}; else keluarga.push(k); }
async function hapusKeluarga(kid){
  const k = keluarga.find(x => x.id === kid), n = anggotaOf(kid).length;
  if (!confirm(`Hapus KK "${k.kepala}" beserta ${n} anggotanya?\nTitik rumah di peta tidak ikut terhapus. Tindakan ini tidak bisa dibatalkan.`)) return;
  const {error} = await sb.from('keluarga').delete().eq('id', kid);
  if (error) return dbErr(error, 'menghapus KK');
  keluarga = keluarga.filter(x => x.id !== kid); penduduk = penduduk.filter(p => p.keluarga_id !== kid);
  closeModal(); toast('KK dihapus'); renderWarga(); render();
}

/* ---------- Impor data Dukcapil (Excel/CSV) ---------- */
const IMP_FIELDS = [
  {k:'no_kk', l:'No. KK', req:true, m:['NOKK','NOMORKK','NOKARTUKELUARGA','NOMORKARTUKELUARGA','KK']},
  {k:'nik', l:'NIK', req:true, m:['NIK','NOMORINDUKKEPENDUDUKAN']},
  {k:'nama', l:'Nama', req:true, m:['NAMALGKP','NAMALENGKAP','NAMA','NAMAPENDUDUK']},
  {k:'hubungan', l:'Hubungan (SHDK)', m:['SHDK','STATHBKEL','HUBUNGAN','HUBKELUARGA','HUBUNGANKELUARGA','STATUSHUBUNGAN','STATUSHUBUNGANDALAMKELUARGA','HUBUNGANDALAMKELUARGA']},
  {k:'jk', l:'Jenis Kelamin', m:['JK','JENISKLMIN','JENISKELAMIN','KELAMIN','SEX','LP']},
  {k:'tgl_lahir', l:'Tanggal Lahir', m:['TGLLHR','TGLLAHIR','TANGGALLAHIR','TANGGALLHR']},
  {k:'agama', l:'Agama', m:['AGAMA']},
  {k:'status_kawin', l:'Status Kawin', m:['STATKWN','STATUSKAWIN','STATUSPERKAWINAN','STATUSKWN','KAWIN']},
  {k:'pendidikan', l:'Pendidikan', m:['PDDKAKH','PENDIDIKANAKHIR','PENDIDIKANTERAKHIR','PENDIDIKAN','PDDK']},
  {k:'pekerjaan', l:'Pekerjaan', m:['JENISPKRJN','JENISPEKERJAAN','PEKERJAAN','PKRJN']},
  {k:'alamat', l:'Alamat', m:['ALAMAT','ALAMATLENGKAP']},
  {k:'dusun', l:'Dusun', m:['DUSUN','NAMADUSUN','DUSUNLINGKUNGAN','LINGKUNGAN','DSN']},
  {k:'rt', l:'RT', m:['RT','NORT']},
  {k:'rw', l:'RW', m:['RW','NORW']}
];
const normHead = h => String(h || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
const SHDK_KODE = {1:'Kepala Keluarga', 2:'Suami', 3:'Istri', 4:'Anak', 5:'Menantu', 6:'Cucu', 7:'Orang Tua', 8:'Mertua', 9:'Famili Lain', 10:'Pembantu', 11:'Lainnya'};
function idStr(v){
  if (v === null || v === undefined || v === '') return '';
  if (typeof v === 'number') return v.toLocaleString('fullwide', {useGrouping:false, maximumFractionDigits:0});
  return String(v).replace(/[^0-9]/g, '');
}
function normJk(v){ const s = String(v || '').trim().toUpperCase(); if (/^(L|LK|LAKI|PRIA|1$)/.test(s)) return 'L'; if (/^(P|PR|PEREMPUAN|WANITA|2$)/.test(s)) return 'P'; return ''; }
function normDate(v){
  if (v === null || v === undefined || v === '') return '';
  if (typeof v === 'number'){ const d = new Date(Math.round((v - 25569) * 864e5)); return isNaN(d) ? '' : d.toISOString().slice(0,10); }
  if (v instanceof Date) return isNaN(v) ? '' : v.toISOString().slice(0,10);
  const s = String(v).trim(); let m;
  if ((m = s.match(/^(\d{4})[-\/.](\d{1,2})[-\/.](\d{1,2})/))) return `${m[1]}-${m[2].padStart(2,'0')}-${m[3].padStart(2,'0')}`;
  if ((m = s.match(/^(\d{1,2})[-\/.](\d{1,2})[-\/.](\d{4})/))) return `${m[3]}-${m[2].padStart(2,'0')}-${m[1].padStart(2,'0')}`;
  const BLN = {JAN:1,FEB:2,MAR:3,APR:4,MEI:5,MAY:5,JUN:6,JUL:7,AGU:8,AGS:8,AUG:8,SEP:9,OKT:10,OCT:10,NOV:11,NOP:11,DES:12,DEC:12};
  if ((m = s.toUpperCase().match(/^(\d{1,2})[-\s]([A-Z]{3})[A-Z]*[-\s](\d{2,4})/)) && BLN[m[2]]){ let y = +m[3]; if (y < 100) y += y > (new Date().getFullYear() % 100) ? 1900 : 2000; return `${y}-${String(BLN[m[2]]).padStart(2,'0')}-${m[1].padStart(2,'0')}`; }
  return '';
}
function normHub(v){
  if (v === '' || v === null || v === undefined) return '';
  if (/^\d+$/.test(String(v).trim())) return SHDK_KODE[+v] || 'Lainnya';
  const s = String(v).trim().toUpperCase();
  const hit = OPS_HUBUNGAN.find(o => s === o.toUpperCase() || s.replace(/\s/g,'') === o.toUpperCase().replace(/\s/g,''));
  if (hit) return hit; if (/KEPALA/.test(s)) return 'Kepala Keluarga'; if (/ORANG\s*TUA|ORTU/.test(s)) return 'Orang Tua'; if (/FAMILI/.test(s)) return 'Famili Lain';
  return s.charAt(0) + s.slice(1).toLowerCase();
}
const normOpt = (v, opts) => { const s = String(v || '').trim(); if (!s) return ''; const n = normHead(s); return opts.find(o => normHead(o) === n) || titleCase(s); };
const titleCase = s => String(s || '').trim().toLowerCase().replace(/(^|[\s\/(])([a-z])/g, (m, a, b) => a + b.toUpperCase());

function openImportDukcapil(){
  if (!isAdmin()) return;
  openModal('Impor Data Dukcapil', `<div class="modal-body">
    <div class="info-box" style="margin-bottom:10px">Pilih file Excel (.xlsx/.xls) atau CSV dari Dukcapil/SIAK — <b>satu baris per orang</b>, minimal berisi kolom <b>No. KK, NIK, dan Nama</b>. Kolom lain (hubungan, jenis kelamin, tanggal lahir, pendidikan, pekerjaan, alamat, RT/RW) dikenali otomatis bila ada.<br>
    Data yang sudah ada dicocokkan berdasarkan NIK dan No. KK, jadi aman diimpor ulang untuk pembaruan. Lokasi rumah yang sudah dipin tidak berubah.</div>
    <input type="file" id="dkFile" class="input" accept=".xlsx,.xls,.csv">
    <div id="dkResult" style="margin-top:10px"></div></div>`, true);
  $('#dkFile').onchange = e => { const f = e.target.files[0]; if (f) readDukcapilFile(f); };
}
function readDukcapilFile(file){
  if (typeof XLSX === 'undefined') return alert('Library Excel belum termuat (perlu internet). Muat ulang halaman lalu coba lagi.');
  const r = new FileReader();
  r.onload = () => {
    try {
      const wb = XLSX.read(new Uint8Array(r.result), {type:'array', raw:false, cellDates:false});
      let best = null;
      wb.SheetNames.forEach(n => { const rows = XLSX.utils.sheet_to_json(wb.Sheets[n], {header:1, raw:true, defval:''}); if (!best || rows.length > best.length) best = rows; });
      const hi = best.slice(0, 15).findIndex(row => row.some(c => normHead(c) === 'NIK' || /^NIK/.test(normHead(c))));
      if (hi < 0) return $('#dkResult').innerHTML = '<div class="warn-box">Kolom NIK tidak ditemukan di 15 baris pertama. Pastikan file berisi judul kolom (NIK, No KK, Nama, …).</div>';
      const headers = best[hi].map(h => String(h).trim()), data = best.slice(hi + 1).filter(row => row.some(c => String(c).trim() !== ''));
      const map = {};
      IMP_FIELDS.forEach(f => {
        let i = headers.findIndex(h => f.m.includes(normHead(h)));
        if (i < 0) i = headers.findIndex(h => f.m.some(m => m.length > 2 && normHead(h).includes(m)));
        map[f.k] = i;
      });
      showDukcapilMapping(headers, data, map);
    } catch(err){ $('#dkResult').innerHTML = `<div class="warn-box">File tidak bisa dibaca: ${esc(err.message)}</div>`; }
  };
  r.readAsArrayBuffer(file);
}
function buildDukcapilRows(data, map){
  const get = (row, k) => map[k] >= 0 ? row[map[k]] : '';
  const rows = [], bad = [];
  data.forEach((row, i) => {
    const o = {no_kk:idStr(get(row,'no_kk')), nik:idStr(get(row,'nik')), nama:String(get(row,'nama') || '').trim(),
      hubungan:normHub(get(row,'hubungan')), jk:normJk(get(row,'jk')), tgl_lahir:normDate(get(row,'tgl_lahir')),
      agama:normOpt(get(row,'agama'), OPS_AGAMA), status_kawin:normOpt(get(row,'status_kawin'), OPS_KAWIN), pendidikan:normOpt(get(row,'pendidikan'), OPS_PENDIDIKAN),
      pekerjaan:titleCase(get(row,'pekerjaan')), alamat:String(get(row,'alamat') || '').trim(), dusun:titleCase(get(row,'dusun')),
      rt:padRt(idStr(get(row,'rt')) || get(row,'rt')), rw:padRt(idStr(get(row,'rw')) || get(row,'rw'))};
    if (!/^\d{16}$/.test(o.nik) || !/^\d{16}$/.test(o.no_kk) || !o.nama) bad.push({baris:i + 1, alasan: !o.nama ? 'nama kosong' : !/^\d{16}$/.test(o.nik) ? 'NIK tidak 16 digit' : 'No. KK tidak 16 digit'});
    else rows.push(o);
  });
  // nama kepala per KK
  const kepala = {};
  rows.forEach(o => { if (o.hubungan === 'Kepala Keluarga') kepala[o.no_kk] = o.nama; });
  rows.forEach(o => { if (!kepala[o.no_kk]) kepala[o.no_kk] = o.nama; o.kepala = kepala[o.no_kk]; });
  return {rows, bad};
}
function showDukcapilMapping(headers, data, map){
  const opts = sel => `<option value="-1">— tidak ada —</option>` + headers.map((h, i) => `<option value="${i}" ${i === sel ? 'selected' : ''}>${esc(h || '(kolom ' + (i+1) + ')')}</option>`).join('');
  $('#dkResult').innerHTML = `<label class="lb">Pencocokan Kolom</label>
    <table class="dt map-tbl"><tbody>${IMP_FIELDS.map(f => `<tr><td>${f.l}${f.req ? ' <span class="req">*</span>' : ''}</td><td><select class="input" data-map="${f.k}">${opts(map[f.k])}</select></td></tr>`).join('')}</tbody></table>
    <div id="dkPreview" style="margin-top:10px"></div>`;
  const refresh = () => {
    $$('[data-map]').forEach(s => map[s.dataset.map] = +s.value);
    const miss = IMP_FIELDS.filter(f => f.req && map[f.k] < 0);
    if (miss.length) return $('#dkPreview').innerHTML = `<div class="warn-box">Pilih kolom untuk: ${miss.map(f => f.l).join(', ')}.</div>`;
    const {rows, bad} = buildDukcapilRows(data, map), kk = new Set(rows.map(r => r.no_kk)).size;
    const existKK = rows.filter(r => keluarga.some(k => normTxt(k.kepala) === normTxt(r.kepala) && padRt(k.rt) === r.rt)).length;
    $('#dkPreview').innerHTML = `<label class="lb">Pratinjau</label>
      <div class="cards"><div class="card"><div class="v">${fmt(rows.length)}</div><div class="l">Baris valid (orang)</div></div><div class="card"><div class="v">${fmt(kk)}</div><div class="l">Kartu Keluarga</div></div></div>
      ${bad.length ? `<div class="warn-box">${bad.length} baris dilewati: ${bad.slice(0,5).map(b => `baris ${b.baris} (${b.alasan})`).join(', ')}${bad.length > 5 ? ', …' : ''}${bad.filter(b => /16 digit/.test(b.alasan)).length > 5 ? '<br>Jika banyak NIK/No. KK "tidak 16 digit", kemungkinan kolomnya berformat angka di Excel (tampil seperti 5,2E+15). Gunakan file .xlsx asli dari Dukcapil, atau ubah format kolom menjadi <b>Teks</b> lalu simpan ulang.' : ''}</div>` : ''}
      <div class="tbl-wrap" style="max-height:200px;margin-top:8px"><table class="dt"><thead><tr><th>Nama</th><th>NIK</th><th>Hubungan</th><th>JK</th><th>Tgl Lahir</th><th>RT/RW</th></tr></thead><tbody>
        ${rows.slice(0, 6).map(r => `<tr><td>${esc(r.nama)}</td><td>${maskNik(r.nik)}</td><td>${esc(r.hubungan || '-')}</td><td>${r.jk || '-'}</td><td>${r.tgl_lahir || '-'}</td><td>${esc(r.rt || '-')}/${esc(r.rw || '-')}</td></tr>`).join('')}</tbody></table></div>
      <label class="chip" style="margin-top:8px"><input type="checkbox" id="dkAuto" checked> Hubungkan otomatis ke titik rumah yang sudah ada bila nama kepala keluarga &amp; RT sama</label>
      <button class="btn full" id="dkGo" ${rows.length ? '' : 'disabled'}>📥 Impor ${fmt(rows.length)} orang / ${fmt(kk)} KK</button>`;
    if ($('#dkGo')) $('#dkGo').onclick = () => runDukcapilImport(rows, $('#dkAuto').checked);
  };
  $$('[data-map]').forEach(s => s.onchange = refresh); refresh();
}
async function runDukcapilImport(rows, autoLink){
  if (!navigator.onLine) return alert('Impor memerlukan koneksi internet.');
  if (!confirm(`Impor ${fmt(rows.length)} data penduduk ke database?\nData NIK & No. KK disimpan di tabel khusus yang hanya bisa dibaca admin.`)) return;
  const tot = {keluarga_baru:0, penduduk_baru:0, penduduk_diperbarui:0};
  showLoading(true, 'Mengimpor data…');
  try {
    for (let i = 0; i < rows.length; i += 400){
      $('#loadingText').textContent = `Mengimpor data… ${fmt(Math.min(i + 400, rows.length))} / ${fmt(rows.length)}`;
      const {data, error} = await sb.rpc('impor_dukcapil', {rows:rows.slice(i, i + 400)});
      if (error) throw error;
      Object.keys(tot).forEach(k => tot[k] += (data && data[k]) || 0);
    }
    $('#loadingText').textContent = 'Memuat ulang data warga…';
    await loadWarga();
    let linked = 0;
    if (autoLink){
      const rumah = features.filter(f => f.layer === 'rumah' && !String(f.id).startsWith('tmp'));
      const used = new Set(keluarga.filter(k => k.rumah_id).map(k => k.rumah_id));
      keluarga.filter(k => !rumahAda(k.rumah_id)).forEach(k => {
        const cand = rumah.filter(f => !used.has(f.id) && normTxt(f.props.kk) === normTxt(k.kepala) && (!f.props.rt || !k.rt || padRt(f.props.rt) === padRt(k.rt)));
        if (cand.length === 1){ mutate({t:'link', id:cand[0].id, keluarga:[k.id]}); used.add(cand[0].id); syncRumah(cand[0].id); linked++; }
      });
    }
    showLoading(false);
    const belum = keluarga.filter(k => !rumahAda(k.rumah_id)).length;
    openModal('Impor Selesai', `<div class="modal-body"><table class="kv">
      <tr><td>KK baru</td><td><b>${fmt(tot.keluarga_baru)}</b></td></tr>
      <tr><td>Anggota baru</td><td><b>${fmt(tot.penduduk_baru)}</b></td></tr>
      <tr><td>Anggota diperbarui</td><td><b>${fmt(tot.penduduk_diperbarui)}</b></td></tr>
      ${autoLink ? `<tr><td>Terhubung otomatis ke rumah</td><td><b>${fmt(linked)}</b> KK</td></tr>` : ''}
      <tr><td>KK belum dipetakan</td><td><b>${fmt(belum)}</b></td></tr></table>
      <p>Selanjutnya petugas tinggal membuka tab <b>Warga</b>, memilih keluarga yang "Belum dipetakan", lalu menekan <b>📍 Pin di Lokasi Saya</b> saat berada di depan rumahnya.</p></div>
      <div class="modal-foot"><button class="btn" onclick="closeModal()">Selesai</button></div>`);
    renderWarga(); fetchDemo();
  } catch(e){ showLoading(false); dbErr(e, 'mengimpor data Dukcapil'); loadWarga(); }
}

/* ---------- Statistik kependudukan (tab Statistik) ---------- */
const UMUR_LABEL = g => g >= 15 ? '75+' : `${g*5}–${g*5+4}`;
function demoHtml(){
  if (!demoData || !demoData.total) return '';
  const d = demoData, L = d.jk.L || 0, P = d.jk.P || 0;
  const by = {}; (d.umur || []).forEach(x => { by[x.g] = by[x.g] || {L:0, P:0}; if (x.jk === 'L' || x.jk === 'P') by[x.g][x.jk] += x.n; });
  const max = Math.max(1, ...Object.values(by).flatMap(v => [v.L, v.P]));
  let pyr = '';
  for (let g = 15; g >= 0; g--){ const v = by[g] || {L:0, P:0};
    pyr += `<div class="pyr-row"><div class="pyr-l"><small>${v.L || ''}</small><span class="b" style="width:${v.L/max*100}%"></span></div><div class="pyr-mid">${UMUR_LABEL(g)}</div><div class="pyr-r"><span class="b" style="width:${v.P/max*100}%"></span><small>${v.P || ''}</small></div></div>`; }
  const pend = OPS_PENDIDIKAN.concat(Object.keys(d.pendidikan || {}).filter(k => !OPS_PENDIDIKAN.includes(k))).filter(k => (d.pendidikan || {})[k]);
  return `<h3>Kependudukan (data Dukcapil)</h3><div class="cards">
      <div class="card"><div class="v">${fmt(d.total)}</div><div class="l">Jiwa · ${fmt(d.kk)} KK</div></div>
      <div class="card"><div class="v">${fmt(L)} / ${fmt(P)}</div><div class="l">Laki-laki / Perempuan</div></div>
      <div class="card"><div class="v">${fmt(d.balita)} · ${fmt(d.lansia)}</div><div class="l">Balita · Lansia (60+)</div></div>
      <div class="card"><div class="v">${fmt(d.usia_sekolah)}</div><div class="l">Usia sekolah (7–18)</div></div></div>
    ${bar('KK yang rumahnya sudah dipetakan', d.kk_dipetakan, d.kk, '#16a34a', `${fmt(d.kk_dipetakan)} / ${fmt(d.kk)}`)}
    <h3>Piramida Penduduk</h3><div class="stat-box"><div class="pyr-row" style="font-weight:600"><div style="text-align:right;color:#3b82f6">Laki-laki</div><div></div><div style="color:#ec4899">Perempuan</div></div>${pyr}</div>
    <h3>Pendidikan Terakhir</h3><div class="stat-box">${pend.map(k => bar(esc(k), d.pendidikan[k], d.total, '#0891b2', fmt(d.pendidikan[k]))).join('')}</div>
    <h3>Pekerjaan (12 terbanyak)</h3><div class="stat-box">${(d.pekerjaan || []).map(x => bar(esc(x.k), x.n, d.total, '#7c3aed', fmt(x.n))).join('')}</div>
    ${d.disabilitas ? `<div class="muted">Penyandang disabilitas tercatat: <b>${fmt(d.disabilitas)}</b> orang.</div>` : ''}`;
}
const _renderStatsOrig = renderStats;
renderStats = function(){ _renderStatsOrig(); if (!PUBLIC_MODE && USER && demoData) $('#statsBox').insertAdjacentHTML('beforeend', demoHtml()); };
