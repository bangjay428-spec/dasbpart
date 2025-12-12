// ======================================================
// 1. KONFIGURASI SUPABASE
// ======================================================
const SUPABASE_URL = "https://ozgzwarpjsyucmyjwibp.supabase.co";
const SUPABASE_KEY =
  "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Im96Z3p3YXJwanN5dWNteWp3aWJwIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NjQ5NDE1MzUsImV4cCI6MjA4MDUxNzUzNX0.uj_R_fO4KnyizQ2t1QES1JJRPquYO8ZjO5rLBObQaJs";

const supabase = window.supabase.createClient(SUPABASE_URL, SUPABASE_KEY);

let studentData = [];
let kelasList = [];

// ======================================================
// 2. KONVERSI ANGKA ROMAWI → INTEGER
// ======================================================
function romanToInt(roman) {
  const map = { I: 1, V: 5, X: 10, L: 50, C: 100 };
  let value = 0;
  roman = roman.toUpperCase();

  for (let i = 0; i < roman.length; i++) {
    const cur = map[roman[i]];
    const next = map[roman[i + 1]];
    if (next && cur < next) value -= cur;
    else value += cur;
  }
  return value;
}

// ======================================================
// 3. FIX UTAMA — RENTANG TANGGAL UTC (ANTI BUG)
// ======================================================
function dayStart(date) {
  const d = new Date(date);
  d.setUTCHours(0, 0, 0, 0);
  return d.toISOString();
}

function dayEnd(date) {
  const d = new Date(date);
  d.setUTCHours(23, 59, 59, 999);
  return d.toISOString();
}

// ======================================================
// 4. LOAD & SORT KELAS BERURUTAN (VIIA → VIIB → VIII A ...)
// ======================================================
async function loadKelas() {
  const { data, error } = await supabase
    .from("classes")
    .select("id, nama_kelas");
  if (error) return console.error(error);

  const regex = /^([IVXLC]+)\s*([A-Z]?)$/i;

  kelasList = data.sort((a, b) => {
    const A = a.nama_kelas.match(regex);
    const B = b.nama_kelas.match(regex);
    if (!A) return 1;
    if (!B) return -1;

    const romA = romanToInt(A[1]);
    const romB = romanToInt(B[1]);
    if (romA !== romB) return romA - romB;

    return (A[2] || "").localeCompare(B[2] || "");
  });

  const select = document.getElementById("kelasSelect");
  select.innerHTML = `<option value="0">Semua Kelas</option>`;

  kelasList.forEach((k) => {
    select.innerHTML += `<option value="${k.id}">${k.nama_kelas}</option>`;
  });

  select.addEventListener("change", () => loadStudents());
}

// ======================================================
// 5. LOAD SISWA + STATUS HADIR / ALFA
// ======================================================
async function loadStudents(selectedDate = null) {
  const kelasId = document.getElementById("kelasSelect").value;

  let query = supabase
    .from("students")
    .select(`id, nama, class_id, classes(nama_kelas)`);

  if (kelasId !== "0") query = query.eq("class_id", kelasId);

  const { data: students, error } = await query
    .order("class_id", { ascending: true })
    .order("nama", { ascending: true });

  if (error) return console.error(error);

  // ====== TANGGAL RENTANG ======
  const date = selectedDate ? new Date(selectedDate) : new Date();
  const start = dayStart(date);
  const end = dayEnd(date);

  // ====== LOAD ABSENSI ======
  const { data: attendances, error: err2 } = await supabase
    .from("attendances")
    .select("student_id, scanned_at")
    .gte("scanned_at", start)
    .lte("scanned_at", end);

  if (err2) console.error(err2);

  const hadirSet = new Set(attendances.map((a) => a.student_id));

  studentData = students.map((s) => ({
    id: s.id,
    nama: s.nama,
    kelas: s.classes?.nama_kelas || "-",
    status: hadirSet.has(s.id) ? "Hadir" : "Alfa",
  }));

  populateTable(studentData);
}

// ======================================================
// 6. TAMPILKAN TABEL
// ======================================================
function populateTable(students) {
  const tbody = document.querySelector("#studentTable tbody");
  tbody.innerHTML = "";

  students.forEach((s) => {
    tbody.innerHTML += `
      <tr>
        <td>${s.id}</td>
        <td>${s.nama}</td>
        <td>${s.kelas}</td>
        <td class="${s.status === "Hadir" ? "status-hadir" : "status-alfa"}">${
      s.status
    }</td>
      </tr>
    `;
  });
}

// ======================================================
// 7. EXPORT KE EXCEL (RAPI, ADA BORDER, WARNA ALFA)
// ======================================================
function exportExcel(data, label) {
  if (!data.length) return alert("Data belum dimuat!");

  // Group berdasarkan kelas
  let grouped = {};
  data.forEach((s) => {
    if (!grouped[s.kelas]) grouped[s.kelas] = [];
    grouped[s.kelas].push(s);
  });

  let excel = `
    <table border="1" style="border-collapse:collapse; font-family:Arial;">
      <tr style="background:#3498db; color:white; font-weight:bold;">
        <th>ID</th>
        <th>Nama</th>
        <th>Kelas</th>
        <th>Status</th>
      </tr>
  `;

  Object.keys(grouped).forEach((kelas) => {
    excel += `
      <tr style="background:#e8e8e8; font-weight:bold;">
        <td colspan="4">KELAS: ${kelas}</td>
      </tr>
    `;

    grouped[kelas].forEach((s) => {
      const color = s.status === "Alfa" ? "red" : "green";

      excel += `
        <tr>
          <td>${s.id}</td>
          <td>${s.nama}</td>
          <td>${s.kelas}</td>
          <td style="color:${color}; font-weight:bold;">${s.status}</td>
        </tr>
      `;
    });
  });

  excel += "</table>";

  const blob = new Blob([excel], { type: "application/vnd.ms-excel" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");

  a.href = url;
  a.download = `absensi_${label}.xls`;
  a.click();
}

// ======================================================
// 8. DOWNLOAD HARI INI
// ======================================================
document.getElementById("downloadExcel").addEventListener("click", () => {
  exportExcel(studentData, "hari_ini");
});

// ======================================================
// 9. DOWNLOAD PER TANGGAL
// ======================================================
document
  .getElementById("downloadExcelTanggal")
  .addEventListener("click", () => {
    const tgl = document.getElementById("tanggalSelect").value;
    if (!tgl) return alert("Pilih tanggal!");
    loadStudents(tgl).then(() => exportExcel(studentData, tgl));
  });

// ======================================================
// 10. DOWNLOAD MINGGUAN (7 HARI TERAKHIR)
// ======================================================
document
  .getElementById("downloadExcelMinggu")
  .addEventListener("click", async () => {
    let weeklyData = [];

    for (let i = 0; i < 7; i++) {
      const d = new Date();
      d.setDate(d.getDate() - i);

      await loadStudents(d.toISOString().slice(0, 10));

      studentData.forEach((s) => {
        weeklyData.push({
          tanggal: d.toISOString().slice(0, 10),
          ...s,
        });
      });
    }

    exportExcel(weeklyData, "minggu_ini");
  });

// ======================================================
// 11. AUTO START
// ======================================================
loadKelas();
loadStudents();
