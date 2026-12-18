/**
 * CalcRosetta — Modular Data-Driven Calculator Engine
 * Loads hardware layouts and procedure packs dynamically at runtime (no recompile needed).
 */
const state = {
  catalog: null,
  tasksDoc: null,
  hardware: {},     // id -> hardware json
  procedures: {},   // calc_id -> { task_id -> procedure }
  selectedCategory: "all",
  searchQuery: "",
  selectedTaskId: null,
  compareMode: true,
  activeSlots: ["hp15c", "hp42s"],
  stepIndex: {}     // slotIndex -> current step index (or -1 for "show all")
};

async function init() {
  await loadInitialData();
  if (state.tasksDoc.tasks.length > 0) {
    state.selectedTaskId = state.tasksDoc.tasks[0].id;
  }
  bindUI();
  renderSidebar();
  renderStage();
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

function bindUI() {
  document.getElementById("taskSearch").addEventListener("input", (e) => {
    state.searchQuery = e.target.value.toLowerCase();
    renderSidebar();
  });

  const compareBtn = document.getElementById("toggleCompareBtn");
  compareBtn.addEventListener("click", () => {
    state.compareMode = !state.compareMode;
    compareBtn.textContent = state.compareMode ? "Compare: Side-by-Side" : "View: Single Calculator";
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

function renderSidebar() {
  const catContainer = document.getElementById("categoryFilters");
  catContainer.innerHTML = "";
  const allChip = makeChip("All", "all");
  catContainer.appendChild(allChip);
  for (const c of state.tasksDoc.categories) {
    catContainer.appendChild(makeChip(c.label.split(" ")[0], c.id));
  }

  const list = document.getElementById("taskList");
  list.innerHTML = "";
  const filtered = state.tasksDoc.tasks.filter(t => {
    const catOk = state.selectedCategory === "all" || t.category === state.selectedCategory;
    const q = state.searchQuery;
    const textOk = !q || t.title.toLowerCase().includes(q) || t.summary.toLowerCase().includes(q) || (t.tags || []).some(tag => tag.toLowerCase().includes(q));
    return catOk && textOk;
  });

  for (const t of filtered) {
    const btn = document.createElement("button");
    btn.className = "task-item" + (t.id === state.selectedTaskId ? " active" : "");
    btn.innerHTML = `<div class="task-item-title">${t.title}</div><div class="task-item-cat">${t.category}</div>`;
    btn.onclick = () => {
      state.selectedTaskId = t.id;
      state.stepIndex = {}; // reset steppers to step 0
      renderSidebar();
      renderStage();
    };
    list.appendChild(btn);
  }
}

function makeChip(label, id) {
  const el = document.createElement("button");
  el.className = "chip" + (state.selectedCategory === id ? " active" : "");
  el.textContent = label;
  el.onclick = () => {
    state.selectedCategory = id;
    renderSidebar();
  };
  return el;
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
    renderStage();
  };
  header.appendChild(select);
  header.innerHTML += `<span class="paradigm-badge">${hw.paradigm}</span>`;
  // Re-attach select event since innerHTML overwrote it
  header.firstChild.replaceWith(select);
  card.appendChild(header);

  if (!proc) {
    card.innerHTML += `<div class="step-explain">No procedure pack loaded yet for <strong>${task.id}</strong> on ${hw.name}. Drop in a JSON procedure pack to add it!</div>`;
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
  const chassis = document.createElement("div");
  chassis.className = "chassis";
  chassis.style.background = hw.theme.body_bg;

  // LCD Display
  const lcd = document.createElement("div");
  lcd.className = "lcd";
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

  // Keys Grid
  const keypad = document.createElement("div");
  keypad.className = "keypad";
  keypad.style.gridTemplateColumns = `repeat(${hw.grid.columns}, 1fr)`;
  keypad.style.gridAutoRows = `${hw.grid.row_height_px || 52}px`;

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

    let aboveText = "", aboveColor = "#eab308";
    let belowText = "", belowColor = "#38bdf8";
    for (const [layerId, fnName] of Object.entries(k.shifts || {})) {
      const layer = hw.shift_layers[layerId];
      if (!layer) continue;
      if (layer.position === "above") { aboveText = fnName; aboveColor = layer.color; }
      if (layer.position === "below") { belowText = fnName; belowColor = layer.color; }
    }

    cell.innerHTML = `
      <div class="key-above" style="color:${aboveColor}">${aboveText}</div>
      <div class="key-main">${k.label}</div>
      ${belowText ? `<div class="key-below" style="color:${belowColor}">${belowText}</div>` : ""}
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
