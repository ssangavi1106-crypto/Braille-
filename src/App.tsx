import { useEffect, useRef, useState } from "react";
import {
  Camera,
  Check,
  Copy,
  Eye,
  FileAudio,
  ImagePlus,
  Languages,
  Loader2,
  RefreshCw,
  Trash2,
  Upload,
  Volume2,
  X,
} from "lucide-react";
import { AudioPlayer } from "./components/AudioPlayer";
import { BrailleCellSvg } from "./components/BrailleCellSvg";
import { Header } from "./components/Header";
import {
  createThumbnailDataUrl,
  renderEmbossedBrailleSample,
  SAMPLE_BRAILLE_PRESETS,
  VOICE_OPTIONS,
} from "./lib/braille";
import type {
  DetectionResult,
  ScanHistoryItem,
  VoiceLanguage,
  VoiceName,
} from "./lib/braille";

type InputMode = "upload" | "camera" | "samples";

const HISTORY_STORAGE_KEY = "dotvoice_scan_history_v1";
const SILENT_WAV_DATA_URI =
  "data:audio/wav;base64,UklGRigAAABXQVZFZm10IBIAAAABAAEARKwAAIhYAQACABAAAABkYXRhAgAAAAEA";

function prepareImageForScan(dataUrl: string, enhance: boolean): Promise<string> {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      const maxDim = 768;
      const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
      const canvas = document.createElement("canvas");
      canvas.width = Math.max(1, Math.round(img.width * scale));
      canvas.height = Math.max(1, Math.round(img.height * scale));
      const ctx = canvas.getContext("2d");
      if (!ctx) {
        resolve(dataUrl);
        return;
      }
      if (enhance) {
        ctx.filter = "grayscale(100%) contrast(175%) brightness(102%)";
      }
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      resolve(canvas.toDataURL("image/jpeg", 0.78));
    };
    img.onerror = () => resolve(dataUrl);
    img.src = dataUrl;
  });
}

function base64WavToObjectUrl(base64: string, mimeType = "audio/wav"): string {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  const blob = new Blob([bytes], { type: mimeType });
  return URL.createObjectURL(blob);
}

export default function App() {
  const [inputMode, setInputMode] = useState<InputMode>("upload");
  const [selectedImageUrl, setSelectedImageUrl] = useState<string | null>(null);
  const [selectedMimeType, setSelectedMimeType] = useState<string>("image/jpeg");
  const [imageLabel, setImageLabel] = useState<string>("");
  const [enhanceContrast, setEnhanceContrast] = useState<boolean>(false);
  const [isDragging, setIsDragging] = useState<boolean>(false);

  // Camera state
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const [cameraActive, setCameraActive] = useState<boolean>(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [facingMode, setFacingMode] = useState<"environment" | "user">("environment");

  // Detection & transcript state
  const [targetLanguage, setTargetLanguage] = useState<VoiceLanguage>("ta");
  const [isDetecting, setIsDetecting] = useState<boolean>(false);
  const [detectionError, setDetectionError] = useState<string | null>(null);
  const [detectionResult, setDetectionResult] = useState<DetectionResult | null>(null);
  const [editableText, setEditableText] = useState<string>("");
  const [copied, setCopied] = useState<boolean>(false);
  const scanSequenceRef = useRef<number>(0);

  // Voice synthesis state
  const [voiceName, setVoiceName] = useState<VoiceName>("Kore");
  const [pace, setPace] = useState<"normal" | "slow">("normal");
  const [playbackSpeed, setPlaybackSpeed] = useState<number>(1);
  const [isSpeaking, setIsSpeaking] = useState<boolean>(false);
  const [speechError, setSpeechError] = useState<string | null>(null);
  const [audioUrl, setAudioUrl] = useState<string | null>(null);
  const [lastSpokenText, setLastSpokenText] = useState<string>("");

  // Recent scans history
  const [history, setHistory] = useState<ScanHistoryItem[]>(() => {
    try {
      const saved = localStorage.getItem(HISTORY_STORAGE_KEY);
      return saved ? (JSON.parse(saved) as ScanHistoryItem[]) : [];
    } catch {
      return [];
    }
  });

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const mobileCameraInputRef = useRef<HTMLInputElement | null>(null);
  const audioElementRef = useRef<HTMLAudioElement | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);

  const unlockBrowserAudio = () => {
    try {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (AudioCtx) {
        if (!audioCtxRef.current) {
          audioCtxRef.current = new AudioCtx();
        }
        if (audioCtxRef.current.state === "suspended") {
          void audioCtxRef.current.resume();
        }
      }
    } catch {
      // Ignore AudioContext restrictions
    }

    const audio = audioElementRef.current;
    if (audio && (!audio.src || !audio.src.startsWith("blob:"))) {
      try {
        audio.src = SILENT_WAV_DATA_URI;
        audio.volume = 0.01;
        const p = audio.play();
        if (p) {
          void p.catch(() => {});
        }
      } catch {
        // Ignore silent pre-unlock errors
      }
    }
  };

  useEffect(() => {
    try {
      localStorage.setItem(HISTORY_STORAGE_KEY, JSON.stringify(history.slice(0, 8)));
    } catch {
      // Ignore storage quota issues
    }
  }, [history]);

  useEffect(() => {
    return () => {
      if (audioUrl) {
        URL.revokeObjectURL(audioUrl);
      }
      stopCamera();
    };
  }, []);

  // Update active editable text whenever detectionResult or targetLanguage changes
  useEffect(() => {
    if (!detectionResult) return;
    const nextText =
      targetLanguage === "ta"
        ? detectionResult.tamilText || detectionResult.rawTranscription
        : detectionResult.englishText || detectionResult.rawTranscription;
    setEditableText(nextText);
  }, [detectionResult, targetLanguage]);

  const stopCamera = () => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
    setCameraActive(false);
  };

  const startCamera = async (requestedFacing: "environment" | "user" = facingMode) => {
    stopCamera();
    setCameraError(null);

    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      setCameraError(
        "Live camera preview is not supported in this browser. Use the mobile camera button below instead."
      );
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: { ideal: requestedFacing },
          width: { ideal: 1280 },
          height: { ideal: 720 },
        },
        audio: false,
      });
      streamRef.current = stream;
      setCameraActive(true);
      requestAnimationFrame(() => {
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
        }
      });
    } catch (err) {
      const message =
        err instanceof Error && err.name === "NotAllowedError"
          ? "Camera permission was denied. Allow camera access or capture a photo using the button below."
          : "Unable to open camera right now. You can still upload or take a photo with your device picker.";
      setCameraError(message);
    }
  };

  const handleModeSwitch = (mode: InputMode) => {
    setInputMode(mode);
    if (mode === "camera") {
      startCamera(facingMode);
    } else {
      stopCamera();
    }
  };

  const runAutoScan = async (
    rawImageUrl: string,
    langOverride: VoiceLanguage = targetLanguage,
    contrastOverride: boolean = enhanceContrast
  ) => {
    const sequenceId = ++scanSequenceRef.current;
    setIsDetecting(true);
    setIsSpeaking(false);
    setDetectionError(null);
    setSpeechError(null);

    try {
      const payloadImage = await prepareImageForScan(rawImageUrl, contrastOverride);
      if (sequenceId !== scanSequenceRef.current) return;

      const response = await fetch("/api/braille/scan?stream=1", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          imageBase64: payloadImage,
          mimeType: "image/jpeg",
          preferredLanguage: langOverride,
          voiceName,
          pace,
        }),
      });

      if (!response.ok) {
        const errData = await response.json().catch(() => ({}));
        throw new Error(errData.error || "Braille detection failed.");
      }

      let activeTranscript = "";
      let detectedResult: DetectionResult | null = null;

      const handleDetectionPayload = async (result: DetectionResult) => {
        if (sequenceId !== scanSequenceRef.current) return;
        detectedResult = result;
        setDetectionResult(result);

        activeTranscript =
          langOverride === "ta"
            ? result.tamilText || result.rawTranscription
            : result.englishText || result.rawTranscription;

        setEditableText(activeTranscript);
        setIsDetecting(false);

        if (result.brailleDetected && activeTranscript.trim()) {
          setIsSpeaking(true);
          const thumb = await createThumbnailDataUrl(rawImageUrl);
          if (sequenceId !== scanSequenceRef.current) return;
          const item: ScanHistoryItem = {
            id: `${Date.now()}`,
            timestamp: Date.now(),
            thumbnailDataUrl: thumb,
            result,
          };
          setHistory((prev) => [item, ...prev].slice(0, 8));
        }
      };

      const handleAudioPayload = (payload: {
        audioBase64?: string | null;
        mimeType?: string | null;
        speechError?: string | null;
      }) => {
        if (sequenceId !== scanSequenceRef.current) return;
        setIsSpeaking(false);
        if (payload.audioBase64) {
          setAudioUrl((prevUrl) => {
            if (prevUrl) URL.revokeObjectURL(prevUrl);
            return base64WavToObjectUrl(payload.audioBase64!, payload.mimeType || "audio/wav");
          });
          setLastSpokenText(activeTranscript);
        } else if (payload.speechError) {
          setSpeechError(payload.speechError);
        }
      };

      const contentType = response.headers.get("content-type") || "";
      if (contentType.includes("application/x-ndjson") && response.body) {
        const reader = response.body.getReader();
        const decoder = new TextDecoder();
        let buffer = "";

        while (true) {
          const { value, done } = await reader.read();
          if (done) break;
          if (sequenceId !== scanSequenceRef.current) {
            await reader.cancel().catch(() => {});
            return;
          }
          buffer += decoder.decode(value, { stream: true });
          const lines = buffer.split("\n");
          buffer = lines.pop() ?? "";

          for (const line of lines) {
            const trimmed = line.trim();
            if (!trimmed) continue;
            const event = JSON.parse(trimmed) as
              | { type: "detection"; data: DetectionResult }
              | {
                  type: "audio";
                  audioBase64?: string | null;
                  mimeType?: string | null;
                  speechError?: string | null;
                }
              | { type: "error"; error?: string };

            if (event.type === "detection") {
              await handleDetectionPayload(event.data);
            } else if (event.type === "audio") {
              handleAudioPayload(event);
            } else if (event.type === "error") {
              throw new Error(event.error || "Braille detection failed.");
            }
          }
        }

        if (buffer.trim() && sequenceId === scanSequenceRef.current) {
          const event = JSON.parse(buffer.trim()) as
            | { type: "detection"; data: DetectionResult }
            | {
                type: "audio";
                audioBase64?: string | null;
                mimeType?: string | null;
                speechError?: string | null;
              }
            | { type: "error"; error?: string };
          if (event.type === "detection") {
            await handleDetectionPayload(event.data);
          } else if (event.type === "audio") {
            handleAudioPayload(event);
          } else if (event.type === "error") {
            throw new Error(event.error || "Braille detection failed.");
          }
        }
      } else {
        const data = (await response.json()) as DetectionResult & {
          audioBase64?: string | null;
          mimeType?: string | null;
          speechError?: string | null;
        };
        await handleDetectionPayload(data);
        handleAudioPayload(data);
      }

      if (!detectedResult && sequenceId === scanSequenceRef.current) {
        setIsDetecting(false);
        setIsSpeaking(false);
      }
    } catch (err) {
      if (sequenceId !== scanSequenceRef.current) return;
      setDetectionError(
        err instanceof Error ? err.message : "Could not analyze the image. Please try again."
      );
      setIsSpeaking(false);
    } finally {
      if (sequenceId === scanSequenceRef.current) {
        setIsDetecting(false);
        setIsSpeaking(false);
      }
    }
  };

  const captureFromCamera = () => {
    unlockBrowserAudio();
    const video = videoRef.current;
    if (!video || !video.videoWidth || !video.videoHeight) return;

    const canvas = document.createElement("canvas");
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    const dataUrl = canvas.toDataURL("image/jpeg", 0.9);

    stopCamera();
    setSelectedImageUrl(dataUrl);
    setSelectedMimeType("image/jpeg");
    setImageLabel("Camera capture");
    setInputMode("upload");
    void runAutoScan(dataUrl);
  };

  const loadFile = (file: File) => {
    unlockBrowserAudio();
    if (!file.type.startsWith("image/")) {
      setDetectionError("Please choose a valid image file (JPG, PNG, or WEBP).");
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") {
        stopCamera();
        setSelectedImageUrl(reader.result);
        setSelectedMimeType(file.type || "image/jpeg");
        setImageLabel(file.name);
        setInputMode("upload");
        void runAutoScan(reader.result);
      }
    };
    reader.readAsDataURL(file);
  };

  const handleLoadSample = (preset: (typeof SAMPLE_BRAILLE_PRESETS)[number]) => {
    unlockBrowserAudio();
    stopCamera();
    const dataUrl = renderEmbossedBrailleSample(preset.phrase);
    setSelectedImageUrl(dataUrl);
    setSelectedMimeType("image/jpeg");
    setImageLabel(`Sample: ${preset.title}`);
    setInputMode("upload");
    void runAutoScan(dataUrl);
  };

  const handleClearScan = () => {
    scanSequenceRef.current += 1;
    stopCamera();
    setSelectedImageUrl(null);
    setImageLabel("");
    setDetectionResult(null);
    setEditableText("");
    setDetectionError(null);
    setSpeechError(null);
    setIsDetecting(false);
    if (audioUrl) {
      URL.revokeObjectURL(audioUrl);
      setAudioUrl(null);
    }
  };

  const speakText = async (textToSpeak: string, lang: VoiceLanguage) => {
    unlockBrowserAudio();
    const clean = textToSpeak.trim();
    if (!clean) {
      setSpeechError("There is no text to convert into voice yet.");
      return;
    }

    setIsSpeaking(true);
    setSpeechError(null);

    try {
      const response = await fetch("/api/braille/speak", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          text: clean,
          language: lang,
          voiceName,
          pace,
        }),
      });

      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.error || "Unable to generate speech.");
      }

      setAudioUrl((prevUrl) => {
        if (prevUrl) URL.revokeObjectURL(prevUrl);
        return base64WavToObjectUrl(data.audioBase64, data.mimeType || "audio/wav");
      });
      setLastSpokenText(clean);
    } catch (err) {
      setSpeechError(
        err instanceof Error ? err.message : "Speech conversion failed. Please try again."
      );
    } finally {
      setIsSpeaking(false);
    }
  };

  const handleLanguageSwitch = (lang: VoiceLanguage) => {
    unlockBrowserAudio();
    setTargetLanguage(lang);
    setSpeechError(null);
    if (detectionResult) {
      const nextText =
        lang === "ta"
          ? detectionResult.tamilText || detectionResult.rawTranscription
          : detectionResult.englishText || detectionResult.rawTranscription;
      setEditableText(nextText);
      if (nextText.trim()) {
        void speakText(nextText, lang);
      }
    }
  };

  const handleCopyTranscript = async () => {
    if (!editableText.trim()) return;
    try {
      await navigator.clipboard.writeText(editableText);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // Clipboard blocked
    }
  };

  const handleRestoreHistory = (item: ScanHistoryItem) => {
    stopCamera();
    setSelectedImageUrl(item.thumbnailDataUrl);
    setImageLabel("Restored from recent scans");
    setDetectionResult(item.result);
    setDetectionError(null);
    setSpeechError(null);
    const nextText =
      targetLanguage === "ta"
        ? item.result.tamilText || item.result.rawTranscription
        : item.result.englishText || item.result.rawTranscription;
    setEditableText(nextText);
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  return (
    <div className="min-h-screen bg-gradient-to-br from-[#FFFBEB] via-[#ECFDF5] to-[#FFF7ED] animate-gradient-slow text-[#18241E]">
      <Header onNewScan={handleClearScan} />

      <main id="scanner" className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
        {/* Hero Intro */}
        <div className="max-w-3xl animate-fade-up">
          <h1 className="font-display text-3xl font-bold tracking-tight text-[#064E3B] sm:text-4xl [text-wrap:balance]">
            <span className="bg-gradient-to-r from-[#065F46] via-[#0F766E] to-[#B45309] bg-clip-text text-transparent">
              Braille Speech Recognition
            </span>
          </h1>
        </div>

        {/* Main 2-Column Studio */}
        <div className="mt-8 grid grid-cols-1 gap-8 lg:grid-cols-12 lg:items-start">
          {/* Left Column: Photo Upload & Camera Studio */}
          <section
            aria-label="Braille photo capture"
            className="animate-fade-up lg:col-span-6 rounded-2xl border border-[#A7F3D0]/90 bg-white/95 p-5 shadow-md shadow-emerald-950/10 backdrop-blur-xs transition-shadow duration-200 hover:shadow-lg hover:shadow-emerald-950/15 sm:p-6"
          >
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="font-display text-lg font-semibold text-[#047857]">
                1. Capture or Upload Photo
              </h2>

              <div
                role="tablist"
                aria-label="Photo input source"
                className="inline-flex rounded-lg border border-[#A7F3D0] bg-[#ECFDF5]/85 p-1"
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={inputMode === "upload"}
                  onClick={() => handleModeSwitch("upload")}
                  className={`flex min-h-[38px] items-center gap-1.5 rounded-md px-3 text-xs font-semibold transition-all duration-200 whitespace-nowrap shrink-0 ${
                    inputMode === "upload"
                      ? "bg-[#047857] text-white shadow-xs"
                      : "text-[#065F46] hover:bg-white/75"
                  }`}
                >
                  <Upload className="h-3.5 w-3.5" />
                  <span>Upload</span>
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={inputMode === "camera"}
                  onClick={() => handleModeSwitch("camera")}
                  className={`flex min-h-[38px] items-center gap-1.5 rounded-md px-3 text-xs font-semibold transition-all duration-200 whitespace-nowrap shrink-0 ${
                    inputMode === "camera"
                      ? "bg-[#0F766E] text-white shadow-xs"
                      : "text-[#0F766E] hover:bg-white/75"
                  }`}
                >
                  <Camera className="h-3.5 w-3.5" />
                  <span>Camera</span>
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={inputMode === "samples"}
                  onClick={() => handleModeSwitch("samples")}
                  className={`flex min-h-[38px] items-center gap-1.5 rounded-md px-3 text-xs font-semibold transition-all duration-200 whitespace-nowrap shrink-0 ${
                    inputMode === "samples"
                      ? "bg-[#B45309] text-white shadow-xs"
                      : "text-[#92400E] hover:bg-white/75"
                  }`}
                >
                  <Eye className="h-3.5 w-3.5" />
                  <span>Samples</span>
                </button>
              </div>
            </div>

            {/* Hidden File Inputs */}
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) loadFile(file);
                e.target.value = "";
              }}
            />
            <input
              ref={mobileCameraInputRef}
              type="file"
              accept="image/*"
              capture="environment"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) loadFile(file);
                e.target.value = "";
              }}
            />

            <div className="mt-5">
              {inputMode === "camera" ? (
                <div className="space-y-4">
                  <div className="relative overflow-hidden rounded-xl border border-[#A7F3D0] bg-[#0F241C] aspect-[4/3] flex items-center justify-center">
                    {cameraActive ? (
                      <video
                        ref={videoRef}
                        autoPlay
                        playsInline
                        muted
                        className="h-full w-full object-cover"
                      />
                    ) : (
                      <div className="px-6 text-center text-[#ECFDF5]">
                        <Camera className="mx-auto h-10 w-10 text-[#34D399] animate-float-gentle" />
                        <p className="mt-3 text-sm leading-relaxed">
                          {cameraError || "Starting camera preview..."}
                        </p>
                      </div>
                    )}

                    {/* Subtle framing guides when camera is live */}
                    {cameraActive && (
                      <div
                        aria-hidden="true"
                        className="pointer-events-none absolute inset-6 rounded-lg border border-[#FCD34D]/60"
                      />
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-3">
                    {cameraActive && (
                      <>
                        <button
                          type="button"
                          onClick={captureFromCamera}
                          className="flex min-h-[46px] flex-1 items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-[#065F46] via-[#047857] to-[#B45309] animate-gradient-flow px-5 py-2.5 text-sm font-semibold text-white shadow-sm transition-all duration-200 hover:-translate-y-0.5 active:scale-[0.98] whitespace-nowrap focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#047857]"
                        >
                          <Camera className="h-4 w-4" />
                          <span>Capture Photo</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            const next = facingMode === "environment" ? "user" : "environment";
                            setFacingMode(next);
                            startCamera(next);
                          }}
                          className="flex min-h-[46px] items-center gap-1.5 rounded-xl border border-[#A7F3D0] bg-[#ECFDF5] px-4 py-2.5 text-sm font-medium text-[#065F46] transition-all duration-200 hover:-translate-y-0.5 hover:bg-[#D1FAE5] whitespace-nowrap"
                        >
                          <RefreshCw className="h-4 w-4 text-[#047857]" />
                          <span>Flip Camera</span>
                        </button>
                      </>
                    )}
                    <button
                      type="button"
                      onClick={() => mobileCameraInputRef.current?.click()}
                      className="flex min-h-[46px] items-center justify-center gap-2 rounded-xl border border-[#FDE68A] bg-[#FFFBEB] px-4 py-2.5 text-sm font-medium text-[#92400E] transition-all duration-200 hover:-translate-y-0.5 hover:bg-[#FEF3C7] whitespace-nowrap"
                    >
                      <ImagePlus className="h-4 w-4 text-[#B45309]" />
                      <span>Use Device Camera App</span>
                    </button>
                  </div>
                </div>
              ) : inputMode === "samples" ? (
                <div className="space-y-3">
                  <p className="text-sm text-[#47594F]">
                    No Braille sheet nearby? Pick a generated embossed Braille sample to test real
                    dot detection and Tamil/English speech.
                  </p>
                  <div className="grid grid-cols-1 gap-3">
                    {SAMPLE_BRAILLE_PRESETS.map((preset, idx) => {
                      const sampleStyles = [
                        {
                          card: "border-[#A7F3D0] bg-gradient-to-r from-[#ECFDF5] to-[#FFFBEB] hover:border-[#047857] hover:from-[#D1FAE5] hover:to-[#FEF3C7]",
                          btn: "bg-[#047857]",
                        },
                        {
                          card: "border-[#FDE68A] bg-gradient-to-r from-[#FFFBEB] to-[#FFEDD5] hover:border-[#B45309] hover:from-[#FEF3C7] hover:to-[#FED7AA]",
                          btn: "bg-[#B45309]",
                        },
                        {
                          card: "border-[#99F6E4] bg-gradient-to-r from-[#F0FDFA] to-[#ECFDF5] hover:border-[#0F766E] hover:from-[#CCFBF1] hover:to-[#D1FAE5]",
                          btn: "bg-[#0F766E]",
                        },
                      ][idx % 3];
                      return (
                        <button
                          key={preset.id}
                          type="button"
                          onClick={() => handleLoadSample(preset)}
                          className={`flex min-h-[68px] items-center justify-between gap-4 rounded-xl border p-4 text-left transition-all duration-200 hover:-translate-y-0.5 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#047857] ${sampleStyles.card}`}
                        >
                          <div>
                            <p className="text-sm font-semibold text-[#18241E]">{preset.title}</p>
                            <p className="mt-0.5 text-xs text-[#47594F]">
                              {preset.subtitle} · {preset.languageHint}
                            </p>
                          </div>
                          <span
                            className={`rounded-lg px-3 py-1.5 text-xs font-semibold text-white whitespace-nowrap shrink-0 ${sampleStyles.btn}`}
                          >
                            Load Sample
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              ) : selectedImageUrl ? (
                <div className="space-y-4">
                  <div className="relative overflow-hidden rounded-xl border border-[#A7F3D0] bg-gradient-to-br from-[#ECFDF5] via-[#FFFBEB] to-[#FFF7ED]">
                    <img
                      src={selectedImageUrl}
                      alt={imageLabel || "Uploaded Braille photo"}
                      referrerPolicy="no-referrer"
                      className={`max-h-[360px] w-full object-contain transition-[filter] duration-150 ${
                        enhanceContrast ? "grayscale contrast-175 brightness-105" : ""
                      }`}
                    />
                    {isDetecting && (
                      <div
                        aria-hidden="true"
                        className="pointer-events-none absolute inset-x-0 top-0 h-full overflow-hidden"
                      >
                        <div className="h-14 w-full bg-gradient-to-r from-[#10B981]/30 via-[#14B8A6]/40 to-[#F59E0B]/35 border-b-2 border-[#047857] animate-scan-sweep" />
                      </div>
                    )}
                    <button
                      type="button"
                      onClick={handleClearScan}
                      aria-label="Remove photo"
                      className="absolute top-3 right-3 flex h-10 w-10 items-center justify-center rounded-lg border border-[#A7F3D0] bg-white/95 text-[#047857] shadow-xs transition-all duration-200 hover:scale-105 hover:bg-[#ECFDF5] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#047857]"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-3 text-xs text-[#47594F]">
                    <span className="truncate max-w-[240px] font-medium">{imageLabel || "Selected photo"}</span>

                    <label className="flex cursor-pointer items-center gap-2 select-none">
                      <input
                        type="checkbox"
                        checked={enhanceContrast}
                        onChange={(e) => {
                          const next = e.target.checked;
                          setEnhanceContrast(next);
                          if (selectedImageUrl) {
                            void runAutoScan(selectedImageUrl, targetLanguage, next);
                          }
                        }}
                        className="h-4 w-4 rounded border-[#A7F3D0] accent-[#047857]"
                      />
                      <span className="font-medium text-[#18241E]">
                        Enhance Embossed Dot Contrast
                      </span>
                    </label>
                  </div>
                </div>
              ) : (
                <div
                  onDragOver={(e) => {
                    e.preventDefault();
                    setIsDragging(true);
                  }}
                  onDragLeave={() => setIsDragging(false)}
                  onDrop={(e) => {
                    e.preventDefault();
                    setIsDragging(false);
                    const file = e.dataTransfer.files?.[0];
                    if (file) loadFile(file);
                  }}
                  className={`flex min-h-[280px] flex-col items-center justify-center rounded-xl border-2 border-dashed p-6 text-center transition-all duration-200 ${
                    isDragging
                      ? "scale-[1.015] border-[#047857] bg-gradient-to-br from-[#D1FAE5] via-[#FEF3C7] to-[#FFEDD5]"
                      : "border-[#6EE7B7] bg-gradient-to-br from-[#ECFDF5] via-[#FFFBEB]/85 to-[#FFEDD5]/75"
                  }`}
                >
                  <div className="animate-float-gentle animate-soft-glow flex h-12 w-12 items-center justify-center rounded-xl bg-gradient-to-br from-[#065F46] via-[#047857] to-[#B45309] animate-gradient-flow text-white shadow-sm">
                    <Upload className="h-5 w-5" />
                  </div>
                  <p className="mt-4 text-sm font-semibold text-[#18241E]">
                    Drop a Braille photo here, or choose an option below
                  </p>
                  <p className="mt-1 max-w-sm text-xs leading-relaxed text-[#47594F]">
                    Works best with side-lit embossed paper, books, signage, or clear overhead photos
                    (JPG, PNG, WEBP).
                  </p>

                  <div className="mt-5 flex flex-wrap items-center justify-center gap-3">
                    <button
                      type="button"
                      onClick={() => {
                        unlockBrowserAudio();
                        fileInputRef.current?.click();
                      }}
                      className="flex min-h-[44px] items-center gap-2 rounded-xl bg-gradient-to-r from-[#047857] to-[#0F766E] px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition-all duration-200 hover:-translate-y-0.5 hover:from-[#065F46] hover:to-[#047857] active:scale-[0.98] whitespace-nowrap focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#047857]"
                    >
                      <ImagePlus className="h-4 w-4" />
                      <span>Choose Photo</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => handleModeSwitch("camera")}
                      className="flex min-h-[44px] items-center gap-2 rounded-xl border border-[#FDE68A] bg-[#FFFBEB] px-4 py-2.5 text-sm font-semibold text-[#92400E] transition-all duration-200 hover:-translate-y-0.5 hover:bg-[#FEF3C7] active:scale-[0.98] whitespace-nowrap focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#B45309]"
                    >
                      <Camera className="h-4 w-4 text-[#B45309]" />
                      <span>Take Photo</span>
                    </button>
                  </div>

                  <button
                    type="button"
                    onClick={() => handleLoadSample(SAMPLE_BRAILLE_PRESETS[1])}
                    className="mt-4 text-xs font-semibold text-[#047857] underline-offset-4 hover:underline"
                  >
                    Or try a sample Braille photo right now
                  </button>
                </div>
              )}
            </div>

            {/* Automatic Scan Status & Errors */}
            {(isDetecting || detectionError || selectedImageUrl) && (
              <div className="mt-5 border-t border-[#D1FAE5] pt-4">
                {isDetecting && (
                  <div className="animate-fade-up flex items-center gap-2.5 rounded-xl border border-[#6EE7B7] bg-gradient-to-r from-[#ECFDF5] via-[#FFFBEB] to-[#FFEDD5] px-4 py-3 text-sm font-semibold text-[#065F46]">
                    <Loader2 className="h-4 w-4 animate-spin text-[#047857] shrink-0" />
                    <span>Reading Braille dots...</span>
                  </div>
                )}

                {!isDetecting && isSpeaking && (
                  <div className="animate-fade-up flex items-center gap-2.5 rounded-xl border border-[#FDE68A] bg-gradient-to-r from-[#FFFBEB] via-[#ECFDF5] to-[#FFEDD5] px-4 py-3 text-sm font-semibold text-[#92400E]">
                    <Loader2 className="h-4 w-4 animate-spin text-[#B45309] shrink-0" />
                    <span>
                      {targetLanguage === "ta"
                        ? "Words detected! Generating Tamil voice..."
                        : "Words detected! Generating English voice..."}
                    </span>
                  </div>
                )}

                {!isDetecting && !isSpeaking && !detectionError && selectedImageUrl && (
                  <div className="flex flex-wrap items-center justify-between gap-3 text-xs text-[#47594F]">
                    <span>
                      Detection &amp; voice run automatically when a photo is uploaded or captured.
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        unlockBrowserAudio();
                        fileInputRef.current?.click();
                      }}
                      className="font-semibold text-[#047857] underline-offset-4 hover:underline whitespace-nowrap"
                    >
                      Upload another photo
                    </button>
                  </div>
                )}

                {detectionError && (
                  <div
                    role="alert"
                    className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800"
                  >
                    <span>{detectionError}</span>
                    <button
                      type="button"
                      onClick={() => {
                        if (selectedImageUrl) void runAutoScan(selectedImageUrl);
                      }}
                      disabled={isDetecting || !selectedImageUrl}
                      className="min-h-[36px] rounded-lg border border-red-300 bg-white px-3 py-1.5 text-xs font-semibold text-red-800 transition-colors hover:bg-red-100 whitespace-nowrap shrink-0"
                    >
                      Retry
                    </button>
                  </div>
                )}
              </div>
            )}
          </section>

          {/* Right Column: Language Switch, Detected Words & Voice Studio */}
          <section
            aria-label="Voice conversion and detected text"
            className="animate-fade-up-delay lg:col-span-6 rounded-2xl border border-[#FCD34D]/80 bg-white/95 p-5 shadow-md shadow-amber-950/10 backdrop-blur-xs transition-shadow duration-200 hover:shadow-lg hover:shadow-emerald-950/15 sm:p-6"
          >
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="font-display text-lg font-semibold text-[#92400E]">
                2. Voice Language &amp; Transcript
              </h2>

              {/* Tamil / English Output Language Toggle */}
              <div
                role="group"
                aria-label="Output voice language"
                className="inline-flex rounded-lg border border-[#FDE68A] bg-[#FFFBEB] p-1"
              >
                <button
                  type="button"
                  onClick={() => handleLanguageSwitch("ta")}
                  aria-pressed={targetLanguage === "ta"}
                  className={`flex min-h-[40px] items-center gap-1.5 rounded-md px-3.5 text-sm font-semibold transition-all duration-200 whitespace-nowrap shrink-0 ${
                    targetLanguage === "ta"
                      ? "bg-gradient-to-r from-[#047857] to-[#0F766E] text-white shadow-xs"
                      : "text-[#065F46] hover:bg-white/80"
                  }`}
                >
                  <Languages className="h-3.5 w-3.5" />
                  <span>தமிழ் (Tamil)</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleLanguageSwitch("en")}
                  aria-pressed={targetLanguage === "en"}
                  className={`flex min-h-[40px] items-center gap-1.5 rounded-md px-3.5 text-sm font-semibold transition-all duration-200 whitespace-nowrap shrink-0 ${
                    targetLanguage === "en"
                      ? "bg-gradient-to-r from-[#B45309] to-[#C2410C] text-white shadow-xs"
                      : "text-[#92400E] hover:bg-white/80"
                  }`}
                >
                  <span>English</span>
                </button>
              </div>
            </div>

            {/* Detection Metadata Strip */}
            {detectionResult && (
              <div className="animate-fade-up mt-4 flex flex-wrap items-center gap-x-2.5 gap-y-1 border-b border-[#D1FAE5] pb-3 text-xs text-[#47594F]">
                <span className="font-semibold text-[#047857]">
                  {detectionResult.brailleDetected ? "Braille Detected" : "No Braille Cells Found"}
                </span>
                {detectionResult.detectedSourceLanguage && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span>Source: {detectionResult.detectedSourceLanguage}</span>
                  </>
                )}
                {detectionResult.cells?.length > 0 && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="tabular-nums font-medium text-[#B45309]">
                      {detectionResult.cells.length} cells read
                    </span>
                  </>
                )}
              </div>
            )}

            {/* Unicode Braille Strip */}
            {detectionResult?.detectedUnicodeBraille && (
              <div className="animate-fade-up mt-4 rounded-xl border border-[#A7F3D0] bg-gradient-to-r from-[#ECFDF5] via-[#FFFBEB] to-[#FFF7ED] px-4 py-3">
                <div className="flex items-center justify-between text-xs text-[#47594F]">
                  <span className="font-medium text-[#065F46]">Detected Braille Pattern</span>
                  {detectionResult.rawTranscription && (
                    <span className="font-mono text-[#18241E]">
                      Raw: &ldquo;{detectionResult.rawTranscription}&rdquo;
                    </span>
                  )}
                </div>
                <p
                  aria-label="Unicode Braille transcription"
                  className="mt-1.5 break-words font-mono text-xl tracking-widest text-[#047857]"
                >
                  {detectionResult.detectedUnicodeBraille}
                </p>
              </div>
            )}

            {/* Editable Transcript Area */}
            <div className="mt-4">
              <div className="flex items-center justify-between">
                <label
                  htmlFor="transcript-editor"
                  className="text-sm font-semibold text-[#065F46]"
                >
                  {targetLanguage === "ta"
                    ? "Tamil Output (தமிழ் உரை)"
                    : "English Output"}
                </label>

                <button
                  type="button"
                  disabled={!editableText.trim()}
                  onClick={handleCopyTranscript}
                  className="flex min-h-[34px] items-center gap-1.5 rounded-md px-2.5 text-xs font-medium text-[#B45309] transition-colors hover:bg-[#FEF3C7]/70 disabled:opacity-40"
                >
                  {copied ? (
                    <>
                      <Check className="h-3.5 w-3.5 text-[#047857]" />
                      <span>Copied</span>
                    </>
                  ) : (
                    <>
                      <Copy className="h-3.5 w-3.5" />
                      <span>Copy Text</span>
                    </>
                  )}
                </button>
              </div>

              <textarea
                id="transcript-editor"
                rows={4}
                value={editableText}
                onChange={(e) => setEditableText(e.target.value)}
                placeholder={
                  targetLanguage === "ta"
                    ? "Upload a Braille photo to hear Tamil voice automatically, or type Tamil/English words here..."
                    : "Upload a Braille photo to hear English voice automatically, or type any words here..."
                }
                className="mt-2 w-full rounded-xl border border-[#A7F3D0] bg-[#F8FFFC] px-4 py-3 text-base leading-relaxed text-[#18241E] placeholder:text-[#64786D] transition-colors focus:border-[#047857] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#047857]/25"
              />

              {detectionResult?.notes && (
                <p className="mt-2 text-xs leading-relaxed text-[#47594F]">
                  {detectionResult.notes}
                </p>
              )}
            </div>

            {/* Voice Controls */}
            <div className="mt-5 grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label htmlFor="voice-select" className="block text-xs font-semibold text-[#065F46]">
                  Voice Character
                </label>
                <select
                  id="voice-select"
                  value={voiceName}
                  onChange={(e) => setVoiceName(e.target.value as VoiceName)}
                  className="mt-1.5 min-h-[42px] w-full rounded-xl border border-[#A7F3D0] bg-[#F8FFFC] px-3 text-sm text-[#18241E] transition-colors focus:border-[#047857] focus:bg-white focus:outline-none"
                >
                  {VOICE_OPTIONS.map((v) => (
                    <option key={v.id} value={v.id}>
                      {v.label} — {v.tone}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <span className="block text-xs font-semibold text-[#065F46]">Reading Pace</span>
                <div className="mt-1.5 grid grid-cols-2 gap-1 rounded-xl border border-[#FDE68A] bg-[#FFFBEB] p-1">
                  <button
                    type="button"
                    onClick={() => setPace("normal")}
                    className={`min-h-[34px] rounded-lg text-xs font-semibold transition-all duration-200 ${
                      pace === "normal"
                        ? "bg-[#047857] text-white shadow-xs"
                        : "text-[#065F46] hover:bg-white/80"
                    }`}
                  >
                    Natural
                  </button>
                  <button
                    type="button"
                    onClick={() => setPace("slow")}
                    className={`min-h-[34px] rounded-lg text-xs font-semibold transition-all duration-200 ${
                      pace === "slow"
                        ? "bg-[#B45309] text-white shadow-xs"
                        : "text-[#92400E] hover:bg-white/80"
                    }`}
                  >
                    Slow &amp; Clear
                  </button>
                </div>
              </div>
            </div>

            <div className="mt-4">
              <button
                type="button"
                disabled={!editableText.trim() || isSpeaking}
                onClick={() => speakText(editableText, targetLanguage)}
                className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-[#065F46] via-[#047857] to-[#B45309] animate-gradient-flow animate-soft-glow px-5 py-3 text-sm font-semibold text-white transition-all duration-200 hover:-translate-y-0.5 active:scale-[0.99] disabled:cursor-not-allowed disabled:animate-none disabled:bg-none disabled:bg-[#E2ECE6] disabled:text-[#47594F] disabled:shadow-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#047857]"
              >
                {isSpeaking ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    <span>
                      {targetLanguage === "ta"
                        ? "Generating Tamil Voice..."
                        : "Generating English Voice..."}
                    </span>
                  </>
                ) : (
                  <>
                    <FileAudio className="h-4 w-4" />
                    <span>
                      {targetLanguage === "ta"
                        ? "Convert to Tamil Voice & Play"
                        : "Convert to English Voice & Play"}
                    </span>
                  </>
                )}
              </button>

              {speechError && (
                <div
                  role="alert"
                  className="mt-3 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800"
                >
                  <span>{speechError}</span>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => speakText(editableText, targetLanguage)}
                      className="min-h-[36px] rounded-lg border border-red-300 bg-white px-3 py-1.5 text-xs font-semibold text-red-800 transition-colors hover:bg-red-100 whitespace-nowrap"
                    >
                      Retry Voice
                    </button>
                    {typeof window !== "undefined" && "speechSynthesis" in window && (
                      <button
                        type="button"
                        onClick={() => {
                          window.speechSynthesis.cancel();
                          const utterance = new SpeechSynthesisUtterance(editableText);
                          utterance.lang = targetLanguage === "ta" ? "ta-IN" : "en-US";
                          utterance.rate = pace === "slow" ? 0.78 : 1;
                          window.speechSynthesis.speak(utterance);
                        }}
                        className="min-h-[36px] rounded-lg border border-red-300 bg-white px-3 py-1.5 text-xs font-semibold text-red-800 transition-colors hover:bg-red-100 whitespace-nowrap"
                      >
                        Use Device Voice
                      </button>
                    )}
                  </div>
                </div>
              )}
            </div>

            {/* Audio Playback Bar (always mounts underlying audio element for gesture unlock) */}
            <div className={audioUrl ? "mt-4" : "hidden"}>
              <AudioPlayer
                audioUrl={audioUrl}
                language={targetLanguage}
                spokenText={lastSpokenText}
                playbackSpeed={playbackSpeed}
                onSpeedChange={setPlaybackSpeed}
                audioElementRef={audioElementRef}
              />
            </div>

            {/* 6-Dot Cell Matrix Breakdown */}
            {detectionResult?.cells && detectionResult.cells.length > 0 && (
              <div className="mt-6 border-t border-[#D1FAE5] pt-5">
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-semibold text-[#065F46]">
                    Detected 6-Dot Cell Breakdown
                  </h3>
                  <span className="font-mono text-xs tabular-nums font-medium text-[#B45309]">
                    {detectionResult.cells.length} cells
                  </span>
                </div>

                <div className="mt-3 flex gap-2 overflow-x-auto pb-2">
                  {detectionResult.cells.map((cell, idx) => {
                    const palette = [
                      {
                        box: "border-[#6EE7B7] bg-gradient-to-b from-[#ECFDF5] to-[#D1FAE5]",
                        dot: "#047857",
                        bin: "text-[#065F46]",
                      },
                      {
                        box: "border-[#FCD34D] bg-gradient-to-b from-[#FFFBEB] to-[#FEF3C7]",
                        dot: "#B45309",
                        bin: "text-[#92400E]",
                      },
                      {
                        box: "border-[#99F6E4] bg-gradient-to-b from-[#F0FDFA] to-[#CCFBF1]",
                        dot: "#0F766E",
                        bin: "text-[#115E59]",
                      },
                      {
                        box: "border-[#FDBA74] bg-gradient-to-b from-[#FFF7ED] to-[#FFEDD5]",
                        dot: "#C2410C",
                        bin: "text-[#9A3412]",
                      },
                    ][idx % 4];
                    return (
                      <div
                        key={`${cell.unicode}-${idx}`}
                        style={{ animationDelay: `${Math.min(idx * 35, 350)}ms` }}
                        className={`animate-cell-pop flex min-w-[66px] shrink-0 flex-col items-center rounded-xl border px-2.5 py-2.5 text-center transition-transform duration-200 hover:-translate-y-1.5 ${palette.box}`}
                      >
                        <span className="text-sm font-semibold text-[#18241E]">
                          {cell.character === " " || cell.character === "space"
                            ? "space"
                            : cell.character}
                        </span>
                        <div className="my-1.5">
                          <BrailleCellSvg
                            dots={
                              Array.isArray(cell.dots) && cell.dots.length === 6
                                ? cell.dots
                                : [0, 0, 0, 0, 0, 0]
                            }
                            size="sm"
                            activeColor={palette.dot}
                            label={`Cell ${idx + 1}: ${cell.character}`}
                          />
                        </div>
                        <span className={`font-mono text-[10px] tabular-nums ${palette.bin}`}>
                          {Array.isArray(cell.dots) ? cell.dots.join("") : "000000"}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </section>
        </div>
      </main>

      {/* Recent Scans Section */}
      <section
        id="history"
        className="border-t border-[#A7F3D0]/70 bg-gradient-to-r from-[#ECFDF5]/90 via-[#FFFBEB]/95 to-[#FFEDD5]/85 py-14"
      >
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="flex items-center justify-between gap-4">
            <div>
              <h2 className="font-display text-2xl font-bold tracking-tight text-[#064E3B]">
                Recent Scans
              </h2>
              <p className="mt-1 text-sm text-[#47594F]">
                Reopen any recent Braille capture to switch between Tamil and English speech.
              </p>
            </div>

            {history.length > 0 && (
              <button
                type="button"
                onClick={() => setHistory([])}
                className="flex min-h-[40px] items-center gap-1.5 rounded-lg border border-[#FDE68A] bg-white px-3.5 py-2 text-xs font-semibold text-[#B45309] transition-all duration-200 hover:-translate-y-0.5 hover:bg-[#FFFBEB]"
              >
                <Trash2 className="h-3.5 w-3.5 text-[#B45309]" />
                <span>Clear History</span>
              </button>
            )}
          </div>

          {history.length === 0 ? (
            <div className="mt-6 rounded-2xl border border-[#A7F3D0]/80 bg-white/95 p-8 text-center shadow-sm">
              <p className="text-sm font-semibold text-[#065F46]">
                No Braille scans saved yet.
              </p>
              <p className="mt-1 text-xs text-[#47594F]">
                Upload a Braille photo, capture from camera, or load a sample above to get started.
              </p>
            </div>
          ) : (
            <div className="mt-6 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
              {history.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleRestoreHistory(item)}
                  className="flex flex-col overflow-hidden rounded-xl border border-[#A7F3D0]/80 bg-white text-left shadow-sm transition-all duration-200 hover:-translate-y-1 hover:border-[#047857] hover:shadow-md focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#047857]"
                >
                  <div className="aspect-[16/10] w-full overflow-hidden bg-[#ECFDF5]">
                    <img
                      src={item.thumbnailDataUrl}
                      alt={item.result.rawTranscription || "Recent Braille scan"}
                      referrerPolicy="no-referrer"
                      className="h-full w-full object-cover transition-transform duration-300 hover:scale-105"
                    />
                  </div>
                  <div className="p-4">
                    <p className="truncate text-sm font-semibold text-[#18241E]">
                      {targetLanguage === "ta"
                        ? item.result.tamilText || item.result.rawTranscription
                        : item.result.englishText || item.result.rawTranscription}
                    </p>
                    <p className="mt-1 truncate font-mono text-xs text-[#047857]">
                      {item.result.detectedUnicodeBraille || item.result.rawTranscription}
                    </p>
                    <p className="mt-2 text-xs text-[#47594F] tabular-nums">
                      {new Date(item.timestamp).toLocaleTimeString([], {
                        hour: "2-digit",
                        minute: "2-digit",
                      })}{" "}
                      · {item.result.detectedSourceLanguage || "Braille"}
                    </p>
                  </div>
                </button>
              ))}
            </div>
          )}
        </div>
      </section>

      {/* How It Works */}
      <section
        id="guide"
        className="border-t border-[#FDE68A]/70 bg-gradient-to-br from-[#FFFBEB] via-[#F0FDF4] to-[#FFF7ED] py-14"
      >
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <h2 className="font-display text-2xl font-bold tracking-tight text-[#064E3B]">
            Tips for Accurate Braille Photo Detection
          </h2>
          <div className="mt-6 grid grid-cols-1 gap-6 md:grid-cols-3">
            <div className="rounded-xl border border-[#A7F3D0]/90 bg-white/95 p-5 shadow-sm transition-transform duration-200 hover:-translate-y-1">
              <h3 className="font-display text-base font-semibold text-[#18241E]">
                <span className="text-[#047857]">01.</span> Use Angled Side Lighting
              </h3>
              <p className="mt-2 text-sm leading-relaxed text-[#47594F]">
                For white-on-white embossed Braille paper, shine light gently from the side so
                each raised dot casts a crisp shadow.
              </p>
            </div>
            <div className="rounded-xl border border-[#FCD34D]/90 bg-white/95 p-5 shadow-sm transition-transform duration-200 hover:-translate-y-1">
              <h3 className="font-display text-base font-semibold text-[#18241E]">
                <span className="text-[#B45309]">02.</span> Keep Rows Horizontal
              </h3>
              <p className="mt-2 text-sm leading-relaxed text-[#47594F]">
                Hold your camera parallel to the page and align the Braille lines horizontally for
                clean 6-dot cell grouping.
              </p>
            </div>
            <div className="rounded-xl border border-[#FDBA74]/90 bg-white/95 p-5 shadow-sm transition-transform duration-200 hover:-translate-y-1">
              <h3 className="font-display text-base font-semibold text-[#18241E]">
                <span className="text-[#C2410C]">03.</span> Switch Voice Anytime
              </h3>
              <p className="mt-2 text-sm leading-relaxed text-[#47594F]">
                After one scan, toggle between தமிழ் (Tamil) and English at any time to hear the
                exact translation and download the WAV audio.
              </p>
            </div>
          </div>
        </div>
      </section>

      <footer className="border-t border-[#064E3B] bg-gradient-to-r from-[#065F46] via-[#047857] to-[#B45309] animate-gradient-flow py-6 text-white/90">
        <div className="mx-auto flex max-w-7xl flex-col items-center justify-between gap-2 px-4 text-xs sm:flex-row sm:px-6 lg:px-8">
          <span className="font-medium text-white">Braille Speech Recognition · English &amp; Tamil Voice</span>
          <span>Supports Grade 1 English &amp; Bharati Tamil Braille</span>
        </div>
      </footer>
    </div>
  );
}
