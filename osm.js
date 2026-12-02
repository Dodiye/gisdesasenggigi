/* =====================================================================
   IMPOR DARI OPENSTREETMAP (via Overpass API, gratis)
   Data OSM © OpenStreetMap contributors, lisensi ODbL.
   ===================================================================== */
const OVERPASS = ['https://overpass-api.de/api/interpreter', 'https://overpass.kumi.systems/api/interpreter'];
const OSM_CATS = {
  jalan:     {label:'🛣️ Jalan', layer:'jalan'},
  sungai:    {label:'🌊 Sungai & saluran', layer:'sungai'},
  fasilitas: {label:'🏛️ Fasilitas umum', layer:'fasilitas'},
  wisata:    {label:'🏖️ Pariwisata (hotel, homestay, restoran, pantai)', layer:'wisata'}
};

function osmQuery(bb, cats, gang){
  const b = `(${bb.s},${bb.w},${bb.n},${bb.e})`, q = [];
  if (cats.includes('jalan')) q.push(`way["highway"~"^(trunk|primary|secondary|tertiary|unclassified|residential|living_street|service|track${gang ? '|path|footway|pedestrian' : ''})$"]${b};`);
  if (cats.includes('sungai')) q.push(`way["waterway"~"^(river|stream|canal|drain|ditch)$"]${b};`);
  if (cats.includes('fasilitas')) q.push(
    `nwr["amenity"~"^(school|kindergarten|college|university|place_of_worship|hospital|clinic|doctors|townhall|marketplace|community_centre|police|grave_yard)$"]${b};`,
    `nwr["office"="government"]${b};`, `nwr["landuse"="cemetery"]${b};`, `nwr["leisure"~"^(pitch|sports_centre|stadium)$"]${b};`);
  if (cats.includes('wisata')) q.push(
    `nwr["tourism"~"^(hotel|motel|resort|guest_house|hostel|apartment|chalet|attraction|viewpoint)$"]${b};`,
    `nwr["amenity"~"^(restaurant|cafe|bar)$"]${b};`, `nwr["natural"="beach"]${b};`);
  return `[out:json][timeout:90];(${q.join('')});out geom;`;
}
async function fetchOverpass(query){
  let lastErr;
  for (const url of OVERPASS){
    try {
      const res = await fetch(url, {method:'POST', body:'data=' + encodeURIComponent(query), headers:{'Content-Type':'application/x-www-form-urlencoded'}});
      if (res.status === 429 || res.status === 504) { lastErr = new Error('Server OpenStreetMap sedang sibuk. Coba lagi beberapa menit lagi.'); continue; }
      if (!res.ok) { lastErr = new Error('Server OpenStreetMap menolak permintaan (' + res.status + ').'); continue; }
      return await res.json();
    } catch(e){ lastErr = e; }
  }
  throw lastErr;
}

/* ---------- Penerjemahan tag OSM → isian aplikasi ---------- */
const num = v => { const n = parseFloat(String(v || '').replace(',', '.')); return isNaN(n) ? '' : n; };
function surfaceToJenis(s){
  if (!s) return '';
  if (/^(asphalt|chipseal)$/.test(s)) return 'Aspal';
  if (/^concrete/.test(s)) return 'Beton';
  if (/^(paving_stones|sett|cobblestone|bricks|unhewn_cobblestone)$/.test(s)) return 'Paving';
  if (/^(unpaved|dirt|ground|earth|gravel|fine_gravel|compacted|mud|sand|grass|rock|pebblestone)$/.test(s)) return 'Tanah';
  return '';
}
function smoothToKondisi(s){
  if (/^(excellent|good)$/.test(s)) return 'Baik';
  if (s === 'intermediate') return 'Sedang';
  if (/^(bad|very_bad|horrible|very_horrible|impassable)$/.test(s)) return 'Rusak';
  return '';
}
const HW_LABEL = {trunk:'jalan arteri', primary:'jalan utama', secondary:'jalan kolektor', tertiary:'jalan penghubung', unclassified:'jalan desa', residential:'jalan permukiman', living_street:'jalan lingkungan', service:'jalan akses', track:'jalan tani/tanah', path:'jalan setapak', footway:'gang/jalan setapak', pedestrian:'jalan pejalan kaki'};

function fasilitasJenis(t){
  const a = t.amenity, n = (t.name || '').toLowerCase();
  if (/^(school|kindergarten|college|university)$/.test(a)) return 'Sekolah';
  if (a === 'place_of_worship') return t.religion === 'muslim' ? 'Masjid/Musholla' : t.religion === 'hindu' ? 'Pura' : t.religion === 'christian' ? 'Gereja' : (/masjid|musholl?a|mushola|surau/.test(n) ? 'Masjid/Musholla' : /pura/.test(n) ? 'Pura' : /gereja/.test(n) ? 'Gereja' : 'Lainnya');
  if (a === 'clinic' || a === 'doctors' || a === 'hospital') return 'Puskesmas/Pustu';
  if (a === 'marketplace') return 'Pasar';
  if (a === 'grave_yard' || t.landuse === 'cemetery') return 'Makam';
  if (t.leisure) return 'Lapangan/Olahraga';
  if (a === 'townhall' || t.office === 'government') return /desa|kades|kepala desa/.test(n) ? 'Kantor Desa' : 'Lainnya';
  return 'Lainnya';
}
function wisataJenis(t){
  if (/^(hotel|motel|resort)$/.test(t.tourism)) return 'Hotel';
  if (/^(guest_house|hostel|apartment|chalet)$/.test(t.tourism)) return 'Homestay/Villa';
  if (/^(restaurant|cafe|bar)$/.test(t.amenity)) return 'Restoran/Kafe';
  if (t.natural === 'beach') return 'Pantai';
  if (/^(attraction|viewpoint)$/.test(t.tourism)) return 'Objek Wisata';
  return 'Lainnya';
}
function elCenter(el){
  if (el.type === 'node') return [el.lon, el.lat];
  if (el.bounds) return [(el.bounds.minlon + el.bounds.maxlon)/2, (el.bounds.minlat + el.bounds.maxlat)/2];
  if (el.geometry && el.geometry.length){ const g = el.geometry.filter(Boolean); return [g.reduce((s,p) => s+p.lon, 0)/g.length, g.reduce((s,p) => s+p.lat, 0)/g.length]; }
  if (el.center) return [el.center.lon, el.center.lat];
  return null;
}
function osmToRows(data, cats){
  const out = [];
  (data.elements || []).forEach(el => {
    const t = el.tags || {}, osm_id = `${el.type}/${el.id}`;
    const src = 'Diimpor dari OpenStreetMap';
    if (cats.includes('jalan') && t.highway && el.type === 'way' && el.geometry){
      const coords = el.geometry.filter(Boolean).map(p => [p.lon, p.lat]); if (coords.length < 2) return;
      out.push({cat:'jalan', row:{layer:'jalan', geometry:{type:'LineString', coordinates:coords}, props:{
        nama: t.name || t.ref || `Tanpa nama (${HW_LABEL[t.highway] || t.highway})`, jenis: surfaceToJenis(t.surface), kondisi: smoothToKondisi(t.smoothness),
        lebar: num(t.width), fotos:[], keterangan: `${src} (${HW_LABEL[t.highway] || t.highway}). Kondisi & lebar perlu dicek di lapangan.`, osm_id}}});
      return;
    }
    if (cats.includes('sungai') && t.waterway && el.type === 'way' && el.geometry){
      const coords = el.geometry.filter(Boolean).map(p => [p.lon, p.lat]); if (coords.length < 2) return;
      const jenis = t.waterway === 'river' ? 'Sungai' : t.waterway === 'stream' ? 'Kali' : 'Saluran Irigasi';
      out.push({cat:'sungai', row:{layer:'sungai', geometry:{type:'LineString', coordinates:coords}, props:{
        nama: t.name || `${jenis} tanpa nama`, jenis, rawan_banjir:'', lebar: num(t.width), fotos:[], keterangan: src + '. Status rawan banjir perlu diisi.', osm_id}}});
      return;
    }
    const isWisata = t.tourism || /^(restaurant|cafe|bar)$/.test(t.amenity) || t.natural === 'beach';
    const isFas = !isWisata && (t.amenity || t.office === 'government' || t.landuse === 'cemetery' || t.leisure);
    const c = elCenter(el); if (!c) return;
    if (cats.includes('wisata') && isWisata){
      const jenis = wisataJenis(t);
      out.push({cat:'wisata', row:{layer:'wisata', geometry:{type:'Point', coordinates:c}, props:{
        nama: t.name || `${jenis} (tanpa nama)`, jenis, kamar: num(t.rooms), kontak: t.phone || t['contact:phone'] || t.website || t['contact:website'] || '',
        fotos:[], keterangan: src, osm_id}}});
    } else if (cats.includes('fasilitas') && isFas){
      const jenis = fasilitasJenis(t);
      out.push({cat:'fasilitas', row:{layer:'fasilitas', geometry:{type:'Point', coordinates:c}, props:{
        nama: t.name || `${jenis} (tanpa nama)`, jenis, kondisi:'', pengelola: t.operator || '', fotos:[], keterangan: src + '. Kondisi bangunan perlu dicek.', osm_id}}});
    }
  });
  return out;
}

/* ---------- Cek duplikat ---------- */
const normName = s => String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
function isDuplicate(r){
  const p = r.row.props;
  if (features.some(f => f.props.osm_id === p.osm_id)) return 'sudah pernah diimpor';
  if (/tanpa nama/i.test(p.nama)) return '';
  const pt = pointOf(r.row), nm = normName(p.nama);
  const near = features.find(f => f.layer === r.row.layer && normName(displayName(f)) === nm && dist(pointOf(f), pt) < (r.row.geometry.type === 'Point' ? 40 : 150));
  return near ? 'nama & lokasi sama dengan data yang ada' : '';
}

/* ---------- Tampilan ---------- */
let osmPreview = null;
function clearOsmPreview(){ if (osmPreview){ map.removeLayer(osmPreview); osmPreview = null; } }
function openOsmImport(){
  if (!canEdit()) return;
  const desa = features.filter(f => f.layer === 'batas' && f.props.tingkat === 'Desa');
  openModal('Impor dari OpenStreetMap', `<form id="osmForm"><div class="modal-body"><div class="form-grid">
    <div class="info-box">🌍 Mengambil data jalan, sungai, fasilitas &amp; wisata dari OpenStreetMap (peta dunia gratis yang diisi relawan). Data rumah warga tidak tersedia di OSM. Kondisi jalan biasanya kosong dan perlu dicek di lapangan.</div>
    <div class="f"><label class="lb">Area</label>
      <select class="input" name="area">
        ${desa.length ? desa.map(d => `<option value="${d.id}">Di dalam batas: ${esc(displayName(d))}</option>`).join('') : ''}
        <option value="view">Area peta yang tampil sekarang</option>
      </select>
      ${desa.length ? '' : '<div class="hint">Tips: gambar/impor batas desa dulu agar hanya data di dalam desa yang diambil.</div>'}</div>
    <div class="f"><label class="lb">Jenis Data</label><div class="chips">${Object.entries(OSM_CATS).map(([k,c]) => `<label class="chip"><input type="checkbox" name="cat" value="${k}" checked> ${c.label}</label>`).join('')}</div></div>
    <div class="f"><label class="chip"><input type="checkbox" name="gang"> Sertakan gang &amp; jalan setapak</label></div>
    <div class="f" id="osmResult"></div>
  </div></div><div class="modal-foot"><button type="button" class="btn outline" id="osmCancel">Batal</button><button class="btn" type="submit" id="osmGo">🔍 Cari Data</button></div></form>`, true);
  $('#osmCancel').onclick = () => { clearOsmPreview(); closeModal(); };
  $('#osmForm').onsubmit = e => { e.preventDefault(); osmSearch(new FormData(e.target)); };
}
async function osmSearch(fd){
  const cats = fd.getAll('cat'); if (!cats.length) return alert('Pilih minimal satu jenis data.');
  if (!navigator.onLine) return alert('Impor dari OpenStreetMap memerlukan koneksi internet.');
  const area = fd.get('area'), poly = area !== 'view' ? features.find(f => f.id === area) : null;
  let bb;
  if (poly){ const r = poly.geometry.coordinates[0]; bb = {w:Math.min(...r.map(c => c[0])), e:Math.max(...r.map(c => c[0])), s:Math.min(...r.map(c => c[1])), n:Math.max(...r.map(c => c[1]))}; }
  else { const b = map.getBounds(); bb = {w:b.getWest(), e:b.getEast(), s:b.getSouth(), n:b.getNorth()}; }
  if ((bb.e - bb.w) * (bb.n - bb.s) > 0.04) return alert('Area terlalu luas (lebih dari ±20×20 km). Perbesar (zoom in) peta ke area desa, lalu coba lagi.');
  const btn = $('#osmGo'); btn.disabled = true; btn.textContent = 'Mencari…';
  $('#osmResult').innerHTML = '<div class="muted">⏳ Mengambil data dari OpenStreetMap… (bisa sampai 1 menit)</div>';
  try {
    const data = await fetchOverpass(osmQuery(bb, cats, fd.get('gang') === 'on'));
    let rows = osmToRows(data, cats);
    if (poly) rows = rows.filter(r => featInside({geometry:r.row.geometry}, poly.geometry.coordinates));
    rows.forEach(r => r.dup = isDuplicate(r));
    showOsmResult(rows, cats);
  } catch(e){
    $('#osmResult').innerHTML = `<div class="warn-box">Gagal mengambil data: ${esc(e.message || e)}<br>Periksa koneksi internet atau coba lagi nanti.</div>`;
  } finally { if ($('#osmGo')){ btn.disabled = false; btn.textContent = '🔍 Cari Lagi'; } }
}
function showOsmResult(rows, cats){
  clearOsmPreview();
  const fresh = rows.filter(r => !r.dup), dups = rows.length - fresh.length;
  if (!rows.length){ $('#osmResult').innerHTML = '<div class="warn-box">Tidak ada data OpenStreetMap di area ini untuk jenis yang dipilih.</div>'; return; }
  // pratinjau di peta (oranye), terlihat setelah modal ditutup
  osmPreview = L.featureGroup(fresh.map(r => r.row.geometry.type === 'Point'
    ? L.circleMarker([r.row.geometry.coordinates[1], r.row.geometry.coordinates[0]], {radius:6, color:'#ea580c', weight:2, fillOpacity:.5})
    : L.polyline(r.row.geometry.coordinates.map(c => [c[1], c[0]]), {color:'#ea580c', weight:4, dashArray:'4 4'})));
  const rowsHtml = cats.map(k => {
    const all = rows.filter(r => r.cat === k), nw = all.filter(r => !r.dup);
    const unnamed = nw.filter(r => /tanpa nama/i.test(r.row.props.nama)).length;
    const km = k === 'jalan' || k === 'sungai' ? ` · ${fmt(nw.reduce((s,r) => s + lineLength(r.row.geometry.coordinates), 0)/1000, 2)} km` : '';
    return `<tr><td><label class="chip" style="border:0;padding:0"><input type="checkbox" name="imp" value="${k}" ${nw.length ? 'checked' : 'disabled'}> ${OSM_CATS[k].label}</label></td><td><b>${nw.length}</b> baru${km}${unnamed ? ` <span class="muted">(${unnamed} tanpa nama)</span>` : ''}</td><td class="muted">${all.length - nw.length ? (all.length - nw.length) + ' sudah ada' : ''}</td></tr>`;
  }).join('');
  const sample = fresh.filter(r => !/tanpa nama/i.test(r.row.props.nama)).slice(0, 8).map(r => esc(r.row.props.nama)).join(', ');
  $('#osmResult').innerHTML = `<label class="lb">Hasil Pencarian</label>
    <table class="dt" style="margin-bottom:8px"><tbody>${rowsHtml}</tbody></table>
    ${sample ? `<div class="muted">Contoh: ${sample}${fresh.length > 8 ? ', …' : ''}</div>` : ''}
    ${dups ? `<div class="muted" style="margin-top:4px">${dups} data dilewati karena sudah ada di aplikasi.</div>` : ''}
    <label class="chip" style="margin-top:8px"><input type="checkbox" id="osmSkipUnnamed"> Lewati data tanpa nama</label>
    <div class="btn-row" style="margin-top:10px">
      <button type="button" class="btn outline" id="osmPreviewBtn">🗺️ Lihat di Peta</button>
      <button type="button" class="btn" id="osmImportBtn" ${fresh.length ? '' : 'disabled'}>⬇️ Impor ke Aplikasi</button>
    </div>
    <p class="muted">Data dari OpenStreetMap © kontributor OpenStreetMap (lisensi ODbL).</p>`;
  $('#osmPreviewBtn').onclick = () => {
    if (!osmPreview.getLayers().length) return toast('Tidak ada data baru untuk ditampilkan');
    const host = $('#modal'); host.classList.add('hidden');
    osmPreview.addTo(map); map.fitBounds(osmPreview.getBounds(), {padding:[40,40]});
    showBar('Pratinjau data OpenStreetMap (oranye putus-putus)', 'point');
    $('#drawCancel').textContent = 'Kembali';
    const back = (e) => { if (e) e.stopImmediatePropagation(); map.removeLayer(osmPreview); hideBar(); $('#drawCancel').textContent = 'Batal'; host.classList.remove('hidden'); $('#drawCancel').removeEventListener('click', back, true); };
    $('#drawCancel').addEventListener('click', back, true);
  };
  $('#osmImportBtn').onclick = () => {
    const pick = $$('[name="imp"]:checked').map(c => c.value), skipUnnamed = $('#osmSkipUnnamed').checked;
    const sel = fresh.filter(r => pick.includes(r.cat) && !(skipUnnamed && /tanpa nama/i.test(r.row.props.nama)));
    if (!sel.length) return alert('Tidak ada data yang dipilih.');
    if (sel.length > 1500 && !confirm(`${sel.length} data akan diimpor. Ini cukup banyak dan mungkin butuh beberapa menit. Lanjutkan?`)) return;
    mutate({t:'insertMany', rows: sel.map(r => ({tmp:'tmp-' + uid(), row:r.row}))});
    clearOsmPreview(); closeModal(); addOsmAttribution();
    const count = {}; sel.forEach(r => count[r.cat] = (count[r.cat]||0) + 1);
    toast(`✅ Diimpor dari OpenStreetMap: ${Object.entries(count).map(([k,n]) => `${n} ${OSM_CATS[k].layer}`).join(', ')}`, 5000);
  };
}

/* ---------- Atribusi wajib OSM ---------- */
let osmAttrAdded = false;
function addOsmAttribution(){
  if (osmAttrAdded) return;
  map.attributionControl.addAttribution('Sebagian data © <a href="https://www.openstreetmap.org/copyright" target="_blank">kontributor OpenStreetMap</a>');
  osmAttrAdded = true;
}
const _renderOrig = render;
render = function(){ _renderOrig(); if (!osmAttrAdded && features.some(f => f.props.osm_id)) addOsmAttribution(); };

$('#btnOsm').onclick = openOsmImport;
