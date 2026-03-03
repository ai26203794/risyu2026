let rawRows = [];
let courses = [];
let currentTerm = "春";
let selectedSlot = null;

const DAY_LABELS = ["月", "火", "水", "木", "金"];

document.addEventListener("DOMContentLoaded", () => {
  const fileInput = document.getElementById("csvFileInput");
  const keywordInput = document.getElementById("keywordInput");
  const clearFilterButton = document.getElementById("clearFilterButton");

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
      document
        .querySelectorAll("#timetable tbody td")
        .forEach((c) => c.classList.remove("selected"));
      refreshView();
    });
  }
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
      setupMappingUI(headers);
      rebuildCoursesFromMapping();
    },
    error: (error) => {
      console.error(error);
      alert("CSVの読み込み中にエラーが発生しました。");
    },
  });
}

function setupMappingUI(headers) {
  const mappingSection = document.getElementById("mappingSection");
  if (!mappingSection) return;
  mappingSection.classList.remove("hidden");

  fillSelect("dayColumnSelect", headers, guessDayHeader);
  fillSelect("periodColumnSelect", headers, guessPeriodHeader);
  fillSelect("termColumnSelect", headers, guessTermHeader);
  fillSelect("nameColumnSelect", headers, guessNameHeader);
  fillSelect("teacherColumnSelect", headers, guessTeacherHeader, true);
  fillSelect("roomColumnSelect", headers, guessRoomHeader, true);

  mappingSection
    .querySelectorAll("select")
    .forEach((select) =>
      select.addEventListener("change", () => rebuildCoursesFromMapping())
    );
}

function fillSelect(id, headers, guessFn, allowEmpty = false) {
  const select = document.getElementById(id);
  if (!select) return;
  select.innerHTML = "";

  if (allowEmpty) {
    const optEmpty = document.createElement("option");
    optEmpty.value = "";
    optEmpty.textContent = "(なし)";
    select.appendChild(optEmpty);
  }

  headers.forEach((header) => {
    const opt = document.createElement("option");
    opt.value = header;
    opt.textContent = header;
    select.appendChild(opt);
  });

  const guessed = guessFn(headers);
  if (guessed && headers.includes(guessed)) {
    select.value = guessed;
  }
}

function rebuildCoursesFromMapping() {
  if (!rawRows || rawRows.length === 0) {
    courses = [];
    refreshView();
    return;
  }

  const dayKey = getSelectValue("dayColumnSelect");
  const periodKey = getSelectValue("periodColumnSelect");
  const termKey = getSelectValue("termColumnSelect");
  const nameKey = getSelectValue("nameColumnSelect");
  const teacherKey = getSelectValue("teacherColumnSelect");
  const roomKey = getSelectValue("roomColumnSelect");

  if (!dayKey || !periodKey || !termKey || !nameKey) {
    courses = [];
    refreshView();
    return;
  }

  courses = rawRows
    .map((row) => {
      const rawDay = safeValue(row[dayKey]);
      const rawPeriod = safeValue(row[periodKey]);
      const rawTerm = safeValue(row[termKey]);

      const day = normalizeDay(rawDay);
      const period = normalizePeriod(rawPeriod);
      const term = normalizeTerm(rawTerm);

      if (!day || !period || !term) {
        return null;
      }

      return {
        day,
        period,
        term,
        name: nameKey ? safeValue(row[nameKey]) : "",
        teacher: teacherKey ? safeValue(row[teacherKey]) : "",
        room: roomKey ? safeValue(row[roomKey]) : "",
        raw: row,
      };
    })
    .filter(Boolean);

  recomputeSlotCounts();
  refreshView();
}

function refreshView() {
  const listEl = document.getElementById("courseList");
  const summaryEl = document.getElementById("resultSummary");
  const keywordEl = document.getElementById("keywordInput");

  if (!listEl || !summaryEl) return;

  if (!courses || courses.length === 0) {
    listEl.innerHTML =
      '<li class="no-data">CSVを読み込むと、ここに授業が表示されます。</li>';
    summaryEl.textContent = "";
    return;
  }

  const keyword = keywordEl ? keywordEl.value.trim() : "";

  let filtered = courses.filter((c) => matchesTerm(c.term, currentTerm));

  if (selectedSlot) {
    filtered = filtered.filter(
      (c) => c.day === selectedSlot.day && c.period === selectedSlot.period
    );
  }

  if (keyword) {
    const lower = keyword.toLowerCase();
    filtered = filtered.filter((c) => {
      const text = `${c.name} ${c.teacher} ${c.room}`.toLowerCase();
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
      metaParts.push(
        `${course.term}・${course.day}${course.period}限`
      );
      if (course.teacher) metaParts.push(course.teacher);
      if (course.room) metaParts.push(course.room);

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

function getSelectValue(id) {
  const el = document.getElementById(id);
  return el ? el.value : "";
}

function safeValue(v) {
  if (v == null) return "";
  return String(v).trim();
}

function normalizeDay(value) {
  if (!value) return "";
  const v = value.trim();
  const first = v.charAt(0);
  if (DAY_LABELS.includes(first)) {
    return first;
  }
  const lower = v.toLowerCase();
  if (lower.startsWith("mon")) return "月";
  if (lower.startsWith("tue")) return "火";
  if (lower.startsWith("wed")) return "水";
  if (lower.startsWith("thu")) return "木";
  if (lower.startsWith("fri")) return "金";
  return "";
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

function guessDayHeader(headers) {
  for (const h of headers) {
    if (h.includes("曜")) return h;
  }
  for (const h of headers) {
    const lower = h.toLowerCase();
    if (lower.includes("day")) return h;
  }
  return headers[0];
}

function guessPeriodHeader(headers) {
  for (const h of headers) {
    if (h.includes("時限") || h.includes("限")) return h;
  }
  for (const h of headers) {
    const lower = h.toLowerCase();
    if (lower.includes("period")) return h;
  }
  return headers[0];
}

function guessTermHeader(headers) {
  for (const h of headers) {
    if (h.includes("学期") || h.includes("期") || h.includes("ターム")) return h;
  }
  for (const h of headers) {
    const lower = h.toLowerCase();
    if (lower.includes("term") || lower.includes("semester")) return h;
  }
  return headers[0];
}

function guessNameHeader(headers) {
  for (const h of headers) {
    if (h.includes("科目") || h.includes("授業") || h.includes("講義") || h.includes("科目名")) {
      return h;
    }
  }
  for (const h of headers) {
    const lower = h.toLowerCase();
    if (lower.includes("name") || lower.includes("title")) return h;
  }
  return headers[0];
}

function guessTeacherHeader(headers) {
  for (const h of headers) {
    if (h.includes("教員") || h.includes("担当") || h.includes("教師") || h.includes("先生")) {
      return h;
    }
  }
  for (const h of headers) {
    const lower = h.toLowerCase();
    if (lower.includes("teacher") || lower.includes("instructor")) return h;
  }
  return "";
}

function guessRoomHeader(headers) {
  for (const h of headers) {
    if (h.includes("教室") || h.includes("校舎") || h.includes("教場") || h.includes("場所")) {
      return h;
    }
  }
  for (const h of headers) {
    const lower = h.toLowerCase();
    if (lower.includes("room") || lower.includes("classroom")) return h;
  }
  return "";
}

