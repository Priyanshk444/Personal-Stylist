import {
  getAllItems,
  addItem,
  deleteItem,
  clearAndImportItems,
  compressImage
} from "./db.js";
import {
  DEFAULT_GEMINI_MODEL,
  normalizeModelId,
  analyzeGarmentImage,
  testGeminiApiKey,
  generateOutfitRecommendations,
  fetchAvailableGeminiModels
} from "./gemini.js";
import {
  getWeatherForCity,
  filterWardrobeForContext
} from "./weather.js";

const HOME_CITY_KEY = "wardrobe_home_city";
const GEMINI_API_KEY_STORAGE_KEY = "wardrobe_gemini_api_key";
const GEMINI_MODEL_STORAGE_KEY = "wardrobe_gemini_model_id";

const state = {
  items: [],
  activeTab: "wardrobe",
  activeCategory: "all",
  selectedItemId: null,
  pendingImageBase64: "",
  styleBrief: {
    occasion: "Coffee / Casual",
    formalityMin: 2,
    formalityMax: 2,
    indoorAC: false,
    goingLocally: true,
    timing: "Right Now",
    destinationCity: "",
    mode: "Single Outfit",
    commute: "Cab / Car",
    vibe: "Effortless & Neutral",
    anchorItemId: null,
    note: ""
  }
};

const els = {
  headerTitle: document.getElementById("header-title"),
  headerSubtitle: document.getElementById("header-subtitle"),
  statusToast: document.getElementById("status-toast"),

  viewWardrobe: document.getElementById("view-wardrobe"),
  viewStyleMe: document.getElementById("view-style-me"),
  viewSettings: document.getElementById("view-settings"),

  categoryPills: document.querySelectorAll(".cat-pill"),
  wardrobeGrid: document.getElementById("wardrobe-grid"),
  wardrobeEmpty: document.getElementById("wardrobe-empty"),
  fabAddItem: document.getElementById("fab-add-item"),
  navTabs: document.querySelectorAll(".nav-tab"),

  modalAddItem: document.getElementById("modal-add-item"),
  btnCloseAdd: document.getElementById("btn-close-add"),
  formAddItem: document.getElementById("form-add-item"),
  inputPhoto: document.getElementById("input-photo"),
  photoPreviewPlaceholder: document.getElementById("photo-preview-placeholder"),
  photoPreviewImg: document.getElementById("photo-preview-img"),
  aiAnalyzingBanner: document.getElementById("ai-analyzing-banner"),
  aiAnalyzingText: document.getElementById("ai-analyzing-text"),
  btnCancelAi: document.getElementById("btn-cancel-ai"),
  aiNoticeBanner: document.getElementById("ai-notice-banner"),
  inputName: document.getElementById("input-name"),
  inputCat: document.getElementById("input-cat"),
  inputFit: document.getElementById("input-fit"),
  inputColor: document.getElementById("input-color"),
  inputColorRole: document.getElementById("input-color-role"),
  inputTexture: document.getElementById("input-texture"),
  inputDescription: document.getElementById("input-description"),
  inputWarmth: document.getElementById("input-warmth"),
  inputFormality: document.getElementById("input-formality"),
  inputRainSafe: document.getElementById("input-rain-safe"),

  modalDetail: document.getElementById("modal-detail"),
  btnCloseDetail: document.getElementById("btn-close-detail"),
  detailTitle: document.getElementById("detail-title"),
  detailImage: document.getElementById("detail-image"),
  detailNoImage: document.getElementById("detail-no-image"),
  detailBadges: document.getElementById("detail-badges"),
  detailCat: document.getElementById("detail-cat"),
  detailFit: document.getElementById("detail-fit"),
  detailTexture: document.getElementById("detail-texture"),
  detailWearCount: document.getElementById("detail-wear-count"),
  detailWarmth: document.getElementById("detail-warmth"),
  detailFormality: document.getElementById("detail-formality"),
  detailDescription: document.getElementById("detail-description"),
  btnDeleteItem: document.getElementById("btn-delete-item"),

  inputHomeCity: document.getElementById("input-home-city"),
  btnSaveCity: document.getElementById("btn-save-city"),
  inputGeminiKey: document.getElementById("input-gemini-key"),
  inputGeminiModel: document.getElementById("input-gemini-model"),
  btnRefreshModels: document.getElementById("btn-refresh-models"),
  btnSaveGemini: document.getElementById("btn-save-gemini"),
  btnTestGemini: document.getElementById("btn-test-gemini"),
  geminiTestStatus: document.getElementById("gemini-test-status"),
  geminiTestMessage: document.getElementById("gemini-test-message"),
  btnExportJson: document.getElementById("btn-export-json"),
  btnImportJson: document.getElementById("btn-import-json"),
  inputImportFile: document.getElementById("input-import-file"),

  occasionChips: document.querySelectorAll(".occasion-chip"),
  btnLocalYes: document.getElementById("btn-local-yes"),
  btnLocalNo: document.getElementById("btn-local-no"),
  styleLocalPanel: document.getElementById("style-local-panel"),
  styleAwayPanel: document.getElementById("style-away-panel"),
  styleHomeCityHint: document.getElementById("style-home-city-hint"),
  timingChips: document.querySelectorAll(".timing-chip"),
  inputDestinationCity: document.getElementById("input-destination-city"),
  modeChips: document.querySelectorAll(".mode-chip"),
  commuteChips: document.querySelectorAll(".commute-chip"),
  vibeChips: document.querySelectorAll(".vibe-chip"),
  btnPickAnchor: document.getElementById("btn-pick-anchor"),
  btnClearAnchor: document.getElementById("btn-clear-anchor"),
  inputStyleNote: document.getElementById("input-style-note"),
  btnRunPrefilter: document.getElementById("btn-run-prefilter"),
  styleResultsPanel: document.getElementById("style-results-panel"),
  weatherSummaryPill: document.getElementById("weather-summary-pill"),
  shortlistCountPill: document.getElementById("shortlist-count-pill"),
  weatherErrorBanner: document.getElementById("weather-error-banner"),
  outfitLoadingBanner: document.getElementById("outfit-loading-banner"),
  outfitErrorBanner: document.getElementById("outfit-error-banner"),
  outfitCardsList: document.getElementById("outfit-cards-list"),
  completeOutfitCard: document.getElementById("complete-outfit-card"),
  completeMissingItem: document.getElementById("complete-missing-item"),
  completeMissingReason: document.getElementById("complete-missing-reason"),
  debugShortlistBadge: document.getElementById("debug-shortlist-badge"),
  debugShortlistJson: document.getElementById("debug-shortlist-json"),

  modalAnchorPicker: document.getElementById("modal-anchor-picker"),
  btnCloseAnchor: document.getElementById("btn-close-anchor"),
  anchorPickerList: document.getElementById("anchor-picker-list")
};

let toastTimer = null;

function showToast(message) {
  if (!els.statusToast) return;
  els.statusToast.textContent = message;
  els.statusToast.classList.remove("hidden");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    els.statusToast.classList.add("hidden");
  }, 2400);
}

function getFilteredItems() {
  if (state.activeCategory === "all") {
    return state.items;
  }
  return state.items.filter((item) => item.cat === state.activeCategory);
}

function updateHeader() {
  if (state.activeTab === "wardrobe") {
    const filtered = getFilteredItems();
    els.headerTitle.textContent = "Wardrobe";
    els.headerSubtitle.textContent =
      state.activeCategory === "all"
        ? `${state.items.length} ${state.items.length === 1 ? "item" : "items"}`
        : `${filtered.length} of ${state.items.length} items`;
  } else if (state.activeTab === "style-me") {
    els.headerTitle.textContent = "Style Me";
    els.headerSubtitle.textContent = "Outfit Generator";
  } else {
    els.headerTitle.textContent = "Settings";
    els.headerSubtitle.textContent = "Preferences & Backup";
  }
}

function setActiveTab(tab) {
  state.activeTab = tab;

  els.viewWardrobe.classList.toggle("hidden", tab !== "wardrobe");
  els.viewStyleMe.classList.toggle("hidden", tab !== "style-me");
  els.viewSettings.classList.toggle("hidden", tab !== "settings");
  els.fabAddItem.classList.toggle("hidden", tab !== "wardrobe");

  els.navTabs.forEach((btn) => {
    const isActive = btn.dataset.tab === tab;
    btn.classList.toggle("text-white", isActive);
    btn.classList.toggle("text-zinc-500", !isActive);
  });

  if (tab === "style-me") {
    refreshStyleHomeCityHint();
  }

  updateHeader();
}

function setActiveCategory(cat) {
  state.activeCategory = cat;

  els.categoryPills.forEach((pill) => {
    const isActive = pill.dataset.cat === cat;
    pill.classList.toggle("bg-white", isActive);
    pill.classList.toggle("text-zinc-950", isActive);
    pill.classList.toggle("bg-zinc-900", !isActive);
    pill.classList.toggle("text-zinc-300", !isActive);
    pill.classList.toggle("border", !isActive);
    pill.classList.toggle("border-zinc-800", !isActive);
  });

  renderWardrobeGrid();
  updateHeader();
}

function createBadge(text, extraClass = "bg-zinc-800 text-zinc-200") {
  const span = document.createElement("span");
  span.className = `inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-medium ${extraClass}`;
  span.textContent = text;
  return span;
}

function renderWardrobeGrid() {
  const items = getFilteredItems();
  els.wardrobeGrid.innerHTML = "";

  if (items.length === 0) {
    els.wardrobeEmpty.classList.remove("hidden");
    return;
  }

  els.wardrobeEmpty.classList.add("hidden");

  for (const item of items) {
    const card = document.createElement("button");
    card.type = "button";
    card.className =
      "text-left rounded-2xl bg-zinc-900/80 border border-zinc-800 overflow-hidden hover:border-zinc-600 active:scale-[0.99] transition-all flex flex-col";
    card.addEventListener("click", () => openDetailModal(item.id));

    const mediaWrap = document.createElement("div");
    mediaWrap.className = "aspect-[4/5] w-full bg-zinc-900 relative overflow-hidden flex items-center justify-center";

    if (item.imageBase64) {
      const img = document.createElement("img");
      img.src = item.imageBase64;
      img.alt = item.name;
      img.className = "w-full h-full object-cover";
      mediaWrap.appendChild(img);
    } else {
      const placeholder = document.createElement("span");
      placeholder.className = "text-xs text-zinc-500";
      placeholder.textContent = "No photo";
      mediaWrap.appendChild(placeholder);
    }

    const wearPill = document.createElement("span");
    wearPill.className =
      "absolute top-2 right-2 px-2 py-0.5 rounded-full text-[10px] font-medium bg-black/75 text-zinc-200 backdrop-blur-sm";
    wearPill.textContent = `${item.wearCount} ${item.wearCount === 1 ? "wear" : "wears"}`;
    mediaWrap.appendChild(wearPill);

    const body = document.createElement("div");
    body.className = "p-2.5 space-y-1.5 flex-1 flex flex-col justify-between";

    const title = document.createElement("p");
    title.className = "text-xs font-semibold text-zinc-100 truncate";
    title.textContent = item.name;

    const metaRow = document.createElement("div");
    metaRow.className = "flex items-center justify-between gap-1";
    metaRow.appendChild(createBadge(item.color || "Unspecified", "bg-zinc-800 text-zinc-200 border border-zinc-700"));

    const catText = document.createElement("span");
    catText.className = "text-[10px] uppercase tracking-wider text-zinc-500";
    catText.textContent = item.cat;
    metaRow.appendChild(catText);

    body.appendChild(title);
    body.appendChild(metaRow);

    card.appendChild(mediaWrap);
    card.appendChild(body);
    els.wardrobeGrid.appendChild(card);
  }
}

let activeAnalyzeController = null;

function setAnalyzingBannerVisible(visible, text = "Analyzing garment...") {
  if (els.aiAnalyzingText) {
    els.aiAnalyzingText.textContent = text;
  }
  els.aiAnalyzingBanner.hidden = !visible;
  els.aiAnalyzingBanner.classList.toggle("hidden", !visible);
}

function cancelActiveAnalysis() {
  if (activeAnalyzeController) {
    activeAnalyzeController.abort();
    activeAnalyzeController = null;
  }
  setAnalyzingBannerVisible(false);
}

function openAddModal() {
  cancelActiveAnalysis();
  state.pendingImageBase64 = "";
  els.formAddItem.reset();
  els.photoPreviewImg.src = "";
  els.photoPreviewImg.classList.add("hidden");
  els.photoPreviewPlaceholder.classList.remove("hidden");
  els.aiNoticeBanner.classList.add("hidden");
  els.aiNoticeBanner.textContent = "";
  els.modalAddItem.classList.remove("hidden");
}

function closeAddModal() {
  cancelActiveAnalysis();
  els.modalAddItem.classList.add("hidden");
}

function openDetailModal(itemId) {
  const item = state.items.find((entry) => entry.id === itemId);
  if (!item) return;

  state.selectedItemId = item.id;
  els.detailTitle.textContent = item.name;

  if (item.imageBase64) {
    els.detailImage.src = item.imageBase64;
    els.detailImage.alt = item.name;
    els.detailImage.classList.remove("hidden");
    els.detailNoImage.classList.add("hidden");
  } else {
    els.detailImage.src = "";
    els.detailImage.classList.add("hidden");
    els.detailNoImage.classList.remove("hidden");
  }

  els.detailBadges.innerHTML = "";
  els.detailBadges.appendChild(createBadge(item.color || "No color", "bg-zinc-800 text-zinc-100 border border-zinc-700"));
  els.detailBadges.appendChild(createBadge(`Role: ${item.colorRole}`, "bg-zinc-900 text-zinc-300 border border-zinc-800"));
  if (item.rainSafe) {
    els.detailBadges.appendChild(createBadge("Rain Safe", "bg-sky-500/15 text-sky-300 border border-sky-500/30"));
  }

  els.detailCat.textContent = item.cat;
  els.detailFit.textContent = item.fit;
  els.detailTexture.textContent = item.texture || "—";
  els.detailWearCount.textContent = String(item.wearCount ?? 0);
  els.detailWarmth.textContent = `${item.warmth} / 5`;
  els.detailFormality.textContent = `${item.formality} / 5`;
  els.detailDescription.textContent = item.description || "—";

  els.modalDetail.classList.remove("hidden");
}

function closeDetailModal() {
  state.selectedItemId = null;
  els.modalDetail.classList.add("hidden");
}

function showAiNotice(message) {
  els.aiNoticeBanner.textContent = message;
  els.aiNoticeBanner.classList.remove("hidden");
}

function populateGarmentForm(tags) {
  if (tags.name) els.inputName.value = tags.name;
  if (tags.cat) els.inputCat.value = tags.cat;
  if (tags.fit) els.inputFit.value = tags.fit;
  if (tags.color) els.inputColor.value = tags.color;
  if (tags.colorRole) els.inputColorRole.value = tags.colorRole;
  if (typeof tags.texture === "string") els.inputTexture.value = tags.texture;
  if (typeof tags.description === "string") els.inputDescription.value = tags.description;
  if (tags.warmth) els.inputWarmth.value = String(tags.warmth);
  if (tags.formality) els.inputFormality.value = String(tags.formality);
  els.inputRainSafe.checked = Boolean(tags.rainSafe);
}

async function handlePhotoSelected(event) {
  const file = event.target.files?.[0];
  if (!file) return;

  cancelActiveAnalysis();
  els.aiNoticeBanner.classList.add("hidden");
  els.aiNoticeBanner.textContent = "";

  let compressed = "";
  try {
    compressed = await compressImage(file, 600, 0.75);
    state.pendingImageBase64 = compressed;
    els.photoPreviewImg.src = compressed;
    els.photoPreviewImg.classList.remove("hidden");
    els.photoPreviewPlaceholder.classList.add("hidden");
  } catch (err) {
    console.error("Image compression failed:", err);
    showToast("Could not process image");
    return;
  }

  const apiKey = (localStorage.getItem(GEMINI_API_KEY_STORAGE_KEY) || "").trim();
  const rawModel = localStorage.getItem(GEMINI_MODEL_STORAGE_KEY) || DEFAULT_GEMINI_MODEL;
  const modelId = normalizeModelId(rawModel);

  if (!apiKey) {
    showAiNotice("No Gemini API key configured — fill garment fields manually.");
    return;
  }

  const controller = new AbortController();
  activeAnalyzeController = controller;
  setAnalyzingBannerVisible(true, `Analyzing garment (${modelId})...`);

  try {
    const tags = await analyzeGarmentImage(compressed, apiKey, modelId, controller.signal);
    if (activeAnalyzeController !== controller) return;
    populateGarmentForm(tags);
    showToast("Tags populated by AI");
  } catch (err) {
    if (err?.name === "AbortError") {
      showAiNotice("AI tagging skipped — fill garment fields manually.");
      return;
    }
    console.warn("Gemini auto-tagging failed:", err);
    showAiNotice(`Auto-tagging unavailable (${err.message}). You can fill fields manually.`);
  } finally {
    if (activeAnalyzeController === controller) {
      activeAnalyzeController = null;
      setAnalyzingBannerVisible(false);
    }
  }
}

async function handleAddSubmit(event) {
  event.preventDefault();
  const formData = new FormData(els.formAddItem);

  const newItem = {
    name: formData.get("name"),
    cat: formData.get("cat"),
    color: formData.get("color"),
    colorRole: formData.get("colorRole"),
    fit: formData.get("fit"),
    texture: formData.get("texture"),
    description: formData.get("description"),
    warmth: Number(formData.get("warmth")),
    formality: Number(formData.get("formality")),
    rainSafe: formData.get("rainSafe") === "on",
    wearCount: 0,
    lastWorn: null,
    imageBase64: state.pendingImageBase64
  };

  try {
    const saved = await addItem(newItem);
    state.items.unshift(saved);
    closeAddModal();
    renderWardrobeGrid();
    updateHeader();
    showToast("Garment saved");
  } catch (err) {
    console.error("Failed to save garment:", err);
    showToast("Save failed");
  }
}

async function handleDeleteSelected() {
  if (!state.selectedItemId) return;
  try {
    await deleteItem(state.selectedItemId);
    state.items = state.items.filter((item) => item.id !== state.selectedItemId);
    closeDetailModal();
    renderWardrobeGrid();
    updateHeader();
    showToast("Garment deleted");
  } catch (err) {
    console.error("Failed to delete garment:", err);
    showToast("Delete failed");
  }
}

function ensureModelOption(modelId) {
  const cleanId = normalizeModelId(modelId);
  const exists = Array.from(els.inputGeminiModel.options).some((opt) => opt.value === cleanId);
  if (!exists) {
    const opt = document.createElement("option");
    opt.value = cleanId;
    opt.textContent = cleanId;
    els.inputGeminiModel.appendChild(opt);
  }
  els.inputGeminiModel.value = cleanId;
}

function populateModelSelect(models, preferredModelId) {
  const current = normalizeModelId(preferredModelId || els.inputGeminiModel.value);
  els.inputGeminiModel.innerHTML = "";

  for (const model of models) {
    const opt = document.createElement("option");
    opt.value = model.id;
    opt.textContent = model.displayName && model.displayName !== model.id
      ? `${model.displayName} (${model.id})`
      : model.id;
    els.inputGeminiModel.appendChild(opt);
  }

  ensureModelOption(current);
}

async function refreshAvailableModels(apiKey, { silent = false } = {}) {
  const key = String(apiKey || els.inputGeminiKey.value || "").trim();
  if (!key) {
    if (!silent && els.geminiTestMessage) {
      els.geminiTestMessage.textContent = "Enter your API key first to load your plan's models.";
      els.geminiTestMessage.classList.remove("hidden");
    }
    return;
  }

  if (els.btnRefreshModels) {
    els.btnRefreshModels.disabled = true;
    els.btnRefreshModels.textContent = "Loading...";
  }

  try {
    const models = await fetchAvailableGeminiModels(key);
    if (models.length > 0) {
      populateModelSelect(models, els.inputGeminiModel.value);
      if (!silent && els.geminiTestMessage) {
        els.geminiTestMessage.textContent = `Loaded ${models.length} available models for your API key.`;
        els.geminiTestMessage.classList.remove("hidden");
      }
      if (!silent) {
        showToast(`Found ${models.length} models`);
      }
    }
  } catch (err) {
    console.warn("Could not fetch available Gemini models:", err);
    if (!silent && els.geminiTestMessage) {
      els.geminiTestMessage.textContent = `Could not load models: ${err.message}`;
      els.geminiTestMessage.classList.remove("hidden");
    }
  } finally {
    if (els.btnRefreshModels) {
      els.btnRefreshModels.disabled = false;
      els.btnRefreshModels.textContent = "Refresh Models";
    }
  }
}

function loadSettings() {
  const savedCity = localStorage.getItem(HOME_CITY_KEY) || "";
  els.inputHomeCity.value = savedCity;

  const savedKey = localStorage.getItem(GEMINI_API_KEY_STORAGE_KEY) || "";
  const savedModel = localStorage.getItem(GEMINI_MODEL_STORAGE_KEY) || DEFAULT_GEMINI_MODEL;
  els.inputGeminiKey.value = savedKey;
  ensureModelOption(savedModel);

  if (savedKey.trim()) {
    refreshAvailableModels(savedKey, { silent: true });
  }
}

function handleSaveCity() {
  const city = els.inputHomeCity.value.trim();
  localStorage.setItem(HOME_CITY_KEY, city);
  showToast(city ? `Saved ${city}` : "City cleared");
}

function setGeminiStatusBadge(stateType, text) {
  els.geminiTestStatus.textContent = text;
  els.geminiTestStatus.className = "shrink-0 px-2.5 py-0.5 rounded-full text-[11px] font-medium border";

  if (stateType === "success") {
    els.geminiTestStatus.classList.add("bg-emerald-500/15", "text-emerald-300", "border-emerald-500/30");
  } else if (stateType === "error") {
    els.geminiTestStatus.classList.add("bg-red-500/15", "text-red-300", "border-red-500/30");
  } else {
    els.geminiTestStatus.classList.add("bg-zinc-800", "text-zinc-300", "border-zinc-700");
  }
}

function handleSaveGeminiSettings() {
  const key = els.inputGeminiKey.value.trim();
  const model = normalizeModelId(els.inputGeminiModel.value);
  ensureModelOption(model);

  localStorage.setItem(GEMINI_API_KEY_STORAGE_KEY, key);
  localStorage.setItem(GEMINI_MODEL_STORAGE_KEY, model);
  if (els.geminiTestMessage) {
    els.geminiTestMessage.textContent = `Saved model: ${model}`;
    els.geminiTestMessage.classList.remove("hidden");
  }
  showToast(key ? "AI settings saved" : "API key cleared");
  if (key) {
    refreshAvailableModels(key, { silent: true });
  }
}

async function handleTestGeminiKey() {
  const key = els.inputGeminiKey.value.trim();
  const model = normalizeModelId(els.inputGeminiModel.value);
  els.inputGeminiModel.value = model;

  localStorage.setItem(GEMINI_API_KEY_STORAGE_KEY, key);
  localStorage.setItem(GEMINI_MODEL_STORAGE_KEY, model);

  if (!key) {
    setGeminiStatusBadge("error", "Missing Key");
    if (els.geminiTestMessage) {
      els.geminiTestMessage.textContent = "Enter your Google AI Studio API key first.";
      els.geminiTestMessage.classList.remove("hidden");
    }
    return;
  }

  els.btnTestGemini.disabled = true;
  setGeminiStatusBadge("testing", "Testing...");
  if (els.geminiTestMessage) {
    els.geminiTestMessage.classList.add("hidden");
  }
  try {
    await testGeminiApiKey(key, model);
    setGeminiStatusBadge("success", "Connected");
    if (els.geminiTestMessage) {
      els.geminiTestMessage.textContent = `Verified connection to ${model}.`;
      els.geminiTestMessage.classList.remove("hidden");
    }
  } catch (err) {
    console.warn("Gemini API key test failed:", err);
    setGeminiStatusBadge("error", "Error");
    if (els.geminiTestMessage) {
      els.geminiTestMessage.textContent = `${model}: ${err.message}`;
      els.geminiTestMessage.classList.remove("hidden");
    }
  } finally {
    els.btnTestGemini.disabled = false;
  }
}

async function handleExportJson() {
  try {
    const items = await getAllItems();
    const payload = {
      exportedAt: new Date().toISOString(),
      homeCity: localStorage.getItem(HOME_CITY_KEY) || "",
      items
    };
    const json = JSON.stringify(payload, null, 2);
    const blob = new Blob([json], { type: "application/json" });
    const url = URL.createObjectURL(blob);

    const dateTag = new Date().toISOString().slice(0, 10);
    const link = document.createElement("a");
    link.href = url;
    link.download = `wardrobe-backup-${dateTag}.json`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);

    showToast(`Exported ${items.length} items`);
  } catch (err) {
    console.error("Export failed:", err);
    showToast("Export failed");
  }
}

async function handleImportJson(event) {
  const file = event.target.files?.[0];
  event.target.value = "";
  if (!file) return;

  try {
    const text = await file.text();
    const parsed = JSON.parse(text);
    const importedItems = Array.isArray(parsed) ? parsed : parsed?.items;

    if (!Array.isArray(importedItems)) {
      throw new Error("Invalid wardrobe backup format");
    }

    const saved = await clearAndImportItems(importedItems);
    if (typeof parsed?.homeCity === "string") {
      localStorage.setItem(HOME_CITY_KEY, parsed.homeCity);
      els.inputHomeCity.value = parsed.homeCity;
    }

    state.items = saved;
    renderWardrobeGrid();
    updateHeader();
    showToast(`Imported ${saved.length} items`);
  } catch (err) {
    console.error("Import failed:", err);
    showToast("Invalid JSON backup");
  }
}

function registerServiceWorker() {
  if ("serviceWorker" in navigator) {
    let hadController = Boolean(navigator.serviceWorker.controller);
    let reloading = false;
    navigator.serviceWorker.addEventListener("controllerchange", () => {
      if (!hadController || reloading) return;
      reloading = true;
      window.location.reload();
    });

    window.addEventListener("load", () => {
      navigator.serviceWorker
        .register("./sw.js", { updateViaCache: "none" })
        .then((reg) => reg.update().catch(() => {}))
        .catch((err) => {
          console.warn("Service worker registration failed:", err);
        });
    });
  }
}

function setChipGroupActive(nodes, matchFn) {
  nodes.forEach((node) => {
    const isActive = matchFn(node);
    node.classList.toggle("bg-white", isActive);
    node.classList.toggle("text-zinc-950", isActive);
    node.classList.toggle("border-white", isActive);
    node.classList.toggle("bg-zinc-900", !isActive);
    node.classList.toggle("text-zinc-300", !isActive);
    node.classList.toggle("border-zinc-800", !isActive);
  });
}

function refreshStyleHomeCityHint() {
  const city = (localStorage.getItem(HOME_CITY_KEY) || "").trim();
  els.styleHomeCityHint.textContent = city
    ? `Using Home City: ${city}`
    : "No Home City set — configure one in Settings or toggle No to enter a city.";
}

function setGoingLocally(isLocal) {
  state.styleBrief.goingLocally = isLocal;
  els.styleLocalPanel.classList.toggle("hidden", !isLocal);
  els.styleAwayPanel.classList.toggle("hidden", isLocal);

  els.btnLocalYes.classList.toggle("bg-white", isLocal);
  els.btnLocalYes.classList.toggle("text-zinc-950", isLocal);
  els.btnLocalYes.classList.toggle("text-zinc-400", !isLocal);

  els.btnLocalNo.classList.toggle("bg-white", !isLocal);
  els.btnLocalNo.classList.toggle("text-zinc-950", !isLocal);
  els.btnLocalNo.classList.toggle("text-zinc-400", isLocal);

  refreshStyleHomeCityHint();
}

function updateAnchorButtonUI() {
  const anchor = state.items.find((item) => item.id === state.styleBrief.anchorItemId);
  if (anchor) {
    els.btnPickAnchor.textContent = `Anchor: ${anchor.name} (${anchor.cat})`;
    els.btnClearAnchor.classList.remove("hidden");
  } else {
    state.styleBrief.anchorItemId = null;
    els.btnPickAnchor.textContent = "Lock an Anchor Piece";
    els.btnClearAnchor.classList.add("hidden");
  }
}

function openAnchorPicker() {
  els.anchorPickerList.innerHTML = "";
  if (state.items.length === 0) {
    const empty = document.createElement("p");
    empty.className = "text-xs text-zinc-400 text-center py-6";
    empty.textContent = "Add items to your Wardrobe first before locking an anchor piece.";
    els.anchorPickerList.appendChild(empty);
  } else {
    for (const item of state.items) {
      const row = document.createElement("button");
      row.type = "button";
      const isSelected = state.styleBrief.anchorItemId === item.id;
      row.className = `w-full flex items-center gap-3 p-2.5 rounded-2xl border text-left transition-colors ${
        isSelected
          ? "bg-zinc-800 border-white"
          : "bg-zinc-900/70 border-zinc-800 hover:border-zinc-600"
      }`;
      row.addEventListener("click", () => {
        state.styleBrief.anchorItemId = item.id;
        updateAnchorButtonUI();
        closeAnchorPicker();
      });

      const thumbWrap = document.createElement("div");
      thumbWrap.className = "w-11 h-11 rounded-xl bg-zinc-900 border border-zinc-800 overflow-hidden shrink-0 flex items-center justify-center";
      if (item.imageBase64) {
        const img = document.createElement("img");
        img.src = item.imageBase64;
        img.alt = item.name;
        img.className = "w-full h-full object-cover";
        thumbWrap.appendChild(img);
      } else {
        const span = document.createElement("span");
        span.className = "text-[10px] text-zinc-500";
        span.textContent = item.cat;
        thumbWrap.appendChild(span);
      }

      const info = document.createElement("div");
      info.className = "min-w-0 flex-1";
      const title = document.createElement("p");
      title.className = "text-xs font-semibold text-zinc-100 truncate";
      title.textContent = item.name;
      const sub = document.createElement("p");
      sub.className = "text-[11px] text-zinc-400 capitalize";
      sub.textContent = `${item.cat} • ${item.color || "Unspecified"} • Formality ${item.formality}`;
      info.appendChild(title);
      info.appendChild(sub);

      row.appendChild(thumbWrap);
      row.appendChild(info);
      els.anchorPickerList.appendChild(row);
    }
  }
  els.modalAnchorPicker.classList.remove("hidden");
}

function closeAnchorPicker() {
  els.modalAnchorPicker.classList.add("hidden");
}

function setOutfitLoadingVisible(visible) {
  els.outfitLoadingBanner.hidden = !visible;
  els.outfitLoadingBanner.classList.toggle("hidden", !visible);
}

async function handleWearOutfitToday(itemIds, buttonEl) {
  const uniqueIds = [...new Set(itemIds)];
  if (uniqueIds.length === 0) return;

  buttonEl.disabled = true;
  const todayIso = new Date().toISOString().slice(0, 10);
  let updatedCount = 0;

  try {
    for (const id of uniqueIds) {
      const idx = state.items.findIndex((item) => item.id === id);
      if (idx === -1) continue;

      const current = state.items[idx];
      const updated = await addItem({
        ...current,
        wearCount: (Number(current.wearCount) || 0) + 1,
        lastWorn: todayIso
      });
      state.items[idx] = updated;
      updatedCount += 1;
    }

    renderWardrobeGrid();
    updateHeader();
    buttonEl.textContent = "Logged for Today ✓";
    buttonEl.classList.remove("bg-white", "text-zinc-950", "hover:bg-zinc-200");
    buttonEl.classList.add("bg-emerald-500/20", "text-emerald-300", "border", "border-emerald-500/40");
    showToast(`Logged wear for ${updatedCount} ${updatedCount === 1 ? "item" : "items"}`);
  } catch (err) {
    console.error("Failed to log wear:", err);
    buttonEl.disabled = false;
    showToast("Could not update wear count");
  }
}

function renderOutfitRecommendations(result) {
  els.outfitCardsList.innerHTML = "";
  const outfits = Array.isArray(result?.outfits) ? result.outfits : [];
  const itemById = new Map(state.items.map((item) => [item.id, item]));

  for (const outfit of outfits) {
    const card = document.createElement("article");
    card.className = "rounded-2xl bg-zinc-900/80 border border-zinc-800 p-4 space-y-3";

    const title = document.createElement("h3");
    title.className = "text-sm font-semibold text-white";
    title.textContent = outfit.title;
    card.appendChild(title);

    // Garment thumbnails & names pulled directly from IndexedDB items
    const itemsStrip = document.createElement("div");
    itemsStrip.className = "grid grid-cols-3 gap-2";

    for (const id of outfit.itemIds) {
      const garment = itemById.get(id);
      if (!garment) continue;

      const tile = document.createElement("div");
      tile.className = "rounded-xl bg-zinc-950 border border-zinc-800 overflow-hidden flex flex-col";

      const imgWrap = document.createElement("div");
      imgWrap.className = "aspect-square bg-zinc-900 flex items-center justify-center overflow-hidden";
      if (garment.imageBase64) {
        const img = document.createElement("img");
        img.src = garment.imageBase64;
        img.alt = garment.name;
        img.className = "w-full h-full object-cover";
        imgWrap.appendChild(img);
      } else {
        const fallback = document.createElement("span");
        fallback.className = "text-[10px] uppercase text-zinc-500";
        fallback.textContent = garment.cat;
        imgWrap.appendChild(fallback);
      }

      const nameEl = document.createElement("p");
      nameEl.className = "px-1.5 py-1 text-[11px] font-medium text-zinc-200 truncate";
      nameEl.textContent = garment.name;

      tile.appendChild(imgWrap);
      tile.appendChild(nameEl);
      itemsStrip.appendChild(tile);
    }

    card.appendChild(itemsStrip);

    if (outfit.whyItWorks) {
      const why = document.createElement("p");
      why.className = "text-xs text-zinc-300 leading-relaxed";
      why.textContent = outfit.whyItWorks;
      card.appendChild(why);
    }

    if (outfit.stylingTip) {
      const tipBox = document.createElement("div");
      tipBox.className = "rounded-xl bg-zinc-950 border border-zinc-800 px-3 py-2 text-xs text-zinc-300";
      const tipLabel = document.createElement("span");
      tipLabel.className = "font-semibold text-zinc-100";
      tipLabel.textContent = "Styling tip: ";
      tipBox.appendChild(tipLabel);
      tipBox.appendChild(document.createTextNode(outfit.stylingTip));
      card.appendChild(tipBox);
    }

    const wearBtn = document.createElement("button");
    wearBtn.type = "button";
    wearBtn.className = "wear-today-btn w-full py-2.5 rounded-xl bg-white text-zinc-950 text-xs font-semibold hover:bg-zinc-200 transition-colors";
    wearBtn.textContent = "Wear This Today";
    wearBtn.addEventListener("click", () => handleWearOutfitToday(outfit.itemIds, wearBtn));
    card.appendChild(wearBtn);

    els.outfitCardsList.appendChild(card);
  }

  const missing = result?.completeTheOutfit;
  if (missing?.missingItem) {
    els.completeMissingItem.textContent = missing.missingItem;
    els.completeMissingReason.textContent = missing.reason || "";
    els.completeOutfitCard.classList.remove("hidden");
  } else {
    els.completeOutfitCard.classList.add("hidden");
  }
}

async function handleRunPrefilter() {
  state.styleBrief.destinationCity = els.inputDestinationCity.value.trim();
  state.styleBrief.note = els.inputStyleNote.value.trim();

  const targetCity = state.styleBrief.goingLocally
    ? (localStorage.getItem(HOME_CITY_KEY) || "").trim()
    : state.styleBrief.destinationCity;

  const timing = state.styleBrief.goingLocally ? state.styleBrief.timing : "Right Now";

  els.btnRunPrefilter.disabled = true;
  els.btnRunPrefilter.textContent = "Checking Weather & Generating...";
  els.weatherErrorBanner.classList.add("hidden");
  els.weatherErrorBanner.textContent = "";
  els.outfitErrorBanner.classList.add("hidden");
  els.outfitErrorBanner.textContent = "";
  els.outfitCardsList.innerHTML = "";
  els.completeOutfitCard.classList.add("hidden");

  let weather = null;
  try {
    if (!targetCity) {
      throw new Error(
        state.styleBrief.goingLocally
          ? "No Home City set in Settings. Using default 22°C clear weather."
          : "Enter a Destination City. Using default 22°C clear weather."
      );
    }
    weather = await getWeatherForCity(targetCity, timing);
    els.weatherSummaryPill.textContent = weather.summaryText;
    els.weatherSummaryPill.classList.remove("hidden");
  } catch (err) {
    console.warn("Weather lookup failed:", err);
    els.weatherSummaryPill.classList.add("hidden");
    els.weatherErrorBanner.textContent = err.message;
    els.weatherErrorBanner.classList.remove("hidden");
  }

  const shortlist = filterWardrobeForContext(state.items, state.styleBrief, weather);
  els.shortlistCountPill.textContent = `${shortlist.length} of ${state.items.length} candidates`;
  els.debugShortlistBadge.textContent = `${shortlist.length} items`;

  const sanitizedShortlist = shortlist.map(({ imageBase64, ...rest }) => ({
    ...rest,
    hasImage: Boolean(imageBase64)
  }));

  const debugPayload = {
    brief: { ...state.styleBrief },
    weather,
    shortlistCount: shortlist.length,
    totalWardrobeCount: state.items.length,
    shortlist: sanitizedShortlist
  };

  els.debugShortlistJson.textContent = JSON.stringify(debugPayload, null, 2);
  els.styleResultsPanel.classList.remove("hidden");

  const apiKey = (localStorage.getItem(GEMINI_API_KEY_STORAGE_KEY) || "").trim();
  const modelId = normalizeModelId(localStorage.getItem(GEMINI_MODEL_STORAGE_KEY) || DEFAULT_GEMINI_MODEL);

  if (shortlist.length === 0) {
    els.outfitErrorBanner.textContent = "No garments matched the weather and formality filters. Try adding more items or loosening your filters.";
    els.outfitErrorBanner.classList.remove("hidden");
    els.btnRunPrefilter.disabled = false;
    els.btnRunPrefilter.textContent = "Generate Outfits";
    return;
  }

  if (!apiKey) {
    els.outfitErrorBanner.textContent = "Add your Google AI Studio API Key in Settings to generate AI outfit recommendations.";
    els.outfitErrorBanner.classList.remove("hidden");
    els.btnRunPrefilter.disabled = false;
    els.btnRunPrefilter.textContent = "Generate Outfits";
    return;
  }

  setOutfitLoadingVisible(true);
  try {
    const result = await generateOutfitRecommendations(shortlist, state.styleBrief, weather, apiKey, modelId);
    renderOutfitRecommendations(result);
  } catch (err) {
    console.warn("Outfit generation failed:", err);
    els.outfitErrorBanner.textContent = `Could not generate outfits (${err.message}).`;
    els.outfitErrorBanner.classList.remove("hidden");
  } finally {
    setOutfitLoadingVisible(false);
    els.btnRunPrefilter.disabled = false;
    els.btnRunPrefilter.textContent = "Generate Outfits";
  }
}

function bindEvents() {
  els.navTabs.forEach((btn) => {
    btn.addEventListener("click", () => setActiveTab(btn.dataset.tab));
  });

  els.categoryPills.forEach((pill) => {
    pill.addEventListener("click", () => setActiveCategory(pill.dataset.cat));
  });

  els.fabAddItem.addEventListener("click", openAddModal);
  els.btnCloseAdd.addEventListener("click", closeAddModal);
  els.btnCancelAi.addEventListener("click", cancelActiveAnalysis);
  els.inputPhoto.addEventListener("change", handlePhotoSelected);
  els.formAddItem.addEventListener("submit", handleAddSubmit);

  els.btnCloseDetail.addEventListener("click", closeDetailModal);
  els.btnDeleteItem.addEventListener("click", handleDeleteSelected);

  els.btnSaveCity.addEventListener("click", handleSaveCity);
  els.btnRefreshModels.addEventListener("click", () => refreshAvailableModels());
  els.inputGeminiModel.addEventListener("change", () => {
    const model = normalizeModelId(els.inputGeminiModel.value);
    localStorage.setItem(GEMINI_MODEL_STORAGE_KEY, model);
    showToast(`Selected ${model}`);
  });
  els.btnSaveGemini.addEventListener("click", handleSaveGeminiSettings);
  els.btnTestGemini.addEventListener("click", handleTestGeminiKey);
  els.btnExportJson.addEventListener("click", handleExportJson);
  els.btnImportJson.addEventListener("click", () => els.inputImportFile.click());
  els.inputImportFile.addEventListener("change", handleImportJson);

  els.occasionChips.forEach((chip) => {
    chip.addEventListener("click", () => {
      state.styleBrief.occasion = chip.dataset.occasion;
      state.styleBrief.formalityMin = Number(chip.dataset.fmin);
      state.styleBrief.formalityMax = Number(chip.dataset.fmax);
      state.styleBrief.indoorAC = chip.dataset.indoorAc === "true";
      setChipGroupActive(els.occasionChips, (node) => node === chip);
    });
  });

  els.btnLocalYes.addEventListener("click", () => setGoingLocally(true));
  els.btnLocalNo.addEventListener("click", () => setGoingLocally(false));

  els.timingChips.forEach((chip) => {
    chip.addEventListener("click", () => {
      state.styleBrief.timing = chip.dataset.timing;
      setChipGroupActive(els.timingChips, (node) => node === chip);
    });
  });

  els.modeChips.forEach((chip) => {
    chip.addEventListener("click", () => {
      state.styleBrief.mode = chip.dataset.mode;
      setChipGroupActive(els.modeChips, (node) => node === chip);
    });
  });

  els.commuteChips.forEach((chip) => {
    chip.addEventListener("click", () => {
      state.styleBrief.commute = chip.dataset.commute;
      setChipGroupActive(els.commuteChips, (node) => node === chip);
    });
  });

  els.vibeChips.forEach((chip) => {
    chip.addEventListener("click", () => {
      state.styleBrief.vibe = chip.dataset.vibe;
      setChipGroupActive(els.vibeChips, (node) => node === chip);
    });
  });

  els.btnPickAnchor.addEventListener("click", openAnchorPicker);
  els.btnClearAnchor.addEventListener("click", () => {
    state.styleBrief.anchorItemId = null;
    updateAnchorButtonUI();
  });
  els.btnCloseAnchor.addEventListener("click", closeAnchorPicker);
  els.btnRunPrefilter.addEventListener("click", handleRunPrefilter);
}

async function init() {
  registerServiceWorker();
  bindEvents();
  loadSettings();

  try {
    state.items = await getAllItems();
  } catch (err) {
    console.error("Failed to load items from IndexedDB:", err);
    state.items = [];
  }

  renderWardrobeGrid();
  updateHeader();
}

init();
