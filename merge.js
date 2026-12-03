/* =====================================================================
   LANJUTKAN GARIS & GABUNGKAN DATA
   - Lanjutkan: memperpanjang jalan/sungai/jalur evakuasi yang belum selesai
     (gambar manual atau rekam GPS). Bisa offline.
   - Gabungkan: menyatukan beberapa ruas garis atau beberapa area batas/zona
     menjadi satu data. Butuh internet. Bagian lain masuk Tempat Sampah.
   ===================================================================== */

/* ---------- Menyambung garis ---------- */
// lines[0] = garis utama; lainnya disambungkan berurutan ke ujung terdekat
function chainLines(lines){
  let chain = lines[0].map(c => c.slice()); const rest = lines.slice(1).map(l => l.map(c => c.slice()));
  let maxGap = 0;
  while (rest.length){
    let best = null;
    rest.forEach((c, i) => {
      const s = chain[0], e = chain[chain.length-1], cs = c[0], ce = c[c.length-1];
      [['end', false, dist(e, cs)], ['end', true, dist(e, ce)], ['start', false, dist(s, ce)], ['start', true, dist(s, cs)]]
        .forEach(([side, rev, d]) => { if (!best || d < best.d) best = {i, side, rev, d}; });
    });
    let seg = rest.splice(best.i, 1)[0];
    if (best.rev) seg = seg.reverse();
    if (best.side === 'end'){ if (dist(chain[chain.length-1], seg[0]) < 1) seg = seg.slice(1); chain = chain.concat(seg); }
    else { if (dist(seg[seg.length-1], chain[0]) < 1) seg = seg.slice(0, -1); chain = seg.concat(chain); }
    maxGap = Math.max(maxGap, best.d);
  }
  return {coords:chain, maxGap};
}

/* ---------- Lanjutkan garis ---------- */
App.extend = function(id){
  const f = features.find(x => x.id === id); if (!f || !canEdit()) return;
  map.closePopup();
  openModal('Lanjutkan: ' + displayName(f), `<div class="modal-body">
    <p style="margin-top:0">Panjang saat ini <b>${fmt(featLength(f))} m</b>. Bagian baru akan otomatis disambung ke ujung garis yang paling dekat.</p>
    <div class="choice">
      <button class="add-btn" data-ext="draw"><span class="ic" style="background:#f1f5f9">✏️</span><span>Gambar lanjutan di peta<small>Mulai klik dari ujung garis (titik otomatis menempel)</small></span></button>
      <button class="add-btn" data-ext="gps"><span class="ic" style="background:#eff6ff">🛰️</span><span>Rekam lanjutan dengan GPS<small>Berdiri di ujung terakhir, lalu berjalan/berkendara</small></span></button>
    </div></div>`);
  $$('[data-ext]').forEach(b => b.onclick = () => {
    closeModal();
    const lyr = featureLayers[id]; if (lyr && lyr.getBounds) map.fitBounds(lyr.getBounds(), {padding:[60,60], maxZoom:18});
    if (b.dataset.ext === 'gps'){ startTrack(f.layer); if (track){ track.extendId = id; $('#drawMsg').textContent = '🛰️ Lanjutan ' + displayName(f) + ' — ' + trackMsg().replace(/^🛰️ [^:]+: /, ''); } }
    else {
      startDraw(f.layer); extendCtx = {id};
      $('#drawMsg').textContent = `Lanjutkan "${displayName(f)}": klik mulai dari ujung garis, lalu tekan Selesai`;
    }
  });
};
function finishExtend(id, newCoords){
  const f = features.find(x => x.id === id);
  if (!f) return toast('Data asal tidak ditemukan (mungkin sudah dihapus).');
  const before = featLength(f);
  const {coords, maxGap} = chainLines([f.geometry.coordinates, newCoords]);
  if (maxGap > 30 && !confirm(`Bagian baru berjarak ${fmt(maxGap)} m dari ujung garis lama.\nCelah akan disambung dengan garis lurus. Lanjutkan?`)) return;
  mutate({t:'update', id, patch:{geometry:{type:'LineString', coordinates:coords}}});
  toast(`➕ ${displayName(f)} diperpanjang: ${fmt(before)} m → ${fmt(lineLength(coords))} m${navigator.onLine ? '' : ' (dikirim saat ada sinyal)'}`, 4500);
}

/* ---------- Gabungkan ---------- */
App.merge = function(id){
  const f = features.find(x => x.id === id); if (!f || !canEdit()) return;
  map.closePopup(); cancelAll();
  selectMode = {layer:f.layer, baseId:id, ids:new Set()};
  if (isMobile()) setSidebar(false);
  render();
  showBar('', 'merge'); updateMergeBar();
};
function toggleMergeSelect(id){
  if (!selectMode) return;
  selectMode.ids.has(id) ? selectMode.ids.delete(id) : selectMode.ids.add(id);
  render(); updateMergeBar();
}
function updateMergeBar(){
  if (!selectMode) return;
  const base = features.find(x => x.id === selectMode.baseId), n = selectMode.ids.size;
  const unit = SCHEMA[selectMode.layer].geom === 'Polygon' ? 'area' : 'ruas';
  $('#drawMsg').textContent = `🔗 Ketuk ${unit} ${SCHEMA[selectMode.layer].label.toLowerCase()} lain untuk digabung ke "${displayName(base)}" (oranye). Terpilih: ${n}`;
  $('#drawOk').textContent = n ? `Gabungkan (${n})` : 'Gabungkan';
  $('#drawOk').classList.remove('hidden');
}
function loadTurf(){
  if (window.turf) return Promise.resolve();
  return new Promise((res, rej) => {
    const s = document.createElement('script');
    s.src = 'https://unpkg.com/@turf/turf@7/turf.min.js';
    s.onload = () => window.turf ? res() : rej(new Error('Library penggabung area gagal dimuat.'));
    s.onerror = () => rej(new Error('Library penggabung area gagal dimuat (perlu internet).'));
    document.head.appendChild(s);
  });
}
function turfUnion(polys){
  const fc = turf.featureCollection(polys);
  try { return turf.union(fc); } catch(e){ return polys.slice(1).reduce((acc, p) => turf.union(acc, p), polys[0]); } // versi lama turf
}
async function mergePolygons(list){
  await loadTurf();
  const polys = list.map(c => turf.polygon(c));
  let u = turfUnion(polys), gapFixed = false;
  if (!u) throw new Error('Area tidak bisa digabung.');
  if (u.geometry.type === 'MultiPolygon'){
    // tutup celah kecil (≤ 3 m) antar area yang digambar terpisah
    const grown = turfUnion(polys.map(p => turf.buffer(p, 3, {units:'meters'})));
    if (grown && grown.geometry.type === 'Polygon'){
      const shrunk = turf.buffer(grown, -3, {units:'meters'});
      if (shrunk && shrunk.geometry.type === 'Polygon'){ u = turf.simplify(shrunk, {tolerance:0.000004, highQuality:true}); gapFixed = true; }
    }
  }
  if (u.geometry.type !== 'Polygon') throw new Error('Area yang dipilih tidak bersentuhan (ada celah lebih dari 3 m), jadi tidak bisa digabung menjadi satu area.\nGunakan "Ubah Bentuk" untuk merapatkan batasnya, lalu coba lagi.');
  return {coords:u.geometry.coordinates, gapFixed};
}
async function doMerge(){
  if (!selectMode) return;
  const base = features.find(x => x.id === selectMode.baseId);
  const others = [...selectMode.ids].map(id => features.find(x => x.id === id)).filter(Boolean);
  if (!others.length) return toast('Ketuk minimal satu data lain untuk digabung');
  if ([base, ...others].some(f => String(f.id).startsWith('tmp') || f._pending)) return alert('Sebagian data belum terkirim ke server.\nTunggu sampai terkirim (perlu sinyal), lalu gabungkan.');
  if (!navigator.onLine) return alert('Menggabungkan data memerlukan koneksi internet.\n\nTips: untuk melanjutkan jalan yang belum selesai saat offline, gunakan tombol "➕ Lanjutkan".');
  const isPoly = base.geometry.type === 'Polygon';
  let geometry, note = '';
  try {
    if (isPoly){
      showLoading(true, 'Menggabungkan area…');
      const r = await mergePolygons([base, ...others].map(f => f.geometry.coordinates));
      geometry = {type:'Polygon', coordinates:r.coords};
      if (r.gapFixed) note = '\n\nCatatan: ada celah kecil antar area yang disambung otomatis.';
    } else {
      const r = chainLines([base, ...others].map(f => f.geometry.coordinates));
      geometry = {type:'LineString', coordinates:r.coords};
      if (r.maxGap > 30) note = `\n\nPerhatian: ada celah ${fmt(r.maxGap)} m antar ruas yang akan disambung garis lurus.`;
    }
  } catch(e){ showLoading(false); return alert(e.message || e); }
  showLoading(false);
  const size = isPoly ? `luas ${fmt(polyArea(geometry.coordinates)/10000, 2)} ha` : `panjang ${fmt(lineLength(geometry.coordinates))} m`;
  if (!confirm(`Gabungkan ${others.length + 1} ${isPoly ? 'area' : 'ruas'} menjadi "${displayName(base)}" (${size})?\n\nIsian data mengikuti "${displayName(base)}". ${others.length} data lainnya dipindahkan ke Tempat Sampah (bisa dipulihkan admin).${note}`)) return;

  const props = JSON.parse(JSON.stringify(base.props));
  const names = others.map(f => displayName(f)).filter(n => n !== displayName(base));
  if (names.length) props.keterangan = [props.keterangan, `Digabung dari: ${[...new Set(names)].join(', ')} (${tglID(new Date(), false)}).`].filter(Boolean).join(' ');
  props.fotos = [...getFotos(base), ...others.flatMap(getFotos)];
  showLoading(true, 'Menyimpan penggabungan…');
  try {
    const {data, error} = await sb.rpc('gabungkan_fitur', {p_target:base.id, p_geometry:geometry, p_props:props, p_hapus:others.map(f => f.id)});
    if (error) throw error;
    upsertLocal(fromRow(data));
    const gone = new Set(others.map(f => f.id));
    features = features.filter(f => !gone.has(f.id));
    selectMode = null; hideBar(); render(); saveCache();
    toast(`🔗 ${others.length + 1} ${isPoly ? 'area' : 'ruas'} digabung menjadi "${displayName(base)}"`, 4500);
    setTimeout(() => zoomTo(base.id), 300);
  } catch(e){ dbErr(e, 'menggabungkan data'); }
  finally { showLoading(false); }
}
