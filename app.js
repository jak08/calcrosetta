/**
 * CalcRosetta — Modular Data-Driven Calculator Engine
 * Loads hardware layouts and procedure packs dynamically at runtime (no recompile needed).
 */
const state = {
  catalog: null,
  tasksDoc: null,
  hardware: {},     // id -> hardware json
  procedures: {},   // calc_id -> { task_id -> procedure }
  searchQuery: "",
  hideEmptyCategories: true,
  supportedOnly: false,
  expandedCategories: new Set(),
  searchCollapsedCategories: new Set(),
  selectedTaskId: null,
  compareMode: true,
  activeSlots: ["hp15c", "hp42s"],
  stepIndex: {}     // slotIndex -> current step index (or -1 for "show all")
};

async function init() {
  await loadInitialData();
  if (state.tasksDoc && state.tasksDoc.tasks.length > 0) {
    state.selectedTaskId = state.tasksDoc.tasks[0].id;
    initDefaultExpandedCategories();
  }
  bindUI();
  renderSidebar();
  renderStage();
}

function initDefaultExpandedCategories() {
  state.expandedCategories.clear();
  if (!state.tasksDoc || !state.tasksDoc.tasks.length) return;
  const activeTask = state.tasksDoc.tasks.find(t => t.id === state.selectedTaskId) || state.tasksDoc.tasks[0];
  if (activeTask) {
    state.expandedCategories.add(activeTask.category);
  }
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

    for (const c of catalog.calculators) {
      const hw = await (await fetch(c.hardware_file)).json();
      registerHardware(hw);
      for (const pf of c.procedure_files) {
        const pack = await (await fetch(pf)).json();
        registerProcedurePack(pack);
      }
    }
  } catch (err) {
    if (window.__CALC_ROSETTA_BUNDLE__) {
      const b = window.__CALC_ROSETTA_BUNDLE__;
      state.catalog = b.catalog;
      state.tasksDoc = b.tasks;
      Object.values(b.hardware).forEach(registerHardware);
      Object.values(b.procedures).forEach(packs => packs.forEach(registerProcedurePack));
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

function getActiveCalculatorIds() {
  const rawSlots = state.compareMode ? state.activeSlots : [state.activeSlots[0]];
  return [...new Set(rawSlots.filter(cid => Boolean(state.hardware[cid])))];
}

function getTaskSupportCount(taskId, activeCalcIds) {
  let count = 0;
  for (const cid of activeCalcIds) {
    if (state.procedures[cid] && state.procedures[cid][taskId]) count++;
  }
  return count;
}

function bindUI() {
  const searchInput = document.getElementById("taskSearch");
  const clearSearchBtn = document.getElementById("clearSearchBtn");
  const hideEmptyToggle = document.getElementById("toggleHideEmpty");
  const supportedOnlyToggle = document.getElementById("toggleSupportedOnly");
  const expandAllBtn = document.getElementById("expandAllBtn");
  const collapseAllBtn = document.getElementById("collapseAllBtn");

  hideEmptyToggle.checked = state.hideEmptyCategories;
  supportedOnlyToggle.checked = state.supportedOnly;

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

  hideEmptyToggle.addEventListener("change", (e) => {
    state.hideEmptyCategories = e.target.checked;
    renderSidebar();
  });

  supportedOnlyToggle.addEventListener("change", (e) => {
    state.supportedOnly = e.target.checked;
    renderSidebar();
  });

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

  const compareBtn = document.getElementById("toggleCompareBtn");
  compareBtn.addEventListener("click", () => {
    state.compareMode = !state.compareMode;
    compareBtn.textContent = state.compareMode ? "Compare: Side-by-Side" : "View: Single Calculator";
    renderSidebar();
    renderStage();
  });

  document.getElementById("packUploader").addEventListener("change", async (e) => {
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
        } else if (json.tasks && json.categories) {
          state.tasksDoc = json;
          initDefaultExpandedCategories();
          loaded++;
        }
      } catch (err) {
        showToast(`Failed to parse ${file.name}: ${err.message}`);
      }
    }
    if (loaded > 0) {
      showToast(`Loaded ${loaded} local JSON pack(s) dynamically — no rebuild needed!`);
      renderSidebar();
      renderStage();
    }
    e.target.value = "";
  });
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

function categoryMatchesTokens(category, tokens) {
  if (tokens.length === 0) return true;
  const haystack = [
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
  const hasSearch = tokens.length > 0;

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

    if (visibleTasks.length === 0) {
      if (state.hideEmptyCategories) continue;
      if (hasSearch && !categoryMatchesTokens(cat, tokens)) continue;
    }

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

    if (hasSearch || state.supportedOnly || state.hideEmptyCategories) {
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
          state.hideEmptyCategories = false;
          document.getElementById("toggleSupportedOnly").checked = false;
          document.getElementById("toggleHideEmpty").checked = false;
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
          state.expandedCategories.add(category.id);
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
  const slots = state.compareMode ? state.activeSlots : [state.activeSlots[0]];
  slots.forEach((calcId, slotIdx) => {
    grid.appendChild(renderCalculatorCard(calcId, slotIdx, task));
  });
}

function renderCalculatorCard(calcId, slotIdx, task) {
  const hw = state.hardware[calcId];
  const proc = (state.procedures[calcId] || {})[task.id];
  if (state.stepIndex[slotIdx] === undefined) state.stepIndex[slotIdx] = 0;
  const curStepIdx = state.stepIndex[slotIdx];

  const card = document.createElement("div");
  card.className = "calc-card";

  // Header with calculator switcher
  const header = document.createElement("div");
  header.className = "calc-card-header";
  const select = document.createElement("select");
  select.className = "calc-select";
  Object.values(state.hardware).forEach(h => {
    const opt = document.createElement("option");
    opt.value = h.id;
    opt.textContent = `${h.name} (${h.brand})`;
    if (h.id === calcId) opt.selected = true;
    select.appendChild(opt);
  });
  select.onchange = (e) => {
    state.activeSlots[slotIdx] = e.target.value;
    state.stepIndex[slotIdx] = 0;
    renderSidebar();
    renderStage();
  };
  const badge = document.createElement("span");
  badge.className = "paradigm-badge";
  badge.textContent = hw.paradigm;
  header.append(select, badge);
  card.appendChild(header);

  if (!proc) {
    const missing = document.createElement("div");
    missing.className = "step-explain";
    missing.innerHTML = `No procedure pack loaded yet for <strong>${task.id}</strong> on ${hw.name}. Drop in a JSON procedure pack to add it!`;
    card.appendChild(missing);
    card.appendChild(renderKeypad(hw, null, null));
    return card;
  }

  const steps = proc.steps;
  const activeStep = steps[curStepIdx] || steps[0];

  // Stepper Controls
  const stepper = document.createElement("div");
  stepper.className = "stepper-bar";
  const controls = document.createElement("div");
  controls.className = "step-controls";

  const prevBtn = document.createElement("button");
  prevBtn.className = "step-btn";
  prevBtn.textContent = "← Prev";
  prevBtn.disabled = curStepIdx <= 0;
  prevBtn.onclick = () => { state.stepIndex[slotIdx] = curStepIdx - 1; renderStage(); };

  const nextBtn = document.createElement("button");
  nextBtn.className = "step-btn";
  nextBtn.textContent = "Next →";
  nextBtn.disabled = curStepIdx >= steps.length - 1;
  nextBtn.onclick = () => { state.stepIndex[slotIdx] = curStepIdx + 1; renderStage(); };

  controls.append(prevBtn, nextBtn);
  stepper.appendChild(controls);

  const counter = document.createElement("div");
  counter.className = "step-counter";
  counter.textContent = `Step ${curStepIdx + 1} of ${steps.length}`;
  stepper.appendChild(counter);
  card.appendChild(stepper);

  // Step pills
  const strip = document.createElement("div");
  strip.className = "step-strip";
  steps.forEach((s, i) => {
    const pill = document.createElement("button");
    pill.className = "step-pill" +
      (i === curStepIdx ? " active" : "") +
      (s.type === "input" ? " type-input" : "") +
      (s.type === "menu_select" ? " type-menu" : "");
    pill.textContent = formatStepBadge(s, hw);
    pill.onclick = () => { state.stepIndex[slotIdx] = i; renderStage(); };
    strip.appendChild(pill);
  });
  card.appendChild(strip);

  // Explanation box
  const exp = document.createElement("div");
  exp.className = "step-explain";
  exp.innerHTML = `<strong>${formatStepBadge(activeStep, hw)}:</strong> ${activeStep.explain || ""}`;
  card.appendChild(exp);

  // Physical Keypad + LCD
  card.appendChild(renderKeypad(hw, proc, activeStep));

  // Result state & Notes
  if (proc.result_state || proc.notes) {
    const meta = document.createElement("div");
    meta.className = "meta-box";
    let html = "";
    if (proc.result_state) {
      const pairs = Object.entries(proc.result_state).map(([k, v]) => `<strong>${k}:</strong> ${v}`).join(" &nbsp;|&nbsp; ");
      html += `<h4>Result State</h4><div style="margin-bottom:6px">${pairs}</div>`;
    }
    if (proc.notes) {
      html += `<div style="color:#94a3b8">${proc.notes}</div>`;
    }
    meta.innerHTML = html;
    card.appendChild(meta);
  }

  // Hidden Register Map
  if (hw.register_map && hw.register_map.length > 0) {
    const usedRegs = new Set(proc.hidden_registers_used || []);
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

  return card;
}

function formatStepBadge(step, hw) {
  if (step.type === "input") return `[${step.label}]`;
  if (step.type === "menu_select") return `MENU: ${step.menu_label}`;
  if (step.type === "note") return step.label || "Note";
  const key = hw.keys.find(k => k.id === step.key_id);
  const base = key ? key.label : step.key_id;
  if (step.shift && step.function) return `${hw.shift_layers[step.shift]?.label || step.shift} ${step.function}`;
  return base;
}

function renderKeypad(hw, proc, activeStep) {
  const dims = hw.dimensions || {};
  const orientation = dims.orientation ||
    (dims.width_mm && dims.height_mm && dims.width_mm > dims.height_mm ? "landscape" : "portrait");
  const defaultMaxWidth = orientation === "landscape" ? 640 : 390;
  const maxWidthPx = dims.max_width_px || defaultMaxWidth;

  const chassis = document.createElement("div");
  chassis.className = "chassis";
  chassis.dataset.orientation = orientation;
  chassis.style.background = hw.theme.body_bg;
  chassis.style.maxWidth = `${maxWidthPx}px`;

  // LCD Display
  const lcd = document.createElement("div");
  lcd.className = "lcd";
  lcd.dataset.type = hw.display.type || "7-segment";
  lcd.dataset.lines = String(hw.display.lines || 1);
  const lcdText = document.createElement("div");
  lcdText.className = "lcd-text";
  lcdText.textContent = (activeStep && activeStep.lcd_preview) ? activeStep.lcd_preview : (hw.display.default_text || "0.0000");
  lcd.appendChild(lcdText);

  if (hw.display.has_soft_menus) {
    const menuBar = document.createElement("div");
    menuBar.className = "lcd-softmenu";
    const row = (activeStep && activeStep.menu_row) ? activeStep.menu_row : ["", "", "", "", "", ""];
    for (let i = 0; i < (hw.display.soft_menu_slots || 6); i++) {
      const slot = document.createElement("div");
      const isTarget = activeStep && activeStep.type === "menu_select" && activeStep.menu_index === i;
      slot.className = "soft-slot" + (isTarget ? " active-menu" : "");
      slot.textContent = row[i] || "·";
      menuBar.appendChild(slot);
    }
    lcd.appendChild(menuBar);
  }
  chassis.appendChild(lcd);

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
    cell.className = "key-cell";
    if (k.style) cell.classList.add(`key-style-${k.style}`);
    cell.style.background = hw.theme.key_bg;
    cell.style.color = hw.theme.key_text;
    cell.style.gridRow = `${k.row} / span ${k.row_span || 1}`;
    cell.style.gridColumn = `${k.col} / span ${k.col_span || 1}`;

    if (allUsedKeys.has(k.id)) cell.classList.add("key-highlight-used");
    if (activeStep && activeStep.key_id === k.id) cell.classList.add("key-highlight-active");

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
    keypad.appendChild(cell);
  }

  chassis.appendChild(keypad);
  return chassis;
}

function showToast(msg) {
  const t = document.getElementById("toast");
  t.textContent = msg;
  t.classList.remove("hidden");
  clearTimeout(window.__toastTimer);
  window.__toastTimer = setTimeout(() => t.classList.add("hidden"), 4000);
}

init();
