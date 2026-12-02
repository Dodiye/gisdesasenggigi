/* =====================================================================
   DEFINISI LAYER, ATRIBUT, WARNA, DAN DATA CONTOH
   ===================================================================== */
const CFG = window.APP_CONFIG;
const NAMA_DESA = CFG.NAMA_DESA;

const KOND   = {Baik:'#16a34a', Sedang:'#eab308', Rusak:'#dc2626'};
const STATUS = {'Layak Huni':'#16a34a', 'Tidak Layak Huni':'#dc2626'};
const RISIKO = {Tinggi:'#dc2626', Sedang:'#f97316', Rendah:'#facc15'};
const TINGKAT = {Desa:'#7c3aed', Dusun:'#db2777', RW:'#ea580c', RT:'#0891b2'};
const TINGKAT_STYLE = {Desa:{w:4, dash:null, fill:.03}, Dusun:{w:3, dash:'10 6', fill:.06}, RW:{w:2.5, dash:'6 5', fill:.07}, RT:{w:2, dash:'3 5', fill:.08}};
const RIVER = '#2563eb', EVAK = '#16a34a', WISATA = '#0284c7', GREY = '#64748b';

const OPS_BANTUAN = ['PKH','BPNT/Sembako','BLT Dana Desa','PBI-JKN','Bantuan RTLH','Lainnya'];
const OPS_RENTAN  = ['Lansia','Disabilitas','Ibu Hamil','Balita','Sakit Kronis'];

const EMOJI_FASILITAS = {'Kantor Desa':'🏛️','Sekolah':'🏫','Masjid/Musholla':'🕌','Pura':'🛕','Gereja':'⛪','Posyandu':'👶','Puskesmas/Pustu':'🏥','Pasar':'🛒','Makam':'🪦','Lapangan/Olahraga':'⚽','Lainnya':'📍'};
const EMOJI_WISATA = {'Hotel':'🏨','Homestay/Villa':'🏡','Restoran/Kafe':'🍽️','Objek Wisata':'📸','Pantai':'🏖️','Lainnya':'⭐'};

const F_FOTO = {k:'fotos', l:'Foto (bisa lebih dari satu)', t:'photos'};
const F_KET  = {k:'keterangan', l:'Keterangan', t:'textarea'};

const GROUPS = [
  {id:'infra',   label:'Infrastruktur',      layers:['jalan','jembatan','sungai']},
  {id:'warga',   label:'Wilayah & Warga',    layers:['batas','rumah']},
  {id:'fasum',   label:'Fasilitas & Wisata', layers:['fasilitas','wisata']},
  {id:'bencana', label:'Kebencanaan',        layers:['rawan','evakuasi','titik_kumpul']}
];

const SCHEMA = {
  jalan: {label:'Jalan', icon:'🛣️', bg:'#f1f5f9', geom:'Line', hint:'Gambar garis', fields:[
      {k:'nama', l:'Nama Jalan', t:'text', req:true},
      {k:'jenis', l:'Jenis Perkerasan', t:'select', o:['Aspal','Beton','Paving','Tanah'], half:true},
      {k:'kondisi', l:'Kondisi', t:'select', o:['Baik','Sedang','Rusak'], half:true},
      {k:'lebar', l:'Lebar (m)', t:'number', half:true}, F_FOTO, F_KET],
    cols:['nama','jenis','kondisi','lebar','panjang_m'], filter:'kondisi', colors:KOND},

  jembatan: {label:'Jembatan', icon:'🌉', bg:'#f5f3ff', geom:'Point', hint:'Klik titik', fields:[
      {k:'nama', l:'Nama Jembatan', t:'text', req:true},
      {k:'material', l:'Material', t:'select', o:['Beton','Besi','Kayu','Bambu'], half:true},
      {k:'kondisi', l:'Kondisi', t:'select', o:['Baik','Sedang','Rusak'], half:true},
      {k:'panjang', l:'Panjang (m)', t:'number', half:true},
      {k:'lebar', l:'Lebar (m)', t:'number', half:true},
      {k:'tahun', l:'Tahun Dibangun', t:'number', half:true}, F_FOTO, F_KET],
    cols:['nama','material','kondisi','panjang','tahun'], filter:'kondisi', colors:KOND},

  sungai: {label:'Sungai', icon:'🌊', bg:'#eff6ff', geom:'Line', hint:'Gambar garis', fields:[
      {k:'nama', l:'Nama Sungai / Saluran', t:'text', req:true},
      {k:'jenis', l:'Jenis', t:'select', o:['Sungai','Kali','Saluran Irigasi'], half:true},
      {k:'rawan_banjir', l:'Rawan Banjir', t:'select', o:['Ya','Tidak'], half:true},
      {k:'lebar', l:'Lebar Rata-rata (m)', t:'number', half:true}, F_FOTO, F_KET],
    cols:['nama','jenis','lebar','rawan_banjir','panjang_m'], filter:'rawan_banjir', colors:{Ya:'#dc2626', Tidak:RIVER}},

  batas: {label:'Batas Wilayah', icon:'🗺️', bg:'#fdf4ff', geom:'Polygon', hint:'Gambar area', fields:[
      {k:'nama', l:'Nama Wilayah', t:'text', req:true},
      {k:'tingkat', l:'Tingkat Wilayah', t:'select', o:['Desa','Dusun','RW','RT'], half:true},
      {k:'kepala', l:'Kepala Wilayah', t:'text', half:true}, F_KET],
    cols:['nama','tingkat','kepala','luas_ha','jml_rumah','jml_jiwa'], filter:'tingkat', colors:TINGKAT},

  rumah: {label:'Rumah Warga', icon:'🏠', bg:'#f0fdf4', geom:'Point', hint:'Klik titik', fields:[
      {k:'kk', l:'Nama Kepala Keluarga', t:'text', req:true},
      {k:'nik', l:'NIK Kepala Keluarga (16 digit)', t:'private'},
      {k:'rt', l:'RT', t:'text', half:true},
      {k:'rw', l:'RW', t:'text', half:true},
      {k:'alamat', l:'Alamat / Dusun', t:'text'},
      {k:'jiwa', l:'Jumlah Anggota Keluarga', t:'number', half:true},
      {k:'hp', l:'Nomor HP', t:'private', half:true},
      {k:'status', l:'Status Rumah', t:'select', o:['Layak Huni','Tidak Layak Huni']},
      {k:'air', l:'Sumber Air', t:'select', o:['PDAM','Sumur','Mata Air','Air Hujan','Lainnya'], half:true},
      {k:'listrik', l:'Listrik', t:'select', o:['Ya','Tidak'], half:true},
      {k:'bantuan', l:'Penerima Bantuan', t:'multi', o:OPS_BANTUAN},
      {k:'rentan', l:'Anggota Keluarga Rentan', t:'multi', o:OPS_RENTAN},
      F_FOTO, F_KET],
    cols:['kk','rt','rw','jiwa','status','bantuan','rentan'], filter:'status', colors:STATUS},

  fasilitas: {label:'Fasilitas Umum', icon:'🏛️', bg:'#fff7ed', geom:'Point', hint:'Klik titik', fields:[
      {k:'nama', l:'Nama Fasilitas', t:'text', req:true},
      {k:'jenis', l:'Jenis', t:'select', o:Object.keys(EMOJI_FASILITAS), half:true},
      {k:'kondisi', l:'Kondisi Bangunan', t:'select', o:['Baik','Sedang','Rusak'], half:true},
      {k:'pengelola', l:'Pengelola / Penanggung Jawab', t:'text'}, F_FOTO, F_KET],
    cols:['nama','jenis','kondisi','pengelola'], filter:'jenis', colors:{}},

  wisata: {label:'Pariwisata', icon:'🏖️', bg:'#f0f9ff', geom:'Point', hint:'Klik titik', fields:[
      {k:'nama', l:'Nama Usaha / Objek', t:'text', req:true},
      {k:'jenis', l:'Jenis', t:'select', o:Object.keys(EMOJI_WISATA), half:true},
      {k:'kamar', l:'Jumlah Kamar', t:'number', half:true},
      {k:'kontak', l:'Kontak Usaha', t:'text'}, F_FOTO, F_KET],
    cols:['nama','jenis','kamar','kontak'], filter:'jenis', colors:{}},

  rawan: {label:'Zona Rawan Bencana', icon:'⚠️', bg:'#fef2f2', geom:'Polygon', hint:'Gambar area', fields:[
      {k:'nama', l:'Nama Zona', t:'text', req:true},
      {k:'jenis', l:'Jenis Bencana', t:'select', o:['Tsunami','Longsor','Banjir','Abrasi','Kebakaran','Lainnya'], half:true},
      {k:'risiko', l:'Tingkat Risiko', t:'select', o:['Tinggi','Sedang','Rendah'], half:true}, F_KET],
    cols:['nama','jenis','risiko','luas_ha','jml_rumah','jml_jiwa'], filter:'risiko', colors:RISIKO},

  evakuasi: {label:'Jalur Evakuasi', icon:'🏃', bg:'#f0fdf4', geom:'Line', hint:'Gambar garis', fields:[
      {k:'nama', l:'Nama Jalur', t:'text', req:true},
      {k:'jenis', l:'Jenis Jalur', t:'select', o:['Jalur Utama','Jalur Alternatif']},
      {k:'tujuan', l:'Menuju Titik Kumpul', t:'text'}, F_KET],
    cols:['nama','jenis','tujuan','panjang_m'], filter:'jenis', colors:{'Jalur Utama':EVAK, 'Jalur Alternatif':'#65a30d'}},

  titik_kumpul: {label:'Titik Kumpul', icon:'🚩', bg:'#ecfdf5', geom:'Point', hint:'Klik titik', fields:[
      {k:'nama', l:'Nama Titik Kumpul', t:'text', req:true},
      {k:'jenis', l:'Jenis Lokasi', t:'select', o:['Lapangan','Bukit/Dataran Tinggi','Gedung','Lainnya'], half:true},
      {k:'kapasitas', l:'Kapasitas (orang)', t:'number', half:true}, F_FOTO, F_KET],
    cols:['nama','jenis','kapasitas'], filter:'jenis', colors:{}}
};
const LAYERS = Object.keys(SCHEMA);
const PRIVATE_FIELDS = ['nik','hp'];
const PUBLIC_LAYERS = LAYERS.filter(l => l !== 'rumah');
// urutan gambar di peta: area paling bawah, titik paling atas
const DRAW_ORDER = {batas:0, rawan:1, sungai:2, jalan:3, evakuasi:4, jembatan:5, fasilitas:6, wisata:7, titik_kumpul:8, rumah:9};

/* Data contoh (bukan data resmi) */
function dummyData(){
  const P = (c) => ({type:'Point', coordinates:c});
  const L = (c) => ({type:'LineString', coordinates:c});
  const G = (c) => ({type:'Polygon', coordinates:[c]});
  return [
    {layer:'batas', geometry:G([[116.0555,-8.4745],[116.0725,-8.4750],[116.0730,-8.4900],[116.0560,-8.4905],[116.0555,-8.4745]]), props:{nama:'Desa Senggigi (contoh)', tingkat:'Desa', kepala:'Kepala Desa', keterangan:'Contoh, bukan batas resmi'}},
    {layer:'batas', geometry:G([[116.0560,-8.4752],[116.0718,-8.4757],[116.0720,-8.4840],[116.0562,-8.4838],[116.0560,-8.4752]]), props:{nama:'Dusun Senggigi (contoh)', tingkat:'Dusun', kepala:'Kadus Senggigi'}},
    {layer:'batas', geometry:G([[116.0562,-8.4838],[116.0720,-8.4840],[116.0723,-8.4895],[116.0565,-8.4898],[116.0562,-8.4838]]), props:{nama:'Dusun Montong (contoh)', tingkat:'Dusun', kepala:'Kadus Montong'}},
    {layer:'jalan', geometry:L([[116.0580,-8.4760],[116.0588,-8.4790],[116.0594,-8.4820],[116.0598,-8.4850],[116.0603,-8.4880]]), props:{nama:'Jl. Raya Senggigi', jenis:'Aspal', kondisi:'Baik', lebar:7}},
    {layer:'jalan', geometry:L([[116.0594,-8.4820],[116.0615,-8.4825],[116.0640,-8.4832]]), props:{nama:'Jl. Batu Bolong', jenis:'Paving', kondisi:'Sedang', lebar:4}},
    {layer:'jalan', geometry:L([[116.0603,-8.4850],[116.0625,-8.4858],[116.0632,-8.4872]]), props:{nama:'Gang Melati', jenis:'Tanah', kondisi:'Rusak', lebar:2.5, keterangan:'Becek saat hujan'}},
    {layer:'sungai', geometry:L([[116.0700,-8.4790],[116.0660,-8.4800],[116.0630,-8.4808],[116.0600,-8.4805],[116.0570,-8.4800]]), props:{nama:'Kali Senggigi', jenis:'Sungai', lebar:12, rawan_banjir:'Ya'}},
    {layer:'jembatan', geometry:P([116.0591,-8.4804]), props:{nama:'Jembatan Kali Senggigi', material:'Beton', kondisi:'Baik', panjang:15, lebar:7, tahun:2015}},
    {layer:'jembatan', geometry:P([116.0645,-8.4804]), props:{nama:'Jembatan Gantung Dusun', material:'Kayu', kondisi:'Rusak', panjang:10, lebar:1.5, tahun:2008}},
    {layer:'rumah', geometry:P([116.0612,-8.4818]), props:{kk:'Ahmad Fauzi', rt:'01', rw:'02', alamat:'Dusun Senggigi', jiwa:4, status:'Layak Huni', air:'PDAM', listrik:'Ya', bantuan:[], rentan:['Balita']}},
    {layer:'rumah', geometry:P([116.0628,-8.4836]), props:{kk:'Baiq Nurhayati', rt:'01', rw:'02', alamat:'Dusun Senggigi', jiwa:5, status:'Tidak Layak Huni', air:'Sumur', listrik:'Ya', bantuan:['PKH','BPNT/Sembako'], rentan:['Lansia']}},
    {layer:'rumah', geometry:P([116.0618,-8.4862]), props:{kk:'Lalu Muhammad Saleh', rt:'03', rw:'01', alamat:'Dusun Montong', jiwa:3, status:'Layak Huni', air:'Sumur', listrik:'Tidak', bantuan:['BLT Dana Desa'], rentan:[]}},
    {layer:'fasilitas', geometry:P([116.0606,-8.4842]), props:{nama:'Kantor Desa (contoh)', jenis:'Kantor Desa', kondisi:'Baik'}},
    {layer:'fasilitas', geometry:P([116.0622,-8.4812]), props:{nama:'SDN Contoh', jenis:'Sekolah', kondisi:'Sedang'}},
    {layer:'wisata', geometry:P([116.0582,-8.4826]), props:{nama:'Pantai Contoh', jenis:'Pantai'}},
    {layer:'rawan', geometry:G([[116.0565,-8.4760],[116.0592,-8.4760],[116.0600,-8.4890],[116.0570,-8.4893],[116.0565,-8.4760]]), props:{nama:'Zona Pesisir (contoh)', jenis:'Tsunami', risiko:'Tinggi'}},
    {layer:'evakuasi', geometry:L([[116.0598,-8.4850],[116.0630,-8.4845],[116.0665,-8.4838]]), props:{nama:'Jalur Evakuasi 1', jenis:'Jalur Utama', tujuan:'Lapangan Atas'}},
    {layer:'titik_kumpul', geometry:P([116.0668,-8.4836]), props:{nama:'Lapangan Atas (contoh)', jenis:'Bukit/Dataran Tinggi', kapasitas:500}}
  ];
}
