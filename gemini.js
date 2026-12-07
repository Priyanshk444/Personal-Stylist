export const DEFAULT_GEMINI_MODEL = "gemini-2.5-flash";

const GEMINI_API_BASE = "https://generativelanguage.googleapis.com/v1beta/models";

export const GARMENT_RESPONSE_SCHEMA = {
  type: "OBJECT",
  properties: {
    name: {
      type: "STRING",
      description: "Concise, descriptive garment name (e.g., Navy Oxford Shirt)"
    },
    cat: {
      type: "STRING",
      enum: ["top", "bottom", "outerwear", "footwear", "accessory"]
    },
    color: {
      type: "STRING",
      description: "Primary visible color name (e.g., Navy, Olive, Cream)"
    },
    colorRole: {
      type: "STRING",
      enum: ["neutral", "earth", "accent"]
    },
    fit: {
      type: "STRING",
      enum: ["slim", "regular", "relaxed", "boxy", "chunky", "sleek"]
    },
    texture: {
      type: "STRING",
      description: "Fabric or material texture (e.g., Cotton twill, Raw denim, Knit wool)"
    },
    description: {
      type: "STRING",
      description: "Brief description of print, pattern, or visual details (e.g., Solid matte, Subtle pinstripe, Floral print, Graphic logo)"
    },
    warmth: {
      type: "INTEGER",
      description: "Warmth rating from 1 (very light/summer) to 5 (heavy winter)"
    },
    formality: {
      type: "INTEGER",
      description: "Formality rating from 1 (athletic/lounge) to 5 (formal/tailored)"
    },
    rainSafe: {
      type: "BOOLEAN",
      description: "True if garment material/design is suitable for rain"
    }
  },
  required: [
    "name",
    "cat",
    "color",
    "colorRole",
    "fit",
    "texture",
    "description",
    "warmth",
    "formality",
    "rainSafe"
  ]
};

/**
 * Extracts raw base64 data and mimeType from a data URL.
 * @param {string} dataUrl
 * @returns {{ mimeType: string, data: string }}
 */
function parseDataUrl(dataUrl) {
  const match = /^data:([^;]+);base64,(.+)$/.exec(String(dataUrl || ""));
  if (match) {
    return { mimeType: match[1], data: match[2] };
  }
  return { mimeType: "image/jpeg", data: String(dataUrl || "") };
}

/**
 * Normalizes a user-entered Gemini model ID.
 * @param {string} modelId
 * @returns {string}
 */
export function normalizeModelId(modelId) {
  let clean = String(modelId || "").trim();
  if (!clean) return DEFAULT_GEMINI_MODEL;
  clean = clean.replace(/^models\//i, "").replace(/\s+/g, "-").toLowerCase();
  if (/^\d/.test(clean)) {
    clean = `gemini-${clean}`;
  }
  return clean || DEFAULT_GEMINI_MODEL;
}

/**
 * Calls the Gemini REST generateContent endpoint.
 * @param {string} apiKey
 * @param {string} modelId
 * @param {Record<string, unknown>} body
 * @param {AbortSignal} [externalSignal]
 * @returns {Promise<Record<string, unknown>>}
 */
async function callGenerateContent(apiKey, modelId, body, externalSignal) {
  const cleanKey = String(apiKey || "").trim();
  const cleanModel = normalizeModelId(modelId);

  if (!cleanKey) {
    throw new Error("Google AI Studio API key is missing.");
  }

  const endpoint = `${GEMINI_API_BASE}/${encodeURIComponent(cleanModel)}:generateContent`;
  const controller = new AbortController();
  let didTimeout = false;
  const timeoutId = setTimeout(() => {
    didTimeout = true;
    controller.abort();
  }, 25000);

  const onExternalAbort = () => controller.abort();
  if (externalSignal) {
    if (externalSignal.aborted) {
      clearTimeout(timeoutId);
      throw new DOMException("Aborted", "AbortError");
    }
    externalSignal.addEventListener("abort", onExternalAbort, { once: true });
  }

  try {
    const response = await fetch(endpoint, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-goog-api-key": cleanKey
      },
      body: JSON.stringify(body),
      signal: controller.signal
    });

    const payload = await response.json().catch(() => ({}));
    if (!response.ok) {
      const apiMessage = payload?.error?.message || `HTTP ${response.status}`;
      throw new Error(apiMessage);
    }

    return payload;
  } catch (err) {
    if (err?.name === "AbortError") {
      if (didTimeout) {
        throw new Error("Request timed out after 25s");
      }
      throw err;
    }
    throw err;
  } finally {
    clearTimeout(timeoutId);
    if (externalSignal) {
      externalSignal.removeEventListener("abort", onExternalAbort);
    }
  }
}

/**
 * Analyzes a compressed garment image with Gemini Structured Outputs.
 * @param {string} imageBase64
 * @param {string} apiKey
 * @param {string} [modelId=DEFAULT_GEMINI_MODEL]
 * @param {AbortSignal} [signal]
 * @returns {Promise<Record<string, unknown>>}
 */
export async function analyzeGarmentImage(
  imageBase64,
  apiKey,
  modelId = DEFAULT_GEMINI_MODEL,
  signal
) {
  const { mimeType, data } = parseDataUrl(imageBase64);
  if (!data) {
    throw new Error("No image data available to analyze.");
  }

  const cleanModel = normalizeModelId(modelId);
  const generationConfig = {
    responseMimeType: "application/json",
    responseSchema: GARMENT_RESPONSE_SCHEMA
  };
  if (cleanModel.includes("2.5-flash")) {
    generationConfig.thinkingConfig = { thinkingBudget: 0 };
  }

  const requestBody = {
    contents: [
      {
        parts: [
          {
            text: "Analyze this clothing/wardrobe item photo and return structured garment tags. Clamp warmth and formality integers to 1..5."
          },
          {
            inlineData: {
              mimeType,
              data
            }
          }
        ]
      }
    ],
    generationConfig
  };

  const payload = await callGenerateContent(apiKey, cleanModel, requestBody, signal);
  const parts = payload?.candidates?.[0]?.content?.parts || [];
  const textPart = parts.find((part) => !part?.thought && typeof part?.text === "string")
    || parts.find((part) => typeof part?.text === "string");
  const rawText = textPart?.text;
  if (!rawText) {
    throw new Error("Gemini returned an empty response.");
  }

  const cleanedJson = rawText.trim().replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "");
  const parsed = JSON.parse(cleanedJson);

  const validCats = ["top", "bottom", "outerwear", "footwear", "accessory"];
  const validColorRoles = ["neutral", "earth", "accent"];
  const validFits = ["slim", "regular", "relaxed", "boxy", "chunky", "sleek"];

  const cat = String(parsed.cat || "top").trim().toLowerCase();
  const colorRole = String(parsed.colorRole || "neutral").trim().toLowerCase();
  const fit = String(parsed.fit || "regular").trim().toLowerCase();

  return {
    name: String(parsed.name || "").trim(),
    cat: validCats.includes(cat) ? cat : "top",
    color: String(parsed.color || "").trim(),
    colorRole: validColorRoles.includes(colorRole) ? colorRole : "neutral",
    fit: validFits.includes(fit) ? fit : "regular",
    texture: String(parsed.texture || "").trim(),
    description: String(parsed.description || "").trim(),
    warmth: Math.min(5, Math.max(1, Math.round(Number(parsed.warmth) || 3))),
    formality: Math.min(5, Math.max(1, Math.round(Number(parsed.formality) || 3))),
    rainSafe: Boolean(parsed.rainSafe)
  };
}

/**
 * Performs a minimal request to validate the Gemini API key and model ID.
 * @param {string} apiKey
 * @param {string} [modelId=DEFAULT_GEMINI_MODEL]
 * @returns {Promise<{ ok: true }>}
 */
export async function testGeminiApiKey(apiKey, modelId = DEFAULT_GEMINI_MODEL) {
  await callGenerateContent(apiKey, modelId, {
    contents: [{ parts: [{ text: "Reply with OK" }] }],
    generationConfig: { maxOutputTokens: 32 }
  });
  return { ok: true };
}

/**
 * Fetches Gemini models available to the provided API key that support generateContent.
 * @param {string} apiKey
 * @returns {Promise<Array<{ id: string, displayName: string }>>}
 */
export async function fetchAvailableGeminiModels(apiKey) {
  const cleanKey = String(apiKey || "").trim();
  if (!cleanKey) {
    throw new Error("Google AI Studio API key is missing.");
  }

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 15000);

  try {
    const response = await fetch(`${GEMINI_API_BASE}?pageSize=100`, {
      method: "GET",
      headers: {
        "x-goog-api-key": cleanKey
      },
      signal: controller.signal
    });

    const payload = await response.json().catch(() => ({}));
    if (!response.ok) {
      const apiMessage = payload?.error?.message || `HTTP ${response.status}`;
      throw new Error(apiMessage);
    }

    const rawModels = Array.isArray(payload?.models) ? payload.models : [];
    const models = rawModels
      .filter((m) => {
        const methods = Array.isArray(m?.supportedGenerationMethods) ? m.supportedGenerationMethods : [];
        const name = String(m?.name || "").toLowerCase();
        return methods.includes("generateContent") && name.includes("gemini");
      })
      .map((m) => {
        const id = String(m.name || "").replace(/^models\//i, "");
        return {
          id,
          displayName: String(m.displayName || id).trim()
        };
      })
      .sort((a, b) => a.id.localeCompare(b.id));

    return models;
  } catch (err) {
    if (err?.name === "AbortError") {
      throw new Error("Model list request timed out");
    }
    throw err;
  } finally {
    clearTimeout(timeoutId);
  }
}

export const OUTFIT_RESPONSE_SCHEMA = {
  type: "OBJECT",
  properties: {
    outfits: {
      type: "ARRAY",
      description: "2 to 3 cohesive outfit recommendations built from the candidate item IDs",
      items: {
        type: "OBJECT",
        properties: {
          title: {
            type: "STRING",
            description: "Short, evocative outfit name (e.g., Crisp Monochrome Layers)"
          },
          itemIds: {
            type: "ARRAY",
            description: "IDs of garments from the provided candidate shortlist",
            items: { type: "STRING" }
          },
          whyItWorks: {
            type: "STRING",
            description: "2 concise sentences explaining color and proportion balance"
          },
          stylingTip: {
            type: "STRING",
            description: "Actionable styling note (e.g., sleeve roll, French tuck, collar pop)"
          }
        },
        required: ["title", "itemIds", "whyItWorks", "stylingTip"]
      }
    },
    completeTheOutfit: {
      type: "OBJECT",
      description: "One specific garment or accessory not in the user's wardrobe that would elevate these looks or better handle the weather/commute",
      properties: {
        missingItem: { type: "STRING" },
        reason: { type: "STRING" }
      },
      required: ["missingItem", "reason"]
    }
  },
  required: ["outfits", "completeTheOutfit"]
};

/**
 * Generates 2-3 outfit recommendations using lightweight metadata (no images).
 * @param {Array<Record<string, unknown>>} candidates
 * @param {Record<string, unknown>} brief
 * @param {Record<string, unknown> | null} weather
 * @param {string} apiKey
 * @param {string} [modelId=DEFAULT_GEMINI_MODEL]
 * @param {AbortSignal} [signal]
 * @returns {Promise<{
 *   outfits: Array<{ title: string, itemIds: string[], whyItWorks: string, stylingTip: string }>,
 *   completeTheOutfit: { missingItem: string, reason: string }
 * }>}
 */
export async function generateOutfitRecommendations(
  candidates,
  brief,
  weather,
  apiKey,
  modelId = DEFAULT_GEMINI_MODEL,
  signal
) {
  if (!Array.isArray(candidates) || candidates.length === 0) {
    throw new Error("No candidate garments match this context.");
  }

  // Strip imageBase64 so only lightweight metadata JSON is sent to Gemini
  const lightweightCandidates = candidates.map((item) => ({
    id: item.id,
    name: item.name,
    cat: item.cat,
    color: item.color,
    colorRole: item.colorRole,
    fit: item.fit,
    texture: item.texture,
    description: item.description || "",
    warmth: item.warmth,
    formality: item.formality,
    rainSafe: Boolean(item.rainSafe),
    wearCount: Number(item.wearCount ?? 0),
    lastWorn: item.lastWorn ?? null
  }));

  const validIds = new Set(lightweightCandidates.map((c) => c.id));
  const cleanModel = normalizeModelId(modelId);
  const generationConfig = {
    responseMimeType: "application/json",
    responseSchema: OUTFIT_RESPONSE_SCHEMA
  };
  if (cleanModel.includes("2.5-flash")) {
    generationConfig.thinkingConfig = { thinkingBudget: 0 };
  }

  const extraInstructions = [];
  if (brief?.vibe === "Rotate My Closet") {
    extraInstructions.push("CRITICAL: Vibe is 'Rotate My Closet' — prioritize items with the lowest wearCount.");
  }
  if (brief?.anchorItemId && validIds.has(brief.anchorItemId)) {
    extraInstructions.push(`CRITICAL: Anchor item '${brief.anchorItemId}' MUST be included in EVERY outfit's itemIds.`);
  }

  const prompt = [
    "You are an expert menswear stylist. Recommend 2 to 3 distinct outfits strictly using ONLY item IDs from the candidate shortlist below.",
    "Enforce these 4 styling rules:",
    "1) 60-30-10 color balance: max 3 visible colors per outfit; anchor with neutral or earth tones.",
    "2) Proportion contrast: pair relaxed/boxy pieces with slim/regular ones.",
    "3) Shoe weight matching: chunky shoes for heavy layers or wide pants; sleek shoes for light or tailored fits.",
    "4) Texture mixing: vary textures when building single-color or tonal outfits.",
    ...extraInstructions,
    "",
    `Style Brief: ${JSON.stringify(brief)}`,
    `Weather Context: ${JSON.stringify(weather || { note: "Default mild weather 22C" })}`,
    `Candidate Wardrobe Metadata (${lightweightCandidates.length} items): ${JSON.stringify(lightweightCandidates)}`
  ].join("\n");

  const payload = await callGenerateContent(
    apiKey,
    cleanModel,
    {
      contents: [{ parts: [{ text: prompt }] }],
      generationConfig
    },
    signal
  );

  const parts = payload?.candidates?.[0]?.content?.parts || [];
  const textPart = parts.find((part) => !part?.thought && typeof part?.text === "string")
    || parts.find((part) => typeof part?.text === "string");
  const rawText = textPart?.text;
  if (!rawText) {
    throw new Error("Gemini returned an empty outfit response.");
  }

  const cleanedJson = rawText.trim().replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "");
  const parsed = JSON.parse(cleanedJson);

  const outfits = (Array.isArray(parsed.outfits) ? parsed.outfits : []).slice(0, 3).map((outfit) => {
    const filteredIds = (Array.isArray(outfit.itemIds) ? outfit.itemIds : []).filter((id) => validIds.has(id));
    if (brief?.anchorItemId && validIds.has(brief.anchorItemId) && !filteredIds.includes(brief.anchorItemId)) {
      filteredIds.unshift(brief.anchorItemId);
    }
    return {
      title: String(outfit.title || "Curated Outfit").trim(),
      itemIds: [...new Set(filteredIds)],
      whyItWorks: String(outfit.whyItWorks || "").trim(),
      stylingTip: String(outfit.stylingTip || "").trim()
    };
  });

  const complete = parsed.completeTheOutfit || {};
  return {
    outfits,
    completeTheOutfit: {
      missingItem: String(complete.missingItem || "").trim(),
      reason: String(complete.reason || "").trim()
    }
  };
}
