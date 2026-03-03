let rawRows = [];
let courses = [];
let currentTerm = "春";
let selectedSlot = null;

const DAY_LABELS = ["月", "火", "水", "木", "金"];

// CSVカラム名（固定）
const KEY_DEPARTMENT = "開講所属";
const KEY_TERM = "開講"; // 画面上では「開講時期」と表示
const KEY_DAY_PERIOD = "曜日・時限";
const KEY_NAME = "科目";
const KEY_TEACHER = "担当";
const KEY_LANGUAGE = "教授言語";
const KEY_LOTTERY = "抽選対象";

document.addEventListener("DOMContentLoaded", () => {
  const fileInput = document.getElementById("csvFileInput");
  const keywordInput = document.getElementById("keywordInput");
  const clearFilterButton = document.getElementById("clearFilterButton");

  const filterDepartment = document.getElementById("filterDepartment");
  const filterTermOriginal = document.getElementById("filterTermOriginal");
  const filterLanguage = document.getElementById("filterLanguage");
  const filterLottery = document.getElementById("filterLottery");

  if (fileInput) {
    fileInput.addEventListener("change", handleFileInputChange);
  }

  document.querySelectorAll(".term-button").forEach((btn) => {
    btn.addEventListener("click", () => {
      document
        .querySelectorAll(".term-button")
        .forEach((b) => b.classList.remove("active"));
      btn.classList.add("active");
      currentTerm = btn.dataset.term || "春";
      recomputeSlotCounts();
      refreshView();
    });
  });

  document
    .querySelectorAll("#timetable tbody td")
    .forEach((cell) => cell.addEventListener("click", () => handleCellClick(cell)));

  if (keywordInput) {
    keywordInput.addEventListener("input", () => refreshView());
  }

  if (clearFilterButton) {
    clearFilterButton.addEventListener("click", () => {
      selectedSlot = null;
      if (keywordInput) {
        keywordInput.value = "";
      }
      if (filterDepartment) filterDepartment.value = "";
      if (filterTermOriginal) filterTermOriginal.value = "";
      if (filterLanguage) filterLanguage.value = "";
      if (filterLottery) filterLottery.value = "";
      document
        .querySelectorAll("#timetable tbody td")
        .forEach((c) => c.classList.remove("selected"));
      refreshView();
    });
  }

  [filterDepartment, filterTermOriginal, filterLanguage, filterLottery].forEach(
    (select) => {
      if (!select) return;
      select.addEventListener("change", () => refreshView());
    }
  );
});

function handleFileInputChange(event) {
  const file = event.target.files && event.target.files[0];
  if (!file) return;

  Papa.parse(file, {
    header: true,
    skipEmptyLines: true,
    complete: (results) => {
      rawRows = Array.isArray(results.data) ? results.data : [];
      const headers =
        (results.meta && results.meta.fields) ||
        (rawRows.length > 0 ? Object.keys(rawRows[0]) : []);
      if (!headers || headers.length === 0) {
        alert("CSVのヘッダー行が読み取れませんでした。");
        return;
      }

      const missing = [
        KEY_DEPARTMENT,
        KEY_TERM,
        KEY_DAY_PERIOD,
        KEY_NAME,
        KEY_TEACHER,
        KEY_LANGUAGE,
        KEY_LOTTERY,
      ].filter((k) => !headers.includes(k));

      if (missing.length > 0) {
        alert(
          "想定しているカラム名と異なります。\n必要なカラム: " +
            [
              KEY_DEPARTMENT,
              KEY_TERM,
              KEY_DAY_PERIOD,
              KEY_NAME,
              KEY_TEACHER,
              KEY_LANGUAGE,
              KEY_LOTTERY,
            ].join(", ")
        );
        rawRows = [];
        courses = [];
        refreshView();
        return;
      }

      buildCoursesFromRaw();
      buildFilterOptions();
      recomputeSlotCounts();
      refreshView();
    },
    error: (error) => {
      console.error(error);
      alert("CSVの読み込み中にエラーが発生しました。");
    },
  });
}

function buildCoursesFromRaw() {
  if (!rawRows || rawRows.length === 0) {
    courses = [];
    return;
  }

  courses = rawRows
    .map((row) => {
      const dayPeriodRaw = safeValue(row[KEY_DAY_PERIOD]);
      const termRaw = safeValue(row[KEY_TERM]);
      const { day, period } = parseDayPeriod(dayPeriodRaw);

      if (!day || !period || !termRaw) {
        return null;
      }

      return {
        department: safeValue(row[KEY_DEPARTMENT]),
        term: normalizeTerm(termRaw),
        day,
        period,
        dayPeriodRaw,
        name: safeValue(row[KEY_NAME]),
        teacher: safeValue(row[KEY_TEACHER]),
        language: safeValue(row[KEY_LANGUAGE]),
        lottery: safeValue(row[KEY_LOTTERY]),
        raw: row,
      };
    })
    .filter(Boolean);
}

function buildFilterOptions() {
  const departmentSelect = document.getElementById("filterDepartment");
  const termSelect = document.getElementById("filterTermOriginal");
  const languageSelect = document.getElementById("filterLanguage");
  const lotterySelect = document.getElementById("filterLottery");

  const makeOptions = (select, values) => {
    if (!select) return;
    select.innerHTML = "";
    const allOpt = document.createElement("option");
    allOpt.value = "";
    allOpt.textContent = "すべて";
    select.appendChild(allOpt);
    values.forEach((v) => {
      const opt = document.createElement("option");
      opt.value = v;
      opt.textContent = v;
      select.appendChild(opt);
    });
  };

  if (!courses || courses.length === 0) {
    makeOptions(departmentSelect, []);
    makeOptions(termSelect, []);
    makeOptions(languageSelect, []);
    makeOptions(lotterySelect, []);
    return;
  }

  const departments = Array.from(
    new Set(courses.map((c) => c.department).filter((v) => v))
  ).sort();
  const terms = Array.from(
    new Set(courses.map((c) => c.term).filter((v) => v))
  ).sort();
  const languages = Array.from(
    new Set(courses.map((c) => c.language).filter((v) => v))
  ).sort();
  const lotteries = Array.from(
    new Set(courses.map((c) => c.lottery).filter((v) => v))
  ).sort();

  makeOptions(departmentSelect, departments);
  makeOptions(termSelect, terms);
  makeOptions(languageSelect, languages);
  makeOptions(lotterySelect, lotteries);
}

function refreshView() {
  const listEl = document.getElementById("courseList");
  const summaryEl = document.getElementById("resultSummary");
  const keywordEl = document.getElementById("keywordInput");

  const filterDepartment = document.getElementById("filterDepartment");
  const filterTermOriginal = document.getElementById("filterTermOriginal");
  const filterLanguage = document.getElementById("filterLanguage");
  const filterLottery = document.getElementById("filterLottery");

  if (!listEl || !summaryEl) return;

  if (!courses || courses.length === 0) {
    listEl.innerHTML =
      '<li class="no-data">CSVを読み込むと、ここに授業が表示されます。</li>';
    summaryEl.textContent = "";
    return;
  }

  const keyword = keywordEl ? keywordEl.value.trim() : "";
  const deptFilter = filterDepartment ? filterDepartment.value : "";
  const termFilter = filterTermOriginal ? filterTermOriginal.value : "";
  const langFilter = filterLanguage ? filterLanguage.value : "";
  const lotteryFilter = filterLottery ? filterLottery.value : "";

  let filtered = courses.filter((c) => matchesTerm(c.term, currentTerm));

  if (selectedSlot) {
    filtered = filtered.filter(
      (c) => c.day === selectedSlot.day && c.period === selectedSlot.period
    );
  }

  if (deptFilter) {
    filtered = filtered.filter((c) => c.department === deptFilter);
  }

  if (termFilter) {
    filtered = filtered.filter((c) => c.term === termFilter);
  }

  if (langFilter) {
    filtered = filtered.filter((c) => c.language === langFilter);
  }

  if (lotteryFilter) {
    filtered = filtered.filter((c) => c.lottery === lotteryFilter);
  }

  if (keyword) {
    const lower = keyword.toLowerCase();
    filtered = filtered.filter((c) => {
      const text = `${c.name} ${c.teacher} ${c.department} ${c.language}`.toLowerCase();
      return text.includes(lower);
    });
  }

  if (filtered.length === 0) {
    listEl.innerHTML =
      '<li class="no-data">条件に合う授業がありませんでした。</li>';
  } else {
    listEl.innerHTML = "";
    for (const course of filtered) {
      const li = document.createElement("li");
      li.className = "course-item";

      const title = document.createElement("div");
      title.className = "course-title";
      title.textContent = course.name || "(名称不明)";

      const meta = document.createElement("div");
      meta.className = "course-meta";
      const metaParts = [];
      metaParts.push(`${course.term}・${course.day}${course.period}限`);
      if (course.department) metaParts.push(course.department);
      if (course.teacher) metaParts.push(course.teacher);
      if (course.language) metaParts.push(course.language);
      if (course.lottery) metaParts.push(`抽選対象: ${course.lottery}`);

      meta.textContent = metaParts.join("・");

      li.appendChild(title);
      li.appendChild(meta);

      listEl.appendChild(li);
    }
  }

  const slotText = selectedSlot
    ? `${currentTerm}・${selectedSlot.day}${selectedSlot.period}限`
    : `${currentTerm}学期の全授業`;
  const keywordPart = keyword ? `（キーワード: "${keyword}"）` : "";
  summaryEl.textContent = `${slotText} / ${filtered.length}件${keywordPart}`;
}

function handleCellClick(cell) {
  const day = cell.getAttribute("data-day");
  const periodStr = cell.getAttribute("data-period");
  const period = periodStr ? Number(periodStr) : NaN;

  if (!day || !period) return;

  if (selectedSlot && selectedSlot.day === day && selectedSlot.period === period) {
    selectedSlot = null;
    document
      .querySelectorAll("#timetable tbody td")
      .forEach((c) => c.classList.remove("selected"));
  } else {
    selectedSlot = { day, period };
    document
      .querySelectorAll("#timetable tbody td")
      .forEach((c) => c.classList.remove("selected"));
    cell.classList.add("selected");
  }

  refreshView();
}

function recomputeSlotCounts() {
  const cells = document.querySelectorAll("#timetable tbody td");
  cells.forEach((cell) => {
    cell.classList.remove("has-classes");
    cell.removeAttribute("data-count");
  });

  if (!courses || courses.length === 0) return;

  const counts = {};
  for (const c of courses) {
    if (!matchesTerm(c.term, currentTerm)) continue;
    const key = `${c.day}-${c.period}`;
    counts[key] = (counts[key] || 0) + 1;
  }

  cells.forEach((cell) => {
    const day = cell.getAttribute("data-day");
    const periodStr = cell.getAttribute("data-period");
    const period = periodStr ? Number(periodStr) : NaN;
    if (!day || !period) return;
    const key = `${day}-${period}`;
    const count = counts[key] || 0;
    if (count > 0) {
      cell.classList.add("has-classes");
      cell.setAttribute("data-count", String(count));
    }
  });
}

function safeValue(v) {
  if (v == null) return "";
  return String(v).trim();
}

function parseDayPeriod(value) {
  const v = safeValue(value);
  if (!v) return { day: "", period: null };

  let day = "";
  for (const d of DAY_LABELS) {
    if (v.includes(d)) {
      day = d;
      break;
    }
  }

  const period = normalizePeriod(v);
  return { day, period };
}

function normalizePeriod(value) {
  if (!value) return null;
  const match = String(value).match(/(\d+)/);
  if (!match) return null;
  const num = Number(match[1]);
  if (!Number.isFinite(num)) return null;
  if (num < 1 || num > 6) return null;
  return num;
}

function normalizeTerm(value) {
  if (!value) return "";
  const v = String(value).trim();
  if (!v) return "";
  return v;
}

function matchesTerm(termStr, targetTerm) {
  if (!termStr || !targetTerm) return false;
  return termStr.includes(targetTerm);
}
