/* =====================================================================
   PENGATURAN APLIKASI — hanya file ini yang perlu Anda ubah.
   Nilai Supabase ada di: Supabase → Project Settings → API (atau tombol "Connect")
   Kunci "anon/publishable" memang aman ditaruh di halaman web;
   data dilindungi oleh login + aturan keamanan (RLS) di database.
   ===================================================================== */
window.APP_CONFIG = {
  SUPABASE_URL: 'ISI_PROJECT_URL',     // contoh: 'https://gtvedksheaclmkhxdtbu.supabase.co'
  SUPABASE_KEY: 'ISI_ANON_KEY',        // contoh: 'sb_publishable_fjr5nxxKtMpeOzZ2zhqbBw_gYC3kg0V'

  NAMA_DESA:  'Desa Senggigi',
  KECAMATAN:  'Batu Layar',
  KABUPATEN:  'Lombok Barat',
  PROVINSI:   'Nusa Tenggara Barat',

  CENTER: [-8.481989352040442, 116.05946416828388],
  ZOOM: 15
};
