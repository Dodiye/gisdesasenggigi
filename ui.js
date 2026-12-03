/* =====================================================================
   ANTARMUKA: peta, layer, popup, filter, tabel, statistik,
   menggambar, form + validasi, GPS, rekam jalur.
   ===================================================================== */
document.title = 'WebGIS ' + NAMA_DESA;
$('#appTitle').textContent = 'WebGIS ' + NAMA_DESA;
$('#loginTitle').textContent = 'WebGIS ' + NAMA_DESA;

/* ---------- Peta & peta dasar ---------- */
const map = L.map('map', {zoomControl:true, maxZoom:20}).setView(CFG.CENTER, CFG.ZOOM);
const esriStreetUrl = 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/{z}/{y}/{x}';
const satUrl = 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}';
const labelUrl = 'https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}';
const tileOpt = (a, n=19) => ({maxZoom:20, maxNativeZoom:n, crossOrigin:true, attribution:a});
const esriStreet = L.tileLayer(esriStreetUrl, tileOpt('Peta &copy; Esri'));
const sat = L.tileLayer(satUrl, tileOpt('Citra &copy; Esri', 18));
const hybrid = L.layerGroup([L.tileLayer(satUrl, tileOpt('Citra &copy; Esri', 18)), L.tileLayer(labelUrl, tileOpt('', 18))]);
const osm = L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', tileOpt('&copy; OpenStreetMap'));
const baseMaps = {'Peta Jalan (Esri)':esriStreet, 'Citra Satelit':sat, 'Satelit + Label':hybrid};
if (location.protocol !== 'file:') baseMaps['OpenStreetMap'] = osm;
esriStreet.addTo(map);
let currentBaseUrl = esriStreetUrl;
L.control.layers(baseMaps, null, {position:'topright'}).addTo(map);
map.on('baselayerchange', e => { currentBaseUrl = e.layer === sat ? satUrl : e.layer === hybrid ? satUrl : e.layer === osm ? 'https://tile.openstreetmap.org/{z}/{x}/{y}.png' : esriStreetUrl; });
L.control.scale({imperial:false, position:'bottomleft'}).addTo(map);
try { map.pm.setLang('id'); } catch(e){}
map.pm.setGlobalOptions({snappable:true, snapDistance:15});

const groups = {}; LAYERS.forEach(l => groups[l] = L.featureGroup().addTo(map));
const visible = {}; LAYERS.forEach(l => visible[l] = true);
let featureLayers = {};
let showLabels = false;
const TOUCH = L.Browser.mobile || ('ontouchstart' in window);
// Garis & area digambar di canvas dengan area sentuh lebar (lebih mudah diketuk di HP, lebih ringan untuk ratusan jalan)
const featRenderer = L.canvas({padding:0.5, tolerance: TOUCH ? 14 : 6});
const svgRenderer = L.svg();
const LABEL_MIN_ZOOM = 16;
const labelsActive = () => showLabels && map.getZoom() >= LABEL_MIN_ZOOM;
let lastLabelState = false;
map.on('zoomend', () => { if (labelsActive() !== lastLabelState) render(); });

/* Urutan layer (bisa diatur pengguna): indeks 0 = paling depan */
const ORDER_KEY = 'webgis_layer_order';
const DEFAULT_ORDER = Object.keys(DRAW_ORDER).sort((a,b) => DRAW_ORDER[b]-DRAW_ORDER[a]);
let layerOrder = (() => { try { const o = JSON.parse(localStorage.getItem(ORDER_KEY) || 'null'); if (Array.isArray(o) && o.length === LAYERS.length && LAYERS.every(l => o.includes(l))) return o; } catch(e){} return [...DEFAULT_ORDER]; })();
const layerRank = l => layerOrder.length - layerOrder.indexOf(l);   // makin besar = makin depan
let heatLayer = null;

/* ---------- Ikon & gaya ---------- */
const SVG_HOUSE = '<svg viewBox="0 0 24 24" width="15" height="15" fill="#fff"><path d="M12 3 2 12h3v8h5v-6h4v6h5v-8h3z"/></svg>';
const SVG_BRIDGE = '<svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="#fff" stroke-width="2.2" stroke-linecap="round"><path d="M2 17h20M4 17v-3a8 8 0 0 1 16 0v3M8 17v-5M12 17V9.5M16 17v-5"/></svg>';
const divIcon = (html, size=[30,30], anchor=[15,15]) => L.divIcon({className:'pin', html, iconSize:size, iconAnchor:anchor, popupAnchor:[0,-anchor[1]+2]});
function iconFor(f){
  const p = f.props, pend = f._pending ? ' pend' : '';
  switch (f.layer){
    case 'jembatan': return divIcon(`<div class="sq-shape${pend}" style="background:${KOND[p.kondisi]||GREY}">${SVG_BRIDGE}</div>`, [28,28], [14,14]);
    case 'rumah': return divIcon(`<div class="pin-shape${pend}" style="background:${STATUS[p.status]||GREY}"><span>${SVG_HOUSE}</span></div>`, [30,30], [15,30]);
    case 'fasilitas': return divIcon(`<div class="ci-shape${pend}" style="border-color:${KOND[p.kondisi]||'#ea580c'};border-width:3px">${EMOJI_FASILITAS[p.jenis]||'📍'}</div>`);
    case 'wisata': return divIcon(`<div class="ci-shape${pend}" style="border-color:${WISATA};border-width:3px">${EMOJI_WISATA[p.jenis]||'⭐'}</div>`);
    case 'titik_kumpul': return divIcon(`<div class="sq-shape${pend}" style="background:${EVAK}">🚩</div>`, [28,28], [14,14]);
    default: return divIcon(`<div class="ci-shape${pend}">📍</div>`);
  }
}
function placeholderIcon(layer){ return iconFor({layer, props:{}, _pending:false}); }
function riverWeight(lebar){ const w = Number(lebar)||0; return w >= 10 ? 7 : w >= 4 ? 5 : 3; }
function pathStyle(f){
  const s = pathStyleBase(f); if (!s) return s;
  s.renderer = featRenderer;
  if (selectMode && f.layer === selectMode.layer){
    if (f.id === selectMode.baseId) Object.assign(s, {color:'#f59e0b', weight:(s.weight||3)+4, dashArray:null, opacity:1, fillOpacity:.3});
    else if (selectMode.ids.has(f.id)) Object.assign(s, {color:'#facc15', weight:(s.weight||3)+4, dashArray:null, opacity:1, fillOpacity:.3});
  }
  return s;
}
function pathStyleBase(f){
  const p = f.props, op = f._pending ? .55 : .9;
  switch (f.layer){
    case 'jalan': return {color:KOND[p.kondisi]||GREY, weight:6, opacity:op, lineCap:'round', lineJoin:'round'};
    case 'sungai': return {color:RIVER, weight:riverWeight(p.lebar), opacity:op*.9, lineCap:'round', dashArray:p.jenis === 'Saluran Irigasi' ? '8 6' : null};
    case 'evakuasi': return {color:SCHEMA.evakuasi.colors[p.jenis]||EVAK, weight:5, opacity:op, dashArray:'12 8', lineCap:'round'};
    case 'batas': { const c = TINGKAT[p.tingkat]||'#7c3aed', s = TINGKAT_STYLE[p.tingkat]||TINGKAT_STYLE.Desa; return {color:c, weight:s.w, dashArray:s.dash, fillColor:c, fillOpacity:s.fill, opacity:op}; }
    case 'rawan': { const c = RISIKO[p.risiko]||'#f97316'; return {color:c, weight:2, dashArray:'4 4', fillColor:c, fillOpacity:.22, opacity:op}; }
  }
}
function makeLayer(f){
  const g = f.geometry; let lyr;
  if (g.type === 'Point') lyr = L.marker([g.coordinates[1], g.coordinates[0]], {icon:iconFor(f), zIndexOffset: layerRank(f.layer) * 1000});
  else if (g.type === 'LineString') lyr = L.polyline(g.coordinates.map(c => [c[1], c[0]]), pathStyle(f));
  else lyr = L.polygon(g.coordinates.map(r => r.map(c => [c[1], c[0]])), pathStyle(f));
  const name = esc(displayName(f));
  if (lastLabelState && f.layer !== 'rumah') lyr.bindTooltip(name, {permanent:true, direction: g.type === 'Point' ? 'top' : 'center', offset: g.type === 'Point' ? [0,-14] : [0,0], className:'map-label'});
  else lyr.bindTooltip(name, g.type === 'Point' ? {direction:'top', offset:[0,-16]} : {sticky:true});
  return lyr;
}

/* ---------- Popup ---------- */
function privValue(f, k){
  if (isAdmin() && privCache[f.id] && privCache[f.id][k]) return privCache[f.id][k];
  return f.props[k + '_mask'] || '';
}
function popupHtml(id){
  const f = features.find(x => x.id === id); if (!f) return '';
  const S = SCHEMA[f.layer];
  let rows = '';
  S.fields.forEach(fd => {
    if (fd.t === 'photos') return;
    const v = fd.t === 'private' ? privValue(f, fd.k) : fmtVal(f.props[fd.k]);
    const lock = fd.t === 'private' ? (isAdmin() ? ' 🔓' : ' 🔒') : '';
    rows += `<tr><td>${esc(fd.l.replace(/ \(.*\)$/,''))}${lock}</td><td>${v === '' || v == null ? '-' : esc(v)}</td></tr>`;
  });
  const g = f.geometry;
  if (g.type === 'LineString') rows += `<tr><td>Panjang</td><td><b>${fmt(featLength(f))} m</b></td></tr>`;
  else if (g.type === 'Polygon'){
    const a = featArea(f); rows += `<tr><td>Luas</td><td><b>${fmt(a/10000,2)} ha</b></td></tr>`;
    if (!PUBLIC_MODE){ const w = isiWilayah(f);
      rows += `<tr><td>Rumah di dalam</td><td><b>${w.rumah}</b> rumah · ${w.jiwa} jiwa</td></tr><tr><td>Tidak layak huni</td><td>${w.rtlh}</td></tr><tr><td>KK dgn warga rentan</td><td>${w.rentan}</td></tr>`; }
  } else rows += `<tr><td>Koordinat</td><td>${g.coordinates[1].toFixed(6)}, ${g.coordinates[0].toFixed(6)}</td></tr>`;

  const fotos = PUBLIC_MODE ? [] : getFotos(f);
  const gal = fotos.length ? `<div class="gallery">${fotos.map(ft => `<figure><img data-foto="${esc(ft.p)}" data-cap="${esc(tglID(ft.t, false))}" alt="…" onclick="App.lightbox(this)"><figcaption>${esc(tglID(ft.t, false))}</figcaption></figure>`).join('')}</div>` : '';
  const famHtml = typeof keluargaPopupHtml === 'function' && f.layer === 'rumah' ? keluargaPopupHtml(id) : '';
  const osmSrc = f.props.osm_id ? `<div class="meta">Sumber awal: <a href="https://www.openstreetmap.org/${esc(f.props.osm_id)}" target="_blank" rel="noopener">OpenStreetMap</a></div>` : '';
  const meta = f.updated_at && !PUBLIC_MODE ? `<div class="meta">Diperbarui ${tglID(f.updated_at)}${f.updated_by ? ' oleh ' + esc(f.updated_by) : ''}</div>` : '';
  const pend = f._pending ? `<div class="pending-note">⏳ Belum terkirim ke server — akan dikirim otomatis saat ada sinyal.</div>` : '';
  let acts = '';
  if (canEdit()) acts += `<button onclick="App.editAttr('${id}')">✏️ Edit</button><button onclick="App.editGeom('${id}')">📐 ${g.type === 'Point' ? 'Pindah' : 'Ubah Bentuk'}</button>`;
  if (canEdit() && g.type === 'LineString' && App.extend) acts += `<button onclick="App.extend('${id}')">➕ Lanjutkan</button>`;
  if (canEdit() && g.type !== 'Point' && App.merge) acts += `<button onclick="App.merge('${id}')">🔗 Gabungkan</button>`;
  if (USER && !PUBLIC_MODE && !String(id).startsWith('tmp')) acts += `<button onclick="App.history('${id}')">🕘 Riwayat</button>`;
  if (isAdmin()) acts += `<button class="del" onclick="App.remove('${id}')">🗑️ Hapus</button>`;
  return `<div class="pp"><div class="pp-type">${S.icon} ${S.label}</div><h4>${esc(displayName(f))}</h4>
    <table>${rows}</table>${famHtml}${gal}${pend}${meta}${osmSrc}${acts ? `<div class="pp-actions">${acts}</div>` : ''}</div>`;
}
map.on('popupopen', e => fillFotos(e.popup.getElement()));

/* ---------- Filter ---------- */
const filterState = {};
LAYERS.forEach(l => { filterState[l] = {}; const fd = fieldDef(l, SCHEMA[l].filter); if (fd && fd.o) fd.o.forEach(o => filterState[l][o] = true); });
let quickFlag = null;
function passFilter(f){
  const k = SCHEMA[f.layer].filter, v = f.props[k];
  if (v && v in filterState[f.layer] && !filterState[f.layer][v]) return false;
  if (f.layer === 'rumah' && quickFlag === 'bantuan') return (f.props.bantuan||[]).length > 0;
  if (f.layer === 'rumah' && quickFlag === 'rentan') return (f.props.rentan||[]).length > 0;
  return true;
}

/* ---------- Render ---------- */
let pendingRender = false;
function render(){
  LAYERS.forEach(l => groups[l].clearLayers());
  featureLayers = {};
  lastLabelState = labelsActive();
  [...features].sort((a,b) => (layerRank(a.layer)-layerRank(b.layer)) || ((TINGKAT_ORDER[a.props.tingkat]??0) - (TINGKAT_ORDER[b.props.tingkat]??0))).forEach(f => {
    if (!SCHEMA[f.layer] || !passFilter(f)) return;
    const lyr = makeLayer(f);
    if (pickMode){ if (f.layer === pickMode.layer) lyr.on('click', e => { L.DomEvent.stop(e); const cb = pickMode.onPick; pickMode = null; hideBar(); render(); cb(f.id); }); }
    else if (selectMode){ if (f.layer === selectMode.layer && f.id !== selectMode.baseId) lyr.on('click', e => { L.DomEvent.stop(e); toggleMergeSelect(f.id); }); }
    else lyr.bindPopup(() => popupHtml(f.id), {maxWidth:320, minWidth:240});
    groups[f.layer].addLayer(lyr);
    featureLayers[f.id] = lyr;
  });
  updateHeat(); updateCounts(); renderTable(); renderStats(); doSearch();
}
const TINGKAT_ORDER = {Desa:0, Dusun:1, RW:2, RT:3};
function updateHeat(){
  if (heatLayer){ map.removeLayer(heatLayer); heatLayer = null; }
  if (!$('#tgHeat').checked || PUBLIC_MODE) return;
  if (!L.heatLayer){ toast('Fitur peta kepadatan belum termuat (perlu internet)'); return; }
  const pts = features.filter(f => f.layer === 'rumah' && f.props.status === 'Tidak Layak Huni').map(f => [f.geometry.coordinates[1], f.geometry.coordinates[0], 1]);
  heatLayer = L.heatLayer(pts, {radius:28, blur:22, maxZoom:17, gradient:{0.3:'#fde68a', 0.6:'#f97316', 1:'#b91c1c'}}).addTo(map);
}
function zoomTo(id){
  const lyr = featureLayers[id];
  if (!lyr){ toast('Data ini sedang disembunyikan oleh filter.'); return; }
  const f = features.find(x => x.id === id);
  if (!visible[f.layer]) setLayerVisible(f.layer, true);
  if (isMobile()) setSidebar(false);
  if (lyr.getLatLng) map.setView(lyr.getLatLng(), Math.max(map.getZoom(), 18));
  else map.fitBounds(lyr.getBounds(), {padding:[60,60], maxZoom:18});
  setTimeout(() => lyr.openPopup(lyr.getLatLng ? undefined : lyr.getCenter()), 350);
}

/* ---------- Legenda ---------- */
const legend = L.control({position:'bottomright'});
legend.onAdd = function(){
  const d = L.DomUtil.create('div', 'legend' + (isMobile() ? ' closed' : ''));
  d.id = 'legend';
  L.DomEvent.disableClickPropagation(d); L.DomEvent.disableScrollPropagation(d);
  return d;
};
legend.addTo(map);
function renderLegend(){
  const d = $('#legend'); if (!d) return;
  const ln = (c, w, dash) => `<span class="ln" style="border-top:${w}px ${dash ? 'dashed' : 'solid'} ${c}"></span>`;
  const sq = c => `<span class="dot" style="background:${c};border-radius:3px"></span>`;
  const ar = (c, dash) => `<span class="ar" style="border-color:${c};border-style:${dash ? 'dashed' : 'solid'};background:${c}33"></span>`;
  const show = l => visible[l] && (!PUBLIC_MODE || l !== 'rumah');
  let h = `<div class="lh"><span>Legenda</span><span>▾</span></div><div class="lb">`;
  if (show('batas')) h += `<div class="ls">Batas Wilayah</div>` + Object.keys(TINGKAT).map(t => `<div class="li">${ln(TINGKAT[t], 3, TINGKAT_STYLE[t].dash)}${t}</div>`).join('');
  if (show('jalan')) h += `<div class="ls">Jalan</div>` + Object.keys(KOND).map(k => `<div class="li">${ln(KOND[k],4)}${k}</div>`).join('');
  if (show('sungai')) h += `<div class="ls">Sungai</div><div class="li">${ln(RIVER,6)}Sungai besar (≥10 m)</div><div class="li">${ln(RIVER,3)}Sungai kecil / kali</div><div class="li">${ln(RIVER,3,true)}Saluran irigasi</div>`;
  if (show('jembatan')) h += `<div class="ls">Jembatan</div>` + Object.keys(KOND).map(k => `<div class="li">${sq(KOND[k])}${k}</div>`).join('');
  if (show('rumah')) h += `<div class="ls">Rumah Warga</div><div class="li"><span class="dot" style="background:${STATUS['Layak Huni']}"></span>Layak huni</div><div class="li"><span class="dot" style="background:${STATUS['Tidak Layak Huni']}"></span>Tidak layak huni</div>`;
  if (show('fasilitas')) h += `<div class="ls">Fasilitas Umum</div>` + Object.entries(EMOJI_FASILITAS).filter(([j]) => features.some(f => f.layer === 'fasilitas' && f.props.jenis === j)).map(([j, e]) => `<div class="li">${e} ${j}</div>`).join('') || '';
  if (show('wisata')) h += `<div class="ls">Pariwisata</div>` + Object.entries(EMOJI_WISATA).filter(([j]) => features.some(f => f.layer === 'wisata' && f.props.jenis === j)).map(([j, e]) => `<div class="li">${e} ${j}</div>`).join('');
  if (show('rawan')) h += `<div class="ls">Zona Rawan Bencana</div>` + Object.keys(RISIKO).map(k => `<div class="li">${ar(RISIKO[k], true)}Risiko ${k}</div>`).join('');
  if (show('evakuasi') || show('titik_kumpul')) h += `<div class="ls">Evakuasi</div>` + (show('evakuasi') ? `<div class="li">${ln(EVAK,4,true)}Jalur evakuasi</div>` : '') + (show('titik_kumpul') ? `<div class="li">🚩 Titik kumpul</div>` : '');
  h += '</div>';
  const closed = d.classList.contains('closed');
  d.innerHTML = h; d.classList.toggle('closed', closed);
  d.querySelector('.lh').onclick = () => d.classList.toggle('closed');
}

/* ---------- Sidebar ---------- */
function setSidebar(open){ $('#app').classList.toggle('collapsed', !open); setTimeout(() => map.invalidateSize(), 300); }
const closeIfMobile = () => { if (isMobile()) setSidebar(false); };
$('#sideBackdrop').onclick = () => setSidebar(false);
$('#btnSeeMap').onclick = () => setSidebar(false);
(() => { // geser panel ke kiri untuk menutup
  let x0 = null, y0 = null;
  const sb = $('#sidebar');
  sb.addEventListener('touchstart', e => { x0 = e.touches[0].clientX; y0 = e.touches[0].clientY; }, {passive:true});
  sb.addEventListener('touchend', e => {
    if (x0 === null) return;
    const dx = e.changedTouches[0].clientX - x0, dy = e.changedTouches[0].clientY - y0;
    if (dx < -70 && Math.abs(dy) < 60 && isMobile()) setSidebar(false);
    x0 = null;
  }, {passive:true});
})();
$('#btnToggle').onclick = () => setSidebar($('#app').classList.contains('collapsed'));
if (isMobile()) setSidebar(false);
$$('.tabs button').forEach(b => b.onclick = () => {
  $$('.tabs button').forEach(x => x.classList.toggle('active', x === b));
  $$('.tab').forEach(t => t.classList.toggle('active', t.id === 'tab-' + b.dataset.tab));
  if (b.dataset.tab === 'admin' && typeof loadAdminPanel === 'function') loadAdminPanel();
  if (typeof onTabOpen === 'function') onTabOpen(b.dataset.tab);
});
const availLayers = () => PUBLIC_MODE ? PUBLIC_LAYERS : LAYERS;

function buildSidebar(){
  // tombol tambah, dikelompokkan
  $('#addGroups').innerHTML = GROUPS.map(g => `<div class="grp-title">${g.label}</div><div class="add-grid">` +
    g.layers.map(l => `<button class="add-btn" data-add="${l}"><span class="ic" style="background:${SCHEMA[l].bg}">${SCHEMA[l].icon}</span><span>${SCHEMA[l].label}<small>${SCHEMA[l].hint}</small></span></button>`).join('') + '</div>').join('');
  $$('[data-add]').forEach(b => b.onclick = () => startDraw(b.dataset.add));
  // daftar layer
  $('#layerList').innerHTML = GROUPS.map(g => {
    const ls = g.layers.filter(l => availLayers().includes(l)); if (!ls.length) return '';
    return `<div class="grp-title">${g.label}</div>` + ls.map(l => `<label class="layer-row"><input type="checkbox" id="vis-${l}" ${visible[l] ? 'checked' : ''}> <span>${SCHEMA[l].icon}</span><span class="nm">${SCHEMA[l].label}</span><span class="badge" id="cnt-${l}">0</span></label>`).join('');
  }).join('');
  availLayers().forEach(l => $(`#vis-${l}`).onchange = e => setLayerVisible(l, e.target.checked));
  $('#layerList').insertAdjacentHTML('beforeend', `<button class="btn outline sm" id="btnOrder" style="margin-top:6px">↕️ Atur urutan layer (depan/belakang)</button>`);
  $('#btnOrder').onclick = openLayerOrder;
  // filter
  $('#filterBox').innerHTML = GROUPS.map(g => {
    const ls = g.layers.filter(l => availLayers().includes(l) && Object.keys(filterState[l]).length); if (!ls.length) return '';
    return `<details class="fgrp"><summary>${g.label}</summary>` + ls.map(l => {
      const fd = fieldDef(l, SCHEMA[l].filter), colors = SCHEMA[l].colors || {};
      return `<div class="fg"><div class="fg-title">${SCHEMA[l].label} — ${fd.l.replace(/ \(.*\)$/,'')}</div><div class="chips">` +
        Object.keys(filterState[l]).map(v => `<label class="chip"><input type="checkbox" data-fl="${l}" data-fv="${esc(v)}" ${filterState[l][v] ? 'checked' : ''}>${colors[v] ? `<span class="dot" style="background:${colors[v]}"></span>` : (l === 'fasilitas' ? EMOJI_FASILITAS[v] : l === 'wisata' ? EMOJI_WISATA[v] : '')} ${esc(v)}</label>`).join('') + '</div></div>';
    }).join('') + '</details>';
  }).join('');
  $$('[data-fl]').forEach(c => c.onchange = () => { filterState[c.dataset.fl][c.dataset.fv] = c.checked; render(); });
  // pilihan layer di tabel/ekspor/impor
  const opts = availLayers().map(l => `<option value="${l}">${SCHEMA[l].icon} ${SCHEMA[l].label}</option>`).join('');
  const keep = $('#tableLayer').value;
  $('#tableLayer').innerHTML = opts; if (keep && availLayers().includes(keep)) $('#tableLayer').value = keep;
  $('#exportLayer').innerHTML = '<option value="all">Semua layer</option>' + opts;
  $('#importAs').innerHTML = '<option value="auto">Otomatis (deteksi dari isi file)</option>' + LAYERS.map(l => `<option value="${l}">${SCHEMA[l].label}</option>`).join('');
  renderLegend();
}
function setLayerVisible(l, on){
  visible[l] = on;
  const cb = $(`#vis-${l}`); if (cb) cb.checked = on;
  on ? map.addLayer(groups[l]) : map.removeLayer(groups[l]);
  if (on) renderSoon(); else renderLegend();
}
const renderSoon = debounce(() => render(), 60);
function updateCounts(){ availLayers().forEach(l => { const el = $(`#cnt-${l}`); if (el) el.textContent = features.filter(f => f.layer === l).length; }); renderLegend(); }

$('#tgLabels').onchange = e => { showLabels = e.target.checked; render(); if (showLabels && map.getZoom() < LABEL_MIN_ZOOM) toast(`Label nama tampil saat peta diperbesar (zoom ${LABEL_MIN_ZOOM} ke atas)`); };
$('#tgHeat').onchange = () => updateHeat();

function setFilter(l, k, v){ filterState[l][k] = v; }
$$('[data-quick]').forEach(b => b.onclick = () => {
  const q = b.dataset.quick;
  LAYERS.forEach(l => Object.keys(filterState[l]).forEach(k => setFilter(l, k, true)));
  quickFlag = null;
  const only = list => availLayers().forEach(l => setLayerVisible(l, list.includes(l)));
  if (q === 'reset') availLayers().forEach(l => setLayerVisible(l, true));
  else if (q === 'jalanRusak'){ only(['jalan','jembatan','batas']); ['Baik','Sedang'].forEach(k => { setFilter('jalan', k, false); setFilter('jembatan', k, false); }); }
  else if (q === 'rtlh'){ only(['rumah','batas']); setFilter('rumah', 'Layak Huni', false); }
  else if (q === 'bantuan'){ only(['rumah','batas']); quickFlag = 'bantuan'; }
  else if (q === 'rentan'){ only(['rumah','rawan','evakuasi','titik_kumpul','batas']); quickFlag = 'rentan'; }
  else if (q === 'bencana') only(['rawan','evakuasi','titik_kumpul','batas','fasilitas']);
  buildSidebar(); render(); closeIfMobile();
  if (q !== 'reset'){ const vis = Object.values(featureLayers).filter(x => map.hasLayer(x)); if (vis.length) map.fitBounds(L.featureGroup(vis).getBounds(), {padding:[50,50], maxZoom:18}); }
  toast(q === 'reset' ? 'Semua data ditampilkan' : 'Filter diterapkan');
});

/* ---------- Urutan layer ---------- */
function openLayerOrder(){
  const draw = () => {
    const list = layerOrder.filter(l => availLayers().includes(l));
    $('#orderList').innerHTML = list.map((l, i) => `<div class="list-row">
      <span class="badge">${i+1}</span><span>${SCHEMA[l].icon}</span>
      <div class="grow"><b>${SCHEMA[l].label}</b><small>${SCHEMA[l].geom === 'Point' ? 'Ikon/titik' : SCHEMA[l].geom === 'Line' ? 'Garis' : 'Area'}</small></div>
      <button type="button" class="btn outline sm" data-up="${l}" ${i === 0 ? 'disabled' : ''} title="Ke depan">▲</button>
      <button type="button" class="btn outline sm" data-down="${l}" ${i === list.length-1 ? 'disabled' : ''} title="Ke belakang">▼</button></div>`).join('');
    const move = (l, d) => { const i = layerOrder.indexOf(l), j = i + d;
      // lompati layer yang tidak tersedia (mode publik)
      let k = j; while (k >= 0 && k < layerOrder.length && !availLayers().includes(layerOrder[k])) k += d;
      if (k < 0 || k >= layerOrder.length) return;
      [layerOrder[i], layerOrder[k]] = [layerOrder[k], layerOrder[i]];
      try { localStorage.setItem(ORDER_KEY, JSON.stringify(layerOrder)); } catch(e){}
      draw(); render(); };
    $$('[data-up]').forEach(b => b.onclick = () => move(b.dataset.up, -1));
    $$('[data-down]').forEach(b => b.onclick = () => move(b.dataset.down, +1));
  };
  openModal('Urutan Layer', `<div class="modal-body">
    <p class="muted" style="margin-top:0">Nomor 1 tampil <b>paling depan</b>. Tekan ▲ untuk memindahkan ke depan, ▼ ke belakang. Pengaturan tersimpan di perangkat ini.</p>
    <div id="orderList"></div>
    <p class="muted">Catatan: ikon/titik (rumah, jembatan, fasilitas, dll.) selalu tampil di atas garis dan area. Urutan di sini mengatur garis vs area, dan ikon vs ikon.</p>
  </div><div class="modal-foot"><button type="button" class="btn outline" id="orderReset">Kembalikan bawaan</button><button type="button" class="btn" onclick="closeModal()">Selesai</button></div>`);
  $('#orderReset').onclick = () => { layerOrder = [...DEFAULT_ORDER]; try { localStorage.removeItem(ORDER_KEY); } catch(e){} draw(); render(); };
  draw();
}

/* ---------- Pencarian ---------- */
function doSearch(){
  const q = $('#searchInput').value.trim().toLowerCase(), box = $('#searchResults');
  if (!q){ box.innerHTML = ''; return; }
  const res = features.filter(f => Object.entries(f.props).some(([k,v]) => k !== 'fotos' && !k.endsWith('_mask') && String(fmtVal(v)).toLowerCase().includes(q))).slice(0, 30);
  box.innerHTML = res.length ? res.map(f => {
    const sub = f.layer === 'rumah' ? `RT ${f.props.rt||'-'}/RW ${f.props.rw||'-'} · ${f.props.status||''}` : (f.props.kondisi || f.props.jenis || f.props.tingkat || f.props.risiko || '');
    return `<div class="sr" data-id="${f.id}"><span>${SCHEMA[f.layer].icon}</span><div><b>${esc(displayName(f))}</b><small>${SCHEMA[f.layer].label} · ${esc(sub)}</small></div></div>`;
  }).join('') : '<div class="muted" style="padding:8px">Tidak ditemukan.</div>';
  box.querySelectorAll('.sr').forEach(el => el.onclick = () => zoomTo(el.dataset.id));
}
$('#searchInput').addEventListener('input', doSearch);

/* ---------- Tabel ---------- */
let sortState = {k:null, dir:1};
$('#tableLayer').onchange = () => { sortState = {k:null, dir:1}; renderTable(); };
function renderTable(){
  const l = $('#tableLayer').value; if (!l || !SCHEMA[l]) return;
  const S = SCHEMA[l];
  let rows = features.filter(f => f.layer === l);
  if (sortState.k){
    const k = sortState.k;
    rows.sort((a,b) => { const x = getVal(a,k), y = getVal(b,k), nx = parseFloat(x), ny = parseFloat(y);
      return ((!isNaN(nx) && !isNaN(ny)) ? nx-ny : String(fmtVal(x)).localeCompare(String(fmtVal(y)), 'id', {numeric:true})) * sortState.dir; });
  }
  $('#tableInfo').textContent = `${rows.length} data ${S.label.toLowerCase()}`;
  const head = '<thead><tr>' + S.cols.map(k => `<th data-k="${k}">${esc(colLabel(l,k))}${sortState.k === k ? (sortState.dir > 0 ? ' ▲' : ' ▼') : ''}</th>`).join('') + '</tr></thead>';
  const body = '<tbody>' + (rows.length ? rows.map(f => `<tr data-id="${f.id}" class="${f._pending ? 'pending' : ''}">` + S.cols.map(k => { const v = getVal(f,k);
    return `<td>${v === '' || v == null || (Array.isArray(v) && !v.length) ? '-' : esc(k === 'panjang_m' ? fmt(v) : fmtVal(v))}</td>`; }).join('') + '</tr>').join('')
    : `<tr><td colspan="${S.cols.length}" class="muted">Belum ada data.</td></tr>`) + '</tbody>';
  const t = $('#dataTable'); t.innerHTML = head + body;
  t.querySelectorAll('th').forEach(th => th.onclick = () => { sortState = {k:th.dataset.k, dir: sortState.k === th.dataset.k ? -sortState.dir : 1}; renderTable(); });
  t.querySelectorAll('tbody tr[data-id]').forEach(tr => tr.onclick = () => zoomTo(tr.dataset.id));
}

/* ---------- Statistik ---------- */
function bar(label, val, max, color, txt){
  const pct = max ? Math.max(2, val/max*100) : 0;
  return `<div class="bar-row"><div class="top"><span>${label}</span><b>${txt}</b></div><div class="bar"><span style="width:${val ? Math.min(100,pct) : 0}%;background:${color}"></span></div></div>`;
}
function renderStats(){
  const by = l => features.filter(f => f.layer === l);
  const jalan = by('jalan'), jemb = by('jembatan'), sungai = by('sungai'), rumah = by('rumah'), fas = by('fasilitas'),
        wis = by('wisata'), rawan = by('rawan'), tk = by('titik_kumpul'), batas = by('batas');
  const kmJalan = jalan.reduce((s,f) => s + featLength(f), 0)/1000;
  const jiwa = rumah.reduce((s,f) => s + (Number(f.props.jiwa)||0), 0);
  const kap = tk.reduce((s,f) => s + (Number(f.props.kapasitas)||0), 0);
  let h = `<h3>Ringkasan ${esc(NAMA_DESA)}</h3><div class="cards">
    <div class="card"><div class="v">${fmt(kmJalan,2)} km</div><div class="l">Jalan (${jalan.length} ruas)</div></div>
    <div class="card"><div class="v">${jemb.length}</div><div class="l">Jembatan</div></div>
    <div class="card"><div class="v">${fmt(sungai.reduce((s,f) => s + featLength(f), 0)/1000,2)} km</div><div class="l">Sungai/saluran</div></div>
    ${PUBLIC_MODE ? '' : `<div class="card"><div class="v">${rumah.length}</div><div class="l">Rumah · ${fmt(jiwa)} jiwa</div></div>`}
    <div class="card"><div class="v">${fas.length}</div><div class="l">Fasilitas umum</div></div>
    <div class="card"><div class="v">${wis.length}</div><div class="l">Usaha/objek wisata · ${fmt(wis.reduce((s,f) => s + (Number(f.props.kamar)||0), 0))} kamar</div></div>
    <div class="card"><div class="v">${tk.length}</div><div class="l">Titik kumpul · kapasitas ${fmt(kap)}</div></div>
    <div class="card"><div class="v">${rawan.length}</div><div class="l">Zona rawan bencana</div></div></div>`;

  h += `<h3>Jalan per Kondisi</h3><div class="stat-box">` + ['Baik','Sedang','Rusak'].map(k => { const sel = jalan.filter(f => f.props.kondisi === k); const km = sel.reduce((s,f) => s + featLength(f), 0)/1000; return bar(`${k} (${sel.length} ruas)`, km, kmJalan, KOND[k], fmt(km,2)+' km'); }).join('') + '</div>';
  h += `<h3>Jembatan & Fasilitas per Kondisi</h3><div class="stat-box">` + ['Baik','Sedang','Rusak'].map(k => bar(`Jembatan ${k.toLowerCase()}`, jemb.filter(f => f.props.kondisi === k).length, jemb.length, KOND[k], jemb.filter(f => f.props.kondisi === k).length)).join('')
    + ['Rusak'].map(k => bar('Fasilitas umum rusak', fas.filter(f => f.props.kondisi === k).length, fas.length, KOND[k], fas.filter(f => f.props.kondisi === k).length)).join('') + '</div>';

  if (!PUBLIC_MODE){
    const rtlh = rumah.filter(f => f.props.status === 'Tidak Layak Huni').length;
    h += `<h3>Rumah Warga</h3><div class="stat-box">${bar('Layak huni', rumah.length-rtlh, rumah.length, STATUS['Layak Huni'], rumah.length-rtlh)}${bar('Tidak layak huni', rtlh, rumah.length, STATUS['Tidak Layak Huni'], rtlh)}${bar('Tanpa listrik', rumah.filter(f => f.props.listrik === 'Tidak').length, rumah.length, '#f97316', rumah.filter(f => f.props.listrik === 'Tidak').length)}</div>`;
    const penerima = rumah.filter(f => (f.props.bantuan||[]).length).length;
    h += `<h3>Penerima Bantuan (${penerima} KK)</h3><div class="stat-box">` + OPS_BANTUAN.map(o => { const n = rumah.filter(f => (f.props.bantuan||[]).includes(o)).length; return bar(o, n, rumah.length, '#7c3aed', n + ' KK'); }).join('')
      + (rtlh ? `<div class="muted" style="margin-top:6px">Rumah tidak layak huni yang <b>belum</b> menerima bantuan apa pun: <b>${rumah.filter(f => f.props.status === 'Tidak Layak Huni' && !(f.props.bantuan||[]).length).length}</b></div>` : '') + '</div>';
    h += `<h3>Warga Rentan</h3><div class="stat-box">` + OPS_RENTAN.map(o => { const n = rumah.filter(f => (f.props.rentan||[]).includes(o)).length; return bar(o, n, rumah.length, '#db2777', n + ' KK'); }).join('') + '</div>';
    // kesiapsiagaan
    const rawanTinggi = rawan.filter(z => z.props.risiko === 'Tinggi');
    const diZona = rumah.filter(r => rawanTinggi.some(z => inPolygon(r.geometry.coordinates, z.geometry.coordinates)));
    const jiwaZona = diZona.reduce((s,f) => s + (Number(f.props.jiwa)||0), 0);
    h += `<h3>Kesiapsiagaan Bencana</h3><div class="stat-box">
      ${bar('Rumah di zona risiko tinggi', diZona.length, rumah.length, '#dc2626', `${diZona.length} rumah · ${jiwaZona} jiwa`)}
      ${bar('Di antaranya KK dengan warga rentan', diZona.filter(f => (f.props.rentan||[]).length).length, diZona.length || 1, '#db2777', diZona.filter(f => (f.props.rentan||[]).length).length + ' KK')}
      ${bar('Kapasitas titik kumpul vs jumlah jiwa', kap, Math.max(kap, jiwa), EVAK, `${fmt(kap)} / ${fmt(jiwa)} jiwa`)}
      ${tk.length && kap < jiwa ? `<div class="warn-box">⚠️ Kapasitas titik kumpul kurang ${fmt(jiwa-kap)} orang dari jumlah jiwa yang terdata.</div>` : ''}
      ${!tk.length ? `<div class="warn-box">⚠️ Belum ada titik kumpul evakuasi yang dipetakan.</div>` : ''}</div>`;
    // per RT/RW
    const grp = {};
    rumah.forEach(f => { const key = `RT ${f.props.rt||'-'} / RW ${f.props.rw||'-'}`; const g = grp[key] = grp[key] || {r:0, j:0, t:0, v:0};
      g.r++; g.j += Number(f.props.jiwa)||0; if (f.props.status === 'Tidak Layak Huni') g.t++; if ((f.props.rentan||[]).length) g.v++; });
    const keys = Object.keys(grp).sort((a,b) => a.localeCompare(b, 'id', {numeric:true}));
    h += `<h3>Per RT/RW (dari isian data rumah)</h3><div class="tbl-wrap" style="max-height:none"><table class="dt"><thead><tr><th>RT/RW</th><th>Rumah</th><th>Jiwa</th><th>RTLH</th><th>Rentan</th></tr></thead><tbody>` +
      (keys.length ? keys.map(k => `<tr><td>${esc(k)}</td><td>${grp[k].r}</td><td>${grp[k].j}</td><td>${grp[k].t}</td><td>${grp[k].v}</td></tr>`).join('') : '<tr><td colspan="5" class="muted">Belum ada data rumah.</td></tr>') + '</tbody></table></div>';
  }
  const bs = batas.sort((a,b) => ((TINGKAT_ORDER[a.props.tingkat]??9)-(TINGKAT_ORDER[b.props.tingkat]??9)) || displayName(a).localeCompare(displayName(b), 'id', {numeric:true}));
  h += `<h3>Per Batas Wilayah (dihitung dari peta)</h3><div class="tbl-wrap" style="max-height:none"><table class="dt"><thead><tr><th>Wilayah</th><th>Luas (ha)</th>${PUBLIC_MODE ? '' : '<th>Rumah</th><th>Jiwa</th><th>RTLH</th>'}</tr></thead><tbody>` +
    (bs.length ? bs.map(f => { const w = isiWilayah(f); return `<tr data-id="${f.id}"><td><span class="dot" style="background:${TINGKAT[f.props.tingkat]||GREY}"></span> ${esc(displayName(f))} <span class="muted">${esc(f.props.tingkat||'')}</span></td><td>${fmt(featArea(f)/10000,2)}</td>${PUBLIC_MODE ? '' : `<td>${w.rumah}</td><td>${w.jiwa}</td><td>${w.rtlh}</td>`}</tr>`; }).join('')
      : '<tr><td colspan="5" class="muted">Belum ada batas wilayah.</td></tr>') + '</tbody></table></div>';
  $('#statsBox').innerHTML = h;
  $('#statsBox').querySelectorAll('tr[data-id]').forEach(tr => tr.onclick = () => zoomTo(tr.dataset.id));
}

/* ---------- Menggambar & mengubah bentuk ---------- */
let drawType = null, editGeomId = null, track = null;
let selectMode = null, extendCtx = null;
let pickMode = null, pinCtx = null;      // pilih rumah / pin rumah untuk keluarga (lihat warga.js)   // mode pilih-untuk-gabung & lanjutkan garis (lihat merge.js)
function showBar(msg, mode){
  $('#drawMsg').textContent = msg;
  $('#drawUndo').classList.toggle('hidden', mode !== 'line' && mode !== 'polygon');
  $('#drawPause').classList.toggle('hidden', mode !== 'track');
  $('#drawOk').classList.toggle('hidden', mode === 'point');
  $('#drawOk').textContent = mode === 'edit' ? 'Simpan Posisi' : mode === 'merge' ? 'Gabungkan' : 'Selesai';
  $('#drawBar').classList.remove('hidden');
}
function hideBar(){ $('#drawBar').classList.add('hidden'); }
function startDraw(type){
  if (!canEdit()) return;
  cancelAll(); drawType = type;
  if (isMobile()) setSidebar(false);
  const S = SCHEMA[type];
  if (S.geom === 'Polygon'){
    const c = type === 'rawan' ? '#dc2626' : '#7c3aed';
    map.pm.enableDraw('Polygon', {templineStyle:{color:c, weight:3}, hintlineStyle:{color:c, dashArray:[5,5]}, pathOptions:{color:c, weight:3, fillOpacity:.1}, finishOn:'dblclick'});
    showBar(`${S.label}: klik titik-titik sudut mengelilingi area, lalu tekan Selesai`, 'polygon');
  } else if (S.geom === 'Line'){
    const c = type === 'sungai' ? RIVER : type === 'evakuasi' ? EVAK : '#0f766e';
    map.pm.enableDraw('Line', {templineStyle:{color:c, weight:4}, hintlineStyle:{color:c, dashArray:[5,5]}, pathOptions:{color:c, weight:5}, finishOn:'dblclick'});
    showBar(`${S.label}: klik titik-titik di peta, lalu tekan Selesai`, 'line');
  } else {
    map.pm.enableDraw('Marker', {markerStyle:{icon:placeholderIcon(type)}, continueDrawing:false});
    showBar(`Klik lokasi ${S.label.toLowerCase()} di peta`, 'point');
  }
}
map.on('pm:create', e => {
  const geom = e.layer.toGeoJSON().geometry;
  map.removeLayer(e.layer); map.pm.disableDraw(); hideBar();
  if (geom.type === 'LineString' && geom.coordinates.length < 2) return toast('Garis minimal 2 titik');
  if (geom.type === 'Polygon' && geom.coordinates[0].length < 4) return toast('Area minimal 3 titik');
  if (extendCtx){ const c = extendCtx; extendCtx = null; return finishExtend(c.id, geom.coordinates); }
  if (pinCtx){ const c = pinCtx; pinCtx = null; return openForm('rumah', {geometry:geom, prefill:c.prefill, linkKeluarga:c.ids}); }
  openForm(drawType, {geometry:geom});
});
const activeDrawer = () => (drawType && SCHEMA[drawType].geom === 'Polygon') ? map.pm.Draw.Polygon : map.pm.Draw.Line;
$('#drawUndo').onclick = () => { try { activeDrawer()._removeLastVertex(); } catch(e){} };
$('#drawPause').onclick = () => { if (!track) return; track.paused = !track.paused; $('#drawPause').textContent = track.paused ? '▶ Lanjut' : '⏸ Jeda'; $('#drawMsg').textContent = trackMsg(); };
$('#drawOk').onclick = () => {
  if (selectMode) return doMerge();
  if (track) return finishTrack();
  if (editGeomId) return saveGeomEdit();
  try { const d = activeDrawer(), min = d === map.pm.Draw.Polygon ? 3 : 2;
    if (d._layer && d._layer.getLatLngs().length >= min) d._finishShape(); else toast(`Tambahkan minimal ${min} titik dulu`);
  } catch(e){ toast('Klik titik pertama/terakhir sekali lagi untuk selesai'); }
};
$('#drawCancel').onclick = () => { cancelAll(); toast('Dibatalkan'); };
let editLayer = null;
function cancelAll(){
  map.pm.disableDraw();
  extendCtx = null; pinCtx = null;
  if (selectMode || pickMode){ selectMode = null; pickMode = null; render(); }
  if (track) stopTrack();
  if (editGeomId){ endEditLayer(); editGeomId = null; pendingRender = false; render(); }
  hideBar();
}
function endEditLayer(){
  if (!editLayer) return;
  try { editLayer.pm.disable(); } catch(e){}
  if (editLayer._tmpEdit) map.removeLayer(editLayer);
  editLayer = null;
}
function editGeom(id){
  if (!canEdit()) return;
  cancelAll(); map.closePopup();
  const lyr = featureLayers[id]; if (!lyr) return;
  const f = features.find(x => x.id === id);
  editGeomId = id;
  if (f.geometry.type === 'Point') editLayer = lyr;
  else {
    const opt = {...pathStyleBase(f), renderer:svgRenderer};
    editLayer = (f.geometry.type === 'Polygon' ? L.polygon : L.polyline)(lyr.getLatLngs(), opt);
    editLayer._tmpEdit = true;
    groups[f.layer].removeLayer(lyr);
    editLayer.addTo(map);
  }
  editLayer.pm.enable({allowSelfIntersection:true, draggable:true});
  if (editLayer.dragging) editLayer.dragging.enable();
  if (isMobile()) setSidebar(false);
  showBar(f.geometry.type === 'Point' ? 'Geser ikon ke lokasi baru' : 'Geser titik-titik sudut/garis (klik kanan titik untuk menghapus)', 'edit');
}
function saveGeomEdit(){
  const id = editGeomId;
  const geom = editLayer ? editLayer.toGeoJSON().geometry : null;
  endEditLayer();
  editGeomId = null; pendingRender = false; hideBar();
  const f = features.find(x => x.id === id);
  if (geom && f){ mutate({t:'update', id, patch:{geometry:geom}}); toast(navigator.onLine ? 'Posisi disimpan' : 'Posisi disimpan di perangkat — dikirim saat ada sinyal'); }
  else render();
}

/* ---------- Rekam jalur GPS ---------- */
let wakeLock = null;
async function keepAwake(on){
  try { if (on && 'wakeLock' in navigator) wakeLock = await navigator.wakeLock.request('screen'); else if (!on && wakeLock){ await wakeLock.release(); wakeLock = null; } } catch(e){}
}
function chooseTrack(){
  const opts = ['jalan','sungai','evakuasi','batas','rawan'];
  openModal('Rekam Jalur dengan GPS', `<div class="modal-body"><p style="margin-top:0">Berjalan atau berkendara menyusuri objek; garis terekam otomatis dari GPS. Layar akan dijaga tetap menyala.</p><div class="choice">` +
    opts.map(l => `<button class="add-btn" data-tr="${l}"><span class="ic" style="background:${SCHEMA[l].bg}">${SCHEMA[l].icon}</span><span>${SCHEMA[l].label}<small>${SCHEMA[l].geom === 'Polygon' ? 'Kelilingi batas area — otomatis ditutup' : 'Susuri dari ujung ke ujung'}</small></span></button>`).join('') + '</div></div>');
  $$('[data-tr]').forEach(b => b.onclick = () => { closeModal(); startTrack(b.dataset.tr); });
}
function trackMsg(){
  if (!track) return '';
  const len = lineLength(track.pts);
  const acc = track.acc != null ? ` · akurasi ±${Math.round(track.acc)} m` : '';
  const wait = track.acc != null && track.acc > 30 ? ' — menunggu GPS lebih akurat…' : (track.acc == null ? ' — mencari sinyal GPS…' : '');
  return `🛰️ ${SCHEMA[track.type].label}: ${track.pts.length} titik · ${fmt(len)} m${acc}${track.paused ? ' (DIJEDA)' : ''}${wait}`;
}
function startTrack(type){
  if (!navigator.geolocation) return alert('Perangkat ini tidak mendukung GPS.');
  cancelAll();
  if (isMobile()) setSidebar(false);
  track = {type, pts:[], paused:false, acc:null,
    line:L.polyline([], {color:'#f97316', weight:5, dashArray:'6 6'}).addTo(map),
    me:L.circleMarker(CFG.CENTER, {radius:7, color:'#fff', weight:3, fillColor:'#2563eb', fillOpacity:1})};
  track.watch = navigator.geolocation.watchPosition(onTrackPos,
    err => toast('GPS: ' + (err.code === 1 ? 'izin lokasi ditolak' : err.message), 4000),
    {enableHighAccuracy:true, maximumAge:0, timeout:30000});
  keepAwake(true);
  $('#drawPause').textContent = '⏸ Jeda';
  showBar(trackMsg(), 'track');
}
function onTrackPos(pos){
  if (!track) return;
  const {latitude:lat, longitude:lng, accuracy} = pos.coords;
  track.acc = accuracy;
  track.me.setLatLng([lat,lng]); if (!map.hasLayer(track.me)) track.me.addTo(map);
  if (!track.paused && accuracy <= 30){
    const p = [lng, lat], last = track.pts[track.pts.length-1];
    if (!last || dist(last, p) >= 5){
      track.pts.push(p); track.line.addLatLng([lat,lng]);
      if (track.pts.length === 1) map.setView([lat,lng], 18); else map.panTo([lat,lng], {animate:true});
    }
  }
  $('#drawMsg').textContent = trackMsg();
}
function stopTrack(){
  if (!track) return;
  navigator.geolocation.clearWatch(track.watch);
  map.removeLayer(track.line); map.removeLayer(track.me);
  keepAwake(false);
  const t = track; track = null; hideBar();
  return t;
}
function finishTrack(){
  const t = stopTrack(); if (!t) return;
  if (t.extendId){ if (t.pts.length < 2) return toast(`Titik terekam terlalu sedikit (${t.pts.length}).`, 4000); return finishExtend(t.extendId, t.pts); }
  const isPoly = SCHEMA[t.type].geom === 'Polygon';
  if (t.pts.length < (isPoly ? 3 : 2)) return toast(`Titik terekam terlalu sedikit (${t.pts.length}). Coba lagi di tempat terbuka.`, 4000);
  const geometry = isPoly ? {type:'Polygon', coordinates:[[...t.pts, t.pts[0]]]} : {type:'LineString', coordinates:t.pts};
  openForm(t.type, {geometry});
}
$('#btnTrack').onclick = chooseTrack;

/* ---------- Modal & form ---------- */
let formCtx = null;
function openModal(title, html, wide=false){
  $('#modalTitle').textContent = title; $('#modalContent').innerHTML = html;
  $('.modal-box').classList.toggle('wide', wide);
  $('#modal').classList.remove('hidden');
}
function closeModal(){ $('#modal').classList.add('hidden'); $('#modalContent').innerHTML = ''; formCtx = null; }
$('#modalClose').onclick = closeModal;
$('#modal').addEventListener('click', e => { if (e.target.id === 'modal') closeModal(); });
function onIdSwapped(tmp, real){
  if (formCtx && formCtx.id === tmp) formCtx.id = real;
  if (editGeomId === tmp) editGeomId = real;
}

function openForm(layer, ctx){
  const S = SCHEMA[layer];
  const f = ctx.id ? features.find(x => x.id === ctx.id) : null;
  const p = f ? f.props : (ctx.prefill || {});
  formCtx = {layer, id:ctx.id || null, linkKeluarga:ctx.linkKeluarga || null, geometry:ctx.geometry || (f && f.geometry), fotos:getFotos(f || {props:{}}).map(x => ({...x})),
    priv0:{nik: f && isAdmin() && privCache[f.id] ? privCache[f.id].nik || '' : '', hp: f && isAdmin() && privCache[f.id] ? privCache[f.id].hp || '' : ''}};
  const g = formCtx.geometry;
  let html = '<form id="featForm" novalidate><div class="modal-body"><div class="form-grid">';
  if (g.type === 'LineString') html += `<div class="info-box">📏 Panjang terhitung otomatis: <b>${fmt(lineLength(g.coordinates))} m</b></div>`;
  else if (g.type === 'Polygon'){ const a = polyArea(g.coordinates); html += `<div class="info-box">📐 Luas terhitung otomatis: <b>${fmt(a/10000,2)} ha</b> (${fmt(a)} m²)</div>`; }
  else html += `<div class="info-box">📍 Koordinat: ${g.coordinates[1].toFixed(6)}, ${g.coordinates[0].toFixed(6)}</div>`;
  S.fields.forEach(fd => {
    const v = p[fd.k] ?? '';
    const lab = `<label class="lb">${esc(fd.l)}${fd.req ? ' <span class="req">*</span>' : ''}${fd.t === 'private' ? '<span class="lock">🔒 data pribadi</span>' : ''}</label>`;
    let inp = '';
    if (fd.t === 'select') inp = `<select class="input" name="${fd.k}"><option value="">— Pilih —</option>${fd.o.map(o => `<option${o === v ? ' selected' : ''}>${esc(o)}</option>`).join('')}</select>`;
    else if (fd.t === 'textarea') inp = `<textarea class="input" name="${fd.k}" rows="2">${esc(v)}</textarea>`;
    else if (fd.t === 'multi'){ const arr = Array.isArray(v) ? v : []; inp = `<div class="chips">${fd.o.map(o => `<label class="chip"><input type="checkbox" name="${fd.k}" value="${esc(o)}" ${arr.includes(o) ? 'checked' : ''}> ${esc(o)}</label>`).join('')}</div>`; }
    else if (fd.t === 'photos') inp = `<div class="photo-grid" id="photoGrid"></div><input type="file" accept="image/*" multiple id="fotoInput" class="hidden"><div class="hint">Maks. 6 foto. Foto lama tetap tersimpan di riwayat — tambahkan foto baru untuk kondisi "sesudah".</div>`;
    else if (fd.t === 'private'){
      const mask = p[fd.k + '_mask'] || '';
      if (isAdmin() || !f) inp = `<input class="input" name="${fd.k}" inputmode="${fd.k === 'nik' ? 'numeric' : 'tel'}" value="${esc(isAdmin() ? formCtx.priv0[fd.k] : '')}" ${fd.k === 'nik' ? 'maxlength="16"' : ''}>`;
      else inp = `<input class="input" name="${fd.k}" inputmode="${fd.k === 'nik' ? 'numeric' : 'tel'}" placeholder="${mask ? 'Tersimpan: ' + esc(mask) + ' — kosongkan jika tidak diubah' : 'Belum diisi'}" ${fd.k === 'nik' ? 'maxlength="16"' : ''}>`;
      if (!isAdmin()) inp += `<div class="hint">Hanya admin yang dapat melihat ${fd.k === 'nik' ? 'NIK' : 'nomor HP'} lengkap.</div>`;
    }
    else inp = `<input class="input" name="${fd.k}" type="${fd.t}" ${fd.t === 'number' ? 'step="any" min="0" inputmode="decimal"' : ''} value="${esc(v)}">`;
    html += `<div class="f${fd.half ? ' half' : ''}">${lab}${inp}</div>`;
  });
  html += `</div></div><div class="modal-foot"><button type="button" class="btn outline" id="formCancel">Batal</button><button type="submit" class="btn">💾 Simpan</button></div></form>`;
  openModal((f ? 'Edit ' : 'Tambah ') + S.label, html);
  $('#formCancel').onclick = () => { closeModal(); if (!f) toast('Data tidak disimpan'); };
  if ($('#photoGrid')){ renderFormPhotos(); $('#fotoInput').onchange = onPickPhotos; }
  $('#featForm').onsubmit = e => { e.preventDefault(); submitForm(e.target); };
}
function renderFormPhotos(){
  const grid = $('#photoGrid'); if (!grid || !formCtx) return;
  grid.innerHTML = formCtx.fotos.map((ft, i) => `<div class="ph"><img ${isPath(ft.p) ? `data-foto="${esc(ft.p)}"` : `src="${ft.p}"`} alt="…"><button type="button" data-rm="${i}" title="Hapus dari daftar">×</button><small>${esc(tglID(ft.t, false))}</small></div>`).join('')
    + (formCtx.fotos.length < 6 ? `<div class="photo-add" id="photoAdd">📷<br>Tambah foto</div>` : '');
  fillFotos(grid);
  grid.querySelectorAll('[data-rm]').forEach(b => b.onclick = () => { formCtx.fotos.splice(+b.dataset.rm, 1); renderFormPhotos(); });
  const add = $('#photoAdd'); if (add) add.onclick = () => $('#fotoInput').click();
}
function onPickPhotos(e){
  const files = Array.from(e.target.files).slice(0, 6 - formCtx.fotos.length);
  files.forEach(file => resizeImage(file, 1024, data => { if (!formCtx) return; formCtx.fotos.push({p:data, t:new Date().toISOString()}); renderFormPhotos(); }));
  e.target.value = '';
}
function resizeImage(file, max, cb){
  const r = new FileReader();
  r.onload = () => { const img = new Image();
    img.onload = () => { const s = Math.min(1, max / Math.max(img.width, img.height));
      const c = document.createElement('canvas'); c.width = Math.round(img.width*s); c.height = Math.round(img.height*s);
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height); cb(c.toDataURL('image/jpeg', 0.72)); };
    img.onerror = () => toast('File bukan gambar yang didukung');
    img.src = r.result; };
  r.readAsDataURL(file);
}

async function submitForm(form){
  if (!formCtx) return;
  const {layer, id, geometry} = formCtx, S = SCHEMA[layer], fd = new FormData(form);
  const old = id ? features.find(x => x.id === id) : null;
  const props = {}, priv = {};
  // pertahankan atribut tambahan yang bukan isian form (mis. osm_id sumber OpenStreetMap)
  if (old) Object.keys(old.props).forEach(k => { if (!S.fields.some(f => f.k === k) && !k.endsWith('_mask') && k !== 'fotos') props[k] = old.props[k]; });
  for (const field of S.fields){
    if (field.t === 'photos'){ props.fotos = formCtx.fotos.map(x => ({p:x.p, t:x.t})); continue; }
    if (field.t === 'multi'){ props[field.k] = fd.getAll(field.k); continue; }
    let v = (fd.get(field.k) ?? '').toString().trim();
    if (field.t === 'private'){
      v = field.k === 'nik' ? v.replace(/\s/g,'') : v.replace(/[\s\-().]/g,'');
      if (v && field.k === 'nik' && !/^\d{16}$/.test(v)) return alert('NIK harus 16 digit angka.');
      if (v && field.k === 'hp' && !/^(\+?62|0)8\d{7,12}$/.test(v)) return alert('Format nomor HP tidak valid.\nContoh: 081234567890 atau +6281234567890');
      if (isAdmin()){ if (v !== (formCtx.priv0[field.k] || '')) priv[field.k] = v; }
      else if (v) priv[field.k] = v;
      props[field.k + '_mask'] = field.k in priv ? (field.k === 'nik' ? maskNik(priv.nik) : maskHp(priv.hp)) : (old ? old.props[field.k + '_mask'] || '' : '');
      continue;
    }
    if (field.req && !v){ alert(`"${field.l}" wajib diisi.`); form.querySelector(`[name="${field.k}"]`)?.focus(); return; }
    if (field.t === 'number' && v !== ''){ v = parseFloat(v.replace(',', '.')); if (isNaN(v)) return alert(`"${field.l}" harus berupa angka.`); }
    props[field.k] = v;
  }
  // ---- Validasi & peringatan ----
  const warns = [];
  if (layer === 'rumah'){
    const norm = s => String(s||'').trim().toLowerCase().replace(/\s+/g,' ');
    const dup = features.find(x => x.layer === 'rumah' && x.id !== id && norm(x.props.kk) === norm(props.kk));
    if (dup) warns.push(`Kepala keluarga bernama "${props.kk}" sudah terdata (RT ${dup.props.rt||'-'}/RW ${dup.props.rw||'-'}).`);
    if (props.jiwa !== '' && (props.jiwa < 1 || props.jiwa > 30)) warns.push(`Jumlah anggota keluarga ${props.jiwa} tidak biasa.`);
    if (priv.nik){ const d = await checkNikDup(priv.nik, id); if (d) warns.push('NIK ini sudah terdaftar pada data rumah lain.'); }
  }
  if (layer === 'jembatan' && props.tahun !== '' && (props.tahun < 1900 || props.tahun > new Date().getFullYear())) warns.push(`Tahun dibangun ${props.tahun} tidak wajar.`);
  if (geometry.type === 'Point' || layer !== 'batas'){
    const desa = features.filter(x => x.layer === 'batas' && x.props.tingkat === 'Desa');
    const pt = pointOf({geometry});
    if (desa.length && !desa.some(d => inPolygon(pt, d.geometry.coordinates))) warns.push('Lokasi berada di LUAR batas desa yang sudah dipetakan.');
  }
  if (warns.length && !confirm('Periksa dulu:\n\n• ' + warns.join('\n• ') + '\n\nTetap simpan?')) return;

  if (id) mutate({t:'update', id, patch:{props, geometry}, priv});
  else {
    const tmp = 'tmp-' + uid();
    mutate({t:'insert', tmp, row:{layer, geometry, props}, priv});
    if (formCtx.linkKeluarga) mutate({t:'link', id:tmp, keluarga:formCtx.linkKeluarga});
  }
  closeModal();
  toast(navigator.onLine ? `${S.label} "${props.nama || props.kk}" disimpan` : `📴 Disimpan di perangkat — dikirim otomatis saat ada sinyal`, 3500);
}

/* ---------- GPS: lokasi saya & tandai di sini ---------- */
const locLayer = L.layerGroup().addTo(map);
function showLocation(lat, lng, acc){
  locLayer.clearLayers();
  if (acc) L.circle([lat,lng], {radius:acc, color:'#3b82f6', weight:1, fillOpacity:.12}).addTo(locLayer);
  L.circleMarker([lat,lng], {radius:8, color:'#fff', weight:3, fillColor:'#2563eb', fillOpacity:1}).addTo(locLayer).bindTooltip('Lokasi Anda');
}
function getPosition(cb){
  if (!navigator.geolocation) return alert('Perangkat ini tidak mendukung GPS.');
  toast('Mencari lokasi…');
  navigator.geolocation.getCurrentPosition(
    pos => { const {latitude:lat, longitude:lng, accuracy} = pos.coords; showLocation(lat, lng, accuracy); cb(lat, lng, accuracy); },
    err => alert('Lokasi tidak bisa didapat: ' + err.message + '\n\nPastikan GPS aktif dan izin lokasi diberikan.'),
    {enableHighAccuracy:true, timeout:20000, maximumAge:0});
}
$('#btnLocate').onclick = () => getPosition((lat, lng, acc) => { map.setView([lat,lng], 18); toast(`Akurasi ±${Math.round(acc)} m`); });
$('#btnMarkHere').onclick = () => {
  const pts = LAYERS.filter(l => SCHEMA[l].geom === 'Point');
  openModal('Tandai di Lokasi Saya', `<div class="modal-body"><p style="margin-top:0">Lokasi GPS Anda saat ini akan ditandai sebagai:</p><div class="choice">` +
    pts.map(l => `<button class="add-btn" data-here="${l}"><span class="ic" style="background:${SCHEMA[l].bg}">${SCHEMA[l].icon}</span>${SCHEMA[l].label}</button>`).join('') + '</div></div>');
  $$('[data-here]').forEach(b => b.onclick = () => { const t = b.dataset.here; closeModal();
    getPosition((lat, lng, acc) => { if (acc > 50) toast(`⚠️ Akurasi GPS rendah (±${Math.round(acc)} m). Periksa posisi titik.`, 4000);
      map.setView([lat,lng], 18); if (isMobile()) setSidebar(false); openForm(t, {geometry:{type:'Point', coordinates:[lng, lat]}}); }); });
};

/* ---------- Tampilan sesuai peran ---------- */
function applyRoleUI(){
  document.body.classList.toggle('can-edit', canEdit() && !PUBLIC_MODE);
  document.body.classList.toggle('is-admin', isAdmin() && !PUBLIC_MODE);
  document.body.classList.toggle('is-readonly', ROLE === 'pimpinan' && !PUBLIC_MODE);
  document.body.classList.toggle('public', PUBLIC_MODE);
  $('#userEmail').textContent = PUBLIC_MODE ? 'Mode Publik' : (USER ? USER.email : '');
  $('#roleBadge').textContent = PUBLIC_MODE ? 'tanpa data pribadi' : ROLE_LABEL[ROLE] || ROLE;
  $('#btnLogout').classList.toggle('hidden', PUBLIC_MODE);
  $('#btnLoginPublic').classList.toggle('hidden', !PUBLIC_MODE);
  $('#syncDot').classList.toggle('hidden', PUBLIC_MODE);
  if (PUBLIC_MODE) visible.rumah = false;
  if (!isAdmin() && $('.tabs button.active')?.dataset.tab === 'admin') $('.tabs button[data-tab="peta"]').click();
  $('#exportNote').textContent = PUBLIC_MODE ? 'Data publik tanpa data pribadi warga.' : isAdmin() ? 'Sebagai admin, ekspor menyertakan NIK & HP lengkap — simpan file dengan aman.' : 'NIK & HP diekspor dalam bentuk tersamar.';
  buildSidebar();
}
document.addEventListener('keydown', e => { if (e.key === 'Escape'){ if (!$('#lightbox').classList.contains('hidden')) $('#lightbox').classList.add('hidden'); else if (!$('#modal').classList.contains('hidden')) closeModal(); else cancelAll(); } });
window.addEventListener('resize', () => map.invalidateSize());
