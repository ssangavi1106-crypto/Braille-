export type VoiceLanguage = "en" | "ta";

export type VoiceName = "Kore" | "Puck" | "Zephyr" | "Charon" | "Fenrir";

export interface BrailleCell {
  unicode: string;
  dots: number[];
  character: string;
}

export interface DetectionResult {
  brailleDetected: boolean;
  detectedUnicodeBraille: string;
  rawTranscription: string;
  detectedSourceLanguage: string;
  englishText: string;
  tamilText: string;
  notes: string;
  cells: BrailleCell[];
}

export interface ScanHistoryItem {
  id: string;
  timestamp: number;
  thumbnailDataUrl: string;
  result: DetectionResult;
}

export const VOICE_OPTIONS: Array<{ id: VoiceName; label: string; tone: string }> = [
  { id: "Kore", label: "Kore", tone: "Clear & Balanced" },
  { id: "Puck", label: "Puck", tone: "Bright & Warm" },
  { id: "Zephyr", label: "Zephyr", tone: "Gentle & Calm" },
  { id: "Charon", label: "Charon", tone: "Deep & Steady" },
];

// Grade 1 Braille 6-dot mapping matching (Dot1, Dot2, Dot3, Dot4, Dot5, Dot6)
export const CHAR_TO_DOTS: Record<string, [number, number, number, number, number, number]> = {
  a: [1, 0, 0, 0, 0, 0],
  b: [1, 1, 0, 0, 0, 0],
  c: [1, 0, 0, 1, 0, 0],
  d: [1, 0, 0, 1, 1, 0],
  e: [1, 0, 0, 0, 1, 0],
  f: [1, 1, 0, 1, 0, 0],
  g: [1, 1, 0, 1, 1, 0],
  h: [1, 1, 0, 0, 1, 0],
  i: [0, 1, 0, 1, 0, 0],
  j: [0, 1, 0, 1, 1, 0],
  k: [1, 0, 1, 0, 0, 0],
  l: [1, 1, 1, 0, 0, 0],
  m: [1, 0, 1, 1, 0, 0],
  n: [1, 0, 1, 1, 1, 0],
  o: [1, 0, 1, 0, 1, 0],
  p: [1, 1, 1, 1, 0, 0],
  q: [1, 1, 1, 1, 1, 0],
  r: [1, 1, 1, 0, 1, 0],
  s: [0, 1, 1, 1, 0, 0],
  t: [0, 1, 1, 1, 1, 0],
  u: [1, 0, 1, 0, 0, 1],
  v: [1, 1, 1, 0, 0, 1],
  w: [0, 1, 0, 1, 1, 1],
  x: [1, 0, 1, 1, 0, 1],
  y: [1, 0, 1, 1, 1, 1],
  z: [1, 0, 1, 0, 1, 1],
  " ": [0, 0, 0, 0, 0, 0],
};

export const BHARATI_TAMIL_SAMPLES: Array<{
  char: string;
  translit: string;
  dots: [number, number, number, number, number, number];
}> = [
  { char: "அ", translit: "a", dots: [1, 0, 0, 0, 0, 0] },
  { char: "ஆ", translit: "aa", dots: [0, 0, 1, 1, 1, 0] },
  { char: "இ", translit: "i", dots: [0, 1, 0, 1, 0, 0] },
  { char: "ஈ", translit: "ee", dots: [0, 0, 1, 0, 1, 0] },
  { char: "உ", translit: "u", dots: [1, 0, 1, 0, 0, 1] },
  { char: "எ", translit: "e", dots: [1, 0, 0, 0, 1, 0] },
  { char: "க", translit: "ka", dots: [1, 0, 1, 0, 0, 0] },
  { char: "ச", translit: "sa", dots: [1, 0, 0, 1, 0, 0] },
  { char: "த", translit: "tha", dots: [0, 1, 1, 1, 1, 0] },
  { char: "ந", translit: "na", dots: [1, 0, 1, 1, 1, 0] },
  { char: "ப", translit: "pa", dots: [1, 1, 1, 1, 0, 0] },
  { char: "ம", translit: "ma", dots: [1, 0, 1, 1, 0, 0] },
  { char: "ய", translit: "ya", dots: [1, 0, 1, 1, 1, 1] },
  { char: "ர", translit: "ra", dots: [1, 1, 1, 0, 1, 0] },
  { char: "ல", translit: "la", dots: [1, 1, 1, 0, 0, 0] },
  { char: "வ", translit: "va", dots: [1, 1, 1, 0, 0, 1] },
];

export function dotsToUnicodeChar(dots: number[]): string {
  const weights = [1, 2, 4, 8, 16, 32];
  let offset = 0;
  for (let i = 0; i < 6; i += 1) {
    if (dots[i]) offset += weights[i];
  }
  return String.fromCodePoint(0x2800 + offset);
}

export interface SampleBraillePreset {
  id: string;
  title: string;
  subtitle: string;
  phrase: string;
  languageHint: string;
}

export const SAMPLE_BRAILLE_PRESETS: SampleBraillePreset[] = [
  {
    id: "english-greeting",
    title: "Good Morning",
    subtitle: "Grade 1 English Braille",
    phrase: "good morning",
    languageHint: "English",
  },
  {
    id: "tamil-vanakkam",
    title: "Vanakkam (வணக்கம்)",
    subtitle: "Grade 1 Transliterated Tamil",
    phrase: "vanakkam nanba",
    languageHint: "Tamil / Transliterated",
  },
  {
    id: "dataset-phrase",
    title: "Kumusta Kaibigan",
    subtitle: "From Attached Dataset Script",
    phrase: "kumusta ka kaibigan",
    languageHint: "Filipino / Grade 1",
  },
];

/**
 * Generates a realistic embossed Braille paper photograph on an HTML5 canvas
 * with tactile dot highlights, paper grain, and directional shadows so users can
 * test real image-to-Braille optical detection immediately.
 */
export function renderEmbossedBrailleSample(phrase: string): string {
  const canvas = document.createElement("canvas");
  const width = 1080;
  const height = 620;
  canvas.width = width;
  canvas.height = height;

  const ctx = canvas.getContext("2d");
  if (!ctx) return "";

  // Warm-neutral heavy cardstock paper background
  const bgGrad = ctx.createLinearGradient(0, 0, width, height);
  bgGrad.addColorStop(0, "#f2efe9");
  bgGrad.addColorStop(0.55, "#ebe6dc");
  bgGrad.addColorStop(1, "#e2ddd2");
  ctx.fillStyle = bgGrad;
  ctx.fillRect(0, 0, width, height);

  // Subtle paper fiber noise
  for (let i = 0; i < 4500; i += 1) {
    const x = Math.random() * width;
    const y = Math.random() * height;
    const alpha = Math.random() * 0.045;
    ctx.fillStyle = i % 2 === 0 ? `rgba(60,55,48,${alpha})` : `rgba(255,255,255,${alpha})`;
    ctx.fillRect(x, y, 2, 2);
  }

  // Split phrase into up to 2 balanced lines
  const words = phrase.toLowerCase().trim().split(/\s+/);
  const lines: string[] = [];
  let current = "";
  for (const word of words) {
    if ((current + " " + word).trim().length <= 12) {
      current = (current + " " + word).trim();
    } else {
      if (current) lines.push(current);
      current = word;
    }
  }
  if (current) lines.push(current);

  const cellWidth = 54;
  const colSpacing = 25;
  const rowSpacing = 25;
  const cellGap = 24;
  const lineGap = 136;

  const startY = Math.max(130, (height - (lines.length * 80 + (lines.length - 1) * (lineGap - 80))) / 2 + 12);

  lines.forEach((line, lineIdx) => {
    const totalLineWidth = line.length * cellWidth + (line.length - 1) * cellGap;
    const startX = Math.max(72, (width - totalLineWidth) / 2);
    const baseY = startY + lineIdx * lineGap;

    for (let charIdx = 0; charIdx < line.length; charIdx += 1) {
      const ch = line[charIdx];
      const dots = CHAR_TO_DOTS[ch] ?? CHAR_TO_DOTS[" "];
      const cellX = startX + charIdx * (cellWidth + cellGap);

      // 6 dot positions: [col, row]
      const positions: Array<[number, number]> = [
        [0, 0],
        [0, 1],
        [0, 2],
        [1, 0],
        [1, 1],
        [1, 2],
      ];

      positions.forEach(([col, row], dotIdx) => {
        const cx = cellX + col * colSpacing + 14;
        const cy = baseY + row * rowSpacing;
        const isRaised = dots[dotIdx] === 1;

        if (isRaised) {
          // Cast shadow (directional light from top-left)
          ctx.save();
          ctx.beginPath();
          ctx.arc(cx + 3.2, cy + 4.2, 8.2, 0, Math.PI * 2);
          ctx.fillStyle = "rgba(58, 50, 38, 0.34)";
          ctx.filter = "blur(2.5px)";
          ctx.fill();
          ctx.restore();

          // Embossed tactile dome
          const domeGrad = ctx.createRadialGradient(cx - 2.6, cy - 2.6, 1.2, cx, cy, 8.5);
          domeGrad.addColorStop(0, "#ffffff");
          domeGrad.addColorStop(0.55, "#ede8de");
          domeGrad.addColorStop(1, "#b8b0a2");
          ctx.beginPath();
          ctx.arc(cx, cy, 8.0, 0, Math.PI * 2);
          ctx.fillStyle = domeGrad;
          ctx.fill();

          // Crisp rim definition
          ctx.beginPath();
          ctx.arc(cx, cy, 8.0, 0, Math.PI * 2);
          ctx.strokeStyle = "rgba(95, 86, 72, 0.28)";
          ctx.lineWidth = 1;
          ctx.stroke();
        } else {
          // Faint unpunched grid depression guide (very subtle)
          ctx.beginPath();
          ctx.arc(cx, cy, 2.1, 0, Math.PI * 2);
          ctx.fillStyle = "rgba(120, 112, 98, 0.08)";
          ctx.fill();
        }
      });
    }
  });

  return canvas.toDataURL("image/jpeg", 0.92);
}

export async function createThumbnailDataUrl(sourceDataUrl: string, maxWidth = 240): Promise<string> {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      const ratio = Math.min(1, maxWidth / img.width);
      const canvas = document.createElement("canvas");
      canvas.width = Math.round(img.width * ratio);
      canvas.height = Math.round(img.height * ratio);
      const ctx = canvas.getContext("2d");
      if (!ctx) {
        resolve(sourceDataUrl);
        return;
      }
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      resolve(canvas.toDataURL("image/jpeg", 0.72));
    };
    img.onerror = () => resolve(sourceDataUrl);
    img.src = sourceDataUrl;
  });
}
