# **Review Mendalam Aplikasi SCIECOLA**

Objek evaluasi: aplikasi web SCIECOLA — Research Classification & Analysis

**Aplikasi:** [SCIECOLA — showcase.sangia.org](https://showcase.sangia.org/?utm_source=chatgpt.com)

Dari identitas yang ditampilkan pada halaman aplikasi, SCIECOLA diposisikan sebagai aplikasi untuk *Research Classification & Analysis*. Ini merupakan domain aplikasi yang cukup menarik karena berpotensi menggabungkan klasifikasi penelitian, pengelolaan metadata ilmiah, analisis karakteristik riset, dan dukungan pengambilan keputusan akademik.

Namun, saya perlu membedakan dua hal dalam review ini:

1. **Temuan yang benar-benar dapat diverifikasi** dari halaman dan sumber yang berhasil diakses.
2. **Evaluasi arsitektur produk dan rekomendasi pengembangan** yang perlu diuji lebih lanjut terhadap implementasi aktual.

Saya tidak akan mengarang fitur, menganggap suatu fungsi sudah tersedia, atau menyatakan adanya bug tertentu tanpa bukti pengujian.

## **1. Temuan awal: identitas dan posisi produk**

Penelusuran juga menemukan platform SCIECOLA pada [publishing.sangia.org](https://publishing.sangia.org/?utm_source=chatgpt.com), yang menggunakan identitas produk dan deskripsi yang sama.

Dari informasi platform tersebut, SCIECOLA memiliki cakupan yang lebih luas daripada sekadar klasifikasi artikel berdasarkan SDGs. Fitur yang diperkenalkan mencakup:

- Automated SDG Classification.
- ORCID dan DOI Analysis.
- Researcher Discovery.
- Research Explorer.
- Collaboration Network.
- AI-generated Research Insights.
- Research Matching.
- Journal dan Institution Directory.
- Analytics Dashboard.
- REST API.

Dengan demikian, proposisi nilai SCIECOLA sebenarnya cukup ambisius: membangun ekosistem analisis penelitian yang menghubungkan publikasi, peneliti, institusi, jurnal, dampak penelitian, dan Sustainable Development Goals.

Referensi: [Platform SCIECOLA](https://publishing.sangia.org/?utm_source=chatgpt.com) dan [dokumentasi teknis SCIECOLA](https://publishing.sangia.org/docs/documentation?utm_source=chatgpt.com).

**Insight pertama:** tantangan terbesar produk ini bukan menambah jumlah fitur, melainkan memastikan seluruh fitur tersebut menggunakan data yang konsisten, metodologi yang dapat dipertanggungjawabkan, dan menghasilkan informasi yang benar-benar berguna bagi peneliti maupun institusi.

## **2. Temuan kritis: inkonsistensi data**

Ini merupakan salah satu masalah paling penting yang saya temukan.

Pada halaman Analytics Dashboard, terdapat beberapa angka yang perlu diperiksa konsistensinya.

| Indikator          | Angka yang ditampilkan |
| ------------------ | ---------------------- |
| Works              | 9.764                  |
| SDG-mapped works   | 3.459                  |
| Active researchers | 313                    |
| Journals           | 2.742                  |
| Citations          | 8.862                  |
| Corpus h-index     | 38                     |

Sementara itu, halaman utama yang terindeks menampilkan angka berbeda:

| Indikator           | Angka |
| ------------------- | ----- |
| Classified articles | 9.352 |
| Researchers         | 454   |
| Journals            | 6.203 |
| Total citations     | 40,3K |

Halaman Trends & Comparison juga menyebutkan bahwa analisisnya dihitung dari 9.742 publikasi.

Sumber: [Analytics Dashboard](https://publishing.sangia.org/analytics?utm_source=chatgpt.com), [halaman utama](https://publishing.sangia.org/?utm_source=chatgpt.com), dan [Trends & Comparison](https://publishing.sangia.org/trends-analysis?utm_source=chatgpt.com).



Prioritas sangat tinggi

**Masalah: belum terlihat adanya konsistensi angka antarmodul.**



Perbedaan tersebut tidak otomatis membuktikan kesalahan perhitungan. Bisa saja disebabkan oleh perbedaan waktu pembaruan, filter, definisi entitas, atau cakupan dataset. Namun, apabila angka-angka tersebut dimaksudkan untuk menggambarkan database yang sama, perbedaannya cukup besar dan perlu dijelaskan.

Contohnya:

- Jumlah peneliti 454 dibandingkan 313.
- Jumlah jurnal 6.203 dibandingkan 2.742.
- Jumlah publikasi 9.352 dibandingkan 9.764.

Ada beberapa kemungkinan penyebab teknis:

1. Masing-masing halaman menggunakan query atau endpoint yang berbeda.
2. Cache setiap modul tidak diperbarui secara bersamaan.
3. Definisi *researcher*, *active researcher*, dan *classified researcher* belum distandardisasi.
4. Sebagian halaman menggunakan dataset historis, sedangkan halaman lainnya menggunakan dataset terbaru.
5. Penghitungan publikasi belum menggunakan mekanisme deduplikasi yang konsisten.

**Rekomendasi:** SCIECOLA membutuhkan satu *centralized data aggregation layer* yang menjadi sumber data utama bagi seluruh dashboard, direktori, analitik, dan laporan.

Setiap indikator harus memiliki definisi, sumber, periode, dan waktu pembaruan yang jelas.

## **3. Masalah pada dashboard dan penyajian analitik**

Saya menemukan indikasi masalah yang lebih spesifik pada halaman Platform Overview.

Halaman tersebut menyediakan beberapa panel analitik:

- Publications per year.
- SDG distribution.
- Highest-impact researchers.
- Highest-impact articles.
- Researchers per country.

Akan tetapi, hasil yang berhasil dibaca pada halaman tersebut justru menampilkan pesan:

Indikasi kegagalan pemuatan data

`Data could not be loaded.`

Sumber: [Platform Overview](https://publishing.sangia.org/platform-overview?utm_source=chatgpt.com).

Ini perlu diperiksa karena halaman tersebut merupakan salah satu pintu masuk utama untuk memahami performa keseluruhan platform.

Ada beberapa kemungkinan penyebab yang perlu diuji:

- API tidak mengembalikan respons yang diharapkan.
- Endpoint mengalami timeout.
- Ketergantungan pada JavaScript menyebabkan komponen tidak selesai dirender.
- Tidak tersedia fallback ketika API gagal.
- Kesalahan pemrosesan respons kosong atau struktur JSON yang berubah.
- Cache atau proses agregasi belum selesai.

Saya belum dapat memastikan penyebab teknisnya hanya dari hasil pembacaan halaman.

**Pengembangan yang disarankan:**

Dashboard perlu memiliki tiga kondisi tampilan yang berbeda:

1. Loading state ketika data sedang diambil.
2. Empty state ketika belum ada data.
3. Error state ketika terjadi kegagalan pemuatan data.

Jangan menggunakan pesan kegagalan yang sama untuk ketiga kondisi tersebut.

Selain itu, setiap visualisasi harus memiliki informasi mengenai sumber data, periode analisis, jumlah sampel, dan metodologi perhitungan.

## **4. Masalah metodologi: klasifikasi SDGs dan AI**

Ini adalah aspek yang menurut saya paling menentukan kredibilitas ilmiah SCIECOLA.

Dokumentasi SCIECOLA menjelaskan bahwa klasifikasi SDG menggunakan empat komponen:

| Komponen                     | Bobot |
| ---------------------------- | ----- |
| Keyword matching             | 30%   |
| Semantic similarity          | 30%   |
| Substantive context analysis | 20%   |
| Causal linkage               | 20%   |

Sistem juga menjelaskan penggunaan ambang batas klasifikasi dan maksimum tujuh SDGs untuk satu publikasi.

Sumber: [Dokumentasi metodologi SCIECOLA](https://publishing.sangia.org/docs/documentation?utm_source=chatgpt.com).

Secara konseptual, pendekatan ini cukup menarik karena tidak hanya bergantung pada pencocokan kata kunci.

Namun, terdapat sejumlah pertanyaan metodologis yang harus dijawab.

**A. Bagaimana akurasi model diukur?**

Apakah SCIECOLA sudah memiliki dataset berlabel yang diperiksa oleh pakar bidang keilmuan?

Idealnya dilakukan pengujian terhadap:

- Precision.
- Recall.
- F1-score.
- Macro-F1 dan Micro-F1.
- Confusion matrix untuk setiap SDG.
- Inter-annotator agreement.

Pengukuran harus dilakukan pada data pengujian yang tidak digunakan dalam pelatihan atau penyesuaian model.

**B. Bagaimana menangani publikasi multidisipliner?**

Satu artikel dapat berkontribusi pada beberapa SDGs. Ini benar secara konseptual, tetapi klasifikasi multi-label membutuhkan pengendalian false positive.

Sebagai contoh, artikel mengenai pengelolaan ekosistem pesisir dapat berkaitan dengan SDG 13, SDG 14, dan SDG 15. Namun, hubungan tersebut harus dibuktikan dari substansi penelitian, bukan sekadar kemunculan kata tertentu.

**C. Apakah sistem mampu membedakan relevansi langsung dan tidak langsung?**

Ini sangat penting.

Artikel yang sekadar menyebut perubahan iklim tidak otomatis merupakan kontribusi substantif terhadap SDG 13.

SCIECOLA sebaiknya membedakan:

- Direct contribution.
- Indirect relevance.
- Contextual relevance.
- Weak association.

**D. Apakah hasil klasifikasi dapat dijelaskan?**

Setiap hasil klasifikasi idealnya menyediakan:

- SDG yang teridentifikasi.
- Confidence score.
- Bukti dari judul, abstrak, atau teks artikel.
- Alasan klasifikasi.
- Versi model.
- Waktu pemrosesan.
- Riwayat perubahan klasifikasi.

Menurut saya, fitur *explainable AI* harus menjadi bagian inti produk, bukan fitur tambahan.

Tanpa itu, pengguna hanya menerima hasil klasifikasi yang sulit diverifikasi.

## **5. Sangia Wizdam Score: perlu penguatan metodologi**

Saya menemukan bahwa SCIECOLA memperkenalkan Sangia Wizdam Score sebagai metrik komposit untuk mengukur dampak penelitian.

Formula yang didokumentasikan:

\\[ W = (A \times 0.40)+(S \times 0.25)+(E \times 0.20)+(G \times 0.15) \\]

Keterangan:

- \\(A\\): Academic Impact.
- \\(S\\): Social Impact.
- \\(E\\): Economic Impact.
- \\(G\\): SDG Impact.

Secara konsep, ini merupakan diferensiasi produk yang bagus. SCIECOLA tidak hanya ingin mengukur produktivitas akademik, tetapi juga dampak sosial, ekonomi, dan kontribusi terhadap pembangunan berkelanjutan.

Namun, saya melihat beberapa kelemahan yang perlu diperhatikan.

### **5.1. Normalisasi skor belum cukup transparan**

Dokumentasi menjelaskan beberapa komponen perhitungan, tetapi belum memberikan penjelasan yang cukup untuk mereproduksi keseluruhan skor secara independen.

Misalnya, pada Academic Impact terdapat:

- h-index.
- Citations dalam lima tahun terakhir.
- Citation velocity.
- i10-index.

Dokumentasi menyebut penggunaan fungsi `normalize()` dan `scale()`, tetapi belum menjelaskan secara lengkap:

- Batas minimum dan maksimum normalisasi.
- Populasi pembanding.
- Perlakuan terhadap outlier.
- Perbedaan bidang ilmu.
- Penyesuaian terhadap usia karier peneliti.
- Perlakuan terhadap peneliti dengan jumlah publikasi sedikit.

Ini penting karena peneliti bidang kedokteran, matematika, ilmu sosial, dan humaniora memiliki pola publikasi dan sitasi yang sangat berbeda.

Membandingkan semuanya menggunakan satu standar normalisasi berpotensi menghasilkan ranking yang tidak adil.

### **5.2. Social Impact dan Economic Impact membutuhkan bukti**

Dokumentasi menyebut beberapa indikator yang dapat dimasukkan secara manual atau melalui crawler.

Contohnya:

- Media mentions.
- Policy citations.
- Public engagement.
- Industry adoption.
- Patents.
- Technology transfer.

Persoalannya, bagaimana sistem memverifikasi bahwa data tersebut benar-benar merepresentasikan dampak penelitian?

Sistem seharusnya tidak hanya menerima nilai numerik. Setiap indikator perlu memiliki bukti pendukung.

Contohnya:

| Indikator         | Bukti yang diperlukan                      |
| ----------------- | ------------------------------------------ |
| Policy citations  | Dokumen kebijakan yang mengutip penelitian |
| Media mentions    | URL pemberitaan yang relevan               |
| Patents           | Nomor dan dokumen paten                    |
| Industry adoption | Dokumen adopsi atau kemitraan              |
| Public engagement | Bukti kegiatan dan jangkauannya            |

Saya merekomendasikan agar setiap skor memiliki *evidence trail* yang dapat diperiksa.

### **5.3. Risiko bias pada ranking peneliti**

Sangia Wizdam Score berpotensi menjadi metrik yang menarik untuk pemeringkatan peneliti dan institusi.

Tetapi ada risiko apabila skor tersebut digunakan tanpa mempertimbangkan:

- Career-stage normalization.
- Field-weighted impact.
- Citation window.
- Self-citation.
- Author disambiguation.
- Data completeness.
- Research contribution dan authorship position.

**Rekomendasi utama:** jangan hanya menampilkan satu angka Wizdam. Tampilkan empat pilar beserta indikator, bukti, tingkat kelengkapan data, dan metodologi normalisasinya.

Dengan demikian, pengguna dapat memahami mengapa seorang peneliti memperoleh skor tertentu.

## **6. Kualitas dan integritas database publikasi**

Dari halaman Analytics, saya juga menemukan beberapa karakteristik dataset yang perlu mendapatkan perhatian.

Contohnya, dashboard menyebut:

- 9.764 publikasi.
- 8.862 sitasi.
- 0,91 sitasi per publikasi.
- Hanya 7% publikasi yang memiliki sitasi.
- 38 corpus h-index.

Angka tersebut mengindikasikan bahwa kualitas dan kelengkapan metadata merupakan persoalan yang perlu diprioritaskan.

Angka 7% publikasi tersitasi, misalnya, tidak otomatis menunjukkan rendahnya dampak penelitian. Bisa jadi terdapat keterbatasan cakupan sumber sitasi, keterlambatan pengindeksan, atau publikasi yang relatif baru.

Ada beberapa pengembangan yang saya sarankan.

**A. DOI deduplication**

Sistem perlu mengidentifikasi:

- DOI yang sama dengan format berbeda.
- Artikel yang terindeks di beberapa sumber.
- Duplikasi akibat variasi judul.
- Artikel dengan metadata yang tidak lengkap.

**B. Author disambiguation**

Satu peneliti dapat memiliki variasi nama, beberapa ORCID, atau afiliasi yang berubah.

Sistem harus mampu membedakan:

- Identitas peneliti.
- Profil eksternal.
- Riwayat afiliasi.
- Daftar publikasi yang telah diverifikasi.

**C. Journal normalization**

Saya melihat indikasi duplikasi nama jurnal pada tabel Analytics.

Contohnya:

- Astronomy & Astrophysics.
- Astronomy and Astrophysics.

Keduanya berpotensi merujuk pada jurnal yang sama, tetapi ditampilkan sebagai entitas berbeda.

Hal serupa terlihat pada:

- IEEE Transactions on Power Electronics.
- I E E E Transactions on Power Electronics.

Ini merupakan indikasi bahwa normalisasi nama jurnal perlu ditingkatkan.

Solusi yang lebih tepat adalah menggunakan identitas jurnal yang stabil, seperti ISSN dan eISSN, bukan semata-mata nama jurnal.

**D. Data provenance**

Setiap publikasi sebaiknya memiliki informasi:

- Original data source.
- External source identifier.
- Last synchronization.
- Metadata verification status.
- Citation data source.
- Classification model version.

Dengan begitu, SCIECOLA dapat menjawab pertanyaan mendasar: *Dari mana data ini berasal dan kapan terakhir diperbarui?*

## **7. Research Explorer dan kemampuan analisis**

Salah satu potensi terbesar SCIECOLA adalah kemampuannya menghubungkan berbagai entitas penelitian.

Namun, saya menyarankan agar Research Explorer tidak berhenti sebagai mesin pencari publikasi.

Aplikasi seharusnya dikembangkan menjadi alat eksplorasi pengetahuan.

[Ocellaris](https://images.openai.com/static-rsc-4/fgo73gOIWpkmNcXje9c52DOAt2PZzdx6WE_eJJ5z9OLUOzbfe_-AkgvYt9QSFlJ1WAYKekN94hal91ItYqKTDIWc9e4tEP3WuxUdAJh84kCZG5MVCWPj0Qa9fOtKP4o-suW19EwQD2hOCk3fpHZMZ_YbwnnHpyNjonnI3DruGLE?purpose=inline)

**Research Network Analysis**

Visualisasi hubungan peneliti, publikasi, institusi, dan kolaborasi menggunakan graph network.

[Protected Areas and Nature-Based Tourism: A 30-Year Bibliometric Review | MDPI](https://images.openai.com/static-rsc-4/0FJgjlyeYqV6Ifj9skXqOnYZIupt_yyY3OAEvcVTXmyOoT_TH5xsop5N3gMT0r0L4I4bpI3Ee7xPMJdRN1zTYyLSxDu1aOg-2lP8T9J5C_EmCr7gMjl192QTa3WIlZMrwdgjjYXlR-QxDygqGhVJR-5TyL1D8hOjNMxmOv2TQYs?purpose=inline)

**Research Topic Mapping**

Pemetaan keyword co-occurrence, thematic evolution, emerging topics, dan research clusters.

[SciVal | Set the right course for your research programs](https://images.openai.com/static-rsc-4/b3ThZ7t3c2qcshUI-tzwd6wFFTBqGuaHb0eivaMIOi_odlB6DqWoCdJfhaNKEqsocJOPFJJo2dhpR8ahxgIqf0ebczMYO9S2wPT7sx44pj-U3OVgLCXt6RAU6ksio1oOz8x56-O7QvjHVozn3BSqa72qDncgRja1Esf7Jt9frDo?purpose=inline)

**Geospatial Research Analysis**

Pemetaan distribusi penelitian berdasarkan negara, wilayah, institusi, dan SDGs.

[Research Gap Finder: How to Turn Existing Literature Into a Strong Topic](https://images.openai.com/static-rsc-4/STJYaCZIq44nFz4Kq8inmhHrj33MGg5x_E9YbBX1w68101kYlucguAaxg74m-EMkjhmnHEeXeq-v3AVsEomTbzPpIY0pPyTpUlkB7g7NSfYBhPAaMauMtzRt2DBAvbD2hLe7W1Jv0vbW0VoHGbxjBv1BFQgCa5mLlNZ9crYauHA?purpose=inline)

**Research Gap Detection**

Identifikasi topik yang belum banyak diteliti, keterbatasan kolaborasi, dan peluang penelitian baru.

Saya juga merekomendasikan fitur *Comparative Research Analysis* yang memungkinkan pengguna membandingkan:

- Dua atau lebih institusi.
- Beberapa peneliti.
- Dua negara atau kawasan.
- Distribusi SDGs.
- Pertumbuhan publikasi.
- Kolaborasi internasional.
- Dampak sitasi.

Perbandingan harus menggunakan periode dan cakupan data yang sama agar tidak menghasilkan kesimpulan menyesatkan.

## **8. Research Matching: peluang pengembangan yang besar**

SCIECOLA memperkenalkan fitur pencocokan peneliti, institusi, dan mitra industri berdasarkan keselarasan SDGs.

Menurut saya, fitur ini berpotensi menjadi salah satu fitur paling bernilai secara praktis.

Namun, pencocokan berdasarkan SDGs saja belum cukup.

Saya menyarankan sistem menggunakan beberapa dimensi:

| Dimensi                  | Tujuan                                  |
| ------------------------ | --------------------------------------- |
| SDG Alignment            | Kesamaan kontribusi terhadap SDGs       |
| Research Expertise       | Kesamaan atau komplementaritas keahlian |
| Methodological Expertise | Kesamaan metode penelitian              |
| Geographic Proximity     | Potensi kolaborasi regional             |
| Collaboration History    | Riwayat kerja sama                      |
| Research Capacity        | Kapasitas dan produktivitas penelitian  |
| Funding Compatibility    | Kesesuaian dengan peluang pendanaan     |

Contoh implementasi:

Seorang peneliti yang berfokus pada ekologi pesisir dapat memperoleh rekomendasi peneliti lain yang memiliki kompetensi dalam:

- Marine biodiversity.
- Coastal ecosystem restoration.
- Climate change adaptation.
- Marine pollution.
- Remote sensing.
- Environmental modelling.

Sistem kemudian memberikan alasan mengapa kedua peneliti tersebut cocok untuk berkolaborasi.

Ini akan membuat Research Matching lebih berguna daripada sekadar menampilkan daftar peneliti dengan SDG yang sama.

## **9. User Experience (UX) dan Information Architecture**

Dari struktur produk yang diperkenalkan, SCIECOLA memiliki banyak modul. Ini merupakan keunggulan sekaligus risiko.

Semakin banyak fitur yang dimiliki, semakin besar kemungkinan pengguna kesulitan memahami hubungan antarmodul.

Saya menyarankan struktur navigasi yang lebih berorientasi pada aktivitas pengguna, bukan sekadar daftar fitur.

Contoh struktur yang saya rekomendasikan:

**SCIECOLA**

Proposed architecture

**Overview**

Research intelligence at a glance

**Discover**

Researchers · Publications · Journals · Institutions

**Analyze**

SDG Analysis · Research Trends · Bibliometrics · Impact Analysis

**Connect**

Research Matching · Collaboration Network · Opportunities

**Intelligence**

AI Insights · Research Gaps · Strategic Recommendations

**Developer**

API · Documentation · Integration

### **Beberapa perbaikan UX yang penting**

1. **Global search:** pencarian terpadu untuk publikasi, peneliti, institusi, jurnal, dan DOI.
2. **Consistent filtering:** filter tahun, negara, institusi, bidang ilmu, dan SDGs harus konsisten antarmodul.
3. **Persistent filters:** filter tidak hilang ketika pengguna berpindah halaman analisis.
4. **Export:** dukungan CSV, XLSX, PDF, dan visualisasi berkualitas publikasi.
5. **Shareable analysis:** setiap hasil analisis dapat dibagikan melalui URL dengan parameter filter yang relevan.
6. **Responsive visualization:** grafik dan tabel harus tetap dapat digunakan pada perangkat mobile.
7. **Accessibility:** dukungan keyboard navigation, kontras warna, screen reader, dan alternatif tabel untuk grafik.

Satu hal yang tidak boleh dilupakan: SCIECOLA memiliki pengguna dengan latar belakang akademik yang beragam. Antarmuka harus mudah dipahami oleh peneliti, pustakawan, pengelola jurnal, analis kebijakan, maupun administrator institusi.

## **10. API, keamanan, dan arsitektur sistem**

Dokumentasi menunjukkan bahwa SCIECOLA menyediakan REST API dengan autentikasi HMAC.

Ini merupakan fondasi yang baik untuk integrasi eksternal.

Akan tetapi, ada beberapa hal yang menurut saya perlu ditingkatkan.

### **10.1. Manajemen API Key**

Dokumentasi menyebut masa berlaku API key selama 365 hari.

Saya menyarankan pengembangan:

- API key rotation.
- Revocation secara langsung.
- Scope-based permission.
- Rate limiting per pengguna.
- Audit log penggunaan API.
- IP allowlisting untuk integrasi tertentu.
- Monitoring penggunaan dan anomali.

API key sebaiknya tidak hanya memiliki identitas pengguna, tetapi juga hak akses yang spesifik.

### **10.2. Pemrosesan data berskala besar**

Dokumentasi juga menunjukkan penggunaan batch processing untuk perhitungan impact yang melibatkan banyak publikasi.

Pendekatan ini tepat untuk menghindari timeout. Namun, sistem perlu berkembang menuju arsitektur pemrosesan asinkron yang lebih terstruktur.

Saya menyarankan:

- Background job queue.
- Job status tracking.
- Retry dengan exponential backoff.
- Idempotency key.
- Dead-letter queue.
- Job cancellation.
- Progress monitoring.

Dengan mekanisme tersebut, proses analisis ribuan publikasi tidak harus bergantung pada satu rangkaian permintaan HTTP yang panjang.

### **10.3. Pemisahan komponen sistem**

Arsitektur konseptual yang saya rekomendasikan:

**Presentation Layer**

Web application · Research dashboard · Admin panel

**API Gateway & Application Services**

Authentication · Authorization · Business logic · Rate limiting

**Research Data**

Publications · Authors · Journals · Institutions

**AI Engine**

Classification · Embeddings · Impact scoring

**Analytics Engine**

Aggregation · Statistics · Visualization

**Job Processing**

Queue · Scheduler · Background workers

**External Data Integration**

ORCID · Crossref · OpenAlex · Semantic Scholar · Scopus · SINTA

Hal terpenting adalah setiap layanan tidak boleh membangun definisi dan perhitungan datanya sendiri-sendiri.

Seluruh layanan analitik harus mengambil data dari sumber terstandardisasi.

### **10.4. Privasi dan tata kelola data**

SCIECOLA mengelola informasi peneliti dan publikasi. Karena itu, aspek tata kelola data perlu mendapat perhatian khusus.

Saya menyarankan:

- Kebijakan retensi data yang jelas.
- Mekanisme koreksi data profil.
- Mekanisme penghapusan atau pembatasan data sesuai dasar pemrosesannya.
- Pemisahan data publik dan privat.
- Audit trail perubahan profil.
- Dokumentasi pemrosesan data dari sumber eksternal.
- Pengamanan kredensial dan secret.
- Evaluasi kepatuhan terhadap UU Perlindungan Data Pribadi Indonesia.

Saya juga menemukan bahwa halaman Terms of Service menyebut tanggal pembaruan 25 Mei 2024. Mengingat ruang lingkup integrasi dan fitur platform, dokumen hukum ini sebaiknya ditinjau kembali agar sesuai dengan praktik pemrosesan data dan layanan yang sekarang.&#x20;

[image](https://www.google.com/s2/favicons?domain=https://publishing.sangia.org\&sz=32)

Sciecola+1



## **11. Hal yang perlu dikembangkan: roadmap produk**

Jika saya bertanggung jawab mengembangkan SCIECOLA, saya tidak akan langsung menambah semua fitur yang mungkin dibuat.

Saya akan mengurutkan pengembangan berdasarkan dampaknya terhadap kredibilitas dan kegunaan produk.

**Fase 1 — Data Integrity & Reliability**

P0 · Kritis

Fokus utama: memastikan seluruh informasi yang ditampilkan dapat dipercaya.

- Konsolidasi sumber data seluruh modul.
- Standardisasi definisi indikator.
- DOI deduplication.
- Author disambiguation.
- Journal normalization berbasis ISSN.
- Perbaikan kegagalan pemuatan dashboard.
- Data provenance dan freshness indicator.
- Automated data-quality monitoring.

**Fase 2 — Scientific Validity**

P1 · Sangat penting

Fokus utama: memastikan hasil analisis dapat dipertanggungjawabkan secara ilmiah.

- Validasi model klasifikasi SDG.
- Pengembangan explainable AI.
- Dokumentasi normalisasi Wizdam Score.
- Field-weighted citation analysis.
- Evidence-based impact scoring.
- Confidence dan completeness indicators.
- Model versioning dan audit klasifikasi.

**Fase 3 — Research Intelligence**

P2 · Pengembangan strategis

Fokus utama: mengubah database menjadi alat pengambilan keputusan.

- Advanced bibliometric analysis.
- Research topic mapping.
- Emerging research detection.
- Research gap analysis.
- Collaboration network.
- Institution benchmarking.
- Researcher matching.
- Research opportunity discovery.

**Fase 4 — Ecosystem & Integration**

P3 · Ekspansi

Fokus utama: memperluas pemanfaatan platform.

- Institutional workspace.
- Multi-user collaboration.
- API marketplace.
- Institutional research intelligence reports.
- Funding opportunity integration.
- Custom analytical reports.
- Integration dengan sistem informasi penelitian institusi.

Menurut saya, Fase 1 dan Fase 2 harus diselesaikan sebelum SCIECOLA memperluas klaim sebagai platform research intelligence yang menghasilkan rekomendasi strategis.

## **12. Evaluasi prioritas: apa yang sebenarnya salah?**

Berikut penilaian saya berdasarkan bukti yang berhasil diperoleh dari halaman-halaman SCIECOLA yang dapat dibaca.

| Aspek                       | Penilaian                          | Prioritas |
| --------------------------- | ---------------------------------- | --------- |
| Konsistensi data antarmodul | Ada indikasi masalah               | Kritis    |
| Kualitas metadata           | Perlu normalisasi                  | Tinggi    |
| Dashboard dan API data      | Ada indikasi kegagalan pemuatan    | Kritis    |
| Metodologi klasifikasi SDG  | Perlu validasi ilmiah              | Tinggi    |
| Sangia Wizdam Score         | Transparansi perlu ditingkatkan    | Tinggi    |
| Research Explorer           | Potensi pengembangan besar         | Menengah  |
| Research Matching           | Perlu algoritma lebih komprehensif | Menengah  |
| API dan keamanan            | Perlu penguatan operasional        | Tinggi    |
| UX dan navigasi             | Perlu evaluasi usability           | Menengah  |
| Data governance             | Perlu pembaruan dokumentasi        | Tinggi    |

Perlu diperjelas: penilaian ini bukan hasil penetration testing, source-code audit, atau pengujian interaktif seluruh fitur. Status keamanan dan UX aktual belum dapat dipastikan.

## **13. Lima pengembangan yang paling berpotensi meningkatkan nilai SCIECOLA**

Jika harus memilih lima pengembangan strategis, saya memilih berikut ini.

[Graphical Abstract Maker — AI Scientific Figures | SciFig](https://images.openai.com/static-rsc-4/-ilyOWFmHoF__itXVHa9ErfI4lLk9-reFg1GKBHe05OWrYsmUhlNxTjxJ2xJxiGS1ezJ1Yv1ZMjiAIsr9TpMC4JK6ShjI6Tyes05Fa8qyeuQVmhPCN5217O9Rqt6cgkSgV9sMIzRzKFeQ2V570bHjW835HLlhamSWB9w5icQIHo?purpose=inline)

**1. Research Intelligence Dashboard**

Dashboard yang bukan sekadar menampilkan statistik, tetapi menjawab pertanyaan strategis: bagaimana arah perkembangan penelitian, siapa aktor pentingnya, dan bidang mana yang masih memiliki peluang penelitian?

[New AI tool can spot shady science journals and safeguard research integrity](https://images.openai.com/static-rsc-4/WN29zCAvdIXcrkSniz4977EEnvxdMmc0GXFvwfc9pKtrGfULwwiLiZWLkZzro7JvdhMqkF_W5GWX9Fcy8IGVbS26q0HDpDr1_ax30be1A9zSaI_-_po2jk_g6icry0sWpSeKIXL-PQnvZmtkXhrWfuJx1acemfBZW-xN-wW-Yu8?purpose=inline)

**2. Explainable SDG Classification**

Hasil klasifikasi harus dapat ditelusuri berdasarkan bukti ilmiah, tingkat relevansi, confidence, dan versi model.

[Frontiers | A bibliometric analysis of apoptosis in glaucoma](https://images.openai.com/static-rsc-4/M3Y7943Iue6IsABzDq-yF9I06xALS9ckAf2tyopEGMiP_hcAO3ggm6HdNolMkQGYArzHD2GVVgGDe83kQl5Qk7senVbdPQMVRJm6EMboNRUcglii1jSdU-M7JuOOduP16nKXaXLaK4PUcYwdZB3LyiGNfVAn9E3yymkbaUV8sak?purpose=inline)

**3. Advanced Bibliometric Intelligence**

Pengembangan co-authorship, co-citation, bibliographic coupling, keyword co-occurrence, thematic evolution, dan citation analysis.

[How can I benchmark Institutions using ranking metrics? - Simulation Learning System](https://images.openai.com/static-rsc-4/8dr9GGG-gXhKu-WA45hpsoZ0R3j6zNI_IBplNnDLEyZcYSZOfqp0QbuJbcbSmhc4Cvv506thSNEWIvX8-Oj0s9hSs6-VrPkU6oICTUIXZIaXAB5e0gAod8Q4jbwxdW_mqeOGHvY3Z9GjqfpFdABOJfjKTCsVNMrcmNo2QTJkS1Q?purpose=inline)

**4. Institutional Research Intelligence**

Sistem benchmarking yang memungkinkan universitas memahami kekuatan penelitian, kontribusi SDGs, potensi kolaborasi, serta kesenjangan kapasitas riset.

[Research Map AI | Devpost](https://images.openai.com/static-rsc-4/ud9eF1XS2OsJXehZAHXyHmw644D3gfPNFwpVCcFghy_Upphx_6sOIUFu4afR_v1jnpbMD2L-YNYzf6X5AqxolXkBbfPwJoYe3wF6pEqjmZWmlLsLrmWeDMZ83AWOnOUcMAH7QpCA6m7fV8MxDgsIdr5sDRVi-wfiSnBQ6_zdNWI?purpose=inline)

**5. AI Research Opportunity Engine**

Sistem yang mengidentifikasi peluang kolaborasi, research gaps, peluang pendanaan, dan potensi pengembangan penelitian berdasarkan data ilmiah.

## **14. Kesimpulan akhir**

# **SCIECOLA memiliki potensi menjadi platform Research Intelligence, bukan sekadar SDG Classifier.**

Saya melihat ada tiga kekuatan konseptual dari produk ini:

1. **Integrasi multidimensional:** menghubungkan publikasi, peneliti, jurnal, institusi, dan SDGs.
2. **Pendekatan impact-oriented:** mencoba mengukur dampak akademik, sosial, ekonomi, dan keberlanjutan.
3. **Potensi AI:** klasifikasi otomatis dan analisis berbasis kecerdasan buatan dapat menjadi pembeda dari platform bibliometrik konvensional.

Namun, ada satu persoalan mendasar yang harus diselesaikan: **kepercayaan terhadap data dan hasil analisis.**

Platform research intelligence tidak cukup hanya memiliki banyak data, grafik menarik, dan algoritma AI. Hasil analisisnya harus dapat diverifikasi, direproduksi, dijelaskan, dan dipertanggungjawabkan.

Saya akan menempatkan prioritas pengembangan SCIECOLA seperti berikut:

# **Trust → Intelligence → Impact**

**Urutan evolusi produk yang saya rekomendasikan**

1. **Trustworthy Data**

   Data bersih, konsisten, terverifikasi, dan memiliki provenance.
2. **Scientific Intelligence**

   Analisis bibliometrik dan AI yang valid serta transparan.
3. **Research Intelligence**

   Kemampuan menemukan pola, tren, hubungan, dan kesenjangan penelitian.
4. **Strategic Research Impact**

   Rekomendasi yang membantu peneliti dan institusi mengambil keputusan.

**Penilaian strategis saya:** jangan menjadikan penambahan fitur sebagai indikator utama kemajuan SCIECOLA. Jadikan peningkatan kualitas data, validitas metodologi, dan kegunaan hasil analisis sebagai indikator utama.

## **15. Catatan penting mengenai cakupan review**

Ada satu batasan yang perlu saya sampaikan secara transparan. Halaman `showcase.sangia.org` sendiri berhasil dikenali sebagai SCIECOLA — Research Classification & Analysis, tetapi konten internalnya tidak berhasil diekstrak oleh browser yang tersedia. Karena itu, sebagian besar temuan teknis di atas berasal dari platform SCIECOLA pada `publishing.sangia.org` dan dokumentasinya yang menggunakan identitas produk sama.

Saya belum dapat memastikan apakah kedua deployment tersebut memiliki implementasi, versi kode, dan konfigurasi backend yang identik.

Untuk membuat review ini menjadi audit aplikasi yang benar-benar menyeluruh, saya ingin melanjutkannya dengan pemeriksaan langsung terhadap:

- Tampilan dan interaksi setiap halaman.
- Seluruh alur pencarian dan klasifikasi.
- Respons API dan konsistensi hasil.
- Pengalaman pengguna dari awal hingga akhir.
- Perilaku aplikasi ketika terjadi kesalahan.
- Konsistensi antarmodul dan kualitas visualisasi.

Jika Anda memberikan akses terhadap screenshot atau rekaman penggunaan aplikasi, saya dapat menggunakannya untuk melengkapi evaluasi langsung terhadap antarmuka dan alur fungsional `showcase.sangia.org`, sehingga temuan yang belum terverifikasi tidak tercampur dengan kesimpulan audit.