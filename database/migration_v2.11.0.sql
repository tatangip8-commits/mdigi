-- ============================================================================
-- mdigi.my.id — Migration v2.11.0 (Artikel & Blog SEO Platform)
-- Aman dijalankan berulang (idempotent) pada database MySQL/MariaDB eksisting.
-- ============================================================================

SET NAMES utf8mb4;

CREATE TABLE IF NOT EXISTS `platform_articles` (
  `id` VARCHAR(64) NOT NULL,
  `slug` VARCHAR(140) NOT NULL,
  `title` VARCHAR(220) NOT NULL,
  `excerpt` VARCHAR(500) NOT NULL DEFAULT '',
  `content` LONGTEXT NOT NULL,
  `category` VARCHAR(40) NOT NULL DEFAULT 'umkm',
  `related_app` VARCHAR(40) NOT NULL DEFAULT 'toko',
  `cover_image` VARCHAR(255) NULL,
  `author_name` VARCHAR(120) NOT NULL DEFAULT 'Tim Redaksi mdigi.my.id',
  `read_time` VARCHAR(30) NOT NULL DEFAULT '5 mnt baca',
  `seo_keywords` VARCHAR(500) NULL,
  `published_at` DATE NOT NULL,
  `is_published` TINYINT(1) NOT NULL DEFAULT 1,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_platform_articles_slug` (`slug`),
  KEY `idx_platform_articles_pub` (`is_published`, `published_at`),
  KEY `idx_platform_articles_cat` (`category`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

INSERT INTO `platform_articles` (
  `id`, `slug`, `title`, `excerpt`, `content`, `category`, `related_app`,
  `author_name`, `read_time`, `seo_keywords`, `published_at`, `is_published`
) VALUES
(
  'art-kasir-pos-gratis-umkm',
  'cara-memilih-aplikasi-kasir-pos-gratis-android-umkm',
  'Cara Memilih Aplikasi Kasir POS Gratis di Android untuk UMKM Tanpa Potongan Tersembunyi',
  'Panduan lengkap memilih aplikasi kasir POS Android gratis coba untuk warung, toko kelontong, dan UMKM: cek fitur cetak Bluetooth 58mm, QRIS 0% potongan, shift kasir, hingga stok opname.',
  'Memilih aplikasi kasir (POS) yang tepat untuk warung, toko kelontong, maupun ritel UMKM sering kali membingungkan. Pastikan aplikasi menyediakan Demo Gratis tanpa login, dukungan cetak struk thermal Bluetooth 58mm/80mm, QRIS Dinamis 0% potongan, Shift Kasir & Tutup Buku Harian, serta Stok Opname fisik.',
  'umkm', 'toko', 'Tim Redaksi mdigi.my.id', '5 mnt baca',
  'aplikasi kasir gratis, aplikasi kasir android gratis, aplikasi pos umkm gratis, cetak struk bluetooth 58mm, qris 0 persen potongan',
  '2026-12-12', 1
),
(
  'art-akuntansi-ziswaf-psak-109',
  'panduan-akuntansi-ziswaf-psak-109-laz-baznas-lazisnu',
  'Panduan Pencatatan ZISWAF Standar PSAK 109 untuk BAZNAS, LAZISNU, LAZISMU & UPZIS',
  'Cara rapi memisahkan Dana Zakat, Infaq/Sedekah, Wakaf, DSKL, dan Hak Amil sesuai PSAK 109, menerbitkan Bukti Setor Zakat (BSZ), hingga mengelola Gerakan Kotak Infaq (KOIN) secara transparan.',
  'Kepercayaan muzakki adalah aset utama setiap Lembaga Amil Zakat (LAZ), BAZNAS, UPZIS, maupun DKM Masjid. Terapkan pemisahan ledger dana PSAK 109 (Dana Zakat, Infaq/Sedekah, Wakaf, DSKL, dan Dana Amil), terbitkan Bukti Setor Zakat (BSZ) resmi, serta digitalisasi Gerakan Kotak Infaq (KOIN) dan penyaluran 8 Asnaf.',
  'lembaga', 'ziswaf', 'Tim Pengabdian mdigi.my.id', '6 mnt baca',
  'aplikasi lembaga zakat gratis, panduan akuntansi psak 109, software lazisnu lazismu baznas, bukti setor zakat bsz, aplikasi koin infaq upzis',
  '2026-12-12', 1
),
(
  'art-stok-opname-toko-apotek',
  'cara-stok-opname-toko-dan-apotek-anti-selisih',
  'Cara Stok Opname Toko & Apotek Anti Selisih + Cek Obat Mendekati Kedaluwarsa (ED)',
  'Langkah praktis melakukan stok opname fisik tanpa harus menutup toko seharian, memantau batch & tanggal kedaluwarsa obat (FEFO), serta memperbaiki selisih stok secara rapi.',
  'Terapkan metode cycle counting per rak, pantau nomor batch & tanggal kedaluwarsa (FEFO), dan gunakan scanner barcode kamera HP untuk menghitung fisik stok tanpa menutup layanan apotek.',
  'kesehatan', 'apotek', 'Tim Redaksi mdigi.my.id', '5 mnt baca',
  'cara stok opname apotek, aplikasi apotek stok opname gratis, cara cek obat kadaluarsa fefo, manajemen stok obat batch ed',
  '2026-12-11', 1
),
(
  'art-billing-wifi-rtrwnet-mikrotik',
  'cara-kelola-tagihan-wifi-rt-rw-net-mikrotik-otomatis',
  'Cara Kelola Tagihan WiFi RT/RW Net & MikroTik Tanpa Pusing Pelanggan Telat Bayar',
  'Tips praktis menata billing pelanggan PPPoE RT/RW Net: generate tagihan bulanan massal, pengingat WA sebelum jatuh tempo, auto-isolir MikroTik REST API, dan cetak voucher hotspot 58mm.',
  'Kelola puluhan hingga ratusan pelanggan PPPoE dengan generator tagihan bulanan massal 1-klik, pengingat WhatsApp H-3 lengkap QRIS Dinamis, auto-isolir MikroTik REST API, pemetaan port ODP, serta cetak batch voucher hotspot 58mm.',
  'jasa', 'rtrwnet', 'Tim Teknis mdigi.my.id', '5 mnt baca',
  'aplikasi billing rt rw net gratis, billing mikrotik rest api, cara isolir pelanggan pppoe otomatis, aplikasi tagihan wifi bulanan qris',
  '2026-12-11', 1
),
(
  'art-rekam-medis-soap-icd10-klinik',
  'panduan-rekam-medis-soap-icd-10-klinik-dan-bidan',
  'Panduan Penerapan Rekam Medis Elektronik SOAP & ICD-10 di Klinik Pratama dan Praktik Bidan',
  'Memahami alur rekam medis elektronik standar SOAP dan kode diagnosa ICD-10 yang cepat dipakai dokter & bidan, antrean poli rapi, hingga kasir tindakan dan obat terintegrasi.',
  'Standar catatan medis SOAP (Subjective, Objective, Assessment berbasis ICD-10, Plan) membantu dokter dan bidan mencatat riwayat pasien cepat dan terintegrasi langsung ke kasir tindakan/obat serta pengingat jadwal kontrol WhatsApp.',
  'kesehatan', 'klinik', 'Tim Redaksi mdigi.my.id', '5 mnt baca',
  'aplikasi klinik gratis, rekam medis elektronik soap icd 10, aplikasi bidan praktik mandiri gratis, software klinik pratama qris',
  '2026-12-10', 1
),
(
  'art-ppdb-online-spp-sekolah-pesantren',
  'cara-mengatur-ppdb-online-dan-spp-sekolah-pesantren',
  'Cara Mengatur PPDB Online, Pembayaran SPP & Tabungan Siswa agar Bendahara Sekolah Bebas Lembur',
  'Panduan digitalisasi administrasi sekolah, madrasah, dan pesantren: formulir PPDB/PSB Online tanpa tumpukan berkas, tagihan SPP otomatis via WA + QRIS, dan transparansi BKU untuk kepala sekolah.',
  'Digitalisasi PPDB/PSB Online, pemisahan tagihan SPP rutin dan bebas, Portal Wali Murid cek NIS mandiri, tabungan siswa digital, serta Buku Kas Umum (BKU) Read-Only untuk Kepala Sekolah atau Ketua Yayasan.',
  'pendidikan', 'sekolah', 'Tim Pengabdian mdigi.my.id', '5 mnt baca',
  'aplikasi spp sekolah gratis, aplikasi ppdb online gratis, aplikasi pesantren tahfidz psb online, aplikasi tabungan siswa dan bku',
  '2026-12-10', 1
),
(
  'art-qr-menu-self-order-cafe-resto',
  'cara-membuat-qr-menu-self-order-cafe-resto-gratis',
  'Cara Membuat QR Menu Self-Order & Layar Dapur (KDS) untuk Cafe dan Resto Tanpa Biaya Mahal',
  'Panduan lengkap menata cafe & kedai kopi modern: QR Self-Order langsung dari meja, Open Bill & Split Bill, Layar Dapur/Barista (KDS), serta kontrol stok bahan baku berbasis resep.',
  'Pasang QR Menu Self-Order di setiap meja, kelola Denah Meja, Open Bill & Split Bill, Layar Dapur & Barista (KDS), serta potong stok bahan baku berbasis resep secara otomatis.',
  'umkm', 'caferesto', 'Tim Redaksi mdigi.my.id', '5 mnt baca',
  'aplikasi kasir cafe gratis, qr menu self order gratis, aplikasi resto kds split bill, cara buat menu barcode meja cafe, kasir coffee shop android',
  '2026-12-12', 1
),
(
  'art-kelola-bisnis-kost-tagihan-wa',
  'cara-kelola-bisnis-kost-dan-tagihan-sewa-otomatis-whatsapp',
  'Cara Kelola Bisnis Kost & Kontrakan: Hitung Listrik kWh, Tagihan Sewa WA & Surat Kontrak',
  'Strategi pemilik kost & kontrakan agar arus kas selalu lancar: denah kamar per lantai, hitung otomatis meteran listrik kWh & air, denda telat, deposit, hingga kirim tagihan 1-klik ke WhatsApp.',
  'Pantau okupansi lewat denah kamar interaktif per lantai, generate tagihan bulanan massal plus kalkulator listrik kWh & air, kirim invoice QRIS 0% ke WhatsApp, dan cetak Surat Kontrak A4.',
  'jasa', 'kost', 'Tim Redaksi mdigi.my.id', '5 mnt baca',
  'aplikasi pengelola kost android gratis, cara kelola bisnis kost anti nunggak, tagihan kost otomatis whatsapp, hitung listrik kwh kost, surat kontrak sewa kost',
  '2026-12-12', 1
),
(
  'art-booking-lapangan-padel-futsal',
  'cara-sistem-booking-lapangan-padel-futsal-badminton-anti-bentrok',
  'Cara Mengatur Jadwal Booking Lapangan Padel, Futsal & Badminton Anti Double-Booking',
  'Panduan pengelola GOR & arena olahraga: matriks jadwal per jam anti bentrok, pisahkan tarif Reguler vs Prime-Time, kelola DP QRIS, member kuota jam, hingga kasir sewa raket & kantin.',
  'Gunakan matriks jadwal per jam anti double-booking, bedakan tarif Reguler vs Prime-Time otomatis, kunci slot dengan DP QRIS 0%, serta kelola member kuota jam dan kantin mini.',
  'jasa', 'olahraga', 'Tim Redaksi mdigi.my.id', '5 mnt baca',
  'aplikasi booking lapangan padel gratis, sistem booking lapangan futsal badminton, tarif prime time lapangan olahraga, jadwal lapangan anti bentrok, kasir gor olahraga',
  '2026-12-11', 1
),
(
  'art-laporan-kas-rtrw-dkm-masjid',
  'cara-membuat-laporan-kas-rt-rw-dan-dkm-masjid-transparan-online',
  'Cara Membuat Laporan Kas RT/RW, Iuran Warga (IPL) & Keuangan DKM Masjid yang Transparan via HP',
  'Panduan pengurus RT/RW, perumahan, dan DKM Masjid: buat tagihan IPL bulanan massal 1-klik, pisahkan 4 pos kas masjid, cetak Surat Pengantar A4 bernomor, dan buka Portal Transparansi Warga.',
  'Generate tagihan IPL bulanan massal 1-klik lengkap QRIS 0%, pisahkan 4 pos kas DKM Masjid, cetak Surat Pengantar RT/RW A4 bernomor resmi, dan bagikan Portal Transparansi Warga.',
  'lembaga', 'warga', 'Tim Pengabdian mdigi.my.id', '5 mnt baca',
  'aplikasi kas rt rw gratis, aplikasi iuran warga ipl qris, contoh laporan keuangan dkm masjid transparan, surat pengantar rt rw digital, aplikasi perumahan warga',
  '2026-12-11', 1
),
(
  'art-manifest-rooming-travel-umroh',
  'cara-mengatur-manifest-jamaah-rooming-list-travel-umroh',
  'Cara Mengatur Manifest Jamaah, Rooming List, Label Koper QR & Cicilan Tabungan Travel Umroh',
  'Panduan operasional biro travel umroh & halal tour (PPIU): cek paspor kedaluwarsa < 7 bulan otomatis, atur Rooming List hotel Quad/Triple/Double, cetak Label Koper QR, dan hitung komisi agen syiar.',
  'Pantau checklist dokumen & deteksi paspor < 7 bulan otomatis, susun Rooming List hotel Quad/Triple/Double, cetak Manifest A4 & Label Koper QR, serta kelola tabungan cicilan & komisi agen syiar.',
  'jasa', 'umroh', 'Tim Redaksi mdigi.my.id', '6 mnt baca',
  'aplikasi travel umroh gratis, cara buat rooming list umroh, sistem manifest jamaah dan paspor umroh, label koper qr umroh, aplikasi tabungan umroh',
  '2026-12-10', 1
),
(
  'art-hitung-gaji-bpjs-pph21-ter-umkm',
  'panduan-hitung-gaji-karyawan-bpjs-pph-21-ter-umkm',
  'Panduan Praktis Hitung Gaji Karyawan UMKM, Potongan BPJS & PPh 21 TER + Absensi GPS Online',
  'Cara mudah menghitung payroll karyawan setiap bulan: rekap absensi GPS & swafoto, lembur/cuti, potongan BPJS Kesehatan & Ketenagakerjaan, PPh 21 Tarif Efektif Rata-rata (TER), hingga kirim slip gaji ke WA.',
  'Rekap absensi GPS Geofencing & swafoto, approval cuti/lembur digital, hitung payroll otomatis lengkap BPJS & PPh 21 TER, serta kirim Slip Gaji PDF 1-klik ke WhatsApp karyawan.',
  'lembaga', 'hris', 'Tim Redaksi mdigi.my.id', '6 mnt baca',
  'aplikasi hris payroll gratis, cara hitung pph 21 ter karyawan umkm, aplikasi absensi gps swafoto gratis, slip gaji karyawan whatsapp, software penggajian umkm',
  '2026-12-10', 1
),
(
  'art-kelola-laundry-kiloan-anti-tertukar',
  'cara-meningkatkan-omzet-laundry-kiloan-nota-whatsapp-otomatis',
  '7 Cara Mengelola Usaha Laundry Kiloan Anti Tertukar + Kirim Nota & Status Cucian ke WA',
  'Tips praktis pemilik laundry kiloan & satuan: sistem tracking 4 tahap cucian, cetak nota thermal 58mm, pengingat WA otomatis saat cucian siap ambil, hingga paket deposit/member pelanggan.',
  'Catat jumlah helai & catatan khusus sejak terima order, pantau papan tracking 4 tahap, cetak struk thermal Bluetooth 58mm, dan kirim nota + pemberitahuan cucian siap ambil ke WhatsApp.',
  'umkm', 'laundry', 'Tim Redaksi mdigi.my.id', '5 mnt baca',
  'aplikasi kasir laundry gratis, cara kelola usaha laundry kiloan anti tertukar, nota laundry whatsapp otomatis, cetak struk laundry 58mm, aplikasi laundry android',
  '2026-12-09', 1
),
(
  'art-hitung-shu-rat-koperasi-ksp',
  'cara-hitung-shu-rat-dan-angsuran-koperasi-simpan-pinjam',
  'Cara Menghitung Bunga Pinjaman Flat vs Menurun dan Pembagian SHU RAT Koperasi Simpan Pinjam',
  'Panduan pengurus Koperasi Simpan Pinjam (KSP): kelola Simpanan Pokok, Wajib & Sukarela, bandingkan simulasi bunga Flat vs Menurun/Anuitas, cetak Akad Pinjaman A4, dan hitung SHU RAT otomatis.',
  'Tertibkan Simpanan Pokok/Wajib/Sukarela dengan batch tagihan bulanan, simulasi bunga pinjaman Flat vs Menurun + cetak Akad A4, kalkulator pembagian SHU RAT otomatis, dan Portal Anggota mandiri.',
  'lembaga', 'koperasi', 'Tim Pengabdian mdigi.my.id', '6 mnt baca',
  'aplikasi koperasi simpan pinjam ksp gratis, cara hitung shu rat koperasi, rumus bunga flat vs menurun koperasi, buku tabungan anggota koperasi digital, surat akad pinjaman koperasi',
  '2026-12-09', 1
) ON DUPLICATE KEY UPDATE
  `title` = VALUES(`title`),
  `excerpt` = VALUES(`excerpt`),
  `seo_keywords` = VALUES(`seo_keywords`);
