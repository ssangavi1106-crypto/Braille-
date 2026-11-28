import "dotenv/config";
import express from "express";
import type { Request, Response } from "express";
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import { GoogleGenAI, ThinkingLevel, Type } from "@google/genai";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = const PORT = Number(process.env.PORT) || 3000;

function getAiClient(apiVersion?: string): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error("GEMINI_API_KEY is not configured on the server.");
  }
  return new GoogleGenAI({
    apiKey,
    ...(apiVersion ? { apiVersion } : {}),
    httpOptions: {
      headers: {
        "User-Agent": "aistudio-build",
      },
    },
  });
}

function isTransientError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err);
  const status = (err as { status?: number })?.status;
  return (
    status === 503 ||
    status === 429 ||
    msg.includes("503") ||
    msg.includes("UNAVAILABLE") ||
    msg.includes("high demand") ||
    msg.includes("overloaded")
  );
}

async function withRetry<T>(fn: () => Promise<T>, maxAttempts = 2): Promise<T> {
  let lastError: unknown;
  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    try {
      return await fn();
    } catch (err) {
      lastError = err;
      if (attempt < maxAttempts && isTransientError(err)) {
        const delayMs = 350 * attempt + Math.floor(Math.random() * 150);
        await new Promise((resolve) => setTimeout(resolve, delayMs));
        continue;
      }
      throw err;
    }
  }
  throw lastError;
}

function extractApiError(err: unknown): { status: number; message: string } {
  const rawMessage = err instanceof Error ? err.message : String(err);
  console.error("[API Error]", rawMessage);

  let parsedInnerMessage = "";
  const jsonStart = rawMessage.indexOf("{");
  if (jsonStart !== -1) {
    try {
      const parsed = JSON.parse(rawMessage.slice(jsonStart)) as {
        error?: { message?: string; status?: string };
      };
      if (parsed?.error?.message) {
        parsedInnerMessage = parsed.error.message;
      }
    } catch {
      // Ignore non-JSON error tails
    }
  }

  if (
    rawMessage.includes("503") ||
    rawMessage.includes("UNAVAILABLE") ||
    rawMessage.includes("high demand")
  ) {
    return {
      status: 503,
      message: "The model is temporarily experiencing high demand. Please wait a few seconds and try again.",
    };
  }
  if (rawMessage.includes("403") || rawMessage.includes("PERMISSION_DENIED")) {
    return {
      status: 403,
      message: "API key permission denied. Please check your GEMINI_API_KEY in Settings > Secrets.",
    };
  }
  if (
    rawMessage.includes("API_KEY_INVALID") ||
    rawMessage.includes("API key not valid")
  ) {
    return {
      status: 400,
      message: "Your Gemini API key appears invalid. Please verify it in Settings > Secrets.",
    };
  }
  if (rawMessage.includes("400") || rawMessage.includes("INVALID_ARGUMENT")) {
    return {
      status: 400,
      message: parsedInnerMessage || "Invalid request sent to the speech/vision model.",
    };
  }
  if (rawMessage.includes("429") || rawMessage.includes("RESOURCE_EXHAUSTED")) {
    return {
      status: 429,
      message: "Rate limit reached. Please wait a moment and try again.",
    };
  }
  return {
    status: 500,
    message: parsedInnerMessage || rawMessage || "Unexpected server error while processing your request.",
  };
}

interface BrailleCell {
  unicode: string;
  dots: number[];
  character: string;
}

interface DetectModelOutput {
  brailleDetected: boolean;
  detectedUnicodeBraille: string;
  rawTranscription: string;
  detectedSourceLanguage: string;
  englishText: string;
  tamilText: string;
  notes: string;
  cells: BrailleCell[];
}

const CHAR_TO_DOTS_SERVER: Record<string, [number, number, number, number, number, number]> = {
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
  "1": [1, 0, 0, 0, 0, 0],
  "2": [1, 1, 0, 0, 0, 0],
  "3": [1, 0, 0, 1, 0, 0],
  "4": [1, 0, 0, 1, 1, 0],
  "5": [1, 0, 0, 0, 1, 0],
  "6": [1, 1, 0, 1, 0, 0],
  "7": [1, 1, 0, 1, 1, 0],
  "8": [1, 1, 0, 0, 1, 0],
  "9": [0, 1, 0, 1, 0, 0],
  "0": [0, 1, 0, 1, 1, 0],
  ".": [0, 1, 0, 0, 1, 1],
  ",": [0, 1, 0, 0, 0, 0],
  "?": [0, 1, 1, 0, 0, 1],
  "!": [0, 1, 1, 0, 1, 0],
  " ": [0, 0, 0, 0, 0, 0],
};

function dotsToUnicode(dots: number[]): string {
  const weights = [1, 2, 4, 8, 16, 32];
  let offset = 0;
  for (let i = 0; i < 6; i += 1) {
    if (dots[i]) offset += weights[i];
  }
  return String.fromCodePoint(0x2800 + offset);
}

function buildCellsAndUnicodeFromText(rawText: string): {
  detectedUnicodeBraille: string;
  cells: BrailleCell[];
} {
  const chars = Array.from((rawText || "").trim()).slice(0, 48);
  const cells: BrailleCell[] = [];
  let unicodeOut = "";
  for (const ch of chars) {
    const lower = ch.toLowerCase();
    const dots = CHAR_TO_DOTS_SERVER[lower];
    if (dots) {
      const u = dotsToUnicode(dots);
      unicodeOut += u;
      cells.push({
        unicode: u,
        dots: [...dots],
        character: ch === " " ? "space" : ch,
      });
    } else if (ch.codePointAt(0)! >= 0x2800 && ch.codePointAt(0)! <= 0x28ff) {
      const cp = ch.codePointAt(0)! - 0x2800;
      const d = [
        cp & 1 ? 1 : 0,
        cp & 2 ? 1 : 0,
        cp & 4 ? 1 : 0,
        cp & 8 ? 1 : 0,
        cp & 16 ? 1 : 0,
        cp & 32 ? 1 : 0,
      ];
      unicodeOut += ch;
      cells.push({ unicode: ch, dots: d, character: ch });
    }
  }
  return { detectedUnicodeBraille: unicodeOut, cells };
}

interface DetectRequestBody {
  imageBase64?: string;
  mimeType?: string;
  preferredLanguage?: "en" | "ta";
  voiceName?: string;
  pace?: "normal" | "slow";
}

interface SpeakRequestBody {
  text?: string;
  language?: "en" | "ta";
  voiceName?: string;
  pace?: "normal" | "slow";
}

const ALLOWED_VOICES = new Set(["Kore", "Puck", "Zephyr", "Charon", "Fenrir"]);

async function detectBrailleFromImage(
  ai: GoogleGenAI,
  cleanBase64: string,
  resolvedMimeType: string,
  preferredLanguage?: "en" | "ta"
): Promise<DetectModelOutput> {
  const promptText = [
    "Read all 6-dot Braille cells in this image (left-to-right, top-to-bottom).",
    "Return minimal JSON:",
    "- brailleDetected: true if Braille dots are visible, else false",
    "- rawTranscription: decoded letters/words",
    "- detectedSourceLanguage: e.g. 'English' or 'Tamil'",
    "- englishText: natural spoken English",
    "- tamilText: natural spoken Tamil script (தமிழ்) (e.g. 'vanakkam' -> 'வணக்கம்'; translate English meaning into Tamil)",
    `Target: ${preferredLanguage === "ta" ? "Tamil" : "English"}.`,
  ].join("\n");

  const runDetect = (modelName: string, lowThinking: boolean) =>
    ai.models.generateContent({
      model: modelName,
      contents: {
        parts: [
          {
            inlineData: {
              mimeType: resolvedMimeType,
              data: cleanBase64,
            },
          },
          { text: promptText },
        ],
      },
      config: {
        ...(lowThinking ? { thinkingConfig: { thinkingLevel: ThinkingLevel.LOW } } : {}),
        responseMimeType: "application/json",
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            brailleDetected: { type: Type.BOOLEAN },
            rawTranscription: { type: Type.STRING },
            detectedSourceLanguage: { type: Type.STRING },
            englishText: { type: Type.STRING },
            tamilText: { type: Type.STRING },
          },
        },
      },
    });

  let response;
  try {
    response = await withRetry(() => runDetect("gemini-4-hydrogen", true), 2);
  } catch (primaryErr) {
    if (isTransientError(primaryErr)) {
      response = await withRetry(() => runDetect("gemini-3.1-flash-lite", false), 2);
    } else {
      throw primaryErr;
    }
  }

  const rawJson = (response.text ?? "{}").trim();
  const parsed = JSON.parse(rawJson) as Partial<DetectModelOutput>;
  const rawTranscription = parsed.rawTranscription ?? "";
  const brailleDetected = Boolean(parsed.brailleDetected);
  const { detectedUnicodeBraille, cells } = brailleDetected
    ? buildCellsAndUnicodeFromText(rawTranscription)
    : { detectedUnicodeBraille: "", cells: [] };

  return {
    brailleDetected,
    detectedUnicodeBraille,
    rawTranscription,
    detectedSourceLanguage: parsed.detectedSourceLanguage ?? "",
    englishText: parsed.englishText ?? rawTranscription,
    tamilText: parsed.tamilText ?? rawTranscription,
    notes: brailleDetected
      ? ""
      : "No clear 6-dot Braille pattern was detected. Try closer, angled side lighting.",
    cells,
  };
}

async function synthesizeVoice(
  ai: GoogleGenAI,
  text: string,
  language: "en" | "ta",
  voiceName?: string,
  pace?: "normal" | "slow"
): Promise<string> {
  const resolvedVoice =
    typeof voiceName === "string" && ALLOWED_VOICES.has(voiceName) ? voiceName : "Kore";
  const isTamil = language === "ta";
  const styleInstruction = isTamil
    ? pace === "slow"
      ? "Speak slowly, warmly, and crystal-clearly in natural native Tamil pronunciation with clear pauses between words"
      : "Speak warmly, expressively, and crystal-clearly in natural native Tamil pronunciation"
    : pace === "slow"
      ? "Speak slowly, warmly, and crystal-clearly in natural English with gentle pauses between words"
      : "Speak warmly, expressively, and crystal-clearly in natural English narration";

  const callTts = (modelName: string) =>
    ai.models.generateContent({
      model: modelName,
      contents: [
        {
          role: "user",
          parts: [
            {
              text,
              speechMetadata: {
                style: styleInstruction,
              },
            },
          ],
        },
      ],
      config: {
        responseModalities: ["AUDIO"],
        speechConfig: {
          voiceConfig: {
            prebuiltVoiceConfig: { voiceName: resolvedVoice },
          },
        },
      },
    });

  let response;
  try {
    response = await withRetry(() => callTts("gemini-3.8-flash-lite-tts"), 2);
  } catch (primaryErr) {
    if (isTransientError(primaryErr)) {
      response = await withRetry(() => callTts("gemini-3.8-flash-tts"), 2);
    } else {
      throw primaryErr;
    }
  }

  const base64Audio = response.candidates?.[0]?.content?.parts?.[0]?.inlineData?.data;
  if (!base64Audio) {
    throw new Error("Speech model did not return audio data. Please try again.");
  }
  return base64Audio;
}

async function startServer(): Promise<void> {
  const app = express();
  app.use(express.json({ limit: "15mb" }));

  // Fast endpoint: detects Braille AND generates voice, streaming NDJSON when ?stream=1
  app.post("/api/braille/scan", async (req: Request, res: Response) => {
    const streamMode = req.query.stream === "1";

    try {
      const { imageBase64, mimeType, preferredLanguage, voiceName, pace } = (req.body ||
        {}) as DetectRequestBody;

      if (!imageBase64 || typeof imageBase64 !== "string") {
        res.status(400).json({ error: "Please provide an image to analyze." });
        return;
      }

      const cleanBase64 = imageBase64.replace(/^data:[^;]+;base64,/, "");
      const resolvedMimeType =
        typeof mimeType === "string" && mimeType.startsWith("image/") ? mimeType : "image/jpeg";
      const lang: "en" | "ta" = preferredLanguage === "en" ? "en" : "ta";

      const ai = getAiClient();

      if (streamMode) {
        res.setHeader("Content-Type", "application/x-ndjson; charset=utf-8");
        res.setHeader("Cache-Control", "no-cache, no-transform");
        res.flushHeaders?.();
      }

      const detection = await detectBrailleFromImage(ai, cleanBase64, resolvedMimeType, lang);

      if (streamMode) {
        res.write(`${JSON.stringify({ type: "detection", data: detection })}\n`);
      }

      const spokenText = (
        lang === "ta"
          ? detection.tamilText || detection.rawTranscription
          : detection.englishText || detection.rawTranscription
      ).trim();

      let audioBase64: string | null = null;
      let speechError: string | null = null;

      if (detection.brailleDetected && spokenText) {
        try {
          const ttsAi = getAiClient("v1beta");
          audioBase64 = await synthesizeVoice(ttsAi, spokenText, lang, voiceName, pace);
        } catch (ttsErr) {
          speechError = extractApiError(ttsErr).message;
        }
      }

      if (streamMode) {
        res.write(
          `${JSON.stringify({
            type: "audio",
            audioBase64,
            mimeType: audioBase64 ? "audio/wav" : null,
            speechError,
          })}\n`
        );
        res.end();
        return;
      }

      res.json({
        ...detection,
        audioBase64,
        mimeType: audioBase64 ? "audio/wav" : null,
        speechError,
      });
    } catch (err) {
      const { status, message } = extractApiError(err);
      if (streamMode && res.headersSent) {
        res.write(`${JSON.stringify({ type: "error", status, error: message })}\n`);
        res.end();
      } else {
        res.status(status).json({ error: message });
      }
    }
  });

  app.post("/api/braille/detect", async (req: Request, res: Response) => {
    try {
      const { imageBase64, mimeType, preferredLanguage } = (req.body || {}) as DetectRequestBody;

      if (!imageBase64 || typeof imageBase64 !== "string") {
        res.status(400).json({ error: "Please provide an image to analyze." });
        return;
      }

      const cleanBase64 = imageBase64.replace(/^data:[^;]+;base64,/, "");
      const resolvedMimeType =
        typeof mimeType === "string" && mimeType.startsWith("image/") ? mimeType : "image/jpeg";

      const ai = getAiClient();
      const detection = await detectBrailleFromImage(
        ai,
        cleanBase64,
        resolvedMimeType,
        preferredLanguage
      );
      res.json(detection);
    } catch (err) {
      const { status, message } = extractApiError(err);
      res.status(status).json({ error: message });
    }
  });

  app.post("/api/braille/speak", async (req: Request, res: Response) => {
    try {
      const { text, language, voiceName, pace } = (req.body || {}) as SpeakRequestBody;
      const trimmedText = typeof text === "string" ? text.trim() : "";

      if (!trimmedText) {
        res.status(400).json({ error: "Please provide text to convert into voice." });
        return;
      }

      if (trimmedText.length > 2000) {
        res
          .status(400)
          .json({ error: "Text is too long for single-pass speech conversion (max 2000 characters)." });
        return;
      }

      const ttsAi = getAiClient("v1beta");
      const lang: "en" | "ta" = language === "en" ? "en" : "ta";
      const audioBase64 = await synthesizeVoice(ttsAi, trimmedText, lang, voiceName, pace);

      res.json({
        audioBase64,
        mimeType: "audio/wav",
      });
    } catch (err) {
      const { status, message } = extractApiError(err);
      res.status(status).json({ error: message });
    }
  });

  if (process.env.NODE_ENV !== "production") {
    const { createServer: createViteServer } = await import("vite");
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, "dist");
    if (fs.existsSync(distPath)) {
      app.use(express.static(distPath));
      app.get("*", (_req: Request, res: Response) => {
        res.sendFile(path.join(distPath, "index.html"));
      });
    }
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`DotVoice server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error("Failed to start server:", err);
  process.exit(1);
});
