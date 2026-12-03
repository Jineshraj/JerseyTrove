import { GoogleGenAI } from "@google/genai";
import { logger } from "../utils/logger.js";

const normalizePrice = (value) => {
  const parsed = Number(value);
  if (!Number.isFinite(parsed) || parsed <= 0) {
    logger.warn("Invalid parsed price; falling back to 399", { value });
    return 399;
  }
  return parsed;
};

/**
 * Strips emojis and special symbols from string names/teams
 */
const stripEmojis = (str = "") => {
  return str
    .replace(
      /[\u{1F600}-\u{1F64F}\u{1F300}-\u{1F5FF}\u{1F680}-\u{1F6FF}\u{1F700}-\u{1F77F}\u{1F780}-\u{1F7FF}\u{1F800}-\u{1F8FF}\u{1F900}-\u{1F9FF}\u{1FA00}-\u{1FA6F}\u{1FA70}-\u{1FAFF}\u{2600}-\u{26FF}\u{2700}-\u{27BF}]/gu,
      ""
    )
    .trim();
};

/**
 * Regex-based parser fallback matching Jersey Trove frontend schema:
 * - Default price: 399
 * - Quality: "Sublimation" (default) | "Embroidery" | "Other"
 * - CollarType: "Collar" | "Round Neck"
 * - FitType: "Normal" | "Oversize" (includes "fivesleev", "5 sleeve") | "Full Sleeve" | "Other"
 * - Categories: Array of ("Retro", "Club", "National Team", "Current")
 * - Sizes: Array of ("XS", "S", "M", "L", "XL", "XXL")
 */
export const parseJerseyTextWithRegex = (text) => {
  const cleanText = stripEmojis(text);
  const lines = cleanText.split("\n").map((l) => l.trim()).filter(Boolean);

  // Extract Price (Only accept explicit ₹/Rs/INR/price indicators, default to 399)
  let price = 399;
  const priceMatch = cleanText.match(/(?:₹|rs\.?|inr|price:?\s*)\s*([1-9]\d{2,4})/i);
  if (priceMatch && priceMatch[1]) {
    price = parseInt(priceMatch[1], 10);
  }
  price = normalizePrice(price);

  // Extract Quality (Default: Sublimation)
  let quality = "Sublimation";
  if (/embroidery/i.test(cleanText)) quality = "Embroidery";
  else if (/other/i.test(cleanText) && !/sublimation/i.test(cleanText)) quality = "Other";

  // Extract Collar Type (Default: Round Neck)
  let collarType = "Round Neck";
  if (/collar/i.test(cleanText) && !/round\s*neck/i.test(cleanText)) {
    collarType = "Collar";
  }

  // Extract Fit Type ("fivesleev", "5 sleeve" -> "Oversize")
  let fitType = "Normal";
  if (/oversize|oversized|fivesleev|five\s*sleeve|5\s*sleeve/i.test(cleanText)) {
    fitType = "Oversize";
  } else if (/full\s*sleeve/i.test(cleanText)) {
    fitType = "Full Sleeve";
  } else if (/other/i.test(cleanText)) {
    fitType = "Other";
  }

  // Extract Sizes
  const availableSizes = ["XS", "S", "M", "L", "XL", "XXL"];
  const foundSizes = [];
  const upperText = cleanText.toUpperCase();
  for (const s of availableSizes) {
    const regex = new RegExp(`\\b${s}\\b`);
    if (regex.test(upperText)) {
      foundSizes.push(s);
    }
  }
  const sizes = foundSizes.length > 0 ? foundSizes : ["S", "M", "L", "XL"];

  // National Teams vs Clubs logic
  const nationalTeams = [
    "Argentina", "Brazil", "Portugal", "France", "England", "Germany", "Spain",
    "Italy", "India", "Japan", "Netherlands", "Croatia", "Uruguay", "Morocco", "Belgium"
  ];
  const isNationalTeam = nationalTeams.some((nt) => new RegExp(nt, "i").test(cleanText));

  // Extract Categories
  const categories = [];
  if (/retro/i.test(cleanText)) categories.push("Retro");
  if (isNationalTeam || /national\s*team|national|world\s*cup|country/i.test(cleanText)) {
    categories.push("National Team");
  } else {
    categories.push("Club");
  }

  if (/current|24\/25|25\/26|23\/24/i.test(cleanText) || categories.length === 0) {
    categories.push("Current");
  }

  const validCategories = Array.from(new Set(categories.filter((c) =>
    ["Retro", "Club", "National Team", "Current"].includes(c)
  )));

  // Extract Name & Team (stripped of emojis)
  let name = lines[0] || "Football Jersey";
  name = name.replace(/(?:₹|rs\.?|inr|price:?\s*)\s*[1-9]\d{2,4}/gi, "").trim() || "Football Jersey";
  name = stripEmojis(name);

  let team = "Football Club";
  const knownTeams = [
    ...nationalTeams,
    "Real Madrid", "Barcelona", "Arsenal", "Manchester United", "Man United",
    "Manchester City", "Man City", "Chelsea", "Liverpool", "PSG", "Bayern Munich",
    "Juventus", "AC Milan", "Inter Milan"
  ];
  for (const t of knownTeams) {
    if (new RegExp(t, "i").test(cleanText)) {
      team = t;
      break;
    }
  }

  return {
    name,
    team,
    price,
    quality,
    fitType,
    collarType,
    categories: validCategories.length > 0 ? validCategories : ["Club", "Current"],
    sizes,
    description: cleanText,
  };
};

/**
 * Main parser entry point: Tries active Gemini AI models (gemini-flash-latest first), falls back to Regex parser.
 */
export const parseJerseyText = async (text, imageBuffers = []) => {
  const cleanInputText = stripEmojis(text);
  const apiKey = process.env.GEMINI_API_KEY;

  if (apiKey && apiKey !== "your_gemini_api_key_here") {
    // gemini-flash-latest is verified working on this API key!
    const candidateModels = ["gemini-flash-latest", "gemini-flash-lite-latest", "gemini-2.0-flash"];

    const prompt = `
Analyze the provided football jersey images (front and/or back views) and text description to extract listing details.
Return ONLY a raw JSON object (no markdown formatting or \`\`\`json codeblocks). Do NOT include emojis in product names or team names.

CRITICAL Rules:
- "price": Extract numeric price. IF NO PRICE IS SPECIFIED IN TEXT, DEFAULT PRICE MUST BE EXACTLY 399.
- "name": Clean full name of jersey without emojis (e.g. "Brazil Home Kit 2026" or "Barcelona Home 24/25").
- "team": Club or Country name (e.g. "Brazil" or "Barcelona").
- "categories": Include "National Team" for country teams, "Club" for club teams, "Retro" if vintage, "Current" if recent season.
- "quality": EXACTLY one of ["Sublimation", "Embroidery", "Other"]. (DEFAULT MUST BE "Sublimation" unless explicitly specified as Embroidery).
- "collarType": Look at the collar in the photos & text. Must be "Collar" or "Round Neck".
- "fitType": EXACTLY one of ["Normal", "Oversize", "Full Sleeve", "Other"]. NOTE: "fivesleev", "five sleeve", "5 sleeve" MUST map to "Oversize".
- "sizes": Array containing ANY of ["XS", "S", "M", "L", "XL", "XXL"] (Default: ["S", "M", "L", "XL"]).

Required JSON Schema:
{
  "name": "string",
  "team": "string",
  "price": number,
  "quality": "Sublimation" | "Embroidery" | "Other",
  "fitType": "Normal" | "Oversize" | "Full Sleeve" | "Other",
  "collarType": "Collar" | "Round Neck",
  "categories": ["Retro", "Club", "National Team", "Current"],
  "sizes": ["XS", "S", "M", "L", "XL", "XXL"],
  "description": "string"
}

Text Description:
"${cleanInputText}"
`;

    const contents = [];
    const buffers = Array.isArray(imageBuffers) ? imageBuffers : (imageBuffers ? [imageBuffers] : []);
    for (const buf of buffers) {
      contents.push({
        inlineData: {
          data: buf.toString("base64"),
          mimeType: "image/jpeg",
        },
      });
    }
    contents.push(prompt);

    const ai = new GoogleGenAI({ apiKey });

    for (const modelName of candidateModels) {
      try {
        const response = await ai.models.generateContent({
          model: modelName,
          contents: contents,
        });

        let rawText = response.text ? response.text.trim() : "";
        rawText = rawText.replace(/^```json\s*/i, "").replace(/^```\s*/, "").replace(/```$/, "").trim();

        const parsed = JSON.parse(rawText);

        const validQualities = ["Sublimation", "Embroidery", "Other"];
        const validCollars = ["Collar", "Round Neck"];
        const validFits = ["Normal", "Oversize", "Full Sleeve", "Other"];
        const validCats = ["Retro", "Club", "National Team", "Current"];
        const validSizes = ["XS", "S", "M", "L", "XL", "XXL"];

        return {
          name: stripEmojis(parsed.name) || "Football Jersey",
          team: stripEmojis(parsed.team) || "Football Club",
          price: normalizePrice(parsed.price),
          quality: validQualities.includes(parsed.quality) ? parsed.quality : "Sublimation",
          collarType: validCollars.includes(parsed.collarType) ? parsed.collarType : "Round Neck",
          fitType: validFits.includes(parsed.fitType) ? parsed.fitType : "Normal",
          categories: Array.isArray(parsed.categories)
            ? parsed.categories.filter((c) => validCats.includes(c))
            : ["Club", "Current"],
          sizes: Array.isArray(parsed.sizes)
            ? parsed.sizes.filter((s) => validSizes.includes(s))
            : ["S", "M", "L", "XL"],
          description: stripEmojis(parsed.description) || cleanInputText,
        };
      } catch (err) {
        logger.warn("Gemini AI model failed/unavailable", {
          model: modelName,
          error: err.message,
        });
      }
    }
  }

  // Fallback if AI models fail or API key not set
  return parseJerseyTextWithRegex(cleanInputText);
};
