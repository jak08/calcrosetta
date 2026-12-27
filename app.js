/**
 * CalcRosetta — Modular Data-Driven Calculator Engine
 * Loads hardware layouts and procedure packs dynamically at runtime (no recompile needed).
 */
const LEGACY_COMPLETED_LESSONS_STORAGE_KEY = "calcrosetta_completed_lessons_v1";
const LESSON_PROGRESS_STORAGE_KEY = "calcrosetta_lesson_progress_v2";
const PREFS_STORAGE_KEY = "calcrosetta_prefs_v1";

const ARCHETYPE_LABELS = {
  financial: "Financial",
  programmer: "Programmer",
  cas: "CAS",
  graphing: "Graphing",
  scientific: "Scientific"
};

const LESSON_TRACKS = [
  { id: "foundations", num: 1, label: "Foundations & Entry Fluency" },
  { id: "algebra", num: 2, label: "Algebra & Functions" },
  { id: "trig_vectors", num: 3, label: "Trig, Vectors & Complex" },
  { id: "stats_prob", num: 4, label: "Statistics & Probability" },
  { id: "finance", num: 5, label: "Finance & Time Value" },
  { id: "calculus_graphing", num: 6, label: "Calculus & Graphing" },
  { id: "linear_algebra", num: 7, label: "Linear Algebra & Matrices" },
  { id: "base_n_capstones", num: 8, label: "Base-N & Multi-Skill Capstones" }
];

const state = {
  appMode: "explore",       // "explore" | "lessons"
  catalog: null,
  tasksDoc: null,
  lessonsDoc: { version: "1.0.0", lessons: [] },
  hardware: {},     // id -> hardware json
  procedures: {},   // calc_id -> { task_id -> procedure }
  coverage: {},     // calc_id -> coverage manifest json
  expandedCoverageCalcs: new Set(),
  searchQuery: "",
  supportedOnly: false,
  expandedCategories: new Set(),
  searchCollapsedCategories: new Set(),
  selectedTaskId: null,
  compareCount: 1,          // 1, 2, or 3 calculators side-by-side (default 1-up)
  syncSteps: false,         // when true in 2-up/3-up, step all visible calculators together
  focusedSlot: 0,           // active slot index for keyboard navigation
  calcSortMode: "brand",    // "brand" (grouped <optgroup> A-Z) | "name" (flat A-Z)
  activeSlots: [],          // populated dynamically from loaded hardware
  stepIndex: {},            // slotIndex -> current step index (or -1 for "show all")
  selectedBranch: {},       // `${slotIdx}::${calcId}::${taskId}` -> branch.id
  includeSetup: {},         // `${slotIdx}::${calcId}::${taskId}` -> boolean
  practice: {},             // slotIndex -> { active, mistakes, hintsUsed, hintRevealed, completed, armedShift, transitioning }
  selectedLessonId: null,
  lessonCalcId: null,
  lessonFilterTrack: "all",
  lessonFilterTier: "all",
  lessonFilterTag: "all",
  supportedOnlyLessons: true,
  lastActiveHelpStepKey: null,
  lessonProgressByCalc: {}, // { [calcId]: { [lessonId]: true } }
  lessonStepState: {},      // `${calcId}::${lessonId}::${stepIdx}` -> { value, status, feedback, hintOpen, helpOpen, helpTaskIdx, helpStepIdx, helpBranchId }
  cheatSheetCalcId: null,
  printHubTab: "cheatsheet", // "cheatsheet" | "current"
  progressMatrixMode: "tasks", // "tasks" | "lessons" | "manual"
  matrixSearch: "",
  matrixCategory: "all",
  matrixTrack: "all",
  manualCalcId: null,
  manualSearch: "",
  manualCollapsedChapters: new Set()
};

function loadUserPrefs() {
  try {
    const raw = window.localStorage.getItem(PREFS_STORAGE_KEY);
    if (!raw) return false;
    const prefs = JSON.parse(raw);
    if (!prefs || typeof prefs !== "object") return false;

    if (Array.isArray(prefs.activeSlots)) {
      const validSlots = prefs.activeSlots.filter(cid => Boolean(state.hardware[cid]));
      if (validSlots.length > 0) {
        state.activeSlots = [...validSlots.slice(0, 3)];
        ensureActiveSlots(3);
      }
    }
    if (typeof prefs.lessonCalcId === "string" && state.hardware[prefs.lessonCalcId]) {
      state.lessonCalcId = prefs.lessonCalcId;
    }
    if (prefs.viewCount === 1 || prefs.viewCount === 2 || prefs.viewCount === 3) {
      state.compareCount = prefs.viewCount;
    }
    if (prefs.mode === "explore" || prefs.mode === "lessons" || prefs.mode === "progress") {
      state.appMode = prefs.mode;
    }
    if (typeof prefs.supportedOnlyLessons === "boolean") {
      state.supportedOnlyLessons = prefs.supportedOnlyLessons;
    }
    if (prefs.calcSortMode === "brand" || prefs.calcSortMode === "name") {
      state.calcSortMode = prefs.calcSortMode;
    }
    if (typeof prefs.selectedTaskId === "string" && state.tasksDoc && Array.isArray(state.tasksDoc.tasks)) {
      const foundTask = state.tasksDoc.tasks.find(t => t.id === prefs.selectedTaskId);
      if (foundTask) {
        state.selectedTaskId = foundTask.id;
        state.expandedCategories.add(foundTask.category);
      }
    }
    if (typeof prefs.selectedLessonId === "string" && state.lessonsDoc && Array.isArray(state.lessonsDoc.lessons)) {
      const foundLesson = state.lessonsDoc.lessons.find(l => l.id === prefs.selectedLessonId);
      if (foundLesson) {
        state.selectedLessonId = foundLesson.id;
      }
    }
    state.focusedSlot = Math.min(state.focusedSlot, state.compareCount - 1);
    return true;
  } catch (_) {
    return false;
  }
}

function saveUserPrefs() {
  try {
    const payload = {
      activeSlots: state.activeSlots.slice(0, 3),
      lessonCalcId: state.lessonCalcId,
      viewCount: state.compareCount,
      mode: state.appMode,
      supportedOnlyLessons: Boolean(state.supportedOnlyLessons),
      selectedTaskId: state.selectedTaskId,
      selectedLessonId: state.selectedLessonId,
      calcSortMode: state.calcSortMode
    };
    window.localStorage.setItem(PREFS_STORAGE_KEY, JSON.stringify(payload));
  } catch (_) {
    // ignore quota / sandbox errors
  }
}

async function init() {
  await loadInitialData();
  ensureActiveSlots(3);
  if (!state.lessonCalcId) {
    state.lessonCalcId = state.hardware.hp42s ? "hp42s" : state.activeSlots[0];
  }
  // Priority order on load: URL hash -> saved localStorage prefs -> clean defaults (explore, 1-up)
  const restoredFromPrefs = loadUserPrefs();
  const restoredFromHash = applyUrlHash();
  loadLessonProgress(getActiveLessonCalcId());
  if (!state.selectedTaskId) {
    const firstTask = getFirstTaskInCategoryOrder();
    if (firstTask) state.selectedTaskId = firstTask.id;
  }
  if (state.lessonsDoc?.lessons?.length) {
    const activeCalc = getActiveLessonCalcId();
    const eligible = getAllLessonsOrdered(activeCalc);
    const ordered = getVisibleLessonsOrdered(activeCalc);
    const curLesson = eligible.find(l => l.id === state.selectedLessonId);
    const needsFallback = !curLesson || (state.supportedOnlyLessons && !restoredFromHash && !ordered.some(l => l.id === state.selectedLessonId));
    if (needsFallback) {
      const fallback = ordered.length > 0 ? ordered : eligible;
      if (fallback.length > 0) state.selectedLessonId = fallback[0].id;
    }
  }
  if ((!restoredFromHash && !restoredFromPrefs) || state.expandedCategories.size === 0) {
    initDefaultExpandedCategories();
  }
  bindUI();
  populateLessonFilters();
  updateTopbarControls();
  applyAppModeVisibility();
  syncUrlHash();
  renderSidebar();
  renderStage();
  renderLessonsSidebar();
  renderLessonStage();
  renderProgressHub();
}

function buildShareHash() {
  if (state.appMode === "progress") {
    const parts = ["mode=progress"];
    if (state.progressMatrixMode === "lessons" || state.progressMatrixMode === "manual") {
      parts.push(`tab=${state.progressMatrixMode}`);
    }
    if (state.progressMatrixMode === "manual" && state.manualCalcId && state.hardware[state.manualCalcId]) {
      parts.push(`calc=${encodeURIComponent(state.manualCalcId)}`);
    }
    return parts.join("&");
  }
  if (state.appMode === "lessons") {
    const parts = ["mode=lessons"];
    if (state.selectedLessonId) parts.push(`lesson=${encodeURIComponent(state.selectedLessonId)}`);
    if (state.lessonCalcId && state.hardware[state.lessonCalcId]) {
      parts.push(`calc=${encodeURIComponent(state.lessonCalcId)}`);
    }
    return parts.join("&");
  }
  const parts = [];
  if (state.selectedTaskId) {
    parts.push(`task=${encodeURIComponent(state.selectedTaskId)}`);
  }
  parts.push(`view=${state.compareCount}`);
  ensureActiveSlots(state.compareCount);
  const visibleCalcs = state.activeSlots
    .slice(0, state.compareCount)
    .filter(cid => Boolean(state.hardware[cid]));
  if (visibleCalcs.length > 0) {
    parts.push(`calcs=${visibleCalcs.map(encodeURIComponent).join(",")}`);
  }
  if (state.syncSteps && state.compareCount > 1) {
    parts.push("sync=1");
  }
  return parts.join("&");
}

function syncUrlHash() {
  if (state.appMode === "explore" && !state.selectedTaskId) return;
  const nextHash = `#${buildShareHash()}`;
  if (window.location.hash === nextHash) return;
  try {
    window.history.replaceState(null, "", nextHash);
  } catch (_) {
    // Restricted origin (e.g. sandboxed file://); ignore silently
  }
}

function applyUrlHash() {
  const raw = (window.location.hash || "").replace(/^#/, "").trim();
  if (!raw) return false;
  const params = new URLSearchParams(raw);
  let applied = false;

  const modeParam = params.get("mode");
  if (modeParam === "lessons" || modeParam === "explore" || modeParam === "progress") {
    state.appMode = modeParam;
    applied = true;
  }

  const tabParam = params.get("tab");
  if (tabParam === "tasks" || tabParam === "lessons" || tabParam === "manual") {
    state.progressMatrixMode = tabParam;
    applied = true;
  }

  const lessonParam = params.get("lesson");
  if (lessonParam && state.lessonsDoc && Array.isArray(state.lessonsDoc.lessons)) {
    const foundLesson = state.lessonsDoc.lessons.find(l => l.id === lessonParam);
    if (foundLesson) {
      state.selectedLessonId = foundLesson.id;
      if (!modeParam) state.appMode = "lessons";
      applied = true;
    }
  }

  const calcParam = params.get("calc");
  if (calcParam && state.hardware[calcParam]) {
    if (state.appMode === "progress") {
      state.manualCalcId = calcParam;
    } else {
      state.lessonCalcId = calcParam;
    }
    applied = true;
  }

  const viewParam = params.get("view");
  if (viewParam !== null) {
    const n = Number(viewParam);
    if (n === 1 || n === 2 || n === 3) {
      state.compareCount = n;
      applied = true;
    }
  }

  const calcsParam = params.get("calcs");
  if (calcsParam) {
    const requested = calcsParam
      .split(",")
      .map(s => s.trim())
      .filter(cid => Boolean(state.hardware[cid]));
    if (requested.length > 0) {
      const nextSlots = [...requested.slice(0, 3)];
      for (const cid of state.activeSlots) {
        if (nextSlots.length >= 3) break;
        if (!nextSlots.includes(cid) && state.hardware[cid]) nextSlots.push(cid);
      }
      state.activeSlots = nextSlots;
      ensureActiveSlots(3);
      applied = true;
    }
  }

  const taskParam = params.get("task");
  if (taskParam && state.tasksDoc && Array.isArray(state.tasksDoc.tasks)) {
    const found = state.tasksDoc.tasks.find(t => t.id === taskParam);
    if (found) {
      state.selectedTaskId = found.id;
      state.stepIndex = {};
      resetAllPracticeSlots({ keepActive: false });
      state.expandedCategories.add(found.category);
      if (!modeParam) state.appMode = "explore";
      applied = true;
    }
  }

  const syncParam = params.get("sync");
  if (syncParam !== null) {
    state.syncSteps = (syncParam === "1" || syncParam.toLowerCase() === "true");
    applied = true;
  }

  state.focusedSlot = Math.min(state.focusedSlot, state.compareCount - 1);
  return applied;
}

function ensureActiveSlots(minSlots) {
  const available = Object.keys(state.hardware);
  if (available.length === 0) return;
  state.activeSlots = state.activeSlots.filter(cid => Boolean(state.hardware[cid]));
  for (const cid of available) {
    if (state.activeSlots.length >= minSlots) break;
    if (!state.activeSlots.includes(cid)) state.activeSlots.push(cid);
  }
  while (state.activeSlots.length < minSlots) {
    state.activeSlots.push(available[0]);
  }
}

function getFirstTaskInCategoryOrder() {
  if (!state.tasksDoc || !Array.isArray(state.tasksDoc.tasks)) return null;
  for (const cat of state.tasksDoc.categories || []) {
    const match = state.tasksDoc.tasks.find(t => t.category === cat.id);
    if (match) return match;
  }
  return state.tasksDoc.tasks[0] || null;
}

function initDefaultExpandedCategories() {
  state.expandedCategories.clear();
  if (!state.tasksDoc || !state.tasksDoc.tasks.length) return;
  const activeTask = state.tasksDoc.tasks.find(t => t.id === state.selectedTaskId) || getFirstTaskInCategoryOrder();
  if (activeTask) {
    state.expandedCategories.add(activeTask.category);
  }
}

function registerLessonsPack(doc) {
  if (!doc || !Array.isArray(doc.lessons)) return;
  if (!state.lessonsDoc) state.lessonsDoc = { version: "1.0.0", lessons: [] };
  const byId = new Map((state.lessonsDoc.lessons || []).map(l => [l.id, l]));
  for (const lesson of doc.lessons) {
    if (lesson && lesson.id) {
      const normalizedTargets = Array.isArray(lesson.target_calculators)
        ? lesson.target_calculators.filter(tc => typeof tc === "string" && tc.trim())
        : [];
      byId.set(lesson.id, {
        ...lesson,
        track: lesson.track || doc.track || "foundations",
        tier: lesson.tier || "Core",
        order: Number.isInteger(lesson.order) ? lesson.order : 999,
        tags: Array.isArray(lesson.tags) ? lesson.tags : [],
        target_calculators: normalizedTargets.length > 0 ? normalizedTargets : undefined
      });
    }
  }
  state.lessonsDoc.lessons = [...byId.values()];
}

async function loadInitialData() {
  // Try live HTTP fetch first (works on GitHub Pages, Replit, local http.server).
  // Fall back to window.__CALC_ROSETTA_BUNDLE__ if opened directly via file://.
  try {
    const catRes = await fetch("data/catalog.json");
    if (!catRes.ok) throw new Error("HTTP fetch unavailable");
    const catalog = await catRes.json();
    const tasksDoc = await (await fetch(catalog.tasks_file)).json();
    state.catalog = catalog;
    state.tasksDoc = tasksDoc;

    const lessonPaths = [];
    if (Array.isArray(catalog.lesson_files)) lessonPaths.push(...catalog.lesson_files);
    if (catalog.lessons_file && !lessonPaths.includes(catalog.lessons_file)) {
      lessonPaths.push(catalog.lessons_file);
    }
    for (const lp of lessonPaths) {
      try {
        const lesRes = await fetch(lp);
        if (lesRes.ok) registerLessonsPack(await lesRes.json());
      } catch (_) { /* optional lesson pack */ }
    }

    for (const c of catalog.calculators) {
      const hw = await (await fetch(c.hardware_file)).json();
      registerHardware(hw);
      for (const pf of c.procedure_files) {
        const pack = await (await fetch(pf)).json();
        registerProcedurePack(pack);
      }
      if (c.coverage_file) {
        try {
          const covRes = await fetch(c.coverage_file);
          if (covRes.ok) registerCoverage(await covRes.json());
        } catch (_) { /* optional coverage file */ }
      }
    }
  } catch (err) {
    if (window.__CALC_ROSETTA_BUNDLE__) {
      const b = window.__CALC_ROSETTA_BUNDLE__;
      state.catalog = b.catalog;
      state.tasksDoc = b.tasks;
      if (b.lessons) registerLessonsPack(b.lessons);
      Object.values(b.hardware).forEach(registerHardware);
      Object.values(b.procedures).forEach(packs => packs.forEach(registerProcedurePack));
      if (b.coverage) Object.values(b.coverage).forEach(registerCoverage);
    } else {
      showToast("Error loading data packs. Run via a local web server or check data/bundle.js.");
    }
  }
}

function registerHardware(hw) {
  state.hardware[hw.id] = hw;
  if (!state.procedures[hw.id]) state.procedures[hw.id] = {};
}

function registerProcedurePack(pack) {
  const cid = pack.calculator_id;
  if (!state.procedures[cid]) state.procedures[cid] = {};
  for (const proc of pack.procedures || []) {
    state.procedures[cid][proc.task_id] = {
      ...proc,
      _packTopic: pack.topic,
      _manualRef: pack.manual_reference
    };
  }
}

function registerCoverage(cov) {
  if (cov && cov.calculator_id) {
    state.coverage[cov.calculator_id] = cov;
  }
}

function getActiveCalculatorIds() {
  ensureActiveSlots(state.compareCount);
  const rawSlots = state.activeSlots.slice(0, state.compareCount);
  return [...new Set(rawSlots.filter(cid => Boolean(state.hardware[cid])))];
}

function getTaskSupportCount(taskId, activeCalcIds) {
  let count = 0;
  for (const cid of activeCalcIds) {
    if (state.procedures[cid] && state.procedures[cid][taskId]) count++;
  }
  return count;
}

function isEditableTarget(el) {
  if (!el) return false;
  const tag = (el.tagName || "").toUpperCase();
  return tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || Boolean(el.isContentEditable);
}

function updateTopbarControls() {
  const isExplore = state.appMode === "explore";
  const modeSwitcher = document.getElementById("modeSwitcher");
  if (modeSwitcher) {
    modeSwitcher.querySelectorAll(".mode-btn").forEach(btn => {
      const isCurrent = btn.dataset.mode === state.appMode;
      btn.classList.toggle("active", isCurrent);
      btn.setAttribute("aria-selected", String(isCurrent));
    });
  }
  const segControl = document.getElementById("compareSegControl");
  if (segControl) {
    segControl.classList.toggle("hidden", !isExplore);
    segControl.querySelectorAll(".seg-btn").forEach(btn => {
      const isCurrent = Number(btn.dataset.count) === state.compareCount;
      btn.classList.toggle("active", isCurrent);
      btn.setAttribute("aria-pressed", String(isCurrent));
    });
  }
  const syncBtn = document.getElementById("syncStepsBtn");
  if (syncBtn) {
    const showSync = isExplore && state.compareCount > 1;
    syncBtn.classList.toggle("hidden", !showSync);
    syncBtn.classList.toggle("is-active", showSync && state.syncSteps);
    syncBtn.setAttribute("aria-pressed", String(showSync && state.syncSteps));
  }
}

function setCompareCount(nextCount) {
  const clamped = Math.min(3, Math.max(1, Number(nextCount) || 1));
  if (clamped === state.compareCount) return;
  state.compareCount = clamped;
  state.focusedSlot = Math.min(state.focusedSlot, state.compareCount - 1);
  ensureActiveSlots(state.compareCount);
  saveUserPrefs();
  updateTopbarControls();
  syncUrlHash();
  renderSidebar();
  renderStage();
}

function getSlotStepCount(slotIdx) {
  if (!state.tasksDoc || !state.selectedTaskId) return 0;
  const task = state.tasksDoc.tasks.find(t => t.id === state.selectedTaskId);
  if (!task) return 0;
  const calcId = state.activeSlots[slotIdx];
  const proc = (state.procedures[calcId] || {})[task.id];
  if (!proc) return 0;
  return resolveProcedureView(calcId, slotIdx, task, proc).steps.length;
}

function getTargetStepSlots(syncAll) {
  const useAll = (Boolean(syncAll) || state.syncSteps) && state.compareCount > 1;
  if (useAll) {
    return Array.from({ length: state.compareCount }, (_, idx) => idx);
  }
  const clamped = Math.min(Math.max(0, state.focusedSlot), state.compareCount - 1);
  state.focusedSlot = clamped;
  return [clamped];
}

function getPracticeState(slotIdx) {
  if (!state.practice[slotIdx]) {
    state.practice[slotIdx] = {
      active: false,
      mistakes: 0,
      hintsUsed: 0,
      hintRevealed: false,
      completed: false,
      armedShift: null,
      transitioning: false
    };
  }
  return state.practice[slotIdx];
}

function resetPracticeSlot(slotIdx, { keepActive = false } = {}) {
  const p = getPracticeState(slotIdx);
  p.active = Boolean(keepActive);
  p.mistakes = 0;
  p.hintsUsed = 0;
  p.hintRevealed = false;
  p.completed = false;
  p.armedShift = null;
  p.transitioning = false;
  state.stepIndex[slotIdx] = 0;
}

function resetAllPracticeSlots({ keepActive = false } = {}) {
  for (const idx of [0, 1, 2]) {
    if (state.practice[idx]) {
      resetPracticeSlot(idx, { keepActive });
    }
  }
}

function getSlotProcedureContext(slotIdx) {
  if (!state.tasksDoc || !state.selectedTaskId) return null;
  const task = state.tasksDoc.tasks.find(t => t.id === state.selectedTaskId);
  if (!task) return null;
  const calcId = state.activeSlots[slotIdx];
  const hw = state.hardware[calcId];
  const proc = (state.procedures[calcId] || {})[task.id];
  if (!hw || !proc) return null;
  const view = resolveProcedureView(calcId, slotIdx, task, proc);
  const curIdx = Math.min(Math.max(0, state.stepIndex[slotIdx] ?? 0), Math.max(0, view.steps.length - 1));
  return { task, calcId, hw, proc, view, curIdx, activeStep: view.steps[curIdx] };
}

function advancePracticeStep(slotIdx, totalSteps) {
  const p = getPracticeState(slotIdx);
  const curIdx = state.stepIndex[slotIdx] ?? 0;
  p.hintRevealed = false;
  p.armedShift = null;
  p.transitioning = false;
  if (curIdx + 1 >= totalSteps) {
    p.completed = true;
    state.stepIndex[slotIdx] = Math.max(0, totalSteps - 1);
  } else {
    state.stepIndex[slotIdx] = curIdx + 1;
  }
  renderStage();
}

function flashPracticeWrong(slotIdx, el) {
  const p = getPracticeState(slotIdx);
  p.mistakes += 1;
  const card = document.querySelector(`.calc-card[data-slot-index="${slotIdx}"]`);
  if (card) {
    const mistakeEl = card.querySelector(".practice-mistakes-count");
    if (mistakeEl) {
      mistakeEl.textContent = `Mistakes: ${p.mistakes}`;
      mistakeEl.classList.remove("is-bumped");
      void mistakeEl.offsetWidth;
      mistakeEl.classList.add("is-bumped");
    }
  }
  if (el) {
    const cls = el.classList.contains("soft-slot") ? "soft-flash-wrong" : "key-flash-wrong";
    el.classList.remove(cls);
    void el.offsetWidth;
    el.classList.add(cls);
  }
}

function flashPracticeCorrectAndAdvance(slotIdx, el, totalSteps) {
  const p = getPracticeState(slotIdx);
  p.transitioning = true;
  if (el) {
    const cls = el.classList.contains("soft-slot") ? "soft-flash-correct" : "key-flash-correct";
    el.classList.remove("key-flash-wrong", "soft-flash-wrong");
    el.classList.add(cls);
  }
  setTimeout(() => {
    if (!getPracticeState(slotIdx).active) return;
    advancePracticeStep(slotIdx, totalSteps);
  }, 210);
}

function handlePracticeKeyClick(slotIdx, keyObj, cellEl, totalSteps, activeStep) {
  const p = getPracticeState(slotIdx);
  if (!p.active || p.completed || p.transitioning || !activeStep) return;
  state.focusedSlot = slotIdx;

  if (activeStep.type === "key") {
    if (keyObj.id === activeStep.key_id) {
      flashPracticeCorrectAndAdvance(slotIdx, cellEl, totalSteps);
      return;
    }
    // Gracefully accept pressing the required shift modifier key first on a combined shift+key step
    if (activeStep.shift && keyObj.is_shift === activeStep.shift && p.armedShift !== activeStep.shift) {
      p.armedShift = activeStep.shift;
      cellEl.classList.add("key-flash-armed");
      setTimeout(() => {
        if (getPracticeState(slotIdx).active) renderStage();
      }, 140);
      return;
    }
    flashPracticeWrong(slotIdx, cellEl);
    return;
  }

  if (activeStep.type === "menu_select") {
    if (activeStep.key_id && keyObj.id === activeStep.key_id) {
      flashPracticeCorrectAndAdvance(slotIdx, cellEl, totalSteps);
      return;
    }
    flashPracticeWrong(slotIdx, cellEl);
    return;
  }

  // On input/note steps, nudge user subtly without penalizing mistakes
  showToast("Review the input/note prompt and click Continue → (or press Enter / Space).");
}

function handlePracticeSoftMenuClick(slotIdx, menuIdx, slotEl, totalSteps, activeStep) {
  const p = getPracticeState(slotIdx);
  if (!p.active || p.completed || p.transitioning || !activeStep) return;
  state.focusedSlot = slotIdx;

  if (activeStep.type === "menu_select") {
    if (menuIdx === activeStep.menu_index) {
      flashPracticeCorrectAndAdvance(slotIdx, slotEl, totalSteps);
      return;
    }
    flashPracticeWrong(slotIdx, slotEl);
    return;
  }

  if (activeStep.type === "key") {
    flashPracticeWrong(slotIdx, slotEl);
    return;
  }

  showToast("Review the input/note prompt and click Continue → (or press Enter / Space).");
}

function handlePracticeContinue(slotIdx) {
  const p = getPracticeState(slotIdx);
  if (!p.active || p.completed || p.transitioning) return;
  const ctx = getSlotProcedureContext(slotIdx);
  if (!ctx || !ctx.activeStep) return;
  if (ctx.activeStep.type !== "input" && ctx.activeStep.type !== "note") return;
  state.focusedSlot = slotIdx;
  advancePracticeStep(slotIdx, ctx.view.steps.length);
}

function stepSlots(delta, { syncAll = false } = {}) {
  const targets = getTargetStepSlots(syncAll);
  let changed = false;
  for (const idx of targets) {
    if (getPracticeState(idx).active) continue;
    const len = getSlotStepCount(idx);
    if (len <= 0) continue;
    const cur = state.stepIndex[idx] ?? 0;
    const next = Math.min(len - 1, Math.max(0, cur + delta));
    if (next !== cur) {
      state.stepIndex[idx] = next;
      changed = true;
    }
  }
  if (changed) renderStage();
}

function jumpSlots(toEnd, { syncAll = false } = {}) {
  const targets = getTargetStepSlots(syncAll);
  let changed = false;
  for (const idx of targets) {
    if (getPracticeState(idx).active) continue;
    const len = getSlotStepCount(idx);
    if (len <= 0) continue;
    const cur = state.stepIndex[idx] ?? 0;
    const next = toEnd ? len - 1 : 0;
    if (next !== cur) {
      state.stepIndex[idx] = next;
      changed = true;
    }
  }
  if (changed) renderStage();
}

async function copyShareLink() {
  syncUrlHash();
  const url = window.location.href;
  try {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      await navigator.clipboard.writeText(url);
      showToast("Shareable link copied to clipboard!");
      return;
    }
  } catch (_) {
    // Fall through to execCommand fallback
  }
  try {
    const ta = document.createElement("textarea");
    ta.value = url;
    ta.setAttribute("readonly", "");
    ta.style.position = "fixed";
    ta.style.opacity = "0";
    document.body.appendChild(ta);
    ta.select();
    document.execCommand("copy");
    document.body.removeChild(ta);
    showToast("Shareable link copied to clipboard!");
  } catch (_) {
    showToast(`Shareable URL: ${url}`);
  }
}

function bindUI() {
  const searchInput = document.getElementById("taskSearch");
  const clearSearchBtn = document.getElementById("clearSearchBtn");
  const supportedOnlyToggle = document.getElementById("toggleSupportedOnly");
  const expandAllBtn = document.getElementById("expandAllBtn");
  const collapseAllBtn = document.getElementById("collapseAllBtn");

  if (supportedOnlyToggle) {
    supportedOnlyToggle.checked = state.supportedOnly;
  }

  const updateSearch = (val) => {
    state.searchQuery = val.trim().toLowerCase();
    state.searchCollapsedCategories.clear();
    clearSearchBtn.classList.toggle("hidden", state.searchQuery.length === 0);
    renderSidebar({ resetScroll: true });
  };

  searchInput.addEventListener("input", (e) => updateSearch(e.target.value));
  clearSearchBtn.addEventListener("click", () => {
    searchInput.value = "";
    updateSearch("");
    searchInput.focus();
  });

  if (supportedOnlyToggle) {
    supportedOnlyToggle.addEventListener("change", (e) => {
      state.supportedOnly = e.target.checked;
      renderSidebar();
    });
  }

  expandAllBtn.addEventListener("click", () => {
    const groups = computeCategoryGroups();
    state.searchCollapsedCategories.clear();
    for (const g of groups) {
      state.expandedCategories.add(g.category.id);
    }
    renderSidebar();
  });

  collapseAllBtn.addEventListener("click", () => {
    const groups = computeCategoryGroups();
    const hasSearch = state.searchQuery.length > 0;
    for (const g of groups) {
      state.expandedCategories.delete(g.category.id);
      if (hasSearch) state.searchCollapsedCategories.add(g.category.id);
    }
    renderSidebar();
  });

  const syncStepsBtn = document.getElementById("syncStepsBtn");
  if (syncStepsBtn) {
    syncStepsBtn.addEventListener("click", () => {
      state.syncSteps = !state.syncSteps;
      updateTopbarControls();
      syncUrlHash();
      renderStage();
      showToast(state.syncSteps
        ? "Sync Steps ON — all visible calculators step together."
        : "Sync Steps OFF — stepping focused calculator individually.");
    });
  }

  const toolsMenuWrap = document.getElementById("toolsMenuWrap");
  const toolsMenuBtn = document.getElementById("toolsMenuBtn");
  const toolsMenuDropdown = document.getElementById("toolsMenuDropdown");
  const isToolsMenuOpen = () => Boolean(toolsMenuDropdown && !toolsMenuDropdown.classList.contains("hidden"));
  const closeToolsMenu = () => {
    if (!toolsMenuDropdown || !toolsMenuBtn) return;
    toolsMenuDropdown.classList.add("hidden");
    toolsMenuBtn.setAttribute("aria-expanded", "false");
  };
  const toggleToolsMenu = () => {
    if (!toolsMenuDropdown || !toolsMenuBtn) return;
    const willOpen = toolsMenuDropdown.classList.contains("hidden");
    toolsMenuDropdown.classList.toggle("hidden", !willOpen);
    toolsMenuBtn.setAttribute("aria-expanded", String(willOpen));
  };

  if (toolsMenuBtn && toolsMenuDropdown) {
    toolsMenuBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      toggleToolsMenu();
    });
    document.addEventListener("click", (e) => {
      if (isToolsMenuOpen() && toolsMenuWrap && !toolsMenuWrap.contains(e.target)) {
        closeToolsMenu();
      }
    });
  }

  const copyLinkBtn = document.getElementById("copyLinkBtn");
  if (copyLinkBtn) {
    copyLinkBtn.addEventListener("click", () => {
      closeToolsMenu();
      copyShareLink();
    });
  }

  const segControl = document.getElementById("compareSegControl");
  if (segControl) {
    Array.from(segControl.querySelectorAll(".seg-btn")).forEach(btn => {
      btn.addEventListener("click", () => {
        setCompareCount(Number(btn.dataset.count) || 1);
        syncSettingsModalUI();
      });
    });
  }

  const openShortcutsBtn = document.getElementById("openShortcutsBtn");
  const closeShortcutsBtn = document.getElementById("closeShortcutsBtn");
  const shortcutsModal = document.getElementById("shortcutsModal");
  const openPrintHubBtn = document.getElementById("openPrintHubBtn");
  const closeCheatSheetBtn = document.getElementById("closeCheatSheetBtn");
  const cheatSheetModal = document.getElementById("cheatSheetModal");
  const printHubTabs = document.getElementById("printHubTabs");
  const cheatSheetCalcSelect = document.getElementById("cheatSheetCalcSelect");
  const printCheatSheetBtn = document.getElementById("printCheatSheetBtn");
  const printCurrentViewBtn = document.getElementById("printCurrentViewBtn");
  const openSettingsBtn = document.getElementById("openSettingsBtn");
  const closeSettingsBtn = document.getElementById("closeSettingsBtn");
  const settingsModal = document.getElementById("settingsModal");
  const prefCompareControl = document.getElementById("prefCompareControl");
  const prefSupportedOnly = document.getElementById("prefSupportedOnly");
  const prefCalcSortMode = document.getElementById("prefCalcSortMode");
  const resetPrefsBtn = document.getElementById("resetPrefsBtn");
  const exportProgressBtn = document.getElementById("exportProgressBtn");
  const importProgressInput = document.getElementById("importProgressInput");
  const clearProgressBtn = document.getElementById("clearProgressBtn");

  let clearConfirmArmed = false;
  let clearConfirmTimer = null;
  const resetClearConfirm = () => {
    clearConfirmArmed = false;
    clearTimeout(clearConfirmTimer);
    if (clearProgressBtn) {
      clearProgressBtn.classList.remove("is-armed");
      clearProgressBtn.textContent = "Clear Local Progress";
    }
  };

  const closeShortcutsModal = () => shortcutsModal && shortcutsModal.classList.add("hidden");
  const closeCheatSheetModal = () => {
    if (!cheatSheetModal) return;
    cheatSheetModal.classList.add("hidden");
    document.body.classList.remove("cheatsheet-open");
  };
  const closeSettingsModal = () => {
    if (!settingsModal) return;
    settingsModal.classList.add("hidden");
    resetClearConfirm();
  };
  const closeAllModals = () => {
    closeShortcutsModal();
    closeCheatSheetModal();
    closeSettingsModal();
  };

  const toggleShortcutsModal = () => {
    if (!shortcutsModal) return;
    const isHidden = shortcutsModal.classList.contains("hidden");
    if (isHidden) {
      closeToolsMenu();
      closeAllModals();
      shortcutsModal.classList.remove("hidden");
    } else {
      closeShortcutsModal();
    }
  };

  if (openShortcutsBtn && shortcutsModal) {
    openShortcutsBtn.addEventListener("click", toggleShortcutsModal);
    closeShortcutsBtn.addEventListener("click", closeShortcutsModal);
    shortcutsModal.addEventListener("click", (e) => {
      if (e.target === shortcutsModal) closeShortcutsModal();
    });
  }

  if (openPrintHubBtn && cheatSheetModal) {
    openPrintHubBtn.addEventListener("click", () => {
      closeToolsMenu();
      closeAllModals();
      const defaultCalc = state.appMode === "lessons"
        ? getActiveLessonCalcId()
        : (state.activeSlots[state.focusedSlot] || state.activeSlots[0]);
      renderCheatSheetModal(defaultCalc);
      renderPrintCurrentSummary();
      setPrintHubTab(state.printHubTab || "cheatsheet");
      cheatSheetModal.classList.remove("hidden");
      document.body.classList.toggle("cheatsheet-open", state.printHubTab !== "current");
    });
    if (closeCheatSheetBtn) {
      closeCheatSheetBtn.addEventListener("click", closeCheatSheetModal);
    }
    cheatSheetModal.addEventListener("click", (e) => {
      if (e.target === cheatSheetModal) closeCheatSheetModal();
    });
    if (printHubTabs) {
      printHubTabs.querySelectorAll(".print-hub-tab").forEach(btn => {
        btn.addEventListener("click", () => {
          setPrintHubTab(btn.dataset.printTab || "cheatsheet");
        });
      });
    }
    if (cheatSheetCalcSelect) {
      cheatSheetCalcSelect.addEventListener("change", (e) => {
        renderCheatSheetModal(e.target.value);
      });
    }
    if (printCheatSheetBtn) {
      printCheatSheetBtn.addEventListener("click", () => {
        setPrintHubTab("cheatsheet");
        document.body.classList.add("cheatsheet-open");
        window.print();
      });
    }
    if (printCurrentViewBtn) {
      printCurrentViewBtn.addEventListener("click", () => {
        closeCheatSheetModal();
        setTimeout(() => window.print(), 40);
      });
    }
  }

  if (openSettingsBtn && settingsModal) {
    openSettingsBtn.addEventListener("click", () => {
      closeToolsMenu();
      closeAllModals();
      resetClearConfirm();
      syncSettingsModalUI();
      renderBackupModalSummary();
      settingsModal.classList.remove("hidden");
    });
    if (closeSettingsBtn) {
      closeSettingsBtn.addEventListener("click", closeSettingsModal);
    }
    settingsModal.addEventListener("click", (e) => {
      if (e.target === settingsModal) closeSettingsModal();
    });
    if (prefCompareControl) {
      prefCompareControl.querySelectorAll(".seg-btn").forEach(btn => {
        btn.addEventListener("click", () => {
          setCompareCount(Number(btn.dataset.prefCount) || 1);
          syncSettingsModalUI();
        });
      });
    }
    if (prefSupportedOnly) {
      prefSupportedOnly.addEventListener("change", (e) => {
        state.supportedOnlyLessons = e.target.checked;
        const sidebarToggle = document.getElementById("toggleLessonSupportedOnly");
        if (sidebarToggle) sidebarToggle.checked = state.supportedOnlyLessons;
        saveUserPrefs();
        populateLessonFilters();
        const visible = getVisibleLessonsOrdered();
        if (visible.length > 0 && !visible.some(l => l.id === state.selectedLessonId)) {
          state.selectedLessonId = visible[0].id;
          saveUserPrefs();
          syncUrlHash();
        }
        renderLessonsSidebar();
        renderLessonStage();
        syncSettingsModalUI();
      });
    }
    if (prefCalcSortMode) {
      prefCalcSortMode.addEventListener("change", (e) => {
        state.calcSortMode = e.target.value === "name" ? "name" : "brand";
        saveUserPrefs();
        renderStage();
        renderLessonStage();
        syncSettingsModalUI();
      });
    }
    if (resetPrefsBtn) {
      resetPrefsBtn.addEventListener("click", () => {
        resetUserPreferences();
      });
    }
    if (exportProgressBtn) {
      exportProgressBtn.addEventListener("click", () => {
        exportProgressSnapshot();
      });
    }
    if (importProgressInput) {
      importProgressInput.addEventListener("change", async (e) => {
        const file = e.target.files && e.target.files[0];
        if (!file) return;
        const modeEl = document.querySelector('input[name="importProgressMode"]:checked');
        const mode = modeEl ? modeEl.value : "merge";
        const includePrefsEl = document.getElementById("importIncludePrefs");
        const includePrefs = includePrefsEl ? includePrefsEl.checked : true;
        await importProgressSnapshot(file, { mode, includePrefs });
        e.target.value = "";
      });
    }
    if (clearProgressBtn) {
      clearProgressBtn.addEventListener("click", () => {
        if (!clearConfirmArmed) {
          clearConfirmArmed = true;
          clearProgressBtn.classList.add("is-armed");
          clearProgressBtn.textContent = "Confirm Clear?";
          clearTimeout(clearConfirmTimer);
          clearConfirmTimer = setTimeout(resetClearConfirm, 5000);
          return;
        }
        resetClearConfirm();
        clearLocalLessonProgress();
      });
    }
  }

  document.addEventListener("keydown", (e) => {
    const shortcutsOpen = shortcutsModal && !shortcutsModal.classList.contains("hidden");
    const cheatSheetOpen = cheatSheetModal && !cheatSheetModal.classList.contains("hidden");
    const settingsOpen = settingsModal && !settingsModal.classList.contains("hidden");

    if (e.key === "Escape") {
      if (isToolsMenuOpen()) {
        e.preventDefault();
        closeToolsMenu();
        return;
      }
      if (cheatSheetOpen) {
        e.preventDefault();
        closeCheatSheetModal();
        return;
      }
      if (settingsOpen) {
        e.preventDefault();
        closeSettingsModal();
        return;
      }
      if (shortcutsOpen) {
        e.preventDefault();
        closeShortcutsModal();
        return;
      }
      if (document.activeElement === searchInput) {
        e.preventDefault();
        if (searchInput.value.length > 0) {
          searchInput.value = "";
          updateSearch("");
        }
        searchInput.blur();
      }
      return;
    }

    if (isEditableTarget(e.target) || e.ctrlKey || e.metaKey || e.altKey) {
      return;
    }

    if (e.key === "?") {
      e.preventDefault();
      toggleShortcutsModal();
      return;
    }

    if (shortcutsOpen || cheatSheetOpen || settingsOpen) {
      return;
    }

    if (e.key === "p" || e.key === "P") {
      e.preventDefault();
      closeToolsMenu();
      setAppMode("progress");
      return;
    }

    if (e.key === "l" || e.key === "L") {
      e.preventDefault();
      closeToolsMenu();
      setAppMode(state.appMode === "lessons" ? "explore" : "lessons");
      return;
    }

    if (state.appMode === "progress") {
      return;
    }

    if (state.appMode === "lessons") {
      if (e.key === "ArrowDown" || e.key === "j" || e.key === "J") {
        e.preventDefault();
        navigateLessonByOffset(+1);
        return;
      }
      if (e.key === "ArrowUp" || e.key === "k" || e.key === "K") {
        e.preventDefault();
        navigateLessonByOffset(-1);
        return;
      }
      if (e.key === "ArrowRight") {
        if (stepActiveLessonHelpDrawer(+1)) {
          e.preventDefault();
        }
        return;
      }
      if (e.key === "ArrowLeft") {
        if (stepActiveLessonHelpDrawer(-1)) {
          e.preventDefault();
        }
        return;
      }
      if (e.key === "h" || e.key === "H") {
        e.preventDefault();
        toggleActiveLessonStepHint();
        return;
      }
      return;
    }

    if (e.key === "/") {
      e.preventDefault();
      setTimeout(() => {
        searchInput.focus();
        searchInput.select();
      }, 0);
      return;
    }

    if (e.key === "1" || e.key === "2" || e.key === "3") {
      e.preventDefault();
      setCompareCount(Number(e.key));
      return;
    }

    if (e.key === "ArrowRight") {
      e.preventDefault();
      stepSlots(+1, { syncAll: e.shiftKey });
      return;
    }

    if (e.key === "ArrowLeft") {
      e.preventDefault();
      stepSlots(-1, { syncAll: e.shiftKey });
      return;
    }

    if (e.key === "Home") {
      e.preventDefault();
      jumpSlots(false, { syncAll: e.shiftKey });
      return;
    }

    if (e.key === "End") {
      e.preventDefault();
      jumpSlots(true, { syncAll: e.shiftKey });
      return;
    }

    if ((e.key === "Enter" || e.key === " ") && !e.target.closest("button, a")) {
      const candidateSlots = [state.focusedSlot, 0, 1, 2].filter((v, i, a) => v < state.compareCount && a.indexOf(v) === i);
      for (const sIdx of candidateSlots) {
        const ps = getPracticeState(sIdx);
        if (!ps.active || ps.completed) continue;
        const ctx = getSlotProcedureContext(sIdx);
        if (ctx && ctx.activeStep && (ctx.activeStep.type === "input" || ctx.activeStep.type === "note")) {
          e.preventDefault();
          handlePracticeContinue(sIdx);
          return;
        }
      }
    }
  });

  const modeSwitcher = document.getElementById("modeSwitcher");
  if (modeSwitcher) {
    modeSwitcher.querySelectorAll(".mode-btn").forEach(btn => {
      btn.addEventListener("click", () => {
        setAppMode(btn.dataset.mode);
      });
    });
  }

  const lessonTrackFilter = document.getElementById("lessonTrackFilter");
  if (lessonTrackFilter) {
    lessonTrackFilter.addEventListener("change", (e) => {
      state.lessonFilterTrack = e.target.value;
      renderLessonsSidebar();
    });
  }

  const lessonTierFilter = document.getElementById("lessonTierFilter");
  if (lessonTierFilter) {
    lessonTierFilter.addEventListener("change", (e) => {
      state.lessonFilterTier = e.target.value;
      renderLessonsSidebar();
    });
  }

  const lessonTagFilter = document.getElementById("lessonTagFilter");
  if (lessonTagFilter) {
    lessonTagFilter.addEventListener("change", (e) => {
      state.lessonFilterTag = e.target.value;
      renderLessonsSidebar();
    });
  }

  const lessonSupportedOnlyToggle = document.getElementById("toggleLessonSupportedOnly");
  if (lessonSupportedOnlyToggle) {
    lessonSupportedOnlyToggle.checked = state.supportedOnlyLessons;
    lessonSupportedOnlyToggle.addEventListener("change", (e) => {
      state.supportedOnlyLessons = e.target.checked;
      saveUserPrefs();
      populateLessonFilters();
      const visible = getVisibleLessonsOrdered();
      if (visible.length > 0 && !visible.some(l => l.id === state.selectedLessonId)) {
        state.selectedLessonId = visible[0].id;
        saveUserPrefs();
        syncUrlHash();
      }
      renderLessonsSidebar();
      renderLessonStage();
      syncSettingsModalUI();
    });
  }

  window.addEventListener("hashchange", () => {
    if (applyUrlHash()) {
      updateTopbarControls();
      applyAppModeVisibility();
      populateLessonFilters();
      renderSidebar();
      renderStage();
      renderLessonsSidebar();
      renderLessonStage();
      renderProgressHub();
    }
  });

  const packUploader = document.getElementById("packUploader");
  if (packUploader) {
    packUploader.addEventListener("click", () => closeToolsMenu());
    packUploader.addEventListener("change", async (e) => {
      closeToolsMenu();
      const files = Array.from(e.target.files || []);
      let loaded = 0;
      for (const file of files) {
        try {
          const json = JSON.parse(await file.text());
          if (json.keys && json.grid && json.id) {
            registerHardware(json);
            if (!state.activeSlots.includes(json.id)) state.activeSlots[1] = json.id;
            loaded++;
          } else if (json.procedures && json.calculator_id) {
            registerProcedurePack(json);
            loaded++;
          } else if (json.chapters && json.calculator_id) {
            registerCoverage(json);
            loaded++;
          } else if (json.tasks && json.categories) {
            state.tasksDoc = json;
            initDefaultExpandedCategories();
            loaded++;
          } else if (Array.isArray(json.lessons)) {
            registerLessonsPack(json);
            if (!state.selectedLessonId && state.lessonsDoc.lessons.length > 0) {
              state.selectedLessonId = getAllLessonsOrdered()[0].id;
            }
            populateLessonFilters();
            loaded++;
          }
        } catch (err) {
          showToast(`Failed to parse ${file.name}: ${err.message}`);
        }
      }
      if (loaded > 0) {
        showToast(`Loaded ${loaded} local JSON pack(s) dynamically — no rebuild needed!`);
        syncUrlHash();
        renderSidebar();
        renderStage();
        renderLessonsSidebar();
        renderLessonStage();
        renderProgressHub();
        if (cheatSheetModal && !cheatSheetModal.classList.contains("hidden")) {
          renderCheatSheetModal(state.cheatSheetCalcId);
        }
      }
      e.target.value = "";
    });
  }
}

function taskMatchesTokens(task, category, tokens) {
  if (tokens.length === 0) return true;
  const haystack = [
    task.title || "",
    task.summary || "",
    task.formula || "",
    ...(task.tags || []),
    category.label || "",
    category.id || "",
    category.description || ""
  ].join(" ").toLowerCase();
  return tokens.every(tok => haystack.includes(tok));
}

function computeCategoryGroups() {
  if (!state.tasksDoc) return [];
  const activeCalcIds = getActiveCalculatorIds();
  const tokens = state.searchQuery ? state.searchQuery.split(/\s+/).filter(Boolean) : [];

  const tasksByCategory = new Map();
  for (const cat of state.tasksDoc.categories) {
    tasksByCategory.set(cat.id, []);
  }
  for (const task of state.tasksDoc.tasks) {
    if (!tasksByCategory.has(task.category)) {
      tasksByCategory.set(task.category, []);
    }
    tasksByCategory.get(task.category).push(task);
  }

  const groups = [];
  for (const cat of state.tasksDoc.categories) {
    const allInCat = tasksByCategory.get(cat.id) || [];
    const visibleTasks = allInCat.filter(task => {
      if (state.supportedOnly && getTaskSupportCount(task.id, activeCalcIds) === 0) {
        return false;
      }
      return taskMatchesTokens(task, cat, tokens);
    });

    if (visibleTasks.length === 0) continue;

    groups.push({
      category: cat,
      tasks: visibleTasks,
      totalInCategory: allInCat.length
    });
  }

  return groups;
}

function renderSidebar({ resetScroll = false } = {}) {
  const list = document.getElementById("taskList");
  const statsEl = document.getElementById("sidebarStats");
  const prevScrollTop = resetScroll ? 0 : list.scrollTop;
  list.innerHTML = "";

  if (!state.tasksDoc) {
    statsEl.textContent = "0 tasks";
    return;
  }

  const activeCalcIds = getActiveCalculatorIds();
  const hasSearch = state.searchQuery.length > 0;
  const groups = computeCategoryGroups();
  const visibleTaskCount = groups.reduce((sum, g) => sum + g.tasks.length, 0);
  const totalTaskCount = state.tasksDoc.tasks.length;

  statsEl.textContent = visibleTaskCount === totalTaskCount
    ? `${visibleTaskCount} task${visibleTaskCount === 1 ? "" : "s"} · ${groups.length} cat${groups.length === 1 ? "" : "s"}`
    : `${visibleTaskCount} of ${totalTaskCount} tasks · ${groups.length} cat${groups.length === 1 ? "" : "s"}`;

  if (groups.length === 0) {
    const empty = document.createElement("div");
    empty.className = "empty-state";
    const msg = document.createElement("div");
    if (hasSearch) {
      msg.textContent = `No tasks match "${state.searchQuery}".`;
    } else if (state.supportedOnly) {
      msg.textContent = "No tasks are supported by the currently selected calculator(s).";
    } else {
      msg.textContent = "No categories to display.";
    }
    empty.appendChild(msg);

    if (hasSearch || state.supportedOnly) {
      const resetBtn = document.createElement("button");
      resetBtn.type = "button";
      resetBtn.className = "empty-state-btn";
      resetBtn.textContent = hasSearch ? "Clear search" : "Reset filters";
      resetBtn.onclick = () => {
        if (hasSearch) {
          document.getElementById("taskSearch").value = "";
          state.searchQuery = "";
          state.searchCollapsedCategories.clear();
          document.getElementById("clearSearchBtn").classList.add("hidden");
        } else {
          state.supportedOnly = false;
          const supEl = document.getElementById("toggleSupportedOnly");
          if (supEl) supEl.checked = false;
        }
        renderSidebar({ resetScroll: true });
      };
      empty.appendChild(resetBtn);
    }
    list.appendChild(empty);
    list.scrollTop = 0;
    return;
  }

  for (const group of groups) {
    const { category, tasks, totalInCategory } = group;
    const isEmpty = tasks.length === 0;
    const isExpanded = hasSearch && !isEmpty
      ? !state.searchCollapsedCategories.has(category.id)
      : state.expandedCategories.has(category.id);
    const hasActiveTask = tasks.some(t => t.id === state.selectedTaskId);

    const groupEl = document.createElement("div");
    groupEl.className = "cat-group" +
      (isExpanded ? " is-expanded" : "") +
      (isEmpty ? " is-empty" : "") +
      (hasActiveTask ? " has-active-task" : "");
    groupEl.dataset.categoryId = category.id;

    const headerBtn = document.createElement("button");
    headerBtn.type = "button";
    headerBtn.className = "cat-header";
    headerBtn.setAttribute("aria-expanded", String(isExpanded));
    if (category.description) headerBtn.title = category.description;

    const chevron = document.createElement("span");
    chevron.className = "cat-chevron";
    chevron.setAttribute("aria-hidden", "true");
    chevron.textContent = "▾";

    const labelSpan = document.createElement("span");
    labelSpan.className = "cat-label";
    labelSpan.textContent = category.label;

    const countSpan = document.createElement("span");
    countSpan.className = "cat-count";
    countSpan.textContent = `(${tasks.length})`;

    headerBtn.append(chevron, labelSpan, countSpan);
    headerBtn.onclick = () => {
      if (hasSearch && !isEmpty) {
        if (state.searchCollapsedCategories.has(category.id)) {
          state.searchCollapsedCategories.delete(category.id);
        } else {
          state.searchCollapsedCategories.add(category.id);
        }
      } else {
        if (state.expandedCategories.has(category.id)) {
          state.expandedCategories.delete(category.id);
        } else {
          state.expandedCategories.add(category.id);
        }
      }
      renderSidebar();
    };
    groupEl.appendChild(headerBtn);

    const bodyEl = document.createElement("div");
    bodyEl.className = "cat-body";

    if (isEmpty) {
      const note = document.createElement("div");
      note.className = "cat-empty-note";
      note.textContent = totalInCategory > 0 && state.supportedOnly
        ? "No tasks in this category are supported by the selected calculator(s)."
        : "No tasks in this category yet.";
      bodyEl.appendChild(note);
    } else {
      for (const t of tasks) {
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "task-item" + (t.id === state.selectedTaskId ? " active" : "");

        const topRow = document.createElement("div");
        topRow.className = "task-item-top";

        const titleEl = document.createElement("div");
        titleEl.className = "task-item-title";
        titleEl.textContent = t.title;
        topRow.appendChild(titleEl);

        const supportCount = getTaskSupportCount(t.id, activeCalcIds);
        if (activeCalcIds.length > 0 && supportCount < activeCalcIds.length) {
          const badge = document.createElement("span");
          badge.className = "task-support-badge" + (supportCount === 0 ? " is-none" : "");
          badge.textContent = `${supportCount}/${activeCalcIds.length}`;
          badge.title = `Procedure loaded for ${supportCount} of ${activeCalcIds.length} selected calculator(s)`;
          topRow.appendChild(badge);
        }

        btn.appendChild(topRow);

        if (t.formula) {
          const formulaEl = document.createElement("div");
          formulaEl.className = "task-item-formula";
          formulaEl.textContent = t.formula;
          btn.appendChild(formulaEl);
        }

        btn.onclick = () => {
          state.selectedTaskId = t.id;
          state.stepIndex = {}; // reset steppers to step 0
          resetAllPracticeSlots({ keepActive: false });
          state.expandedCategories.add(category.id);
          saveUserPrefs();
          syncUrlHash();
          renderSidebar();
          renderStage();
        };
        bodyEl.appendChild(btn);
      }
    }

    groupEl.appendChild(bodyEl);
    list.appendChild(groupEl);
  }

  list.scrollTop = prevScrollTop;
}

function compareTextNatural(a, b) {
  return String(a || "").localeCompare(String(b || ""), undefined, {
    numeric: true,
    sensitivity: "base",
    ignorePunctuation: true
  });
}

function populateCalculatorSelect(select, selectedId) {
  const hwList = Object.values(state.hardware);
  if (state.calcSortMode === "brand") {
    const byBrand = new Map();
    for (const h of hwList) {
      const brand = h.brand || "Other";
      if (!byBrand.has(brand)) byBrand.set(brand, []);
      byBrand.get(brand).push(h);
    }
    const brands = [...byBrand.keys()].sort(compareTextNatural);
    for (const brand of brands) {
      const group = document.createElement("optgroup");
      group.label = brand;
      const models = byBrand.get(brand).sort((a, b) => compareTextNatural(a.name, b.name));
      for (const h of models) {
        const opt = document.createElement("option");
        opt.value = h.id;
        opt.textContent = h.name;
        if (h.id === selectedId) opt.selected = true;
        group.appendChild(opt);
      }
      select.appendChild(group);
    }
  } else {
    const sorted = [...hwList].sort((a, b) =>
      compareTextNatural(a.name, b.name) || compareTextNatural(a.brand, b.brand)
    );
    for (const h of sorted) {
      const opt = document.createElement("option");
      opt.value = h.id;
      opt.textContent = `${h.name} (${h.brand})`;
      if (h.id === selectedId) opt.selected = true;
      select.appendChild(opt);
    }
  }
}

function renderStage() {
  const task = state.tasksDoc.tasks.find(t => t.id === state.selectedTaskId);
  const banner = document.getElementById("taskBanner");
  if (!task) {
    banner.innerHTML = "<p>Select a task from the sidebar.</p>";
    return;
  }

  banner.innerHTML = `
    <div>
      <h2>${task.title}</h2>
      <p>${task.summary}</p>
    </div>
    ${task.formula ? `<div class="formula-pill">${task.formula}</div>` : ""}
  `;

  const grid = document.getElementById("calcGrid");
  grid.innerHTML = "";
  ensureActiveSlots(state.compareCount);
  grid.dataset.slots = String(state.compareCount);
  const slots = state.activeSlots.slice(0, state.compareCount);
  slots.forEach((calcId, slotIdx) => {
    grid.appendChild(renderCalculatorCard(calcId, slotIdx, task));
  });
}

function getSetupButtonLabel(implementedPrereqs, setupEnabled, setupStepCount) {
  const titles = implementedPrereqs.map(p => p.title);
  const shortDesc = (implementedPrereqs.length === 2 &&
    /clear/i.test(titles[0]) && /(enter|add|pair|data)/i.test(titles[1]))
    ? "Clear & Enter Data"
    : titles.map(t => t.replace(/\s*\(.*?\)\s*/g, "").trim()).join(" + ");
  const compactDesc = shortDesc.length > 26 ? `${implementedPrereqs.length} Setup Steps` : shortDesc;
  return setupEnabled
    ? `✓ Setup Included (${setupStepCount})`
    : `+ Include Setup (${compactDesc})`;
}

function resolveProcedureView(calcId, slotIdx, task, proc) {
  const stateKey = `${slotIdx}::${calcId}::${task.id}`;
  const prereqIds = Array.isArray(proc.prerequisite_task_ids) ? proc.prerequisite_task_ids : [];
  const implementedPrereqs = [];
  for (const ptid of prereqIds) {
    if (ptid === proc.task_id) continue;
    const pProc = (state.procedures[calcId] || {})[ptid];
    if (!pProc) continue;
    const tObj = (state.tasksDoc?.tasks || []).find(t => t.id === ptid);
    const pShared = Array.isArray(pProc.steps) ? pProc.steps : [];
    const pPrimaryBranch = (Array.isArray(pProc.branches) && pProc.branches.length > 0)
      ? (pProc.branches[0].steps || [])
      : [];
    const pSteps = [...pShared, ...pPrimaryBranch];
    if (pSteps.length === 0) continue;
    implementedPrereqs.push({
      taskId: ptid,
      title: tObj ? tObj.title : ptid,
      steps: pSteps,
      hiddenRegisters: pProc.hidden_registers_used || []
    });
  }

  const setupEnabled = Boolean(state.includeSetup[stateKey]) && implementedPrereqs.length > 0;
  const setupSteps = [];
  const setupRegs = [];
  if (setupEnabled) {
    for (const pr of implementedPrereqs) {
      for (const s of pr.steps) {
        setupSteps.push({ ...s, _isSetup: true, _setupTitle: pr.title });
      }
      setupRegs.push(...pr.hiddenRegisters);
    }
  }

  const branches = Array.isArray(proc.branches) && proc.branches.length > 0 ? proc.branches : null;
  let activeBranch = null;
  if (branches) {
    const savedBranchId = state.selectedBranch[stateKey];
    activeBranch = branches.find(b => b.id === savedBranchId) || branches[0];
  }

  const sharedSteps = (Array.isArray(proc.steps) ? proc.steps : []).map(s => ({ ...s, _isShared: true }));
  const branchSteps = activeBranch
    ? (activeBranch.steps || []).map(s => ({ ...s, _isBranch: true, _branchLabel: activeBranch.label }))
    : [];

  const steps = [...setupSteps, ...sharedSteps, ...branchSteps];
  const resultState = activeBranch && activeBranch.result_state
    ? { ...(proc.result_state || {}), ...activeBranch.result_state }
    : proc.result_state;
  const baseRegs = (activeBranch && activeBranch.hidden_registers_used !== undefined)
    ? activeBranch.hidden_registers_used
    : (proc.hidden_registers_used || []);
  const hiddenRegistersUsed = [...new Set([...(setupEnabled ? setupRegs : []), ...baseRegs])];
  const notes = (activeBranch && activeBranch.notes) ? activeBranch.notes : proc.notes;

  return {
    stateKey,
    implementedPrereqs,
    setupEnabled,
    setupCount: setupSteps.length,
    sharedCount: sharedSteps.length,
    branches,
    activeBranch,
    steps,
    resultState,
    hiddenRegistersUsed,
    notes
  };
}

function renderCalculatorCard(calcId, slotIdx, task) {
  const hw = state.hardware[calcId];
  const proc = (state.procedures[calcId] || {})[task.id];
  if (state.stepIndex[slotIdx] === undefined) state.stepIndex[slotIdx] = 0;

  const practice = getPracticeState(slotIdx);
  const isPractice = Boolean(proc && practice.active);
  const isCompleted = isPractice && Boolean(practice.completed);

  const isFocusedCard = state.compareCount > 1 && !state.syncSteps && state.focusedSlot === slotIdx;
  const card = document.createElement("div");
  card.className = "calc-card" +
    (isFocusedCard ? " is-keyboard-focus" : "") +
    (isPractice ? " is-practice-mode" : "") +
    (isCompleted ? " is-practice-complete" : "");
  card.dataset.slotIndex = String(slotIdx);
  card.addEventListener("pointerdown", () => {
    if (state.focusedSlot !== slotIdx) {
      state.focusedSlot = slotIdx;
      document.querySelectorAll(".calc-card").forEach(el => {
        const isCurrent = state.compareCount > 1 && !state.syncSteps && Number(el.dataset.slotIndex) === slotIdx;
        el.classList.toggle("is-keyboard-focus", isCurrent);
      });
    }
  });

  // Header with sorted calculator switcher + Brand/A-Z toggle + print title + paradigm badge
  const header = document.createElement("div");
  header.className = "calc-card-header";
  const selectGroup = document.createElement("div");
  selectGroup.className = "calc-select-group";

  const select = document.createElement("select");
  select.className = "calc-select";
  select.setAttribute("aria-label", `Select calculator ${slotIdx + 1}`);
  populateCalculatorSelect(select, calcId);
  select.onchange = (e) => {
    state.focusedSlot = slotIdx;
    state.activeSlots[slotIdx] = e.target.value;
    resetPracticeSlot(slotIdx, { keepActive: false });
    saveUserPrefs();
    syncUrlHash();
    renderSidebar();
    renderStage();
  };

  const sortBtn = document.createElement("button");
  sortBtn.type = "button";
  sortBtn.className = "calc-sort-btn";
  sortBtn.textContent = state.calcSortMode === "brand" ? "Brand" : "A–Z";
  sortBtn.title = state.calcSortMode === "brand"
    ? "Grouped by Brand (click to sort flat A–Z)"
    : "Sorted A–Z by Name (click to group by Brand)";
  sortBtn.onclick = () => {
    state.calcSortMode = state.calcSortMode === "brand" ? "name" : "brand";
    saveUserPrefs();
    renderStage();
  };

  selectGroup.append(select, sortBtn);

  const printTitle = document.createElement("div");
  printTitle.className = "print-calc-title";
  printTitle.innerHTML = `${hw.name}<span>${hw.brand || ""}</span>`;

  const badge = document.createElement("span");
  badge.className = "paradigm-badge";
  badge.textContent = hw.paradigm;
  header.append(selectGroup, printTitle, badge);
  card.appendChild(header);

  if (!proc) {
    const missing = document.createElement("div");
    missing.className = "step-explain";
    missing.innerHTML = `No procedure pack loaded yet for <strong>${task.id}</strong> on ${hw.name}. Drop in a JSON procedure pack to add it!`;
    card.appendChild(missing);
    card.appendChild(renderKeypad(hw, null, null, null));
    return card;
  }

  const view = resolveProcedureView(calcId, slotIdx, task, proc);
  const steps = view.steps;
  if (state.stepIndex[slotIdx] >= steps.length) {
    state.stepIndex[slotIdx] = Math.max(0, steps.length - 1);
  }
  const curStepIdx = state.stepIndex[slotIdx];
  const activeStep = steps[curStepIdx] || steps[0];

  // Stepper Controls + Practice Mode Toggle + Optional Expandable Setup Toggle
  const stepper = document.createElement("div");
  stepper.className = "stepper-bar";
  const controls = document.createElement("div");
  controls.className = "step-controls";

  const isSyncedMulti = state.syncSteps && state.compareCount > 1;
  let canStepPrev = curStepIdx > 0;
  let canStepNext = curStepIdx < steps.length - 1;
  if (isSyncedMulti) {
    canStepPrev = false;
    canStepNext = false;
    for (let idx = 0; idx < state.compareCount; idx++) {
      if (getPracticeState(idx).active) continue;
      const len = getSlotStepCount(idx);
      if (len <= 0) continue;
      const cur = state.stepIndex[idx] ?? 0;
      if (cur > 0) canStepPrev = true;
      if (cur < len - 1) canStepNext = true;
    }
  }

  const prevBtn = document.createElement("button");
  prevBtn.type = "button";
  prevBtn.className = "step-btn";
  prevBtn.textContent = "← Prev";
  prevBtn.disabled = isPractice || !canStepPrev;
  if (isPractice) prevBtn.title = "Exit Practice Mode to step freely";
  prevBtn.onclick = () => {
    state.focusedSlot = slotIdx;
    stepSlots(-1, { syncAll: isSyncedMulti });
  };

  const nextBtn = document.createElement("button");
  nextBtn.type = "button";
  nextBtn.className = "step-btn";
  nextBtn.textContent = "Next →";
  nextBtn.disabled = isPractice || !canStepNext;
  if (isPractice) nextBtn.title = "Exit Practice Mode to step freely";
  nextBtn.onclick = () => {
    state.focusedSlot = slotIdx;
    stepSlots(+1, { syncAll: isSyncedMulti });
  };

  const practiceBtn = document.createElement("button");
  practiceBtn.type = "button";
  practiceBtn.className = "practice-toggle-btn" + (isPractice ? " is-active" : "");
  practiceBtn.setAttribute("aria-pressed", String(isPractice));
  practiceBtn.textContent = isPractice ? "🎯 Practicing" : "🎯 Practice";
  practiceBtn.title = isPractice
    ? "Exit interactive Keystroke Trainer"
    : "Start spoiler-free Keystroke Trainer on this calculator";
  practiceBtn.onclick = () => {
    state.focusedSlot = slotIdx;
    resetPracticeSlot(slotIdx, { keepActive: !isPractice });
    renderStage();
  };

  controls.append(prevBtn, nextBtn, practiceBtn);

  if (view.implementedPrereqs.length > 0) {
    const setupBtn = document.createElement("button");
    setupBtn.type = "button";
    setupBtn.className = "setup-toggle-btn" + (view.setupEnabled ? " is-active" : "");
    setupBtn.setAttribute("aria-pressed", String(view.setupEnabled));
    const totalSetupSteps = view.implementedPrereqs.reduce((acc, p) => acc + p.steps.length, 0);
    setupBtn.textContent = getSetupButtonLabel(view.implementedPrereqs, view.setupEnabled, totalSetupSteps);
    setupBtn.title = "Prepend prerequisite setup steps: " + view.implementedPrereqs.map(p => p.title).join(" → ");
    setupBtn.onclick = () => {
      state.focusedSlot = slotIdx;
      const nextOn = !view.setupEnabled;
      state.includeSetup[view.stateKey] = nextOn;
      if (isPractice) {
        resetPracticeSlot(slotIdx, { keepActive: true });
      } else {
        state.stepIndex[slotIdx] = nextOn ? 0 : Math.max(0, curStepIdx - view.setupCount);
      }
      renderStage();
    };
    controls.appendChild(setupBtn);
  }

  stepper.appendChild(controls);

  const counter = document.createElement("div");
  counter.className = "step-counter";
  counter.textContent = isCompleted
    ? `✓ ${steps.length} of ${steps.length}`
    : `Step ${curStepIdx + 1} of ${steps.length}`;
  stepper.appendChild(counter);
  card.appendChild(stepper);

  // Visual Fork / Branch Switcher
  if (view.branches && view.activeBranch) {
    const forkBar = document.createElement("div");
    forkBar.className = "branch-fork-bar";

    const forkHead = document.createElement("div");
    forkHead.className = "branch-fork-row";

    const forkLabel = document.createElement("span");
    forkLabel.className = "branch-fork-label";
    forkLabel.textContent = "⑂ Choose Method:";
    forkHead.appendChild(forkLabel);

    const tabGroup = document.createElement("div");
    tabGroup.className = "branch-tabs";
    for (const br of view.branches) {
      const isSelected = br.id === view.activeBranch.id;
      const tab = document.createElement("button");
      tab.type = "button";
      tab.className = "branch-tab" + (isSelected ? " active" : "");
      tab.setAttribute("aria-pressed", String(isSelected));
      tab.textContent = br.label;
      if (br.summary) tab.title = br.summary;
      tab.onclick = () => {
        state.focusedSlot = slotIdx;
        if (isSelected) return;
        state.selectedBranch[view.stateKey] = br.id;
        if (isPractice) {
          resetPracticeSlot(slotIdx, { keepActive: true });
        } else {
          state.stepIndex[slotIdx] = view.setupCount + view.sharedCount;
        }
        renderStage();
      };
      tabGroup.appendChild(tab);
    }
    forkHead.appendChild(tabGroup);
    forkBar.appendChild(forkHead);

    if (view.activeBranch.summary) {
      const summaryEl = document.createElement("div");
      summaryEl.className = "branch-summary";
      summaryEl.textContent = view.activeBranch.summary;
      forkBar.appendChild(summaryEl);
    }
    card.appendChild(forkBar);
  }

  // Step pills (masked in Practice Mode so learners can't read upcoming answers)
  const strip = document.createElement("div");
  strip.className = "step-strip";
  steps.forEach((s, i) => {
    if (view.setupEnabled && view.setupCount > 0 && i === view.setupCount) {
      const sep = document.createElement("span");
      sep.className = "step-divider divider-setup";
      sep.textContent = "→ Task";
      sep.title = "End of Setup steps; Main task starts here";
      strip.appendChild(sep);
    }
    if (view.branches && view.sharedCount > 0 && i === view.setupCount + view.sharedCount) {
      const sep = document.createElement("span");
      sep.className = "step-divider divider-fork";
      sep.textContent = `⑂ ${view.activeBranch.label}`;
      sep.title = "Branch-specific steps for selected method";
      strip.appendChild(sep);
    }
    const pill = document.createElement("button");
    pill.type = "button";

    if (isPractice) {
      if (isCompleted || i < curStepIdx) {
        pill.className = "step-pill is-practice-done" + (s._isSetup ? " type-setup" : "");
        pill.disabled = true;
        pill.textContent = `✓ ${formatStepBadge(s, hw)}`;
      } else if (i === curStepIdx) {
        pill.className = "step-pill active is-practice-current" +
          (s._isSetup ? " type-setup" : "") +
          (s.type === "input" ? " type-input" : "");
        pill.disabled = true;
        if (s.type === "input") {
          pill.textContent = "[Input]";
        } else if (s.type === "note") {
          pill.textContent = "[Note]";
        } else {
          pill.textContent = `Step ${i + 1}`;
        }
      } else {
        pill.className = "step-pill is-practice-masked";
        pill.disabled = true;
        pill.textContent = "•";
        pill.setAttribute("aria-label", `Step ${i + 1} hidden`);
      }
      strip.appendChild(pill);
      return;
    }

    pill.className = "step-pill" +
      (i === curStepIdx ? " active" : "") +
      (s._isSetup ? " type-setup" : "") +
      (s._isBranch ? " type-branch" : "") +
      (s.type === "input" ? " type-input" : "") +
      (s.type === "menu_select" ? " type-menu" : "");
    if (s._isSetup) {
      const tag = document.createElement("span");
      tag.className = "pill-setup-tag";
      tag.textContent = "Setup";
      pill.append(tag, document.createTextNode(" " + formatStepBadge(s, hw)));
      pill.title = `Setup (${s._setupTitle})`;
    } else {
      pill.textContent = formatStepBadge(s, hw);
    }
    pill.onclick = () => {
      state.focusedSlot = slotIdx;
      state.stepIndex[slotIdx] = i;
      renderStage();
    };
    strip.appendChild(pill);
  });
  card.appendChild(strip);

  // Print-only full numbered step list (hidden on screen via CSS)
  const printStepsList = document.createElement("ol");
  printStepsList.className = "print-steps-list";
  steps.forEach(s => {
    const li = document.createElement("li");
    const prefix = s._isSetup ? "[Setup] " : "";
    const badgeStrong = document.createElement("strong");
    badgeStrong.textContent = `${prefix}${formatStepBadge(s, hw)}`;
    li.appendChild(badgeStrong);
    if (s.explain) {
      li.appendChild(document.createTextNode(` — ${s.explain}`));
    }
    if (s.lcd_preview) {
      const compactLcd = String(s.lcd_preview).replace(/\s*\n\s*/g, " | ").trim();
      if (compactLcd) {
        const lcdSpan = document.createElement("span");
        lcdSpan.className = "print-step-lcd";
        lcdSpan.textContent = compactLcd;
        li.appendChild(lcdSpan);
      }
    }
    printStepsList.appendChild(li);
  });
  card.appendChild(printStepsList);

  // Prompt Bar / Completion Banner (Practice Mode) OR Normal Explanation Box
  if (isCompleted) {
    const banner = document.createElement("div");
    banner.className = "practice-complete-banner";

    const msg = document.createElement("div");
    msg.className = "practice-complete-msg";
    const mWord = practice.mistakes === 1 ? "mistake" : "mistakes";
    const hWord = practice.hintsUsed === 1 ? "hint" : "hints";
    msg.innerHTML = `<strong>✓ Procedure Complete!</strong> &bull; ${practice.mistakes} ${mWord} &bull; ${practice.hintsUsed} ${hWord}`;

    const actions = document.createElement("div");
    actions.className = "practice-complete-actions";

    const retryBtn = document.createElement("button");
    retryBtn.type = "button";
    retryBtn.className = "practice-retry-btn";
    retryBtn.textContent = "↺ Retry Drill";
    retryBtn.onclick = () => {
      state.focusedSlot = slotIdx;
      resetPracticeSlot(slotIdx, { keepActive: true });
      renderStage();
    };

    const exitBtn = document.createElement("button");
    exitBtn.type = "button";
    exitBtn.className = "practice-exit-btn";
    exitBtn.textContent = "Exit Practice";
    exitBtn.onclick = () => {
      state.focusedSlot = slotIdx;
      resetPracticeSlot(slotIdx, { keepActive: false });
      renderStage();
    };

    actions.append(retryBtn, exitBtn);
    banner.append(msg, actions);
    card.appendChild(banner);
  } else if (isPractice) {
    const pBar = document.createElement("div");
    pBar.className = "practice-bar" + (activeStep._isSetup ? " is-setup" : "");

    const topRow = document.createElement("div");
    topRow.className = "practice-bar-top";

    const statusEl = document.createElement("div");
    statusEl.className = "practice-status";
    const prefixHtml = activeStep._isSetup
      ? `<span class="explain-badge badge-setup">Setup · ${activeStep._setupTitle}</span> `
      : (activeStep._isBranch && view.activeBranch
        ? `<span class="explain-badge badge-branch">⑂ ${view.activeBranch.label}</span> `
        : "");
    let promptText = "Press the next key on the keypad...";
    if (activeStep.type === "key") {
      if (practice.armedShift) {
        const layerLabel = hw.shift_layers?.[practice.armedShift]?.label || practice.armedShift;
        promptText = `<strong>${layerLabel}</strong> armed — now press the function key on the keypad...`;
      } else {
        promptText = "Press the next key on the keypad...";
      }
    } else if (activeStep.type === "menu_select") {
      promptText = hw.display?.is_touchscreen
        ? "Tap the next soft-menu button on the touchscreen..."
        : "Click the next soft-menu option (or press its soft key)...";
    } else if (activeStep.type === "input") {
      promptText = `<strong>Input:</strong> ${activeStep.label}`;
    } else if (activeStep.type === "note") {
      promptText = `<strong>${activeStep.label || "Note"}</strong>`;
    }
    statusEl.innerHTML = `${prefixHtml}${promptText}`;

    const rightControls = document.createElement("div");
    rightControls.className = "practice-controls";

    const mistakesBadge = document.createElement("span");
    mistakesBadge.className = "practice-mistakes-count" + (practice.mistakes > 0 ? " has-mistakes" : "");
    mistakesBadge.textContent = `Mistakes: ${practice.mistakes}`;

    const hintBtn = document.createElement("button");
    hintBtn.type = "button";
    hintBtn.className = "practice-hint-btn" + (practice.hintRevealed ? " is-revealed" : "");
    hintBtn.textContent = practice.hintRevealed ? "💡 Hint Shown" : "💡 Hint";
    hintBtn.title = "Reveal this step's explanation and highlight the target key";
    hintBtn.onclick = () => {
      state.focusedSlot = slotIdx;
      if (!practice.hintRevealed) {
        practice.hintRevealed = true;
        practice.hintsUsed += 1;
        renderStage();
      }
    };

    const resetBtn = document.createElement("button");
    resetBtn.type = "button";
    resetBtn.className = "practice-reset-btn";
    resetBtn.textContent = "↺ Reset";
    resetBtn.title = "Restart this drill from Step 1";
    resetBtn.onclick = () => {
      state.focusedSlot = slotIdx;
      resetPracticeSlot(slotIdx, { keepActive: true });
      renderStage();
    };

    rightControls.append(mistakesBadge, hintBtn, resetBtn);
    topRow.append(statusEl, rightControls);
    pBar.appendChild(topRow);

    if (activeStep.type === "input" || activeStep.type === "note") {
      const actionRow = document.createElement("div");
      actionRow.className = "practice-action-row";

      const actionNote = document.createElement("span");
      actionNote.className = "practice-action-hint";
      actionNote.textContent = activeStep.type === "input"
        ? "Enter this value on your calculator, then continue."
        : (activeStep.explain || "Acknowledge this note to continue.");

      const contBtn = document.createElement("button");
      contBtn.type = "button";
      contBtn.className = "practice-continue-btn";
      contBtn.textContent = "Continue →";
      contBtn.onclick = () => handlePracticeContinue(slotIdx);

      actionRow.append(actionNote, contBtn);
      pBar.appendChild(actionRow);
    }

    if (practice.hintRevealed) {
      const hintBox = document.createElement("div");
      hintBox.className = "practice-hint-box";
      hintBox.innerHTML = `<strong>💡 Hint (${formatStepBadge(activeStep, hw)}):</strong> ${activeStep.explain || ""}`;
      pBar.appendChild(hintBox);
    }

    card.appendChild(pBar);
  } else {
    const exp = document.createElement("div");
    exp.className = "step-explain" + (activeStep._isSetup ? " is-setup" : "");
    const prefixHtml = activeStep._isSetup
      ? `<span class="explain-badge badge-setup">Setup · ${activeStep._setupTitle}</span> `
      : (activeStep._isBranch && view.activeBranch
        ? `<span class="explain-badge badge-branch">⑂ ${view.activeBranch.label}</span> `
        : "");
    exp.innerHTML = `${prefixHtml}<strong>${formatStepBadge(activeStep, hw)}:</strong> ${activeStep.explain || ""}`;
    card.appendChild(exp);
  }

  // Physical Keypad + LCD (spoiler-free & clickable when Practice Mode is ON)
  const practiceCtx = isPractice
    ? { slotIdx, practice, curStepIdx, steps, activeStep }
    : null;
  card.appendChild(renderKeypad(hw, { ...proc, steps }, activeStep, practiceCtx));

  // Result state & Notes (hidden while actively practicing to avoid spoilers; revealed on completion)
  if ((!isPractice || isCompleted) && (view.resultState || view.notes)) {
    const meta = document.createElement("div");
    meta.className = "meta-box";
    let html = "";
    if (view.resultState) {
      const pairs = Object.entries(view.resultState).map(([k, v]) => `<strong>${k}:</strong> ${v}`).join(" &nbsp;|&nbsp; ");
      html += `<h4>Result State</h4><div style="margin-bottom:6px">${pairs}</div>`;
    }
    if (view.notes) {
      html += `<div style="color:#94a3b8">${view.notes}</div>`;
    }
    meta.innerHTML = html;
    card.appendChild(meta);
  }

  // Hidden Register Map (revealed in Learn Mode or upon Practice completion)
  if ((!isPractice || isCompleted) && hw.register_map && hw.register_map.length > 0) {
    const usedRegs = new Set(view.hiddenRegistersUsed || []);
    const regBox = document.createElement("div");
    regBox.className = "meta-box";
    regBox.innerHTML = `<h4>Hidden Register Map (${hw.name})</h4>`;
    const regGrid = document.createElement("div");
    regGrid.className = "reg-grid";
    hw.register_map.forEach(r => {
      const pill = document.createElement("span");
      pill.className = "reg-pill" + (usedRegs.has(r.register) ? " reg-used" : "");
      pill.textContent = `${r.register}: ${r.meaning}`;
      pill.title = r.recall_hint || "";
      regGrid.appendChild(pill);
    });
    regBox.appendChild(regGrid);
    card.appendChild(regBox);
  }

  // Print-only manual reference footer
  if (proc._manualRef) {
    const refEl = document.createElement("div");
    refEl.className = "print-manual-ref";
    refEl.textContent = `Reference: ${proc._manualRef}`;
    card.appendChild(refEl);
  }

  return card;
}

function formatStepBadge(step, hw) {
  if (step.type === "input") return `[${step.label}]`;
  if (step.type === "menu_select") {
    return (hw.display?.is_touchscreen && !step.key_id)
      ? `TAP: ${step.menu_label}`
      : `MENU: ${step.menu_label}`;
  }
  if (step.type === "note") return step.label || "Note";
  const key = hw.keys.find(k => k.id === step.key_id);
  const base = key ? key.label : step.key_id;
  if (step.shift && step.function) return `${hw.shift_layers[step.shift]?.label || step.shift} ${step.function}`;
  return base;
}

function escapeRegex(s) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function computeActiveAnnunciators(hw, activeStep, previewText) {
  const anns = hw.display?.annunciators || [];
  const active = new Set();
  if (anns.length === 0) return active;

  const shiftLayers = hw.shift_layers || {};
  const matchShiftToAnn = (layerId) => {
    if (!layerId) return;
    const layer = shiftLayers[layerId];
    const candidates = new Set([layerId.toLowerCase()]);
    if (layer && layer.label) {
      candidates.add(layer.label.toLowerCase());
      if (layer.label === "■") candidates.add("shift");
      if (layer.label.toLowerCase() === "shift") candidates.add("s");
    }
    for (const ann of anns) {
      if (candidates.has(ann.toLowerCase())) active.add(ann);
    }
  };

  if (activeStep) {
    if (activeStep.shift) matchShiftToAnn(activeStep.shift);
    if (activeStep.key_id) {
      const keyObj = (hw.keys || []).find(k => k.id === activeStep.key_id);
      if (keyObj && keyObj.is_shift) matchShiftToAnn(keyObj.is_shift);
    }
  }

  const text = String(previewText || "");
  for (const ann of anns) {
    if (active.has(ann)) continue;
    // Skip pure shift symbols from accidental text matching; shift matching is handled above.
    const isShiftLabel = Object.entries(shiftLayers).some(([id, l]) =>
      id.toLowerCase() === ann.toLowerCase() ||
      (l.label && l.label.toLowerCase() === ann.toLowerCase()) ||
      (l.label === "■" && ann.toLowerCase() === "shift") ||
      (l.label?.toLowerCase() === "shift" && ann === "S")
    );
    if (isShiftLabel) continue;

    // Default paradigm / MathPrint / Natural-VPAM indicators
    if (ann === hw.paradigm) { active.add(ann); continue; }
    if ((ann === "MATH" || ann === "Math") && hw.paradigm !== "RPN") { active.add(ann); continue; }

    // Match annunciator token in the live LCD preview
    if (/^[A-Za-z0-9.]+$/.test(ann)) {
      if (ann.length === 1) {
        // Single-letter flags (C, G, D, R, M): require standalone uppercase token on display
        if (new RegExp(`(^|\\s)${escapeRegex(ann)}(\\s|$)`).test(text)) active.add(ann);
      } else {
        if (new RegExp(`\\b${escapeRegex(ann)}\\b`, "i").test(text)) active.add(ann);
      }
    }
  }

  // Default angle indicator (DEG/Deg or D) when RAD/Rad/GRAD/R not active
  const hasAngle = active.has("RAD") || active.has("Rad") || active.has("GRAD") || active.has("Grad") || active.has("R");
  if (!hasAngle) {
    if (anns.includes("DEG")) active.add("DEG");
    if (anns.includes("Deg")) active.add("Deg");
    if (anns.includes("D") && hw.display?.font_style === "dot-matrix") active.add("D");
  }
  // Default Home vs CAS indicator when both exist in annunciators
  if (anns.includes("Home") && anns.includes("CAS") && !active.has("CAS")) {
    active.add("Home");
  }

  return active;
}

function renderLcdDisplay(hw, activeStep, practiceCtx = null) {
  const disp = hw.display || {};
  const fontStyle = disp.font_style || disp.type || "7-segment";
  const lineCount = Math.max(1, Number(disp.lines) || 1);
  const defaultAlign = fontStyle === "7-segment" ? "right" : (fontStyle === "graphing" ? "stack" : "left");
  const textAlign = disp.text_align || defaultAlign;
  const isTouchscreen = Boolean(disp.is_touchscreen);
  const palette = (disp.palette && typeof disp.palette === "object") ? disp.palette : null;

  const isPractice = Boolean(practiceCtx && practiceCtx.practice?.active);
  const isCompleted = isPractice && Boolean(practiceCtx.practice.completed);
  const prevStep = (isPractice && !isCompleted && practiceCtx.curStepIdx > 0)
    ? practiceCtx.steps[practiceCtx.curStepIdx - 1]
    : null;

  let previewText;
  let annStep = activeStep;
  if (isPractice) {
    if (isCompleted) {
      const lastStep = practiceCtx.steps[practiceCtx.steps.length - 1];
      previewText = (lastStep && lastStep.lcd_preview) ? lastStep.lcd_preview : (disp.default_text || "0.0000");
      annStep = lastStep;
    } else if (prevStep && prevStep.lcd_preview) {
      previewText = prevStep.lcd_preview;
      annStep = practiceCtx.practice.armedShift ? { shift: practiceCtx.practice.armedShift } : prevStep;
    } else {
      previewText = disp.default_text || "0.0000";
      annStep = practiceCtx.practice.armedShift ? { shift: practiceCtx.practice.armedShift } : null;
    }
  } else {
    previewText = (activeStep && activeStep.lcd_preview) ? activeStep.lcd_preview : (disp.default_text || "0.0000");
  }

  const lcd = document.createElement("div");
  lcd.className = "lcd";
  lcd.dataset.type = disp.type || "7-segment";
  lcd.dataset.fontStyle = fontStyle;
  lcd.dataset.lines = String(lineCount);
  lcd.dataset.textAlign = textAlign;
  if (isTouchscreen) lcd.dataset.touchscreen = "true";
  lcd.style.setProperty("--lcd-lines", String(lineCount));

  const bgColor = (palette && palette.bg) || disp.bg_color;
  const textColor = (palette && palette.text) || disp.text_color;
  if (bgColor) lcd.style.backgroundColor = bgColor;
  if (textColor) lcd.style.color = textColor;
  if (palette) {
    if (palette.soft_bg) lcd.style.setProperty("--soft-bg", palette.soft_bg);
    if (palette.soft_text) lcd.style.setProperty("--soft-text", palette.soft_text);
    if (palette.soft_active_bg) lcd.style.setProperty("--soft-active-bg", palette.soft_active_bg);
    if (palette.header_bg) lcd.style.setProperty("--lcd-header-bg", palette.header_bg);
    if (palette.header_text) lcd.style.setProperty("--lcd-header-text", palette.header_text);
  }

  const anns = Array.isArray(disp.annunciators) ? disp.annunciators : [];
  let annBar = null;
  if (anns.length > 0 || isTouchscreen) {
    const lit = computeActiveAnnunciators(hw, annStep, previewText);
    annBar = document.createElement("div");
    annBar.className = "lcd-annunciators " + (fontStyle === "7-segment" ? "pos-bottom" : "pos-top");
    for (const ann of anns) {
      const span = document.createElement("span");
      span.className = "lcd-ann" + (lit.has(ann) ? " is-on" : "");
      span.textContent = ann;
      annBar.appendChild(span);
    }
    if (isTouchscreen) {
      const touchBadge = document.createElement("span");
      touchBadge.className = "lcd-touch-badge";
      touchBadge.textContent = "TOUCH";
      touchBadge.title = "Color touchscreen display — tap soft menu tabs directly on screen";
      annBar.appendChild(touchBadge);
    }
  }

  if (annBar && fontStyle !== "7-segment") {
    lcd.appendChild(annBar);
  }

  const lcdText = document.createElement("div");
  lcdText.className = "lcd-text";
  if (lineCount > 1) {
    const rawLines = String(previewText).split("\n");
    const totalRows = Math.max(lineCount, rawLines.length);
    for (let idx = 0; idx < totalRows; idx++) {
      const ln = idx < rawLines.length ? rawLines[idx] : "";
      const lineEl = document.createElement("div");
      lineEl.className = "lcd-line";
      lineEl.textContent = ln.length > 0 ? ln : "\u00A0";
      lcdText.appendChild(lineEl);
    }
  } else {
    lcdText.textContent = previewText;
  }
  lcd.appendChild(lcdText);

  if (annBar && fontStyle === "7-segment") {
    lcd.appendChild(annBar);
  }

  if (disp.has_soft_menus) {
    const menuBar = document.createElement("div");
    menuBar.className = "lcd-softmenu";
    let row = ["", "", "", "", "", ""];
    if (isPractice) {
      if (isCompleted) {
        const lastStep = practiceCtx.steps[practiceCtx.steps.length - 1];
        row = (lastStep && lastStep.menu_row) ? lastStep.menu_row : row;
      } else if (activeStep && activeStep.type === "menu_select" && activeStep.menu_row) {
        row = activeStep.menu_row;
      } else if (prevStep && prevStep.menu_row) {
        row = prevStep.menu_row;
      } else if (activeStep && activeStep.menu_row) {
        row = activeStep.menu_row;
      }
    } else {
      row = (activeStep && activeStep.menu_row) ? activeStep.menu_row : row;
    }

    const showTargetHighlight = !isPractice || (!isCompleted && Boolean(practiceCtx.practice.hintRevealed));
    const isInteractive = isPractice && !isCompleted;

    for (let i = 0; i < (disp.soft_menu_slots || 6); i++) {
      const slot = document.createElement("div");
      const isTarget = showTargetHighlight && activeStep && activeStep.type === "menu_select" && activeStep.menu_index === i;
      slot.className = "soft-slot" +
        (isTarget ? " active-menu" : "") +
        (isInteractive ? " is-practice-clickable" : "");
      slot.dataset.menuIndex = String(i);
      slot.textContent = row[i] || "·";
      if (isInteractive) {
        slot.setAttribute("role", "button");
        slot.setAttribute("tabindex", "0");
        slot.onclick = () => {
          handlePracticeSoftMenuClick(practiceCtx.slotIdx, i, slot, practiceCtx.steps.length, activeStep);
        };
        slot.onkeydown = (e) => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            handlePracticeSoftMenuClick(practiceCtx.slotIdx, i, slot, practiceCtx.steps.length, activeStep);
          }
        };
      }
      menuBar.appendChild(slot);
    }
    lcd.appendChild(menuBar);
  }

  return lcd;
}

function renderKeypad(hw, proc, activeStep, practiceCtx = null) {
  const dims = hw.dimensions || {};
  const orientation = dims.orientation ||
    (dims.width_mm && dims.height_mm && dims.width_mm > dims.height_mm ? "landscape" : "portrait");
  const defaultMaxWidth = orientation === "landscape" ? 640 : 390;
  const maxWidthPx = dims.max_width_px || defaultMaxWidth;

  const isPractice = Boolean(practiceCtx && practiceCtx.practice?.active);
  const isCompleted = isPractice && Boolean(practiceCtx.practice.completed);
  const isInteractive = isPractice && !isCompleted;
  const showHintTarget = isInteractive && Boolean(practiceCtx.practice.hintRevealed);

  const chassis = document.createElement("div");
  chassis.className = "chassis" + (isInteractive ? " is-practice-active" : "");
  chassis.dataset.orientation = orientation;
  chassis.style.background = hw.theme.body_bg;
  chassis.style.maxWidth = `${maxWidthPx}px`;

  // Authentic Machine-Representative LCD Display
  chassis.appendChild(renderLcdDisplay(hw, activeStep, practiceCtx));

  // Keys Grid — scale row height proportionally to the capped chassis width
  const keypad = document.createElement("div");
  keypad.className = "keypad";
  keypad.style.gridTemplateColumns = `repeat(${hw.grid.columns}, minmax(0, 1fr))`;

  const baseRowHeight = hw.grid.row_height_px || 52;
  const refInnerWidth = Math.max(200, maxWidthPx - 32);
  const rowHeightCqw = (baseRowHeight / refInnerWidth) * 100;
  const minRowHeight = Math.max(34, Math.round(baseRowHeight * 0.72));
  keypad.style.gridAutoRows = `clamp(${minRowHeight}px, ${rowHeightCqw.toFixed(2)}cqw, ${baseRowHeight}px)`;

  const allUsedKeys = new Set((proc?.steps || []).map(s => s.key_id).filter(Boolean));

  for (const k of hw.keys) {
    const cell = document.createElement("div");
    cell.className = "key-cell" + (isInteractive ? " is-practice-clickable" : "");
    cell.dataset.keyId = k.id;
    if (k.style) cell.classList.add(`key-style-${k.style}`);
    cell.style.background = hw.theme.key_bg;
    cell.style.color = hw.theme.key_text;
    cell.style.gridRow = `${k.row} / span ${k.row_span || 1}`;
    cell.style.gridColumn = `${k.col} / span ${k.col_span || 1}`;

    if (!isPractice) {
      if (allUsedKeys.has(k.id)) cell.classList.add("key-highlight-used");
      if (activeStep && activeStep.key_id === k.id) cell.classList.add("key-highlight-active");
    } else if (showHintTarget && activeStep && activeStep.key_id === k.id) {
      cell.classList.add("key-highlight-active");
    } else if (isInteractive && practiceCtx.practice.armedShift && k.is_shift === practiceCtx.practice.armedShift) {
      cell.classList.add("key-flash-armed");
    }

    const aboveItems = [];
    let belowText = "", belowColor = "#38bdf8";
    let faceText = "", faceColor = "#f87171";
    for (const [layerId, fnName] of Object.entries(k.shifts || {})) {
      const layer = hw.shift_layers[layerId];
      if (!layer) continue;
      if (layer.position === "above") aboveItems.push({ text: fnName, color: layer.color });
      if (layer.position === "below") { belowText = fnName; belowColor = layer.color; }
      if (layer.position === "face") { faceText = fnName; faceColor = layer.color; }
    }

    let aboveHtml = `<div class="key-above"></div>`;
    if (aboveItems.length === 1) {
      aboveHtml = `<div class="key-above" style="color:${aboveItems[0].color}">${aboveItems[0].text}</div>`;
    } else if (aboveItems.length >= 2) {
      aboveHtml = `<div class="key-above has-dual">${aboveItems.map(it => `<span style="color:${it.color}">${it.text}</span>`).join("")}</div>`;
    }

    const bottomHtml = (belowText || faceText)
      ? `<div class="key-bottom${faceText ? " has-face" : ""}">
          ${belowText ? `<span class="key-below" style="color:${belowColor}">${belowText}</span>` : ""}
          ${faceText ? `<span class="key-face" style="color:${faceColor}">${faceText}</span>` : ""}
        </div>`
      : "";

    cell.innerHTML = `
      ${aboveHtml}
      <div class="key-main">${k.label}</div>
      ${bottomHtml}
    `;

    if (isInteractive) {
      cell.setAttribute("role", "button");
      cell.setAttribute("tabindex", "0");
      cell.onclick = () => {
        handlePracticeKeyClick(practiceCtx.slotIdx, k, cell, practiceCtx.steps.length, activeStep);
      };
      cell.onkeydown = (e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          handlePracticeKeyClick(practiceCtx.slotIdx, k, cell, practiceCtx.steps.length, activeStep);
        }
      };
    }

    keypad.appendChild(cell);
  }

  chassis.appendChild(keypad);
  return chassis;
}

// ==========================================================================
// Progress Hub: Achievements, Per-Calculator Mastery & Unified Feature Matrix
// ==========================================================================

function getSupportedLessonsForCalc(calcId) {
  if (!calcId) return [];
  return getAllLessonsOrdered(calcId).filter(
    l => getLessonCompatibility(l, calcId).status !== "none"
  );
}

function computeCalculatorMastery(calcId) {
  const hw = state.hardware[calcId];
  const supportedLessons = getSupportedLessonsForCalc(calcId);
  const doneCount = supportedLessons.filter(l => isLessonCompleted(l.id, calcId)).length;
  const totalCount = supportedLessons.length;
  const nextLesson = supportedLessons.find(l => !isLessonCompleted(l.id, calcId)) || supportedLessons[0] || null;
  const procCount = Object.keys(state.procedures[calcId] || {}).length;
  return {
    calcId,
    hw,
    supportedLessons,
    doneCount,
    totalCount,
    nextLesson,
    pct: totalCount > 0 ? Math.round((doneCount / totalCount) * 100) : 0,
    procCount
  };
}

function computeAchievements(calcs, masteryByCalc) {
  const allLessons = state.lessonsDoc?.lessons || [];
  const lessonById = new Map(allLessons.map(l => [l.id, l]));

  let totalCompleted = 0;
  let signatureCompleted = 0;
  const completedParadigms = new Set();
  let completedTracksCount = 0;
  let firstCompletedTrackText = "";
  let masteredCalcsCount = 0;
  let firstMasteredCalcName = "";
  let bestTrackRatio = 0;
  let bestTrackLabel = "";
  let bestCalcDone = 0;
  let bestCalcTotal = 0;
  let bestCalcName = "";

  for (const hw of calcs) {
    const cid = hw.id;
    const mastery = masteryByCalc.get(cid);
    const supported = mastery ? mastery.supportedLessons : [];
    const doneIds = new Set(
      supported.filter(l => isLessonCompleted(l.id, cid)).map(l => l.id)
    );

    if (doneIds.size > 0) {
      totalCompleted += doneIds.size;
      if (hw.paradigm) completedParadigms.add(hw.paradigm);
      for (const lid of doneIds) {
        if (isSignatureLesson(lessonById.get(lid))) signatureCompleted++;
      }
    }

    if (supported.length > 0 && doneIds.size >= supported.length) {
      masteredCalcsCount++;
      if (!firstMasteredCalcName) firstMasteredCalcName = hw.name;
    } else if (supported.length > 0 && doneIds.size > bestCalcDone) {
      bestCalcDone = doneIds.size;
      bestCalcTotal = supported.length;
      bestCalcName = hw.name;
    }

    // Track-level mastery check per calculator
    const byTrack = new Map();
    for (const l of supported) {
      if (!byTrack.has(l.track)) byTrack.set(l.track, []);
      byTrack.get(l.track).push(l);
    }
    for (const [trackId, tLessons] of byTrack.entries()) {
      if (tLessons.length === 0) continue;
      const tDone = tLessons.filter(l => doneIds.has(l.id)).length;
      if (tDone >= tLessons.length) {
        completedTracksCount++;
        if (!firstCompletedTrackText) {
          firstCompletedTrackText = `${getTrackMeta(trackId).label} on ${hw.name}`;
        }
      } else if (tDone > 0 && (tDone / tLessons.length) > bestTrackRatio) {
        bestTrackRatio = tDone / tLessons.length;
        bestTrackLabel = `${tDone}/${tLessons.length} in ${getTrackMeta(trackId).label} (${hw.name})`;
      }
    }
  }

  return [
    {
      id: "first_steps",
      icon: "🎯",
      title: "First Steps",
      desc: "Complete your first lesson on any calculator.",
      unlocked: totalCompleted >= 1,
      progress: totalCompleted >= 1
        ? `${totalCompleted} ${totalCompleted === 1 ? "lesson" : "lessons"} completed`
        : "0 / 1 lesson completed"
    },
    {
      id: "signature_specialist",
      icon: "★",
      title: "Signature Specialist",
      desc: "Complete any hardware-specific ★ Signature lesson.",
      unlocked: signatureCompleted >= 1,
      progress: signatureCompleted >= 1
        ? `${signatureCompleted} ★ Signature ${signatureCompleted === 1 ? "lesson" : "lessons"} completed`
        : "0 / 1 ★ Signature lesson"
    },
    {
      id: "track_champion",
      icon: "🏅",
      title: "Track Champion",
      desc: "Finish every supported lesson in any track on a calculator.",
      unlocked: completedTracksCount >= 1,
      progress: completedTracksCount >= 1
        ? (completedTracksCount === 1 ? firstCompletedTrackText : `${completedTracksCount} tracks mastered`)
        : (bestTrackLabel || "0 tracks completed")
    },
    {
      id: "multi_paradigm",
      icon: "🌐",
      title: "Multi-Paradigm Polyglot",
      desc: "Complete lessons across 2 or more different input styles.",
      unlocked: completedParadigms.size >= 2,
      progress: completedParadigms.size > 0
        ? `${completedParadigms.size} / 2 input styles (${[...completedParadigms].slice(0, 3).join(", ")})`
        : "0 / 2 input styles"
    },
    {
      id: "calculator_master",
      icon: "👑",
      title: "Calculator Master",
      desc: "Complete every supported lesson on any single calculator.",
      unlocked: masteredCalcsCount >= 1,
      progress: masteredCalcsCount >= 1
        ? (masteredCalcsCount === 1 ? `Mastered ${firstMasteredCalcName}` : `${masteredCalcsCount} calculators mastered`)
        : (bestCalcName ? `Closest: ${bestCalcName} (${bestCalcDone}/${bestCalcTotal})` : "No calculator mastered yet")
    }
  ];
}

function openTaskFromHub(task, calcId, { forceSlot0 = false } = {}) {
  if (calcId && state.hardware[calcId]) {
    if (forceSlot0) {
      const existingIdx = state.activeSlots.indexOf(calcId);
      if (existingIdx > 0) {
        const prev0 = state.activeSlots[0];
        state.activeSlots[0] = calcId;
        state.activeSlots[existingIdx] = prev0;
      } else {
        state.activeSlots[0] = calcId;
      }
      state.focusedSlot = 0;
    } else if (!state.activeSlots.slice(0, state.compareCount).includes(calcId)) {
      state.activeSlots[0] = calcId;
      state.focusedSlot = 0;
    }
  }
  state.selectedTaskId = task.id;
  state.stepIndex = {};
  state.expandedCategories.add(task.category);
  state.appMode = "explore";
  saveUserPrefs();
  updateTopbarControls();
  applyAppModeVisibility();
  syncUrlHash();
  renderSidebar();
  renderStage();
}

function openLessonFromHub(calcId, lessonId) {
  if (calcId && state.hardware[calcId]) {
    state.lessonCalcId = calcId;
  }
  if (lessonId) {
    state.selectedLessonId = lessonId;
    // Clear filters if they would hide the chosen lesson
    const lesson = (state.lessonsDoc?.lessons || []).find(l => l.id === lessonId);
    if (lesson) {
      if (state.lessonFilterTrack !== "all" && state.lessonFilterTrack !== lesson.track) {
        state.lessonFilterTrack = "all";
      }
      if (state.lessonFilterTier !== "all" && state.lessonFilterTier !== lesson.tier) {
        state.lessonFilterTier = "all";
      }
      if (state.lessonFilterTag !== "all" && !(lesson.tags || []).includes(state.lessonFilterTag)) {
        state.lessonFilterTag = "all";
      }
    }
  }
  state.appMode = "lessons";
  saveUserPrefs();
  updateTopbarControls();
  applyAppModeVisibility();
  syncUrlHash();
  populateLessonFilters();
  renderLessonsSidebar();
  renderLessonStage();
}

function getManualCompanionCalcId(calcs) {
  if (state.manualCalcId && state.hardware[state.manualCalcId]) {
    return state.manualCalcId;
  }
  const activeLessonCalc = getActiveLessonCalcId();
  if (activeLessonCalc && state.hardware[activeLessonCalc]) {
    state.manualCalcId = activeLessonCalc;
    return activeLessonCalc;
  }
  const fallback = state.activeSlots[0] || (calcs[0] && calcs[0].id) || null;
  state.manualCalcId = fallback;
  return fallback;
}

function renderProgressHub() {
  const container = document.getElementById("progressStagePane");
  if (!container) return;

  const calcs = Object.values(state.hardware).sort((a, b) =>
    compareTextNatural(a.brand, b.brand) || compareTextNatural(a.name, b.name)
  );
  const categories = state.tasksDoc?.categories || [];
  const allTasks = state.tasksDoc?.tasks || [];
  const taskById = new Map(allTasks.map(t => [t.id, t]));
  const allLessons = state.lessonsDoc?.lessons || [];

  const masteryByCalc = new Map();
  let totalCompletedAcrossCalcs = 0;
  let totalProcs = 0;
  for (const hw of calcs) {
    const m = computeCalculatorMastery(hw.id);
    masteryByCalc.set(hw.id, m);
    totalCompletedAcrossCalcs += m.doneCount;
    totalProcs += m.procCount;
  }

  const achievements = computeAchievements(calcs, masteryByCalc);
  const unlockedCount = achievements.filter(a => a.unlocked).length;

  container.innerHTML = "";

  // 0. Hero Header
  const hero = document.createElement("div");
  hero.className = "progress-hero";
  const heroLeft = document.createElement("div");
  const heroTitle = document.createElement("h2");
  heroTitle.textContent = "🏆 Progress & Calculator Matrix";
  const heroSub = document.createElement("p");
  heroSub.className = "progress-hero-sub";
  heroSub.textContent = "Track per-calculator lesson mastery, browse manual chapters, and jump straight to any task or lesson.";
  heroLeft.append(heroTitle, heroSub);

  const heroStats = document.createElement("div");
  heroStats.className = "progress-hero-stats";
  const pillData = [
    { val: `${unlockedCount} / ${achievements.length}`, label: "achievements" },
    { val: String(totalCompletedAcrossCalcs), label: totalCompletedAcrossCalcs === 1 ? "lesson completed" : "lessons completed" },
    { val: String(calcs.length), label: "calculators" },
    { val: String(totalProcs), label: "procedures" }
  ];
  for (const p of pillData) {
    const pill = document.createElement("span");
    pill.className = "progress-stat-pill";
    const strong = document.createElement("strong");
    strong.textContent = p.val;
    pill.append(strong, document.createTextNode(` ${p.label}`));
    heroStats.appendChild(pill);
  }
  hero.append(heroLeft, heroStats);
  container.appendChild(hero);

  // 1. Top Section: Achievements
  const achSection = document.createElement("section");
  achSection.className = "progress-section";
  const achHead = document.createElement("div");
  achHead.className = "progress-section-head";
  const achH3 = document.createElement("h3");
  achH3.textContent = "Achievements";
  const achSub = document.createElement("span");
  achSub.className = "progress-section-sub";
  achSub.textContent = `${unlockedCount} of ${achievements.length} unlocked`;
  achHead.append(achH3, achSub);
  achSection.appendChild(achHead);

  const achRow = document.createElement("div");
  achRow.className = "achievements-row";
  for (const a of achievements) {
    const card = document.createElement("div");
    card.className = `achievement-card ${a.unlocked ? "is-unlocked" : "is-locked"}`;
    card.dataset.achievementId = a.id;

    const icon = document.createElement("div");
    icon.className = "achievement-icon";
    icon.setAttribute("aria-hidden", "true");
    icon.textContent = a.icon;

    const body = document.createElement("div");
    body.className = "achievement-body";
    const titleRow = document.createElement("div");
    titleRow.className = "achievement-title-row";
    const titleEl = document.createElement("span");
    titleEl.className = "achievement-title";
    titleEl.textContent = a.title;
    const statusEl = document.createElement("span");
    statusEl.className = "achievement-status";
    statusEl.textContent = a.unlocked ? "Unlocked" : "Locked";
    titleRow.append(titleEl, statusEl);

    const descEl = document.createElement("div");
    descEl.className = "achievement-desc";
    descEl.textContent = a.desc;

    const progEl = document.createElement("div");
    progEl.className = "achievement-progress";
    progEl.textContent = a.progress;

    body.append(titleRow, descEl, progEl);
    card.append(icon, body);
    achRow.appendChild(card);
  }
  achSection.appendChild(achRow);
  container.appendChild(achSection);

  // Forward-declared explorer section so Mastery Card "📖 Manual" buttons can jump & scroll cleanly
  const matrixSection = document.createElement("section");
  matrixSection.id = "progressExplorerSection";
  matrixSection.className = "progress-section";

  let activateExplorerMode = null;

  // 2. Per-Calculator Mastery Board
  const masterySection = document.createElement("section");
  masterySection.className = "progress-section";
  const masteryHead = document.createElement("div");
  masteryHead.className = "progress-section-head";
  const masteryH3 = document.createElement("h3");
  masteryH3.textContent = "Calculator Mastery";
  const masterySub = document.createElement("span");
  masterySub.className = "progress-section-sub";
  masterySub.textContent = "Pick any calculator to start its lesson track or browse its chapter-by-chapter Manual Companion";
  masteryHead.append(masteryH3, masterySub);
  masterySection.appendChild(masteryHead);

  const masteryGrid = document.createElement("div");
  masteryGrid.className = "mastery-board-grid";

  for (const hw of calcs) {
    const m = masteryByCalc.get(hw.id);
    const archKey = hw.archetype || "scientific";
    const archLabel = ARCHETYPE_LABELS[archKey] || "Scientific";

    const card = document.createElement("div");
    card.className = `mastery-board-card${m.doneCount > 0 ? " has-progress" : ""}`;
    card.dataset.calcId = hw.id;

    const top = document.createElement("div");
    top.className = "mastery-board-top";
    const nameEl = document.createElement("span");
    nameEl.className = "mastery-board-name";
    nameEl.textContent = hw.name;
    const archEl = document.createElement("span");
    archEl.className = `archetype-badge archetype-${archKey}`;
    archEl.textContent = archLabel;
    top.append(nameEl, archEl);

    const meta = document.createElement("div");
    meta.className = "mastery-board-meta";
    const brandSpan = document.createElement("span");
    brandSpan.textContent = hw.brand;
    const paradigmSpan = document.createElement("span");
    paradigmSpan.className = "matrix-paradigm-pill";
    paradigmSpan.textContent = hw.paradigm;
    meta.append(brandSpan, paradigmSpan);

    const barWrap = document.createElement("div");
    barWrap.className = "mastery-board-bar-wrap";
    const barLabel = document.createElement("div");
    barLabel.className = "mastery-board-bar-label";
    const lblLeft = document.createElement("span");
    lblLeft.textContent = "Lesson Mastery";
    const lblRight = document.createElement("span");
    lblRight.textContent = `${m.doneCount} / ${m.totalCount} lessons`;
    barLabel.append(lblLeft, lblRight);

    const trackBar = document.createElement("div");
    trackBar.className = "lesson-mastery-bar";
    const trackFill = document.createElement("div");
    trackFill.className = "lesson-mastery-bar-fill";
    trackFill.style.width = `${m.pct}%`;
    trackBar.appendChild(trackFill);
    barWrap.append(barLabel, trackBar);

    const foot = document.createElement("div");
    foot.className = "mastery-board-foot";
    const procsSpan = document.createElement("span");
    procsSpan.className = "mastery-board-procs";
    procsSpan.textContent = `${m.procCount} procedures`;

    const actionsWrap = document.createElement("div");
    actionsWrap.className = "mastery-board-actions";

    const manualBtn = document.createElement("button");
    manualBtn.type = "button";
    manualBtn.className = "mastery-manual-btn";
    manualBtn.textContent = "📖 Manual";
    manualBtn.title = `Open chapter-by-chapter Manual Companion for ${hw.name}`;
    manualBtn.onclick = () => {
      state.manualCalcId = hw.id;
      if (activateExplorerMode) activateExplorerMode("manual", { scroll: true });
    };

    const actionBtn = document.createElement("button");
    actionBtn.type = "button";
    actionBtn.className = "mastery-continue-btn";
    if (m.doneCount > 0 && m.doneCount < m.totalCount) {
      actionBtn.textContent = "Continue →";
    } else if (m.doneCount > 0 && m.doneCount >= m.totalCount) {
      actionBtn.textContent = "Review →";
    } else {
      actionBtn.textContent = "Start →";
    }
    actionBtn.title = m.nextLesson
      ? `Open "${m.nextLesson.title}" on ${hw.name}`
      : `Open Guided Lessons for ${hw.name}`;
    actionBtn.onclick = () => openLessonFromHub(hw.id, m.nextLesson ? m.nextLesson.id : null);

    actionsWrap.append(manualBtn, actionBtn);
    foot.append(procsSpan, actionsWrap);
    card.append(top, meta, barWrap, foot);
    masteryGrid.appendChild(card);
  }
  masterySection.appendChild(masteryGrid);
  container.appendChild(masterySection);

  // 3. Bottom Section: Unified Calculator Matrix & Manual Companion
  const matrixHead = document.createElement("div");
  matrixHead.className = "progress-section-head";

  const matrixHeadLeft = document.createElement("div");
  const matrixH3 = document.createElement("h3");
  matrixH3.textContent = "Calculator Explorer & Manual Companion";
  const matrixSub = document.createElement("div");
  matrixSub.className = "progress-section-sub";
  matrixHeadLeft.append(matrixH3, matrixSub);

  const modeToggle = document.createElement("div");
  modeToggle.className = "matrix-mode-toggle";
  modeToggle.setAttribute("role", "tablist");
  modeToggle.setAttribute("aria-label", "Explorer view mode");

  const tasksToggleBtn = document.createElement("button");
  tasksToggleBtn.type = "button";
  tasksToggleBtn.className = "matrix-mode-btn";
  tasksToggleBtn.dataset.matrixMode = "tasks";
  tasksToggleBtn.textContent = `Tasks (${allTasks.length})`;

  const lessonsToggleBtn = document.createElement("button");
  lessonsToggleBtn.type = "button";
  lessonsToggleBtn.className = "matrix-mode-btn";
  lessonsToggleBtn.dataset.matrixMode = "lessons";
  lessonsToggleBtn.textContent = `Lessons (${allLessons.length})`;

  const manualToggleBtn = document.createElement("button");
  manualToggleBtn.type = "button";
  manualToggleBtn.className = "matrix-mode-btn";
  manualToggleBtn.dataset.matrixMode = "manual";
  manualToggleBtn.textContent = "📖 Manual Companion";

  modeToggle.append(tasksToggleBtn, lessonsToggleBtn, manualToggleBtn);
  matrixHead.append(matrixHeadLeft, modeToggle);
  matrixSection.appendChild(matrixHead);

  // Filter Bar + Legend / Expand Controls
  const filterBar = document.createElement("div");
  filterBar.className = "matrix-filter-bar";

  const searchBox = document.createElement("input");
  searchBox.type = "text";
  searchBox.className = "matrix-search-input";
  searchBox.setAttribute("aria-label", "Filter explorer items");

  const groupSelect = document.createElement("select");
  groupSelect.className = "matrix-cat-select";
  groupSelect.setAttribute("aria-label", "Filter explorer by group or calculator");

  const manualExpandWrap = document.createElement("div");
  manualExpandWrap.className = "manual-expand-controls hidden";
  const expandChaptersBtn = document.createElement("button");
  expandChaptersBtn.type = "button";
  expandChaptersBtn.className = "link-btn";
  expandChaptersBtn.textContent = "Expand all";
  const expandSep = document.createElement("span");
  expandSep.className = "meta-sep";
  expandSep.textContent = "·";
  const collapseChaptersBtn = document.createElement("button");
  collapseChaptersBtn.type = "button";
  collapseChaptersBtn.className = "link-btn";
  collapseChaptersBtn.textContent = "Collapse all";
  manualExpandWrap.append(expandChaptersBtn, expandSep, collapseChaptersBtn);

  const legend = document.createElement("div");
  legend.className = "matrix-legend";

  filterBar.append(searchBox, groupSelect, manualExpandWrap);
  matrixSection.append(filterBar, legend);

  const tableWrap = document.createElement("div");
  tableWrap.className = "matrix-table-wrap";
  const manualWrap = document.createElement("div");
  manualWrap.id = "manualCompanionWrap";
  manualWrap.className = "manual-companion-wrap hidden";

  matrixSection.append(tableWrap, manualWrap);
  container.appendChild(matrixSection);

  const rebuildMatrixControls = () => {
    const mode = state.progressMatrixMode === "lessons"
      ? "lessons"
      : (state.progressMatrixMode === "manual" ? "manual" : "tasks");

    tasksToggleBtn.classList.toggle("active", mode === "tasks");
    lessonsToggleBtn.classList.toggle("active", mode === "lessons");
    manualToggleBtn.classList.toggle("active", mode === "manual");
    tasksToggleBtn.setAttribute("aria-selected", String(mode === "tasks"));
    lessonsToggleBtn.setAttribute("aria-selected", String(mode === "lessons"));
    manualToggleBtn.setAttribute("aria-selected", String(mode === "manual"));

    manualExpandWrap.classList.toggle("hidden", mode !== "manual");
    legend.classList.toggle("hidden", mode === "manual");
    tableWrap.classList.toggle("hidden", mode === "manual");
    manualWrap.classList.toggle("hidden", mode !== "manual");

    groupSelect.innerHTML = "";

    if (mode === "manual") {
      const targetCalcId = getManualCompanionCalcId(calcs);
      searchBox.value = state.manualSearch || "";
      searchBox.placeholder = "Filter manual chapters, keystroke guides, or lessons...";
      groupSelect.id = "manualCalcSelect";
      groupSelect.setAttribute("aria-label", "Select calculator manual");

      matrixSub.textContent =
        "Browse each calculator's manual chapter by chapter — jump directly to its keystroke guides or linked lessons.";

      for (const hw of calcs) {
        const opt = document.createElement("option");
        opt.value = hw.id;
        const archLabel = ARCHETYPE_LABELS[hw.archetype] || "Scientific";
        opt.textContent = `${hw.name} (${archLabel})`;
        if (hw.id === targetCalcId) opt.selected = true;
        groupSelect.appendChild(opt);
      }
      if (targetCalcId) groupSelect.value = targetCalcId;
      return;
    }

    groupSelect.removeAttribute("id");
    searchBox.value = state.matrixSearch || "";

    if (mode === "lessons") {
      searchBox.placeholder = "Filter lessons by title, track, tier, or tag...";
      groupSelect.setAttribute("aria-label", "Filter lessons by track");
      matrixSub.textContent = "Click any ✓ or ○ cell to jump straight into that lesson on that calculator.";

      const allOpt = document.createElement("option");
      allOpt.value = "all";
      allOpt.textContent = `All 8 Tracks (${allLessons.length})`;
      groupSelect.appendChild(allOpt);
      for (const tr of LESSON_TRACKS) {
        const cnt = allLessons.filter(l => l.track === tr.id).length;
        const opt = document.createElement("option");
        opt.value = tr.id;
        opt.textContent = `${tr.num}. ${tr.label} (${cnt})`;
        if (state.matrixTrack === tr.id) opt.selected = true;
        groupSelect.appendChild(opt);
      }
      groupSelect.value = state.matrixTrack || "all";

      legend.innerHTML = "";
      const items = [
        { cls: "matrix-check-btn", sym: "✓", text: "Completed" },
        { cls: "matrix-open-btn", sym: "○", text: "Supported (click to start)" },
        { cls: "matrix-dash", sym: "—", text: "Not supported" }
      ];
      for (const it of items) {
        const span = document.createElement("span");
        span.className = "matrix-legend-item";
        const badge = document.createElement("span");
        badge.className = it.cls;
        badge.textContent = it.sym;
        badge.style.pointerEvents = "none";
        span.append(badge, document.createTextNode(it.text));
        legend.appendChild(span);
      }
    } else {
      searchBox.placeholder = "Filter tasks by name, formula, or keyword...";
      groupSelect.setAttribute("aria-label", "Filter tasks by category");
      matrixSub.textContent = "Click any ✓ cell to open that procedure in Explore Tasks.";

      const allOpt = document.createElement("option");
      allOpt.value = "all";
      allOpt.textContent = `All Categories (${allTasks.length})`;
      groupSelect.appendChild(allOpt);
      for (const cat of categories) {
        const cnt = allTasks.filter(t => t.category === cat.id).length;
        const opt = document.createElement("option");
        opt.value = cat.id;
        opt.textContent = `${cat.label} (${cnt})`;
        if (state.matrixCategory === cat.id) opt.selected = true;
        groupSelect.appendChild(opt);
      }
      groupSelect.value = state.matrixCategory || "all";

      legend.innerHTML = "";
      const items = [
        { cls: "matrix-check-btn", sym: "✓", text: "Supported (click to open procedure)" },
        { cls: "matrix-dash", sym: "—", text: "Not supported on device" }
      ];
      for (const it of items) {
        const span = document.createElement("span");
        span.className = "matrix-legend-item";
        const badge = document.createElement("span");
        badge.className = it.cls;
        badge.textContent = it.sym;
        badge.style.pointerEvents = "none";
        span.append(badge, document.createTextNode(it.text));
        legend.appendChild(span);
      }
    }
  };

  const renderManualCompanion = () => {
    manualWrap.innerHTML = "";
    const calcId = getManualCompanionCalcId(calcs);
    const hw = calcId ? state.hardware[calcId] : null;
    const cov = calcId ? state.coverage[calcId] : null;
    const calcProcs = (calcId && state.procedures[calcId]) || {};

    if (!hw || !cov || !Array.isArray(cov.chapters) || cov.chapters.length === 0) {
      const empty = document.createElement("div");
      empty.className = "empty-state";
      empty.textContent = "No manual chapter outline is loaded for this calculator yet.";
      manualWrap.appendChild(empty);
      return;
    }

    // Precompute compatible lessons for this calculator and their supported task sets
    const compatibleLessons = getSupportedLessonsForCalc(calcId);
    const lessonTaskSets = compatibleLessons.map(lesson => {
      const tids = new Set();
      for (const st of lesson.steps || []) {
        for (const tid of st.task_ids || []) {
          if (calcProcs[tid]) tids.add(tid);
        }
      }
      return { lesson, tids };
    });

    const q = (state.manualSearch || "").trim().toLowerCase();
    const tokens = q ? q.split(/\s+/).filter(Boolean) : [];

    // Build chapter model
    const chapterModels = [];
    const allChapterTaskIds = new Set();
    const allLinkedLessonIds = new Set();

    cov.chapters.forEach((ch, chIdx) => {
      const seenTids = new Set();
      const chTasks = [];
      for (const pt of ch.planned_tasks || []) {
        const tid = pt.task_id;
        if (!tid || seenTids.has(tid) || !calcProcs[tid]) continue;
        seenTids.add(tid);
        const taskObj = taskById.get(tid);
        chTasks.push({
          taskId: tid,
          title: pt.title || (taskObj && taskObj.title) || tid,
          taskObj: taskObj || { id: tid, title: pt.title || tid, category: "basics" }
        });
        allChapterTaskIds.add(tid);
      }

      const chLessons = [];
      for (const { lesson, tids } of lessonTaskSets) {
        let intersects = false;
        for (const tid of tids) {
          if (seenTids.has(tid)) {
            intersects = true;
            break;
          }
        }
        if (intersects) {
          chLessons.push(lesson);
          allLinkedLessonIds.add(lesson.id);
        }
      }

      // Apply search filter cleanly
      let visibleTasks = chTasks;
      let visibleLessons = chLessons;
      if (tokens.length > 0) {
        const chHay = (ch.chapter || "").toLowerCase();
        const chapterMatches = tokens.every(tok => chHay.includes(tok));
        if (!chapterMatches) {
          visibleTasks = chTasks.filter(t => {
            const hay = `${t.title} ${t.taskId} ${t.taskObj.title || ""} ${(t.taskObj.tags || []).join(" ")}`.toLowerCase();
            return tokens.every(tok => hay.includes(tok));
          });
          visibleLessons = chLessons.filter(l => {
            const hay = `${l.title} ${l.summary || ""} ${l.tier || ""} ${(l.tags || []).join(" ")}`.toLowerCase();
            return tokens.every(tok => hay.includes(tok));
          });
        }
        if (!chapterMatches && visibleTasks.length === 0 && visibleLessons.length === 0) {
          return;
        }
      }

      chapterModels.push({
        idx: chIdx,
        key: `${calcId}::${chIdx}`,
        chapterTitle: ch.chapter || `Chapter ${chIdx + 1}`,
        tasks: visibleTasks,
        lessons: visibleLessons
      });
    });

    // 1. Manual Banner (Name, Archetype, Paradigm, Manual Title — zero "100%", zero page counts)
    const banner = document.createElement("div");
    banner.className = "manual-companion-banner";

    const bannerLeft = document.createElement("div");
    bannerLeft.className = "manual-banner-left";

    const titleRow = document.createElement("div");
    titleRow.className = "manual-banner-title-row";
    const nameEl = document.createElement("span");
    nameEl.className = "manual-banner-name";
    nameEl.textContent = hw.name;
    const archKey = hw.archetype || "scientific";
    const archEl = document.createElement("span");
    archEl.className = `archetype-badge archetype-${archKey}`;
    archEl.textContent = ARCHETYPE_LABELS[archKey] || "Scientific";
    const paradigmEl = document.createElement("span");
    paradigmEl.className = "matrix-paradigm-pill";
    paradigmEl.textContent = hw.paradigm;
    titleRow.append(nameEl, archEl, paradigmEl);

    const subEl = document.createElement("div");
    subEl.className = "manual-banner-subtitle";
    subEl.textContent = cov.manual_title || `${hw.name} Reference Manual`;
    bannerLeft.append(titleRow, subEl);

    const countsWrap = document.createElement("div");
    countsWrap.className = "manual-banner-counts";
    const countPills = [
      `${cov.chapters.length} ${cov.chapters.length === 1 ? "chapter" : "chapters"}`,
      `${allChapterTaskIds.size} keystroke ${allChapterTaskIds.size === 1 ? "guide" : "guides"}`,
      `${allLinkedLessonIds.size} linked ${allLinkedLessonIds.size === 1 ? "lesson" : "lessons"}`
    ];
    for (const txt of countPills) {
      const p = document.createElement("span");
      p.className = "manual-count-pill";
      p.textContent = txt;
      countsWrap.appendChild(p);
    }

    banner.append(bannerLeft, countsWrap);
    manualWrap.appendChild(banner);

    // 2. Collapsible Chapter Cards
    if (chapterModels.length === 0) {
      const empty = document.createElement("div");
      empty.className = "empty-state";
      empty.textContent = "No manual chapters, keystroke guides, or lessons match your filter.";
      manualWrap.appendChild(empty);
      return;
    }

    const listEl = document.createElement("div");
    listEl.className = "manual-chapter-list";

    for (const cm of chapterModels) {
      const isCollapsed = tokens.length === 0 && state.manualCollapsedChapters.has(cm.key);

      const card = document.createElement("div");
      card.className = "manual-chapter-card";

      const headBtn = document.createElement("button");
      headBtn.type = "button";
      headBtn.className = "manual-chapter-header";
      headBtn.setAttribute("aria-expanded", String(!isCollapsed));

      const headLeft = document.createElement("span");
      headLeft.className = "manual-chapter-head-left";
      const chev = document.createElement("span");
      chev.className = "manual-chapter-chevron";
      chev.textContent = isCollapsed ? "▸" : "▾";
      const chTitle = document.createElement("span");
      chTitle.className = "manual-chapter-title";
      chTitle.textContent = cm.chapterTitle;
      headLeft.append(chev, chTitle);

      const chCounts = document.createElement("span");
      chCounts.className = "manual-chapter-counts";
      const gWord = cm.tasks.length === 1 ? "guide" : "guides";
      const lWord = cm.lessons.length === 1 ? "lesson" : "lessons";
      chCounts.textContent = `${cm.tasks.length} ${gWord} · ${cm.lessons.length} ${lWord}`;

      headBtn.append(headLeft, chCounts);

      const body = document.createElement("div");
      body.className = `manual-chapter-body${isCollapsed ? " hidden" : ""}`;

      headBtn.addEventListener("click", () => {
        if (state.manualCollapsedChapters.has(cm.key)) {
          state.manualCollapsedChapters.delete(cm.key);
        } else {
          state.manualCollapsedChapters.add(cm.key);
        }
        const nowCollapsed = state.manualCollapsedChapters.has(cm.key);
        body.classList.toggle("hidden", nowCollapsed);
        chev.textContent = nowCollapsed ? "▸" : "▾";
        headBtn.setAttribute("aria-expanded", String(!nowCollapsed));
      });

      // Group 1: Keystroke Guides (Explore Tasks)
      const tasksGroup = document.createElement("div");
      tasksGroup.className = "manual-group";
      const tasksTitle = document.createElement("div");
      tasksTitle.className = "manual-group-title";
      tasksTitle.textContent = `Keystroke Guides (${cm.tasks.length})`;
      tasksGroup.appendChild(tasksTitle);

      if (cm.tasks.length === 0) {
        const emptyNote = document.createElement("div");
        emptyNote.className = "manual-empty-note";
        emptyNote.textContent = "No matching keystroke guides in this chapter.";
        tasksGroup.appendChild(emptyNote);
      } else {
        const chipList = document.createElement("div");
        chipList.className = "manual-chip-list";
        for (const t of cm.tasks) {
          const btn = document.createElement("button");
          btn.type = "button";
          btn.className = "manual-task-chip";
          btn.title = `Open "${t.title}" on ${hw.name} in Explore Tasks`;
          const mainSpan = document.createElement("span");
          mainSpan.className = "manual-chip-main";
          mainSpan.textContent = t.title;
          const arrow = document.createElement("span");
          arrow.className = "manual-chip-arrow";
          arrow.textContent = "→";
          btn.append(mainSpan, arrow);
          btn.onclick = () => openTaskFromHub(t.taskObj, calcId, { forceSlot0: true });
          chipList.appendChild(btn);
        }
        tasksGroup.appendChild(chipList);
      }

      // Group 2: Guided Practice (Auto-Matched Lessons)
      const lessonsGroup = document.createElement("div");
      lessonsGroup.className = "manual-group";
      const lessonsTitle = document.createElement("div");
      lessonsTitle.className = "manual-group-title";
      lessonsTitle.textContent = `Guided Practice (${cm.lessons.length})`;
      lessonsGroup.appendChild(lessonsTitle);

      if (cm.lessons.length === 0) {
        const emptyNote = document.createElement("div");
        emptyNote.className = "manual-empty-note";
        emptyNote.textContent = "No guided lessons linked to this chapter yet.";
        lessonsGroup.appendChild(emptyNote);
      } else {
        const chipList = document.createElement("div");
        chipList.className = "manual-chip-list";
        for (const lesson of cm.lessons) {
          const done = isLessonCompleted(lesson.id, calcId);
          const btn = document.createElement("button");
          btn.type = "button";
          btn.className = `manual-lesson-chip${done ? " is-done" : ""}`;
          btn.title = done
            ? `Review completed lesson "${lesson.title}" on ${hw.name}`
            : `Practice "${lesson.title}" on ${hw.name}`;

          const mainSpan = document.createElement("span");
          mainSpan.className = "manual-chip-main";

          const statusEl = document.createElement("span");
          statusEl.className = `manual-lesson-status ${done ? "is-done" : "is-open"}`;
          statusEl.textContent = done ? "✓" : "○";

          const titleText = document.createElement("span");
          titleText.textContent = lesson.title;
          mainSpan.append(statusEl, titleText);

          if (isSignatureLesson(lesson)) {
            const sig = document.createElement("span");
            sig.className = "signature-badge";
            sig.textContent = "★ Signature";
            mainSpan.appendChild(sig);
          }

          if (lesson.tier) {
            const tierEl = document.createElement("span");
            tierEl.className = "manual-lesson-tier";
            tierEl.textContent = lesson.tier;
            mainSpan.appendChild(tierEl);
          }

          const arrow = document.createElement("span");
          arrow.className = "manual-chip-arrow";
          arrow.textContent = "→";

          btn.append(mainSpan, arrow);
          btn.onclick = () => openLessonFromHub(calcId, lesson.id);
          chipList.appendChild(btn);
        }
        lessonsGroup.appendChild(chipList);
      }

      body.append(tasksGroup, lessonsGroup);
      card.append(headBtn, body);
      listEl.appendChild(card);
    }

    manualWrap.appendChild(listEl);
  };

  const renderMatrixTable = () => {
    if (state.progressMatrixMode === "manual") {
      renderManualCompanion();
      return;
    }

    const isLessonsView = state.progressMatrixMode === "lessons";
    const q = (state.matrixSearch || "").trim().toLowerCase();
    const tokens = q ? q.split(/\s+/).filter(Boolean) : [];
    tableWrap.innerHTML = "";

    const table = document.createElement("table");
    table.className = "matrix-table";

    const thead = document.createElement("thead");
    const headTr = document.createElement("tr");
    const firstTh = document.createElement("th");
    firstTh.className = "matrix-col-task";
    firstTh.textContent = isLessonsView ? "Guided Lesson" : "Task";
    headTr.appendChild(firstTh);

    for (const hw of calcs) {
      const th = document.createElement("th");
      th.className = "matrix-col-calc";
      const m = masteryByCalc.get(hw.id);
      const archLabel = ARCHETYPE_LABELS[hw.archetype] || "Scientific";
      th.title = isLessonsView
        ? `${hw.name} (${hw.brand} · ${hw.paradigm} · ${archLabel} · ${m.doneCount}/${m.totalCount} lessons)`
        : `${hw.name} (${hw.brand} · ${hw.paradigm} · ${archLabel} · ${m.procCount} procedures)`;
      const shortName = document.createElement("div");
      shortName.className = "matrix-th-name";
      shortName.textContent = hw.name.replace(" (2nd Ed.)", "").replace(" MathPrint", "");
      const subCount = document.createElement("div");
      subCount.className = "matrix-th-count";
      subCount.textContent = isLessonsView ? `${m.doneCount}/${m.totalCount}` : String(m.procCount);
      th.append(shortName, subCount);
      headTr.appendChild(th);
    }
    thead.appendChild(headTr);
    table.appendChild(thead);

    const tbody = document.createElement("tbody");

    if (isLessonsView) {
      const activeTrack = state.matrixTrack || "all";
      const byTrack = new Map();
      for (const tr of LESSON_TRACKS) byTrack.set(tr.id, { track: tr, lessons: [] });

      const sortedLessons = [...allLessons].sort((a, b) => {
        const ta = getTrackMeta(a.track).num;
        const tb = getTrackMeta(b.track).num;
        if (ta !== tb) return ta - tb;
        const oa = Number.isInteger(a.order) ? a.order : 999;
        const ob = Number.isInteger(b.order) ? b.order : 999;
        if (oa !== ob) return oa - ob;
        return compareTextNatural(a.title, b.title);
      });

      for (const lesson of sortedLessons) {
        if (activeTrack !== "all" && lesson.track !== activeTrack) continue;
        if (tokens.length > 0) {
          const trackLabel = getTrackMeta(lesson.track).label;
          const hay = [
            lesson.title || "",
            lesson.summary || "",
            lesson.tier || "",
            trackLabel,
            ...(lesson.tags || [])
          ].join(" ").toLowerCase();
          if (!tokens.every(tok => hay.includes(tok))) continue;
        }
        if (!byTrack.has(lesson.track)) {
          byTrack.set(lesson.track, { track: getTrackMeta(lesson.track), lessons: [] });
        }
        byTrack.get(lesson.track).lessons.push(lesson);
      }

      const groups = [...byTrack.values()].filter(g => g.lessons.length > 0);
      if (groups.length === 0) {
        const empty = document.createElement("div");
        empty.className = "empty-state";
        empty.textContent = "No lessons match your filter.";
        tableWrap.appendChild(empty);
        return;
      }

      for (const { track, lessons } of groups) {
        const trRow = document.createElement("tr");
        trRow.className = "matrix-cat-row";
        const catTd = document.createElement("td");
        catTd.colSpan = calcs.length + 1;
        catTd.textContent = `${track.num}. ${track.label} (${lessons.length})`;
        trRow.appendChild(catTd);
        tbody.appendChild(trRow);

        for (const lesson of lessons) {
          const tr = document.createElement("tr");
          const nameTd = document.createElement("td");
          nameTd.className = "matrix-task-cell";
          const inner = document.createElement("div");
          inner.className = "matrix-task-cell-inner";

          const lessonBtn = document.createElement("button");
          lessonBtn.type = "button";
          lessonBtn.className = "matrix-task-btn";
          lessonBtn.textContent = lesson.title;
          lessonBtn.title = `Open "${lesson.title}" in Guided Lessons`;
          lessonBtn.onclick = () => {
            const preferredCalc = (Array.isArray(lesson.target_calculators) && lesson.target_calculators.length > 0)
              ? lesson.target_calculators[0]
              : getActiveLessonCalcId();
            openLessonFromHub(preferredCalc, lesson.id);
          };
          inner.appendChild(lessonBtn);

          if (isSignatureLesson(lesson)) {
            const sig = document.createElement("span");
            sig.className = "signature-badge";
            sig.textContent = "★ Signature";
            inner.appendChild(sig);
          }

          nameTd.appendChild(inner);
          tr.appendChild(nameTd);

          for (const hw of calcs) {
            const td = document.createElement("td");
            td.className = "matrix-support-cell";
            const targeted = isLessonTargetedForCalc(lesson, hw.id);
            const supported = targeted && getLessonCompatibility(lesson, hw.id).status !== "none";
            if (!supported) {
              const dash = document.createElement("span");
              dash.className = "matrix-dash";
              dash.textContent = "—";
              dash.title = targeted
                ? `Not supported on ${hw.name}`
                : `Signature lesson for other hardware`;
              td.appendChild(dash);
            } else {
              const done = isLessonCompleted(lesson.id, hw.id);
              const btn = document.createElement("button");
              btn.type = "button";
              btn.className = done ? "matrix-check-btn" : "matrix-open-btn";
              btn.textContent = done ? "✓" : "○";
              btn.title = done
                ? `Completed "${lesson.title}" on ${hw.name} — click to review`
                : `Start "${lesson.title}" on ${hw.name}`;
              btn.setAttribute(
                "aria-label",
                done
                  ? `Completed on ${hw.name} — open lesson`
                  : `Open lesson on ${hw.name}`
              );
              btn.onclick = () => openLessonFromHub(hw.id, lesson.id);
              td.appendChild(btn);
            }
            tr.appendChild(td);
          }
          tbody.appendChild(tr);
        }
      }
    } else {
      const activeCat = state.matrixCategory || "all";
      const byCat = new Map();
      for (const cat of categories) byCat.set(cat.id, { category: cat, tasks: [] });
      for (const task of allTasks) {
        if (activeCat !== "all" && task.category !== activeCat) continue;
        const catObj = byCat.get(task.category)?.category || { id: task.category, label: task.category };
        if (tokens.length > 0 && !taskMatchesTokens(task, catObj, tokens)) continue;
        if (!byCat.has(task.category)) {
          byCat.set(task.category, { category: catObj, tasks: [] });
        }
        byCat.get(task.category).tasks.push(task);
      }

      const groups = [...byCat.values()].filter(g => g.tasks.length > 0);
      if (groups.length === 0) {
        const empty = document.createElement("div");
        empty.className = "empty-state";
        empty.textContent = "No tasks match your filter.";
        tableWrap.appendChild(empty);
        return;
      }

      for (const { category, tasks } of groups) {
        const catTr = document.createElement("tr");
        catTr.className = "matrix-cat-row";
        const catTd = document.createElement("td");
        catTd.colSpan = calcs.length + 1;
        catTd.textContent = `${category.label || category.id} (${tasks.length})`;
        catTr.appendChild(catTd);
        tbody.appendChild(catTr);

        for (const task of tasks) {
          const tr = document.createElement("tr");
          const nameTd = document.createElement("td");
          nameTd.className = "matrix-task-cell";
          const taskBtn = document.createElement("button");
          taskBtn.type = "button";
          taskBtn.className = "matrix-task-btn";
          taskBtn.textContent = task.title;
          taskBtn.title = `Open "${task.title}" in Explore Tasks`;
          taskBtn.onclick = () => openTaskFromHub(task, null);
          nameTd.appendChild(taskBtn);
          tr.appendChild(nameTd);

          for (const hw of calcs) {
            const td = document.createElement("td");
            td.className = "matrix-support-cell";
            const supported = Boolean(state.procedures[hw.id] && state.procedures[hw.id][task.id]);
            if (supported) {
              const btn = document.createElement("button");
              btn.type = "button";
              btn.className = "matrix-check-btn";
              btn.textContent = "✓";
              btn.title = `Open "${task.title}" on ${hw.name}`;
              btn.setAttribute("aria-label", `Supported on ${hw.name} — open procedure`);
              btn.onclick = () => openTaskFromHub(task, hw.id);
              td.appendChild(btn);
            } else {
              const dash = document.createElement("span");
              dash.className = "matrix-dash";
              dash.textContent = "—";
              dash.title = `Not supported on ${hw.name}`;
              td.appendChild(dash);
            }
            tr.appendChild(td);
          }
          tbody.appendChild(tr);
        }
      }
    }

    table.appendChild(tbody);
    tableWrap.appendChild(table);
  };

  activateExplorerMode = (mode, { scroll = false } = {}) => {
    state.progressMatrixMode = mode;
    if (state.appMode === "progress") syncUrlHash();
    rebuildMatrixControls();
    renderMatrixTable();
    if (scroll) {
      matrixSection.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  };

  tasksToggleBtn.addEventListener("click", () => {
    if (state.progressMatrixMode === "tasks") return;
    activateExplorerMode("tasks");
  });
  lessonsToggleBtn.addEventListener("click", () => {
    if (state.progressMatrixMode === "lessons") return;
    activateExplorerMode("lessons");
  });
  manualToggleBtn.addEventListener("click", () => {
    if (state.progressMatrixMode === "manual") return;
    activateExplorerMode("manual");
  });
  searchBox.addEventListener("input", (e) => {
    if (state.progressMatrixMode === "manual") {
      state.manualSearch = e.target.value;
    } else {
      state.matrixSearch = e.target.value;
    }
    renderMatrixTable();
  });
  groupSelect.addEventListener("change", (e) => {
    if (state.progressMatrixMode === "manual") {
      state.manualCalcId = e.target.value;
      if (state.appMode === "progress") syncUrlHash();
    } else if (state.progressMatrixMode === "lessons") {
      state.matrixTrack = e.target.value;
    } else {
      state.matrixCategory = e.target.value;
    }
    renderMatrixTable();
  });
  expandChaptersBtn.addEventListener("click", () => {
    const calcId = getManualCompanionCalcId(calcs);
    const cov = calcId ? state.coverage[calcId] : null;
    if (cov && Array.isArray(cov.chapters)) {
      cov.chapters.forEach((_, idx) => state.manualCollapsedChapters.delete(`${calcId}::${idx}`));
    }
    renderManualCompanion();
  });
  collapseChaptersBtn.addEventListener("click", () => {
    const calcId = getManualCompanionCalcId(calcs);
    const cov = calcId ? state.coverage[calcId] : null;
    if (cov && Array.isArray(cov.chapters)) {
      cov.chapters.forEach((_, idx) => state.manualCollapsedChapters.add(`${calcId}::${idx}`));
    }
    renderManualCompanion();
  });

  rebuildMatrixControls();
  renderMatrixTable();
}

// ==========================================================================
// Calculator-in-Hand Guided Lessons Engine (100% Data-Driven)
// ==========================================================================

function loadLessonProgress(migrationCalcId) {
  state.lessonProgressByCalc = {};
  try {
    const rawV2 = window.localStorage.getItem(LESSON_PROGRESS_STORAGE_KEY);
    if (rawV2) {
      const parsed = JSON.parse(rawV2);
      if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
        for (const [cid, lessonMap] of Object.entries(parsed)) {
          if (!cid || !lessonMap || typeof lessonMap !== "object" || Array.isArray(lessonMap)) continue;
          const clean = {};
          for (const [lid, done] of Object.entries(lessonMap)) {
            if (lid && done === true) clean[lid] = true;
          }
          if (Object.keys(clean).length > 0) {
            state.lessonProgressByCalc[cid] = clean;
          }
        }
      }
      return;
    }

    // One-time migration from legacy flat v1 completions into the active calculator
    const rawV1 = window.localStorage.getItem(LEGACY_COMPLETED_LESSONS_STORAGE_KEY);
    if (!rawV1 || !migrationCalcId) return;
    const legacyList = JSON.parse(rawV1);
    if (Array.isArray(legacyList) && legacyList.length > 0) {
      const migrated = {};
      for (const id of legacyList) {
        if (typeof id === "string" && id.trim()) migrated[id] = true;
      }
      if (Object.keys(migrated).length > 0) {
        state.lessonProgressByCalc[migrationCalcId] = migrated;
        saveLessonProgress();
      }
    }
  } catch (_) {
    // localStorage unavailable in sandboxed mode
  }
}

function saveLessonProgress() {
  try {
    window.localStorage.setItem(
      LESSON_PROGRESS_STORAGE_KEY,
      JSON.stringify(state.lessonProgressByCalc)
    );
  } catch (_) {
    // ignore quota / sandbox errors
  }
}

function isLessonCompleted(lessonId, calcId = getActiveLessonCalcId()) {
  if (!calcId || !lessonId) return false;
  return Boolean(state.lessonProgressByCalc[calcId] && state.lessonProgressByCalc[calcId][lessonId]);
}

function markLessonCompleted(lessonId, calcId = getActiveLessonCalcId()) {
  if (!calcId || !lessonId) return;
  if (!state.lessonProgressByCalc[calcId]) {
    state.lessonProgressByCalc[calcId] = {};
  }
  state.lessonProgressByCalc[calcId][lessonId] = true;
  saveLessonProgress();
}

function isLessonTargetedForCalc(lesson, calcId) {
  if (!lesson || !Array.isArray(lesson.target_calculators) || lesson.target_calculators.length === 0) {
    return true;
  }
  return Boolean(calcId && lesson.target_calculators.includes(calcId));
}

function isSignatureLesson(lesson) {
  return Boolean(lesson && Array.isArray(lesson.target_calculators) && lesson.target_calculators.length > 0);
}

function getOrderedTracksForCalc(calcId = getActiveLessonCalcId()) {
  const hw = calcId ? state.hardware[calcId] : null;
  const recommended = Array.isArray(hw?.recommended_tracks) ? hw.recommended_tracks : [];
  const byId = new Map(LESSON_TRACKS.map(t => [t.id, t]));
  const ordered = [];
  const seen = new Set();

  for (const tid of recommended) {
    if (byId.has(tid) && !seen.has(tid)) {
      ordered.push(byId.get(tid));
      seen.add(tid);
    }
  }
  for (const tr of LESSON_TRACKS) {
    if (!seen.has(tr.id)) {
      ordered.push(tr);
      seen.add(tr.id);
    }
  }
  return ordered;
}

function applyAppModeVisibility() {
  const isLessons = state.appMode === "lessons";
  const isProgress = state.appMode === "progress";
  const mainWorkspace = document.getElementById("mainWorkspace");
  const mainSidebar = document.getElementById("mainSidebar");
  const tasksSidebar = document.getElementById("tasksSidebarPane");
  const lessonsSidebar = document.getElementById("lessonsSidebarPane");
  const tasksStage = document.getElementById("tasksStagePane");
  const lessonsStage = document.getElementById("lessonsStagePane");
  const progressStage = document.getElementById("progressStagePane");

  if (mainWorkspace) mainWorkspace.classList.toggle("workspace-full", isProgress);
  if (mainSidebar) mainSidebar.classList.toggle("hidden", isProgress);
  if (tasksSidebar) tasksSidebar.classList.toggle("hidden", isLessons || isProgress);
  if (lessonsSidebar) lessonsSidebar.classList.toggle("hidden", !isLessons || isProgress);
  if (tasksStage) tasksStage.classList.toggle("hidden", isLessons || isProgress);
  if (lessonsStage) lessonsStage.classList.toggle("hidden", !isLessons);
  if (progressStage) progressStage.classList.toggle("hidden", !isProgress);
}

function setAppMode(nextMode) {
  const normalized = nextMode === "lessons"
    ? "lessons"
    : (nextMode === "progress" ? "progress" : "explore");
  if (state.appMode === normalized) return;
  state.appMode = normalized;
  saveUserPrefs();
  updateTopbarControls();
  applyAppModeVisibility();
  syncUrlHash();
  if (normalized === "lessons") {
    populateLessonFilters();
    renderLessonsSidebar();
    renderLessonStage();
  } else if (normalized === "progress") {
    renderProgressHub();
  } else {
    renderSidebar();
    renderStage();
  }
}

function getTrackMeta(trackId) {
  return LESSON_TRACKS.find(t => t.id === trackId) || { id: trackId, num: 9, label: trackId || "General" };
}

function getAllLessonsOrdered(calcId = getActiveLessonCalcId()) {
  const lessons = (state.lessonsDoc?.lessons || []).filter(l => isLessonTargetedForCalc(l, calcId));
  const orderedTracks = getOrderedTracksForCalc(calcId);
  const trackOrder = new Map(orderedTracks.map((t, idx) => [t.id, idx]));
  return [...lessons].sort((a, b) => {
    const ta = trackOrder.has(a.track) ? trackOrder.get(a.track) : 99;
    const tb = trackOrder.has(b.track) ? trackOrder.get(b.track) : 99;
    if (ta !== tb) return ta - tb;
    const oa = Number.isInteger(a.order) ? a.order : 999;
    const ob = Number.isInteger(b.order) ? b.order : 999;
    if (oa !== ob) return oa - ob;
    return compareTextNatural(a.title, b.title);
  });
}

function getActiveLessonCalcId() {
  if (state.lessonCalcId && state.hardware[state.lessonCalcId]) {
    return state.lessonCalcId;
  }
  return state.activeSlots[0];
}

function getVisibleLessonsOrdered(calcId = getActiveLessonCalcId()) {
  return getAllLessonsOrdered(calcId).filter(l => {
    if (state.lessonFilterTrack !== "all" && l.track !== state.lessonFilterTrack) return false;
    if (state.lessonFilterTier !== "all" && l.tier !== state.lessonFilterTier) return false;
    if (state.lessonFilterTag !== "all" && !(l.tags || []).includes(state.lessonFilterTag)) return false;
    if (state.supportedOnlyLessons && calcId && getLessonCompatibility(l, calcId).status === "none") return false;
    return true;
  });
}

function navigateLessonByOffset(delta) {
  const visible = getVisibleLessonsOrdered();
  if (visible.length === 0) return;
  const curIdx = visible.findIndex(l => l.id === state.selectedLessonId);
  const nextIdx = curIdx === -1
    ? (delta > 0 ? 0 : visible.length - 1)
    : Math.min(visible.length - 1, Math.max(0, curIdx + delta));
  const nextLesson = visible[nextIdx];
  if (!nextLesson || nextLesson.id === state.selectedLessonId) return;
  state.selectedLessonId = nextLesson.id;
  saveUserPrefs();
  syncUrlHash();
  renderLessonsSidebar();
  renderLessonStage();
  const activeItem = document.querySelector(`#lessonList .lesson-item[data-lesson-id="${CSS.escape(nextLesson.id)}"]`);
  if (activeItem) activeItem.scrollIntoView({ block: "nearest" });
}

function getResolvedLessonDrawerSteps(calcId, taskId, branchId) {
  const proc = (state.procedures[calcId] || {})[taskId];
  if (!proc) return { proc: null, activeBranch: null, sharedSteps: [], resolvedSteps: [] };
  const hasBranches = Array.isArray(proc.branches) && proc.branches.length > 0;
  const activeBranch = hasBranches
    ? (proc.branches.find(b => b.id === branchId) || proc.branches[0])
    : null;
  const sharedSteps = proc.steps || [];
  const branchSteps = activeBranch ? (activeBranch.steps || []) : [];
  return {
    proc,
    activeBranch,
    sharedSteps,
    resolvedSteps: [...sharedSteps, ...branchSteps]
  };
}

function stepActiveLessonHelpDrawer(delta) {
  const lessons = state.lessonsDoc?.lessons || [];
  const lesson = lessons.find(l => l.id === state.selectedLessonId);
  if (!lesson || !Array.isArray(lesson.steps)) return false;
  const calcId = getActiveLessonCalcId();

  let targetIdx = -1;
  if (state.lastActiveHelpStepKey && state.lastActiveHelpStepKey.startsWith(`${lesson.id}::`)) {
    const parsedIdx = Number(state.lastActiveHelpStepKey.slice(lesson.id.length + 2));
    if (Number.isInteger(parsedIdx) && parsedIdx >= 0 && parsedIdx < lesson.steps.length) {
      if (getLessonStepState(lesson.id, parsedIdx, calcId).helpOpen) {
        targetIdx = parsedIdx;
      }
    }
  }
  if (targetIdx === -1) {
    targetIdx = lesson.steps.findIndex((_, idx) => getLessonStepState(lesson.id, idx, calcId).helpOpen);
  }
  if (targetIdx === -1) return false;

  const step = lesson.steps[targetIdx];
  const st = getLessonStepState(lesson.id, targetIdx, calcId);
  const taskIds = step.task_ids || [];
  const activeTaskId = taskIds[st.helpTaskIdx] || taskIds[0];
  const { resolvedSteps } = getResolvedLessonDrawerSteps(calcId, activeTaskId, st.helpBranchId);
  if (resolvedSteps.length === 0) return true;

  const nextStepIdx = Math.min(resolvedSteps.length - 1, Math.max(0, st.helpStepIdx + delta));
  if (nextStepIdx !== st.helpStepIdx) {
    st.helpStepIdx = nextStepIdx;
    state.lastActiveHelpStepKey = `${lesson.id}::${targetIdx}`;
    renderLessonStage();
  }
  return true;
}

function toggleActiveLessonStepHint() {
  const lessons = state.lessonsDoc?.lessons || [];
  const lesson = lessons.find(l => l.id === state.selectedLessonId);
  if (!lesson || !Array.isArray(lesson.steps) || lesson.steps.length === 0) return;
  const calcId = getActiveLessonCalcId();

  let targetIdx = lesson.steps.findIndex((s, idx) => Boolean(s.hint) && getLessonStepState(lesson.id, idx, calcId).status !== "correct");
  if (targetIdx === -1) {
    targetIdx = lesson.steps.findIndex(s => Boolean(s.hint));
  }
  if (targetIdx === -1) return;

  const st = getLessonStepState(lesson.id, targetIdx, calcId);
  st.hintOpen = !st.hintOpen;
  renderLessonStage();
}

function populateLessonFilters() {
  const trackSelect = document.getElementById("lessonTrackFilter");
  const tierSelect = document.getElementById("lessonTierFilter");
  const tagSelect = document.getElementById("lessonTagFilter");
  const calcId = getActiveLessonCalcId();
  const eligibleLessons = getAllLessonsOrdered(calcId);
  const orderedTracks = getOrderedTracksForCalc(calcId);
  const baseLessons = (state.supportedOnlyLessons && calcId)
    ? eligibleLessons.filter(l => getLessonCompatibility(l, calcId).status !== "none")
    : eligibleLessons;

  if (trackSelect) {
    const countsByTrack = new Map();
    for (const l of baseLessons) {
      countsByTrack.set(l.track, (countsByTrack.get(l.track) || 0) + 1);
    }
    trackSelect.innerHTML = `<option value="all">All 8 Tracks (${baseLessons.length})</option>`;
    for (const tr of orderedTracks) {
      const cnt = countsByTrack.get(tr.id) || 0;
      const opt = document.createElement("option");
      opt.value = tr.id;
      opt.textContent = `${tr.num}. ${tr.label} (${cnt})`;
      trackSelect.appendChild(opt);
    }
    trackSelect.value = state.lessonFilterTrack || "all";
  }

  if (tierSelect) {
    tierSelect.value = state.lessonFilterTier || "all";
  }

  if (tagSelect) {
    const tagSet = new Set();
    for (const l of eligibleLessons) {
      for (const tg of l.tags || []) tagSet.add(tg);
    }
    const sortedTags = [...tagSet].sort(compareTextNatural);
    tagSelect.innerHTML = `<option value="all">All Contexts</option>`;
    for (const tg of sortedTags) {
      const opt = document.createElement("option");
      opt.value = tg;
      opt.textContent = `#${tg}`;
      tagSelect.appendChild(opt);
    }
    tagSelect.value = state.lessonFilterTag || "all";
  }
}

function getLessonStepState(lessonId, stepIdx, calcId = getActiveLessonCalcId()) {
  const key = `${calcId || "default"}::${lessonId}::${stepIdx}`;
  if (!state.lessonStepState[key]) {
    state.lessonStepState[key] = {
      value: "",
      status: null,
      feedback: "",
      hintOpen: false,
      helpOpen: false,
      helpTaskIdx: 0,
      helpStepIdx: 0,
      helpBranchId: null
    };
  }
  return state.lessonStepState[key];
}

function getLessonCompatibility(lesson, calcId) {
  const uniqueTasks = new Set();
  for (const s of lesson.steps || []) {
    for (const tid of s.task_ids || []) uniqueTasks.add(tid);
  }
  const totalCount = uniqueTasks.size;
  if (Array.isArray(lesson.exclude_calculators) && calcId && lesson.exclude_calculators.includes(calcId)) {
    return { supportedCount: 0, totalCount, status: "none", excluded: true };
  }
  const procs = state.procedures[calcId] || {};
  let supportedCount = 0;
  for (const tid of uniqueTasks) {
    if (procs[tid]) supportedCount++;
  }
  const status = totalCount > 0 && supportedCount === totalCount
    ? "full"
    : (supportedCount > 0 ? "partial" : "none");
  return { supportedCount, totalCount, status, excluded: false };
}

function normalizeHexToken(raw) {
  return String(raw || "")
    .trim()
    .replace(/[\s_]/g, "")
    .replace(/^0x/i, "")
    .replace(/^#/, "")
    .replace(/h$/i, "")
    .toUpperCase();
}

function normalizeBinToken(raw) {
  return String(raw || "")
    .trim()
    .replace(/[\s_]/g, "")
    .replace(/^0b/i, "")
    .replace(/^#/, "")
    .replace(/b$/i, "");
}

function checkLessonStepAnswer(step, rawInput) {
  const trimmed = String(rawInput || "").trim();
  if (!trimmed) {
    return { ok: false, message: "Enter your calculator result first, then click Check Answer." };
  }
  const fmt = step.answer_format || "number";
  const unitSuffix = step.unit ? ` ${step.unit}` : "";

  if (fmt === "hex") {
    const got = normalizeHexToken(trimmed);
    const exp = normalizeHexToken(step.expected_answer);
    if (!/^[0-9A-F]+$/.test(got)) {
      return { ok: false, message: "Please enter a valid hexadecimal value (digits 0–9, A–F)." };
    }
    const ok = parseInt(got, 16) === parseInt(exp, 16);
    return ok
      ? { ok: true, message: `✓ Correct! (0x${exp})` }
      : { ok: false, message: "Not quite — verify your HEX mode / bitmask and try again." };
  }

  if (fmt === "bin") {
    const got = normalizeBinToken(trimmed);
    const exp = normalizeBinToken(step.expected_answer);
    if (!/^[01]+$/.test(got)) {
      return { ok: false, message: "Please enter a valid binary value (0s and 1s)." };
    }
    const ok = parseInt(got, 2) === parseInt(exp, 2);
    return ok
      ? { ok: true, message: `✓ Correct! (${exp}₂)` }
      : { ok: false, message: "Not quite — check your binary bits and try again." };
  }

  if (fmt === "text") {
    const ok = trimmed.toLowerCase() === String(step.expected_answer).trim().toLowerCase();
    return ok
      ? { ok: true, message: `✓ Correct! (${step.expected_answer})` }
      : { ok: false, message: "Not quite — double-check your result and try again." };
  }

  // Default: numeric check with ±tolerance
  const cleaned = trimmed
    .replace(/[$€£¥,°%\s]/g, "")
    .replace(/−/g, "-");
  const num = Number(cleaned);
  if (!Number.isFinite(num)) {
    return { ok: false, message: "Please enter a valid number (e.g., 14.99)." };
  }
  const expected = Number(step.expected_answer);
  const tol = step.tolerance !== undefined ? Number(step.tolerance) : 0.02;
  const ok = Math.abs(num - expected) <= tol + 1e-9;
  if (ok) {
    return { ok: true, message: `✓ Correct! (${expected}${unitSuffix})` };
  }
  return {
    ok: false,
    message: "Try again — double-check your calculator mode, inputs, or sign, or open the Hint / Keystroke guide below."
  };
}

function getTaskTitleById(taskId) {
  const t = state.tasksDoc?.tasks?.find(item => item.id === taskId);
  return t ? t.title : taskId;
}

function openTaskInRosetta(taskId, calcId) {
  if (!taskId) return;
  const found = state.tasksDoc?.tasks?.find(t => t.id === taskId);
  if (found) {
    state.selectedTaskId = found.id;
    state.expandedCategories.add(found.category);
  }
  if (calcId && state.hardware[calcId]) {
    state.activeSlots[0] = calcId;
  }
  state.stepIndex = {};
  resetAllPracticeSlots({ keepActive: false });
  saveUserPrefs();
  setAppMode("explore");
}

function renderLessonMasteryCard(calcId) {
  const cardEl = document.getElementById("lessonMasteryCard");
  if (!cardEl) return;
  const hw = calcId ? state.hardware[calcId] : null;
  if (!hw) {
    cardEl.innerHTML = "";
    cardEl.classList.add("hidden");
    return;
  }
  cardEl.classList.remove("hidden");
  cardEl.innerHTML = "";

  const eligibleLessons = getAllLessonsOrdered(calcId);
  const supportedLessons = eligibleLessons.filter(l => getLessonCompatibility(l, calcId).status !== "none");
  const masteryPool = supportedLessons.length > 0 ? supportedLessons : eligibleLessons;
  const doneCount = masteryPool.filter(l => isLessonCompleted(l.id, calcId)).length;
  const totalCount = masteryPool.length;
  const pct = totalCount > 0 ? Math.round((doneCount / totalCount) * 100) : 0;
  const isComplete = totalCount > 0 && doneCount === totalCount;

  const topRow = document.createElement("div");
  topRow.className = "lesson-mastery-top";

  const calcName = document.createElement("span");
  calcName.className = "lesson-mastery-calc";
  calcName.textContent = hw.name;
  topRow.appendChild(calcName);

  const archKey = typeof hw.archetype === "string" ? hw.archetype.toLowerCase() : "";
  if (archKey && ARCHETYPE_LABELS[archKey]) {
    const archBadge = document.createElement("span");
    archBadge.className = `archetype-badge archetype-${archKey}`;
    archBadge.textContent = ARCHETYPE_LABELS[archKey];
    topRow.appendChild(archBadge);
  }

  const metaRow = document.createElement("div");
  metaRow.className = "lesson-mastery-meta";

  const labelEl = document.createElement("span");
  labelEl.className = "lesson-mastery-label";
  labelEl.textContent = `${hw.name} Mastery: ${doneCount} / ${totalCount}`;

  const pctEl = document.createElement("span");
  pctEl.className = "lesson-mastery-pct" + (isComplete ? " is-complete" : "");
  pctEl.textContent = `${pct}%`;

  metaRow.append(labelEl, pctEl);

  const bar = document.createElement("div");
  bar.className = "lesson-mastery-bar";
  const fill = document.createElement("div");
  fill.className = "lesson-mastery-bar-fill" + (isComplete ? " is-complete" : "");
  fill.style.width = `${pct}%`;
  bar.appendChild(fill);

  cardEl.append(topRow, metaRow, bar);
}

function renderLessonsSidebar() {
  const listEl = document.getElementById("lessonList");
  const statsEl = document.getElementById("lessonsSidebarStats");
  if (!listEl) return;
  listEl.innerHTML = "";

  const calcId = getActiveLessonCalcId();
  renderLessonMasteryCard(calcId);

  const allLessons = getAllLessonsOrdered(calcId);
  const filtered = getVisibleLessonsOrdered(calcId);
  const orderedTracks = getOrderedTracksForCalc(calcId);

  const baseForStats = (state.supportedOnlyLessons && calcId)
    ? allLessons.filter(l => getLessonCompatibility(l, calcId).status !== "none")
    : allLessons;
  const doneCount = baseForStats.filter(l => isLessonCompleted(l.id, calcId)).length;
  if (statsEl) {
    statsEl.textContent = `${filtered.length} of ${baseForStats.length} lessons · ${doneCount}/${baseForStats.length} completed`;
  }

  if (filtered.length === 0) {
    const empty = document.createElement("div");
    empty.className = "empty-state";
    const msg = document.createElement("div");
    msg.textContent = state.supportedOnlyLessons
      ? `No supported lessons match the current filters on ${state.hardware[calcId]?.name || calcId}.`
      : "No lessons match the current track, tier, or context filter.";
    empty.appendChild(msg);

    const resetBtn = document.createElement("button");
    resetBtn.type = "button";
    resetBtn.className = "empty-state-btn";
    resetBtn.textContent = "Reset filters";
    resetBtn.onclick = () => {
      state.lessonFilterTrack = "all";
      state.lessonFilterTier = "all";
      state.lessonFilterTag = "all";
      state.supportedOnlyLessons = false;
      const supEl = document.getElementById("toggleLessonSupportedOnly");
      if (supEl) supEl.checked = false;
      saveUserPrefs();
      populateLessonFilters();
      renderLessonsSidebar();
    };
    empty.appendChild(resetBtn);
    listEl.appendChild(empty);
    return;
  }

  for (const track of orderedTracks) {
    const allInTrack = allLessons.filter(l => l.track === track.id);
    const matchingInTrack = filtered.filter(l => l.track === track.id);
    if (matchingInTrack.length === 0) continue;

    const trackBase = (state.supportedOnlyLessons && calcId)
      ? allInTrack.filter(l => getLessonCompatibility(l, calcId).status !== "none")
      : allInTrack;
    const trackDone = trackBase.filter(l => isLessonCompleted(l.id, calcId)).length;
    const trackTotal = trackBase.length;
    const pct = trackTotal > 0 ? Math.round((trackDone / trackTotal) * 100) : 0;

    const group = document.createElement("div");
    group.className = "lesson-track-group";
    group.dataset.trackId = track.id;

    const header = document.createElement("div");
    header.className = "lesson-track-header";

    const headerTop = document.createElement("div");
    headerTop.className = "lesson-track-header-top";

    const titleSpan = document.createElement("span");
    titleSpan.className = "lesson-track-title";
    titleSpan.textContent = `${track.num}. ${track.label}`;

    const progSpan = document.createElement("span");
    progSpan.className = "lesson-track-progress-text" + (trackDone === trackTotal && trackTotal > 0 ? " is-complete" : "");
    progSpan.textContent = `${trackDone} / ${trackTotal}`;

    headerTop.append(titleSpan, progSpan);

    const bar = document.createElement("div");
    bar.className = "lesson-track-bar";
    const fill = document.createElement("div");
    fill.className = "lesson-track-bar-fill" + (trackDone === trackTotal && trackTotal > 0 ? " is-complete" : "");
    fill.style.width = `${pct}%`;
    bar.appendChild(fill);

    header.append(headerTop, bar);
    group.appendChild(header);

    for (const lesson of matchingInTrack) {
      const isSelected = lesson.id === state.selectedLessonId;
      const isDone = isLessonCompleted(lesson.id, calcId);
      const compat = getLessonCompatibility(lesson, calcId);

      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "lesson-item" + (isSelected ? " active" : "") + (isDone ? " is-completed" : "");
      btn.dataset.lessonId = lesson.id;

      const topRow = document.createElement("div");
      topRow.className = "lesson-item-top";

      const titleEl = document.createElement("div");
      titleEl.className = "lesson-item-title";
      const orderPrefix = Number.isInteger(lesson.order) && lesson.order < 999 ? `${lesson.order}. ` : "";
      titleEl.textContent = `${orderPrefix}${lesson.title}`;
      topRow.appendChild(titleEl);

      if (isDone) {
        const doneBadge = document.createElement("span");
        doneBadge.className = "lesson-done-badge";
        doneBadge.textContent = "✓";
        doneBadge.title = `Completed on ${state.hardware[calcId]?.name || calcId}`;
        topRow.appendChild(doneBadge);
      }

      const metaRow = document.createElement("div");
      metaRow.className = "lesson-item-meta";

      const tierSlug = String(lesson.tier || "Core").toLowerCase();
      const tierTag = document.createElement("span");
      tierTag.className = `lesson-tier-tag tier-${tierSlug}`;
      tierTag.textContent = lesson.tier || "Core";
      metaRow.appendChild(tierTag);

      if (isSignatureLesson(lesson)) {
        const sigTag = document.createElement("span");
        sigTag.className = "lesson-signature-badge";
        sigTag.textContent = "★ Signature";
        sigTag.title = "Hardware-specific signature lesson";
        metaRow.appendChild(sigTag);
      }

      for (const tg of (lesson.tags || []).slice(0, 2)) {
        const tagEl = document.createElement("span");
        tagEl.className = "lesson-tag-pill";
        tagEl.textContent = `#${tg}`;
        metaRow.appendChild(tagEl);
      }

      const compatTag = document.createElement("span");
      compatTag.className = `lesson-compat-dot compat-${compat.status}`;
      compatTag.title = compat.status === "full"
        ? `Fully supported on ${state.hardware[calcId]?.name || calcId}`
        : (compat.status === "partial"
          ? `Partially supported (${compat.supportedCount}/${compat.totalCount} skills) on ${state.hardware[calcId]?.name || calcId}`
          : `Not natively supported on ${state.hardware[calcId]?.name || calcId}`);
      compatTag.textContent = compat.status === "full" ? "✓" : (compat.status === "partial" ? "◐" : "—");
      metaRow.appendChild(compatTag);

      btn.append(topRow, metaRow);

      btn.onclick = () => {
        state.selectedLessonId = lesson.id;
        saveUserPrefs();
        syncUrlHash();
        renderLessonsSidebar();
        renderLessonStage();
      };

      group.appendChild(btn);
    }

    listEl.appendChild(group);
  }
}

function renderLessonHelpDrawer(lesson, step, stepIdx, stepState, calcId) {
  const hw = state.hardware[calcId];
  const drawer = document.createElement("div");
  drawer.className = "lesson-help-drawer";
  const drawerStepKey = `${lesson.id}::${stepIdx}`;

  const taskIds = step.task_ids || [];
  if (stepState.helpTaskIdx >= taskIds.length) stepState.helpTaskIdx = 0;
  const activeTaskId = taskIds[stepState.helpTaskIdx] || taskIds[0];
  const { proc, activeBranch, sharedSteps, resolvedSteps } = getResolvedLessonDrawerSteps(
    calcId,
    activeTaskId,
    stepState.helpBranchId
  );

  // Top bar: Task tabs (if multiple skills) + Open in Rosetta button
  const head = document.createElement("div");
  head.className = "lesson-drawer-head";

  const tabs = document.createElement("div");
  tabs.className = "lesson-drawer-tabs";
  taskIds.forEach((tid, idx) => {
    const supported = Boolean((state.procedures[calcId] || {})[tid]);
    const tab = document.createElement("button");
    tab.type = "button";
    tab.className = "lesson-drawer-tab" +
      (idx === stepState.helpTaskIdx ? " active" : "") +
      (!supported ? " is-unsupported" : "");
    tab.textContent = `${supported ? "" : "⚠ "}${getTaskTitleById(tid)}`;
    tab.onclick = () => {
      state.lastActiveHelpStepKey = drawerStepKey;
      stepState.helpTaskIdx = idx;
      stepState.helpStepIdx = 0;
      stepState.helpBranchId = null;
      renderLessonStage();
    };
    tabs.appendChild(tab);
  });

  const openRosettaBtn = document.createElement("button");
  openRosettaBtn.type = "button";
  openRosettaBtn.className = "lesson-open-rosetta-btn";
  openRosettaBtn.textContent = "Open in Rosetta ↗";
  openRosettaBtn.title = "Open this procedure in full side-by-side Rosetta Explorer";
  openRosettaBtn.onclick = () => openTaskInRosetta(activeTaskId, calcId);

  head.append(tabs, openRosettaBtn);
  drawer.appendChild(head);

  if (!proc) {
    const missing = document.createElement("div");
    missing.className = "lesson-drawer-missing";
    missing.innerHTML =
      `<strong>${hw.name}</strong> does not natively support <strong>${getTaskTitleById(activeTaskId)}</strong>. ` +
      `Switch "My Calculator" above to compare a supported machine (such as HP-42S, HP Prime, HP 50g, or Casio fx-991EX).`;
    drawer.appendChild(missing);
    return drawer;
  }

  // Resolve branches for the drawer independently
  const hasBranches = Array.isArray(proc.branches) && proc.branches.length > 0;
  if (activeBranch) {
    stepState.helpBranchId = activeBranch.id;
  }
  if (stepState.helpStepIdx >= resolvedSteps.length) {
    stepState.helpStepIdx = Math.max(0, resolvedSteps.length - 1);
  }
  const activeStep = resolvedSteps[stepState.helpStepIdx] || resolvedSteps[0];

  if (hasBranches && activeBranch) {
    const brBar = document.createElement("div");
    brBar.className = "lesson-drawer-branches";
    const brLabel = document.createElement("span");
    brLabel.className = "branch-fork-label";
    brLabel.textContent = "⑂ Method:";
    brBar.appendChild(brLabel);
    for (const br of proc.branches) {
      const bBtn = document.createElement("button");
      bBtn.type = "button";
      bBtn.className = "branch-tab" + (br.id === activeBranch.id ? " active" : "");
      bBtn.textContent = br.label;
      bBtn.onclick = () => {
        state.lastActiveHelpStepKey = drawerStepKey;
        stepState.helpBranchId = br.id;
        stepState.helpStepIdx = sharedSteps.length;
        renderLessonStage();
      };
      brBar.appendChild(bBtn);
    }
    drawer.appendChild(brBar);
  }

  // Stepper + Pills
  const controlsRow = document.createElement("div");
  controlsRow.className = "lesson-drawer-stepper";

  const prevBtn = document.createElement("button");
  prevBtn.type = "button";
  prevBtn.className = "step-btn";
  prevBtn.textContent = "← Prev";
  prevBtn.disabled = stepState.helpStepIdx <= 0;
  prevBtn.onclick = () => {
    state.lastActiveHelpStepKey = drawerStepKey;
    stepState.helpStepIdx = Math.max(0, stepState.helpStepIdx - 1);
    renderLessonStage();
  };

  const nextBtn = document.createElement("button");
  nextBtn.type = "button";
  nextBtn.className = "step-btn";
  nextBtn.textContent = "Next →";
  nextBtn.disabled = stepState.helpStepIdx >= resolvedSteps.length - 1;
  nextBtn.onclick = () => {
    state.lastActiveHelpStepKey = drawerStepKey;
    stepState.helpStepIdx = Math.min(resolvedSteps.length - 1, stepState.helpStepIdx + 1);
    renderLessonStage();
  };

  const counter = document.createElement("span");
  counter.className = "step-counter";
  counter.textContent = `Step ${stepState.helpStepIdx + 1} of ${resolvedSteps.length}`;

  controlsRow.append(prevBtn, nextBtn, counter);
  drawer.appendChild(controlsRow);

  const strip = document.createElement("div");
  strip.className = "step-strip";
  resolvedSteps.forEach((s, i) => {
    const pill = document.createElement("button");
    pill.type = "button";
    pill.className = "step-pill" +
      (i === stepState.helpStepIdx ? " active" : "") +
      (s.type === "input" ? " type-input" : "") +
      (s.type === "menu_select" ? " type-menu" : "");
    pill.textContent = formatStepBadge(s, hw);
    pill.onclick = () => {
      state.lastActiveHelpStepKey = drawerStepKey;
      stepState.helpStepIdx = i;
      renderLessonStage();
    };
    strip.appendChild(pill);
  });
  drawer.appendChild(strip);

  const exp = document.createElement("div");
  exp.className = "step-explain";
  exp.innerHTML = `<strong>${formatStepBadge(activeStep, hw)}:</strong> ${activeStep.explain || ""}`;
  drawer.appendChild(exp);

  const miniWrap = document.createElement("div");
  miniWrap.className = "lesson-mini-keypad-wrap";
  miniWrap.appendChild(renderKeypad(hw, { ...proc, steps: resolvedSteps }, activeStep, null));
  drawer.appendChild(miniWrap);

  return drawer;
}

function renderLessonStage() {
  const container = document.getElementById("lessonsStagePane");
  if (!container) return;
  container.innerHTML = "";

  const calcId = getActiveLessonCalcId();
  state.lessonCalcId = calcId;
  const hw = state.hardware[calcId];

  const eligibleLessons = getAllLessonsOrdered(calcId);
  const visibleLessons = getVisibleLessonsOrdered(calcId);
  const lesson = eligibleLessons.find(l => l.id === state.selectedLessonId) || visibleLessons[0] || eligibleLessons[0];
  if (!lesson) {
    container.innerHTML = `<div class="empty-state">No Guided Lessons loaded yet.</div>`;
    return;
  }
  state.selectedLessonId = lesson.id;

  const compat = getLessonCompatibility(lesson, calcId);

  // Lesson Header Card + "My Calculator" Selector
  const headerCard = document.createElement("div");
  headerCard.className = "lesson-header-card";

  const headerTop = document.createElement("div");
  headerTop.className = "lesson-header-top";

  const titleWrap = document.createElement("div");
  titleWrap.className = "lesson-title-wrap";

  const badgesRow = document.createElement("div");
  badgesRow.className = "lesson-header-badges";
  const trackMeta = getTrackMeta(lesson.track);
  const tierLabel = lesson.tier || "Core";
  const tierSlug = tierLabel.toLowerCase();
  const tagPillsHtml = (lesson.tags || [])
    .map(tg => `<span class="lesson-tag-pill">#${tg}</span>`)
    .join("");
  badgesRow.innerHTML =
    `<span class="lesson-cat-tag">Track ${trackMeta.num} · ${trackMeta.label}</span>` +
    `<span class="lesson-tier-tag tier-${tierSlug}">${tierLabel}</span>` +
    (isSignatureLesson(lesson)
      ? `<span class="lesson-signature-badge" title="Hardware-specific signature lesson">★ Signature</span>`
      : "") +
    tagPillsHtml +
    (isLessonCompleted(lesson.id, calcId)
      ? `<span class="lesson-completed-pill">✓ Completed</span>`
      : "");

  const h2 = document.createElement("h2");
  h2.textContent = lesson.title;

  const scenario = document.createElement("p");
  scenario.className = "lesson-scenario";
  scenario.textContent = lesson.scenario;

  titleWrap.append(badgesRow, h2, scenario);

  // "My Calculator" Picker + Compatibility Indicator
  const calcBar = document.createElement("div");
  calcBar.className = "lesson-calc-picker";

  const calcLabel = document.createElement("label");
  calcLabel.className = "lesson-calc-label";
  calcLabel.setAttribute("for", "lessonCalcSelect");
  calcLabel.textContent = "My Calculator";

  const selectRow = document.createElement("div");
  selectRow.className = "calc-select-group";

  const calcSelect = document.createElement("select");
  calcSelect.id = "lessonCalcSelect";
  calcSelect.className = "calc-select";
  populateCalculatorSelect(calcSelect, calcId);
  calcSelect.onchange = (e) => {
    const nextCalcId = e.target.value;
    state.lessonCalcId = nextCalcId;
    state.lastActiveHelpStepKey = null;
    populateLessonFilters();
    const nextVisible = getVisibleLessonsOrdered(nextCalcId);
    const nextEligible = getAllLessonsOrdered(nextCalcId);
    const curStillVisible = nextVisible.some(l => l.id === state.selectedLessonId);
    const curStillEligible = nextEligible.some(l => l.id === state.selectedLessonId);
    if (!curStillEligible || (state.supportedOnlyLessons && !curStillVisible)) {
      const fallback = nextVisible.length > 0 ? nextVisible : nextEligible;
      if (fallback.length > 0) {
        state.selectedLessonId = fallback[0].id;
      }
    }
    saveUserPrefs();
    syncUrlHash();
    renderLessonsSidebar();
    renderLessonStage();
  };

  const sortBtn = document.createElement("button");
  sortBtn.type = "button";
  sortBtn.className = "calc-sort-btn";
  sortBtn.textContent = state.calcSortMode === "brand" ? "Brand" : "A–Z";
  sortBtn.title = "Toggle calculator dropdown sorting (Brand vs. A–Z)";
  sortBtn.onclick = () => {
    state.calcSortMode = state.calcSortMode === "brand" ? "name" : "brand";
    saveUserPrefs();
    renderLessonStage();
  };

  selectRow.append(calcSelect, sortBtn);

  const compatBadge = document.createElement("div");
  compatBadge.className = `lesson-compat-badge compat-${compat.status}`;
  if (compat.status === "full") {
    compatBadge.textContent = `✓ Supported (${compat.supportedCount}/${compat.totalCount} skills on ${hw.name})`;
  } else if (compat.status === "partial") {
    compatBadge.textContent = `◐ Partial (${compat.supportedCount}/${compat.totalCount} skills on ${hw.name})`;
  } else {
    compatBadge.textContent = `⚠ Not Supported on ${hw.name} (0/${compat.totalCount})`;
  }

  calcBar.append(calcLabel, selectRow, compatBadge);
  headerTop.append(titleWrap, calcBar);
  headerCard.appendChild(headerTop);
  container.appendChild(headerCard);

  // Hardware-specific calculator tip callout (data-driven via lesson.calculator_notes)
  const calcNoteText = lesson.calculator_notes && typeof lesson.calculator_notes[calcId] === "string"
    ? lesson.calculator_notes[calcId].trim()
    : "";
  if (calcNoteText) {
    const noteBanner = document.createElement("div");
    noteBanner.className = "lesson-calc-note-banner";
    noteBanner.setAttribute("role", "note");
    const icon = document.createElement("span");
    icon.className = "lesson-calc-note-icon";
    icon.setAttribute("aria-hidden", "true");
    icon.textContent = "🧭";
    const body = document.createElement("div");
    body.className = "lesson-calc-note-text";
    const label = document.createElement("strong");
    label.textContent = `${hw.name} Hardware Tip: `;
    body.append(label, document.createTextNode(calcNoteText));
    noteBanner.append(icon, body);
    container.appendChild(noteBanner);
  }

  // Check if all steps are solved on this calculator
  const allStepsSolved = lesson.steps.every((_, idx) => getLessonStepState(lesson.id, idx, calcId).status === "correct");
  if (allStepsSolved && !isLessonCompleted(lesson.id, calcId)) {
    markLessonCompleted(lesson.id, calcId);
    renderLessonsSidebar();
  }

  if (allStepsSolved) {
    const completeBanner = document.createElement("div");
    completeBanner.className = "lesson-complete-banner";
    const msg = document.createElement("div");
    msg.innerHTML = `<strong>✓ Lesson Complete!</strong> You solved every step of <em>${lesson.title}</em> on your ${hw.name}.`;
    const resetBtn = document.createElement("button");
    resetBtn.type = "button";
    resetBtn.className = "practice-exit-btn";
    resetBtn.textContent = "↺ Reset Lesson";
    resetBtn.onclick = () => {
      lesson.steps.forEach((_, idx) => {
        delete state.lessonStepState[`${calcId}::${lesson.id}::${idx}`];
      });
      renderLessonStage();
    };
    completeBanner.append(msg, resetBtn);
    container.appendChild(completeBanner);
  }

  // Render Lesson Step Cards
  const stepsList = document.createElement("div");
  stepsList.className = "lesson-steps-list";

  lesson.steps.forEach((step, idx) => {
    const st = getLessonStepState(lesson.id, idx, calcId);
    const stepCard = document.createElement("div");
    stepCard.className = "lesson-step-card" +
      (st.status === "correct" ? " is-correct" : "") +
      (st.status === "wrong" ? " is-wrong" : "");
    stepCard.dataset.stepIndex = String(idx);

    // Step Header & Prompt
    const stepHead = document.createElement("div");
    stepHead.className = "lesson-step-head";

    const numBadge = document.createElement("span");
    numBadge.className = "lesson-step-num" + (st.status === "correct" ? " is-correct" : "");
    numBadge.textContent = st.status === "correct" ? `✓ Step ${idx + 1}` : `Step ${idx + 1}`;

    const headTools = document.createElement("div");
    headTools.className = "lesson-step-head-tools";

    if (step.hint) {
      const hintBtn = document.createElement("button");
      hintBtn.type = "button";
      hintBtn.className = "practice-hint-btn" + (st.hintOpen ? " is-revealed" : "");
      hintBtn.textContent = st.hintOpen ? "💡 Hide Hint" : "💡 Hint";
      hintBtn.onclick = () => {
        st.hintOpen = !st.hintOpen;
        renderLessonStage();
      };
      headTools.appendChild(hintBtn);
    }

    stepHead.append(numBadge, headTools);
    stepCard.appendChild(stepHead);

    const promptEl = document.createElement("p");
    promptEl.className = "lesson-step-prompt";
    promptEl.textContent = step.prompt;
    stepCard.appendChild(promptEl);

    if (step.hint && st.hintOpen) {
      const hintBox = document.createElement("div");
      hintBox.className = "practice-hint-box";
      hintBox.innerHTML = `<strong>💡 Conceptual Hint:</strong> ${step.hint}`;
      stepCard.appendChild(hintBox);
    }

    // Answer Input Form
    const answerForm = document.createElement("form");
    answerForm.className = "lesson-answer-row";
    answerForm.onsubmit = (e) => {
      e.preventDefault();
      st.value = inputEl.value;
      const result = checkLessonStepAnswer(step, st.value);
      st.status = result.ok ? "correct" : "wrong";
      st.feedback = result.message;
      const nowAllDone = lesson.steps.every((_, sIdx) => getLessonStepState(lesson.id, sIdx, calcId).status === "correct");
      if (nowAllDone) {
        markLessonCompleted(lesson.id, calcId);
        renderLessonsSidebar();
      }
      renderLessonStage();
    };

    const inputWrap = document.createElement("div");
    inputWrap.className = "lesson-input-wrap";

    const inputEl = document.createElement("input");
    inputEl.type = "text";
    inputEl.className = "lesson-answer-input";
    inputEl.value = st.value;
    inputEl.placeholder = step.answer_format === "hex"
      ? "Enter hex answer (e.g., 3C0)..."
      : (step.answer_format === "bin" ? "Enter binary answer..." : "Enter numeric answer...");
    inputEl.setAttribute("aria-label", `Answer for Step ${idx + 1}`);
    inputEl.addEventListener("input", (e) => {
      st.value = e.target.value;
    });

    inputWrap.appendChild(inputEl);

    if (step.unit) {
      const unitSpan = document.createElement("span");
      unitSpan.className = "lesson-unit-label";
      unitSpan.textContent = step.unit;
      inputWrap.appendChild(unitSpan);
    }

    const checkBtn = document.createElement("button");
    checkBtn.type = "submit";
    checkBtn.className = "lesson-check-btn";
    checkBtn.textContent = "Check Answer";

    answerForm.append(inputWrap, checkBtn);
    stepCard.appendChild(answerForm);

    if (st.feedback) {
      const fb = document.createElement("div");
      fb.className = "lesson-feedback " + (st.status === "correct" ? "is-correct" : "is-wrong");
      fb.textContent = st.feedback;
      stepCard.appendChild(fb);
    }

    // Collapsible "Show me how on my [Calculator Name]" Drawer
    const helpToggle = document.createElement("button");
    helpToggle.type = "button";
    helpToggle.className = "lesson-help-toggle" + (st.helpOpen ? " is-open" : "");
    helpToggle.setAttribute("aria-expanded", String(st.helpOpen));
    helpToggle.innerHTML =
      `<span class="lesson-help-chevron">${st.helpOpen ? "▾" : "▸"}</span> ` +
      `Show me how on my <strong>${hw.name}</strong> ` +
      `<span class="lesson-help-skills">(${step.task_ids.length} skill${step.task_ids.length === 1 ? "" : "s"})</span>`;
    helpToggle.onclick = () => {
      st.helpOpen = !st.helpOpen;
      state.lastActiveHelpStepKey = st.helpOpen ? `${lesson.id}::${idx}` : null;
      renderLessonStage();
    };
    stepCard.appendChild(helpToggle);

    if (st.helpOpen) {
      stepCard.appendChild(renderLessonHelpDrawer(lesson, step, idx, st, calcId));
    }

    stepsList.appendChild(stepCard);
  });

  container.appendChild(stepsList);
}

// ==========================================================================
// Printable 1-Page Pocket Cheat Sheet (100% Data-Driven)
// ==========================================================================

function appendCompactStepBadges(container, steps, hw) {
  if (!Array.isArray(steps) || steps.length === 0) return;
  const hasActionSteps = steps.some(s => s && s.type !== "note");
  const filtered = hasActionSteps
    ? steps.filter(s => s && s.type !== "note")
    : steps.filter(Boolean);

  const keyById = new Map((hw.keys || []).map(k => [k.id, k]));

  for (let i = 0; i < filtered.length; i++) {
    const step = filtered[i];
    const next = filtered[i + 1];

    // Collapse redundant bare shift-prefix key when the immediate next step already formats "<shift> <fn>"
    if (step.type === "key" && !step.shift && next && next.type === "key" && next.shift && next.function) {
      const keyObj = keyById.get(step.key_id);
      if (keyObj && keyObj.is_shift && keyObj.is_shift === next.shift) {
        continue;
      }
    }

    const badge = document.createElement("span");
    badge.className = "cs-key";
    badge.textContent = formatStepBadge(step, hw);

    if (step.type === "input") {
      badge.classList.add("cs-key-input");
    } else if (step.type === "menu_select") {
      badge.classList.add("cs-key-menu");
    } else if (step.type === "note") {
      badge.classList.add("cs-key-note");
    } else if (step.shift && hw.shift_layers && hw.shift_layers[step.shift]) {
      const layer = hw.shift_layers[step.shift];
      if (layer.color) {
        badge.style.borderColor = layer.color;
        badge.style.boxShadow = `inset 0 -2px 0 ${layer.color}`;
      }
    }

    container.appendChild(badge);
  }
}

function renderCheatSheetModal(calcId) {
  const select = document.getElementById("cheatSheetCalcSelect");
  const content = document.getElementById("cheatSheetContent");
  const subtitle = document.getElementById("cheatSheetModalSubtitle");
  if (!content) return;

  const targetId = (calcId && state.hardware[calcId])
    ? calcId
    : (state.cheatSheetCalcId && state.hardware[state.cheatSheetCalcId])
      ? state.cheatSheetCalcId
      : (state.activeSlots[0] || Object.keys(state.hardware)[0]);

  if (!targetId || !state.hardware[targetId]) {
    content.innerHTML = "<p>No calculator hardware loaded.</p>";
    return;
  }

  state.cheatSheetCalcId = targetId;
  const hw = state.hardware[targetId];
  const calcProcs = state.procedures[targetId] || {};

  if (select) {
    select.innerHTML = "";
    populateCalculatorSelect(select, targetId);
  }

  // Group all supported procedures by canonical category order
  const categories = state.tasksDoc?.categories || [];
  const tasks = state.tasksDoc?.tasks || [];
  const byCat = new Map();
  for (const cat of categories) byCat.set(cat.id, { category: cat, items: [] });

  let totalSupported = 0;
  for (const task of tasks) {
    const proc = calcProcs[task.id];
    if (!proc) continue;
    totalSupported++;
    if (!byCat.has(task.category)) {
      byCat.set(task.category, {
        category: { id: task.category, label: task.category },
        items: []
      });
    }
    byCat.get(task.category).items.push({ task, proc });
  }

  const nonEmptyGroups = [...byCat.values()].filter(g => g.items.length > 0);
  if (subtitle) {
    subtitle.textContent = `${hw.name} — ${totalSupported} supported procedures across ${nonEmptyGroups.length} categories`;
  }

  content.innerHTML = "";

  // 1. Calculator Header (Name, Paradigm, Archetype, Shift Layers legend)
  const header = document.createElement("div");
  header.className = "cs-header";

  const titleWrap = document.createElement("div");
  const titleRow = document.createElement("div");
  titleRow.className = "cs-title-row";

  const nameEl = document.createElement("span");
  nameEl.className = "cs-calc-name";
  nameEl.textContent = hw.name;
  titleRow.appendChild(nameEl);

  if (hw.paradigm) {
    const pBadge = document.createElement("span");
    pBadge.className = "cs-meta-pill";
    pBadge.textContent = hw.paradigm;
    titleRow.appendChild(pBadge);
  }
  if (hw.archetype && ARCHETYPE_LABELS[hw.archetype]) {
    const aBadge = document.createElement("span");
    aBadge.className = "cs-meta-pill";
    aBadge.textContent = ARCHETYPE_LABELS[hw.archetype];
    titleRow.appendChild(aBadge);
  }
  const countBadge = document.createElement("span");
  countBadge.className = "cs-meta-pill";
  countBadge.textContent = `${totalSupported} procedures`;
  titleRow.appendChild(countBadge);

  titleWrap.appendChild(titleRow);

  const subLine = document.createElement("div");
  subLine.className = "cs-subtitle";
  subLine.textContent = `${hw.brand || ""}${hw.summary ? ` · ${hw.summary}` : ""}`;
  titleWrap.appendChild(subLine);
  header.appendChild(titleWrap);

  const shiftEntries = Object.entries(hw.shift_layers || {});
  if (shiftEntries.length > 0) {
    const legend = document.createElement("div");
    legend.className = "cs-shift-legend";
    const head = document.createElement("span");
    head.className = "cs-shift-label-head";
    head.textContent = "Shifts:";
    legend.appendChild(head);

    shiftEntries.forEach(([layerId, layer]) => {
      const chip = document.createElement("span");
      chip.className = "cs-shift-chip";
      const label = layer.label || layerId;
      chip.textContent = layer.name && layer.name.toLowerCase() !== label.toLowerCase()
        ? `${label} (${layer.name})`
        : label;
      if (layer.color) chip.style.background = layer.color;
      chip.style.color = layer.text_color || "#0f172a";
      legend.appendChild(chip);
    });
    header.appendChild(legend);
  }
  content.appendChild(header);

  // 2. Full Hidden Register Map (if defined in hardware JSON)
  if (Array.isArray(hw.register_map) && hw.register_map.length > 0) {
    const regSec = document.createElement("div");
    regSec.className = "cs-registers";
    const regHeading = document.createElement("div");
    regHeading.className = "cs-section-heading";
    regHeading.textContent = `Hidden Register Map (${hw.register_map.length})`;
    regSec.appendChild(regHeading);

    const regGrid = document.createElement("div");
    regGrid.className = "cs-reg-grid";
    hw.register_map.forEach(r => {
      const item = document.createElement("span");
      item.className = "cs-reg-item";
      item.title = r.recall_hint || "";
      const regStrong = document.createElement("strong");
      regStrong.textContent = r.register;
      item.append(regStrong, document.createTextNode(`: ${r.meaning}`));
      regGrid.appendChild(item);
    });
    regSec.appendChild(regGrid);
    content.appendChild(regSec);
  }

  // 3. Multi-column Procedures Grouped by Category
  const cols = document.createElement("div");
  cols.className = "cs-columns";

  nonEmptyGroups.forEach(({ category, items }) => {
    const block = document.createElement("section");
    block.className = "cs-cat-block";

    const catTitle = document.createElement("div");
    catTitle.className = "cs-cat-title";
    const titleSpan = document.createElement("span");
    titleSpan.textContent = category.label || category.id;
    const countSpan = document.createElement("span");
    countSpan.className = "cs-cat-count";
    countSpan.textContent = String(items.length);
    catTitle.append(titleSpan, countSpan);
    block.appendChild(catTitle);

    const listEl = document.createElement("div");
    listEl.className = "cs-proc-list";

    items.forEach(({ task, proc }) => {
      const row = document.createElement("div");
      row.className = "cs-proc-row";

      const tEl = document.createElement("span");
      tEl.className = "cs-task-title";
      tEl.textContent = task.title;

      const arrow = document.createElement("span");
      arrow.className = "cs-arrow";
      arrow.textContent = "→";

      const seq = document.createElement("span");
      seq.className = "cs-seq";

      const hasBranches = Array.isArray(proc.branches) && proc.branches.length > 0;
      if (hasBranches) {
        if (Array.isArray(proc.steps) && proc.steps.length > 0) {
          appendCompactStepBadges(seq, proc.steps, hw);
          const sep = document.createElement("span");
          sep.className = "cs-branch-sep";
          sep.textContent = "▸";
          seq.appendChild(sep);
        }
        proc.branches.forEach((branch, bIdx) => {
          if (bIdx > 0) {
            const sep = document.createElement("span");
            sep.className = "cs-branch-sep";
            sep.textContent = "|";
            seq.appendChild(sep);
          }
          const bTag = document.createElement("span");
          bTag.className = "cs-branch-tag";
          bTag.textContent = branch.label || branch.id;
          seq.appendChild(bTag);
          appendCompactStepBadges(seq, branch.steps || [], hw);
        });
      } else {
        appendCompactStepBadges(seq, proc.steps || [], hw);
      }

      row.append(tEl, arrow, seq);
      listEl.appendChild(row);
    });

    block.appendChild(listEl);
    cols.appendChild(block);
  });

  content.appendChild(cols);

  // 4. Compact Reference Footer
  const footer = document.createElement("div");
  footer.className = "cs-footer";
  const cov = state.coverage[targetId];
  const leftFoot = document.createElement("span");
  leftFoot.textContent = `CalcRosetta Pocket Cheat Sheet · ${hw.name}`;
  const rightFoot = document.createElement("span");
  rightFoot.textContent = cov?.manual_title
    ? `Source: ${cov.manual_title}`
    : `${totalSupported} verified workflows`;
  footer.append(leftFoot, rightFoot);
  content.appendChild(footer);
}

// ==========================================================================
// Progress Backup & Restore (Export / Import JSON)
// ==========================================================================

function countProgressStats(progressMap) {
  let totalLessons = 0;
  const perCalc = [];
  if (!progressMap || typeof progressMap !== "object") {
    return { totalLessons: 0, calcCount: 0, perCalc: [] };
  }
  for (const [cid, lessonMap] of Object.entries(progressMap)) {
    if (!lessonMap || typeof lessonMap !== "object" || Array.isArray(lessonMap)) continue;
    const count = Object.values(lessonMap).filter(v => v === true).length;
    if (count > 0) {
      totalLessons += count;
      perCalc.push({
        calcId: cid,
        name: state.hardware[cid]?.name || cid,
        count
      });
    }
  }
  perCalc.sort((a, b) => b.count - a.count || compareTextNatural(a.name, b.name));
  return { totalLessons, calcCount: perCalc.length, perCalc };
}

function formatProgressCountSummary(totalLessons, calcCount) {
  const lWord = totalLessons === 1 ? "completed lesson" : "completed lessons";
  const cWord = calcCount === 1 ? "calculator" : "calculators";
  return `${totalLessons} ${lWord} across ${calcCount} ${cWord}`;
}

function renderBackupModalSummary() {
  const card = document.getElementById("backupSummaryCard");
  if (!card) return;
  card.innerHTML = "";

  const stats = countProgressStats(state.lessonProgressByCalc);
  const headline = document.createElement("div");
  headline.className = "backup-summary-headline";
  headline.textContent = stats.totalLessons > 0
    ? `Currently saved: ${formatProgressCountSummary(stats.totalLessons, stats.calcCount)}`
    : "Currently saved: 0 completed lessons";
  card.appendChild(headline);

  if (stats.perCalc.length > 0) {
    const chips = document.createElement("div");
    chips.className = "backup-summary-chips";
    stats.perCalc.forEach(item => {
      const chip = document.createElement("span");
      chip.className = "backup-calc-chip";
      chip.textContent = `${item.name}: ${item.count}`;
      chips.appendChild(chip);
    });
    card.appendChild(chips);
  }
}

function exportProgressSnapshot() {
  saveLessonProgress();
  saveUserPrefs();

  let prefsObj = null;
  try {
    const rawPrefs = window.localStorage.getItem(PREFS_STORAGE_KEY);
    prefsObj = rawPrefs ? JSON.parse(rawPrefs) : null;
  } catch (_) {
    prefsObj = null;
  }
  if (!prefsObj) {
    prefsObj = {
      activeSlots: state.activeSlots.slice(0, 3),
      lessonCalcId: state.lessonCalcId,
      viewCount: state.compareCount,
      mode: state.appMode,
      supportedOnlyLessons: Boolean(state.supportedOnlyLessons),
      selectedTaskId: state.selectedTaskId,
      selectedLessonId: state.selectedLessonId,
      calcSortMode: state.calcSortMode
    };
  }

  const now = new Date();
  const pad2 = n => String(n).padStart(2, "0");
  const stamp = `${now.getFullYear()}-${pad2(now.getMonth() + 1)}-${pad2(now.getDate())}-${pad2(now.getHours())}${pad2(now.getMinutes())}${pad2(now.getSeconds())}`;

  const snapshot = {
    schema: "calcrosetta-progress-backup-v1",
    exported_at: now.toISOString(),
    [LESSON_PROGRESS_STORAGE_KEY]: JSON.parse(JSON.stringify(state.lessonProgressByCalc || {})),
    [PREFS_STORAGE_KEY]: prefsObj
  };

  const blob = new Blob([JSON.stringify(snapshot, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `calcrosetta-progress-${stamp}.json`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);

  const stats = countProgressStats(snapshot[LESSON_PROGRESS_STORAGE_KEY]);
  showToast(`Exported ${formatProgressCountSummary(stats.totalLessons, stats.calcCount)}.`);
}

async function importProgressSnapshot(file, { mode = "merge", includePrefs = true } = {}) {
  let parsed;
  try {
    parsed = JSON.parse(await file.text());
  } catch (err) {
    showToast(`Invalid JSON file: ${err.message}`);
    return;
  }

  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    showToast("Invalid progress backup: expected a JSON object.");
    return;
  }

  const rawProgress = parsed[LESSON_PROGRESS_STORAGE_KEY];
  if (!rawProgress || typeof rawProgress !== "object" || Array.isArray(rawProgress)) {
    showToast(`Invalid progress backup: missing "${LESSON_PROGRESS_STORAGE_KEY}" map.`);
    return;
  }

  // Validate and sanitize every per-calculator lesson completion map
  const cleanedImport = {};
  for (const [cid, lessonMap] of Object.entries(rawProgress)) {
    if (!cid || typeof cid !== "string") continue;
    if (!lessonMap || typeof lessonMap !== "object" || Array.isArray(lessonMap)) {
      showToast(`Invalid progress backup: malformed entries for "${cid}".`);
      return;
    }
    const cleanMap = {};
    for (const [lid, done] of Object.entries(lessonMap)) {
      if (typeof lid === "string" && lid.trim() && done === true) {
        cleanMap[lid] = true;
      }
    }
    if (Object.keys(cleanMap).length > 0) {
      cleanedImport[cid] = cleanMap;
    }
  }

  if (mode === "replace") {
    state.lessonProgressByCalc = cleanedImport;
  } else {
    const merged = JSON.parse(JSON.stringify(state.lessonProgressByCalc || {}));
    for (const [cid, lessonMap] of Object.entries(cleanedImport)) {
      if (!merged[cid]) merged[cid] = {};
      Object.assign(merged[cid], lessonMap);
    }
    state.lessonProgressByCalc = merged;
  }

  state.lessonStepState = {};
  saveLessonProgress();

  // Optionally restore workspace preferences
  const rawPrefs = parsed[PREFS_STORAGE_KEY];
  if (includePrefs && rawPrefs && typeof rawPrefs === "object" && !Array.isArray(rawPrefs)) {
    try {
      window.localStorage.setItem(PREFS_STORAGE_KEY, JSON.stringify(rawPrefs));
    } catch (_) {
      // ignore storage errors
    }
    loadUserPrefs();
    updateTopbarControls();
    applyAppModeVisibility();
    syncUrlHash();
  }

  populateLessonFilters();
  renderSidebar();
  renderStage();
  renderLessonsSidebar();
  renderLessonStage();
  renderProgressHub();
  syncSettingsModalUI();
  renderBackupModalSummary();

  const stats = countProgressStats(cleanedImport);
  showToast(`Restored ${formatProgressCountSummary(stats.totalLessons, stats.calcCount)}.`);
}

function clearLocalLessonProgress() {
  state.lessonProgressByCalc = {};
  state.lessonStepState = {};
  saveLessonProgress();
  renderLessonsSidebar();
  renderLessonStage();
  renderProgressHub();
  renderBackupModalSummary();
  showToast("Cleared all local lesson completions.");
}

// ==========================================================================
// Unified Print Hub & Settings Helpers
// ==========================================================================

function setPrintHubTab(tab) {
  const normalized = tab === "current" ? "current" : "cheatsheet";
  state.printHubTab = normalized;
  const tabsWrap = document.getElementById("printHubTabs");
  if (tabsWrap) {
    tabsWrap.querySelectorAll(".print-hub-tab").forEach(btn => {
      const active = btn.dataset.printTab === normalized;
      btn.classList.toggle("active", active);
      btn.setAttribute("aria-selected", String(active));
    });
  }
  const sheetPane = document.getElementById("printTabCheatSheet");
  const currentPane = document.getElementById("printTabCurrent");
  if (sheetPane) sheetPane.classList.toggle("hidden", normalized !== "cheatsheet");
  if (currentPane) currentPane.classList.toggle("hidden", normalized !== "current");

  const modal = document.getElementById("cheatSheetModal");
  if (modal && !modal.classList.contains("hidden")) {
    document.body.classList.toggle("cheatsheet-open", normalized === "cheatsheet");
  }
  if (normalized === "current") {
    renderPrintCurrentSummary();
  }
}

function renderPrintCurrentSummary() {
  const summaryEl = document.getElementById("printCurrentSummary");
  if (!summaryEl) return;
  if (state.appMode === "lessons") {
    const lesson = (state.lessonsDoc?.lessons || []).find(l => l.id === state.selectedLessonId);
    const calcName = state.hardware[getActiveLessonCalcId()]?.name || "Selected calculator";
    summaryEl.textContent = lesson
      ? `Prints the active Guided Lesson ("${lesson.title}" on ${calcName}) with its scenario, steps, and formulas.`
      : `Prints the active Guided Lessons workspace for ${calcName}.`;
  } else if (state.appMode === "progress") {
    summaryEl.textContent = "Prints the active Progress Hub, including achievements, per-calculator mastery, and the calculator matrix.";
  } else {
    const task = (state.tasksDoc?.tasks || []).find(t => t.id === state.selectedTaskId);
    const activeNames = getActiveCalculatorIds()
      .map(id => state.hardware[id]?.name || id)
      .join(", ");
    summaryEl.textContent = task
      ? `Prints the active Explore view for "${task.title}" (${activeNames}).`
      : `Prints the active Explore Tasks workspace (${activeNames}).`;
  }
}

function syncSettingsModalUI() {
  const prefCompareControl = document.getElementById("prefCompareControl");
  if (prefCompareControl) {
    prefCompareControl.querySelectorAll(".seg-btn").forEach(btn => {
      const active = Number(btn.dataset.prefCount) === state.compareCount;
      btn.classList.toggle("active", active);
      btn.setAttribute("aria-pressed", String(active));
    });
  }
  const prefSupportedOnly = document.getElementById("prefSupportedOnly");
  if (prefSupportedOnly) {
    prefSupportedOnly.checked = Boolean(state.supportedOnlyLessons);
  }
  const prefCalcSortMode = document.getElementById("prefCalcSortMode");
  if (prefCalcSortMode) {
    prefCalcSortMode.value = state.calcSortMode === "name" ? "name" : "brand";
  }
}

function resetUserPreferences() {
  try {
    window.localStorage.removeItem(PREFS_STORAGE_KEY);
  } catch (_) {
    // ignore storage errors
  }
  state.compareCount = 1;
  state.supportedOnlyLessons = true;
  state.calcSortMode = "brand";
  const sidebarToggle = document.getElementById("toggleLessonSupportedOnly");
  if (sidebarToggle) sidebarToggle.checked = true;
  saveUserPrefs();
  updateTopbarControls();
  syncSettingsModalUI();
  populateLessonFilters();
  renderSidebar();
  renderStage();
  renderLessonsSidebar();
  renderLessonStage();
  renderProgressHub();
  showToast("Reset workspace preferences to defaults.");
}

function showToast(msg) {
  const t = document.getElementById("toast");
  t.textContent = msg;
  t.classList.remove("hidden");
  clearTimeout(window.__toastTimer);
  window.__toastTimer = setTimeout(() => t.classList.add("hidden"), 4000);
}

init();
