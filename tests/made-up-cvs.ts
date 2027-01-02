import type { Label } from "@/lib/cv/types";

/** Everyone and everything here is invented. `right` is set at the right margin. */
export type MadeUpLine = { text: string; right?: string; bullet?: boolean; label: Label };
export type MadeUpCv = {
  language: "English" | "Indonesian";
  name: string;
  /** Headline and contact lines, across the full width of the page. */
  top: MadeUpLine[];
  /** The narrow column of the two-column layout. */
  side: MadeUpLine[];
  main: MadeUpLine[];
  /** None of these may ever be sent. */
  secrets: string[];
  /** These look private but aren't, so they must be sent. */
  keep: string[];
};

const point = (text: string): MadeUpLine => ({ text, bullet: true, label: "job_point" });
const activityPoint = (text: string): MadeUpLine => ({ text, bullet: true, label: "activity_point" });

export const ENGLISH: MadeUpCv = {
  language: "English",
  name: "Marlow Quillfeather",
  top: [
    { text: "Operations Coordinator", label: "headline" },
    { text: "+62 812-0000-1234 | marlow.q@example.com | linkedin.com/in/marlow-made-up", label: "contact" },
    { text: "Jl. Karangan No. 12, Bandung 40123", label: "contact" },
    { text: "Date of birth: 14 May 1998 | Religion: Christian | Marital status: Single", label: "contact" },
  ],
  side: [
    { text: "Skills", label: "heading" },
    { text: "Google Sheets, Excel, Looker Studio", label: "skill" },
    { text: "Stock planning, rota planning", label: "skill" },
    { text: "English (fluent), Indonesian (native)", label: "skill" },
    { text: "Education", label: "heading" },
    { text: "Invented University", label: "education" },
    { text: "BSc Management, 2016 – 2020", label: "education" },
    { text: "GPA 3.62 out of 4.00", label: "education" },
    { text: "Certificates", label: "heading" },
    { text: "Food Safety Level 2, 2022", label: "certificate" },
  ],
  main: [
    { text: "Summary", label: "heading" },
    {
      text: "Coordinator with four years of experience running small teams in cafes and warehouses. I keep stock, rotas and suppliers in order, and I like turning messy paper records into simple shared sheets.",
      label: "summary",
    },
    { text: "Experience", label: "heading" },
    { text: "Operations Coordinator, Pretend Roastery", right: "Jan 2022 – Present", label: "job" },
    point("Planned weekly rotas for 14 baristas across three branches, which cut unplanned overtime by 22% in the first six months."),
    point("Moved stock counts from paper to a shared Google Sheet, so that managers could see shortages on the same day."),
    point("Agreed new delivery times with five suppliers."),
    { text: "Warehouse Assistant, Fictional Goods", right: "Feb 2020 – Dec 2021", label: "job" },
    point("Packed and checked about 180 customer orders a day, with an error rate that stayed under 0.5% during the busiest season."),
    point("Trained six new starters on the scanner and wrote a one-page guide that the team still uses."),
    { text: "Volunteering", label: "heading" },
    { text: "Volunteer, Saint Imaginary Church", right: "2018 – 2020", label: "activity" },
    activityPoint("Organised a monthly food bank at the church that served 60 families."),
  ],
  secrets: [
    "Marlow", "Quillfeather", "0000-1234", "marlow.q", "example.com", "linkedin.com", "Karangan", "40123",
    "14 May", "1998", "Christian", "Single",
  ],
  keep: ["Jan 2022 – Present", "Feb 2020 – Dec 2021", "Saint Imaginary Church", "food bank at the church", "2016 – 2020"],
};

export const INDONESIAN: MadeUpCv = {
  language: "Indonesian",
  name: "Raka Khayalan",
  top: [
    { text: "Staf Administrasi Gudang", label: "headline" },
    { text: "0812 0000 5678 | raka.khayalan@contoh.co.id | www.raka-khayalan.id", label: "contact" },
    { text: "Alamat: Jl. Rekaan Raya No. 7 RT 03/RW 05, Sleman, Yogyakarta 55281", label: "contact" },
    { text: "Tempat, Tanggal Lahir: Sleman, 3 Agustus 1997 | Agama: Islam | Status: Belum menikah", label: "contact" },
    { text: "NIK: 3404010308970001", label: "contact" },
  ],
  side: [
    { text: "Keahlian", label: "heading" },
    { text: "Microsoft Excel, Google Sheets, SAP", label: "skill" },
    { text: "Pencatatan stok, pembuatan laporan", label: "skill" },
    { text: "Bahasa Indonesia, Bahasa Inggris", label: "skill" },
    { text: "Pendidikan", label: "heading" },
    { text: "Universitas Islam Rekaan", label: "education" },
    { text: "S1 Manajemen, 2015 – 2019", label: "education" },
    { text: "IPK 3,54 dari 4,00", label: "education" },
    { text: "Sertifikat", label: "heading" },
    { text: "Pelatihan K3 Dasar, 2021", label: "certificate" },
  ],
  main: [
    { text: "Ringkasan", label: "heading" },
    {
      text: "Staf administrasi dengan pengalaman empat tahun di gudang dan toko ritel. Terbiasa mencatat stok, menyusun laporan bulanan, dan bekerja sama dengan tim pengiriman agar pesanan pelanggan tiba tepat waktu.",
      label: "summary",
    },
    { text: "Pengalaman Kerja", label: "heading" },
    { text: "Staf Administrasi, PT Gudang Khayal", right: "Mar 2021 – Sekarang", label: "job" },
    point("Mencatat barang masuk dan keluar untuk 1.200 jenis produk, sehingga selisih stok turun dari 4% menjadi 1% dalam satu tahun."),
    point("Menyusun laporan stok mingguan di Excel yang dipakai oleh manajer gudang untuk menentukan pembelian berikutnya."),
    point("Melatih tiga staf baru menggunakan SAP."),
    { text: "Kasir, Toko Serba Fiksi", right: "Jul 2019 – Feb 2021", label: "job" },
    point("Melayani sekitar 150 pelanggan per hari dan menutup kas setiap malam tanpa selisih selama sebelas bulan berturut-turut."),
    { text: "Kegiatan Sukarela", label: "heading" },
    { text: "Relawan, Masjid Al-Contoh", right: "2017 – 2019", label: "activity" },
    activityPoint("Mengajar mengaji dan membantu pembagian makanan di masjid setiap bulan Ramadan."),
  ],
  secrets: [
    "Raka", "Khayalan", "0000 5678", "contoh.co.id", "www.", "Rekaan Raya", "55281", "Sleman", "3 Agustus", "1997",
    "Agama: Islam", "Belum menikah", "3404010308970001",
  ],
  keep: ["Mar 2021 – Sekarang", "Jul 2019 – Feb 2021", "Masjid Al-Contoh", "Universitas Islam Rekaan", "di masjid"],
};

export const nameLine = (cv: MadeUpCv): MadeUpLine => ({ text: cv.name, label: "name" });

/** The one-column order, and the order a two-column page should be read in. */
export const oneColumn = (cv: MadeUpCv) => [nameLine(cv), ...cv.top, ...cv.main, ...cv.side];
export const twoColumns = (cv: MadeUpCv) => [nameLine(cv), ...cv.top, ...cv.side, ...cv.main];

/** How a line reads once it is joined. */
export const asRead = (line: MadeUpLine) => (line.right ? `${line.text} ${line.right}` : line.text);

/** Plain text, wrapped at 80 characters the way an old editor would. */
export function asWrappedText(lines: MadeUpLine[]): string {
  return lines
    .flatMap((line) => {
      const rows: string[] = [];
      let row = line.bullet ? "•" : "";
      for (const word of asRead(line).split(" ")) {
        if (row.length + word.length + 1 > 80) {
          rows.push(row);
          row = line.bullet ? " " : "";
        }
        row += row && row !== "" ? ` ${word}` : word;
      }
      rows.push(row);
      return line.label === "heading" ? ["", ...rows] : rows;
    })
    .join("\n");
}

const MORE = {
  English: {
    roles: ["Shift Lead", "Stock Clerk", "Barista", "Event Assistant", "Shop Assistant", "Delivery Planner", "Intern"],
    places: ["Invented Foods", "Madeup Market", "Pretend Books", "Fictional Fairs", "Imaginary Bikes", "Nowhere Tea"],
    points: [
      "Checked incoming deliveries against the order list and reported missing items to the supplier on the same day, which cut late corrections by # percent.",
      "Served around # customers a day at the front counter and solved most complaints without needing to call a manager.",
      "Kept the weekly sales sheet up to date and explained the numbers to a team of # people every Monday morning.",
      "Wrote short instructions for opening and closing the shop, used by # new starters in their first week.",
      "Planned the layout of a seasonal display that sold # units in its first month.",
    ],
  },
  Indonesian: {
    roles: ["Kepala Regu", "Petugas Stok", "Barista", "Asisten Acara", "Pramuniaga", "Perencana Pengiriman", "Magang"],
    places: ["PT Pangan Rekaan", "Pasar Khayalan", "Toko Buku Fiksi", "CV Pameran Contoh", "Sepeda Imajiner", "Teh Entah"],
    points: [
      "Memeriksa barang kiriman sesuai daftar pesanan dan melaporkan kekurangan kepada pemasok pada hari yang sama, sehingga koreksi berkurang # persen.",
      "Melayani sekitar # pelanggan per hari di meja depan dan menyelesaikan sebagian besar keluhan tanpa bantuan manajer.",
      "Memperbarui lembar penjualan mingguan dan menjelaskan angkanya kepada tim berisi # orang setiap Senin pagi.",
      "Menulis panduan singkat untuk membuka dan menutup toko, yang dipakai oleh # karyawan baru pada minggu pertama.",
      "Merancang tata letak pajangan musiman yang menjual # barang pada bulan pertama.",
    ],
  },
};

/** The same CV with more made-up jobs, until it is just inside both limits. */
export function longer(cv: MadeUpCv, characters: number, lines: number): MadeUpLine[] {
  const { roles, places, points } = MORE[cv.language];
  const extra: MadeUpLine[] = [];
  const length = () => [...oneColumn(cv), ...extra].reduce((sum, line) => sum + asRead(line).length + 1, 0);
  const fits = () => length() <= characters && oneColumn(cv).length + extra.length <= lines;
  for (let index = 0; fits(); index++) {
    const job = Math.floor(index / 6);
    extra.push(
      index % 6 === 0
        ? { text: `${roles[job % 7]}, ${places[job % 6]}`, right: `${2018 - job} – ${2019 - job}`, label: "job" }
        : point(points[(index % 6) - 1].replace("#", String(7 + index * 3)))
    );
  }
  extra.pop();
  const volunteering = cv.main.findLastIndex((line) => line.label === "heading");
  return [
    { text: cv.name, label: "name" },
    ...cv.top,
    ...cv.main.slice(0, volunteering),
    ...extra,
    ...cv.main.slice(volunteering),
    ...cv.side,
  ];
}
