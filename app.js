import {
  getAllItems,
  addItem,
  deleteItem,
  clearAndImportItems,
  compressImage
} from "./db.js";

const HOME_CITY_KEY = "wardrobe_home_city";

const state = {
  items: [],
  activeTab: "wardrobe",
  activeCategory: "all",
  selectedItemId: null,
  pendingImageBase64: ""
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
  btnDeleteItem: document.getElementById("btn-delete-item"),

  inputHomeCity: document.getElementById("input-home-city"),
  btnSaveCity: document.getElementById("btn-save-city"),
  btnExportJson: document.getElementById("btn-export-json"),
  btnImportJson: document.getElementById("btn-import-json"),
  inputImportFile: document.getElementById("input-import-file")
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

function openAddModal() {
  state.pendingImageBase64 = "";
  els.formAddItem.reset();
  els.photoPreviewImg.src = "";
  els.photoPreviewImg.classList.add("hidden");
  els.photoPreviewPlaceholder.classList.remove("hidden");
  els.modalAddItem.classList.remove("hidden");
}

function closeAddModal() {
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

  els.modalDetail.classList.remove("hidden");
}

function closeDetailModal() {
  state.selectedItemId = null;
  els.modalDetail.classList.add("hidden");
}

async function handlePhotoSelected(event) {
  const file = event.target.files?.[0];
  if (!file) return;

  try {
    const compressed = await compressImage(file, 600, 0.75);
    state.pendingImageBase64 = compressed;
    els.photoPreviewImg.src = compressed;
    els.photoPreviewImg.classList.remove("hidden");
    els.photoPreviewPlaceholder.classList.add("hidden");
  } catch (err) {
    console.error("Image compression failed:", err);
    showToast("Could not process image");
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

function loadSettings() {
  const savedCity = localStorage.getItem(HOME_CITY_KEY) || "";
  els.inputHomeCity.value = savedCity;
}

function handleSaveCity() {
  const city = els.inputHomeCity.value.trim();
  localStorage.setItem(HOME_CITY_KEY, city);
  showToast(city ? `Saved ${city}` : "City cleared");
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
    window.addEventListener("load", () => {
      navigator.serviceWorker.register("./sw.js").catch((err) => {
        console.warn("Service worker registration failed:", err);
      });
    });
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
  els.inputPhoto.addEventListener("change", handlePhotoSelected);
  els.formAddItem.addEventListener("submit", handleAddSubmit);

  els.btnCloseDetail.addEventListener("click", closeDetailModal);
  els.btnDeleteItem.addEventListener("click", handleDeleteSelected);

  els.btnSaveCity.addEventListener("click", handleSaveCity);
  els.btnExportJson.addEventListener("click", handleExportJson);
  els.btnImportJson.addEventListener("click", () => els.inputImportFile.click());
  els.inputImportFile.addEventListener("change", handleImportJson);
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
