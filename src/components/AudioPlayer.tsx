import type { RefObject } from "react";
import { useEffect, useRef, useState } from "react";
import { Download, Pause, Play, RotateCcw, Volume2 } from "lucide-react";
import type { VoiceLanguage } from "../lib/braille";

interface AudioPlayerProps {
  audioUrl: string | null;
  language: VoiceLanguage;
  spokenText: string;
  playbackSpeed: number;
  onSpeedChange: (speed: number) => void;
  audioElementRef?: RefObject<HTMLAudioElement | null>;
}

function formatTime(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return "00:00";
  const mins = Math.floor(seconds / 60);
  const secs = Math.floor(seconds % 60);
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

export function AudioPlayer({
  audioUrl,
  language,
  spokenText,
  playbackSpeed,
  onSpeedChange,
  audioElementRef,
}: AudioPlayerProps) {
  const internalAudioRef = useRef<HTMLAudioElement | null>(null);
  const audioRef = audioElementRef ?? internalAudioRef;
  const [isPlaying, setIsPlaying] = useState(false);
  const [autoplayBlocked, setAutoplayBlocked] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);

  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;
    audio.playbackRate = playbackSpeed;
  }, [audioRef, playbackSpeed]);

  useEffect(() => {
    const audio = audioRef.current;
    if (!audio || !audioUrl) {
      if (audio && audio.src.startsWith("blob:")) {
        audio.pause();
        audio.removeAttribute("src");
        audio.load();
      }
      setIsPlaying(false);
      setAutoplayBlocked(false);
      setCurrentTime(0);
      setDuration(0);
      return;
    }

    audio.src = audioUrl;
    audio.volume = 1;
    audio.muted = false;
    audio.playbackRate = playbackSpeed;
    audio.load();
    audio
      .play()
      .then(() => {
        setIsPlaying(true);
        setAutoplayBlocked(false);
      })
      .catch(() => {
        setIsPlaying(false);
        setAutoplayBlocked(true);
      });
  }, [audioRef, audioUrl]);

  const togglePlay = () => {
    const audio = audioRef.current;
    if (!audio || !audioUrl) return;
    if (isPlaying) {
      audio.pause();
      setIsPlaying(false);
    } else {
      audio.volume = 1;
      audio.muted = false;
      audio
        .play()
        .then(() => {
          setIsPlaying(true);
          setAutoplayBlocked(false);
        })
        .catch(() => setIsPlaying(false));
    }
  };

  const handleReplay = () => {
    const audio = audioRef.current;
    if (!audio || !audioUrl) return;
    audio.currentTime = 0;
    audio.volume = 1;
    audio.muted = false;
    audio
      .play()
      .then(() => {
        setIsPlaying(true);
        setAutoplayBlocked(false);
      })
      .catch(() => setIsPlaying(false));
  };

  const handleSeek = (e: React.ChangeEvent<HTMLInputElement>) => {
    const audio = audioRef.current;
    if (!audio) return;
    const next = Number(e.target.value);
    audio.currentTime = next;
    setCurrentTime(next);
  };

  const handleDownload = () => {
    if (!audioUrl) return;
    const link = document.createElement("a");
    link.href = audioUrl;
    link.download = `braille-speech-${language === "ta" ? "tamil" : "english"}.wav`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const audioElement = (
    <audio
      ref={audioRef}
      preload="auto"
      onTimeUpdate={() => {
        if (audioUrl) setCurrentTime(audioRef.current?.currentTime ?? 0);
      }}
      onLoadedMetadata={() => {
        if (audioUrl) setDuration(audioRef.current?.duration ?? 0);
      }}
      onEnded={() => setIsPlaying(false)}
    />
  );

  if (!audioUrl) {
    return audioElement;
  }

  return (
    <div className="animate-fade-up rounded-xl border border-[#6EE7B7] bg-gradient-to-r from-[#ECFDF5] via-[#FFFBEB] to-[#FFEDD5] animate-gradient-flow p-4 shadow-xs">
      {audioElement}

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={togglePlay}
            aria-label={isPlaying ? "Pause voice playback" : "Play voice playback"}
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg bg-gradient-to-br from-[#065F46] via-[#047857] to-[#B45309] animate-gradient-flow text-white shadow-sm transition-all duration-200 hover:-translate-y-0.5 active:scale-95 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#047857]"
          >
            {isPlaying ? <Pause className="h-5 w-5" /> : <Play className="h-5 w-5 ml-0.5" />}
          </button>

          <button
            type="button"
            onClick={handleReplay}
            aria-label="Replay voice from beginning"
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg border border-[#A7F3D0] bg-white text-[#18241E] transition-all duration-200 hover:-translate-y-0.5 hover:bg-[#ECFDF5] active:scale-95 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#047857]"
          >
            <RotateCcw className="h-4 w-4 text-[#047857]" />
          </button>

          <div className="min-w-0">
            <div className="flex items-center gap-2 text-xs font-medium text-[#065F46]">
              {isPlaying ? (
                <span className="inline-flex h-3.5 items-end gap-0.5 shrink-0" aria-hidden="true">
                  <span
                    className="w-0.5 h-3 rounded-full bg-[#047857] animate-wave-bar"
                    style={{ animationDelay: "0ms" }}
                  />
                  <span
                    className="w-0.5 h-3.5 rounded-full bg-[#0F766E] animate-wave-bar"
                    style={{ animationDelay: "140ms" }}
                  />
                  <span
                    className="w-0.5 h-2.5 rounded-full bg-[#D97706] animate-wave-bar"
                    style={{ animationDelay: "280ms" }}
                  />
                  <span
                    className="w-0.5 h-3 rounded-full bg-[#C2410C] animate-wave-bar"
                    style={{ animationDelay: "90ms" }}
                  />
                </span>
              ) : (
                <Volume2 className="h-3.5 w-3.5 text-[#047857] shrink-0" />
              )}
              <span>
                {autoplayBlocked
                  ? "Tap Play to hear voice"
                  : isPlaying
                    ? language === "ta"
                      ? "Speaking Tamil (தமிழ்)..."
                      : "Speaking English..."
                    : language === "ta"
                      ? "Tamil Voice Ready (தமிழ்)"
                      : "English Voice Ready"}
              </span>
            </div>
            <p className="truncate text-sm font-semibold text-[#18241E] max-w-xs sm:max-w-sm">
              {spokenText}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <div className="flex items-center rounded-lg border border-[#A7F3D0] bg-white p-0.5">
            {[0.8, 1, 1.2].map((speed) => (
              <button
                key={speed}
                type="button"
                onClick={() => onSpeedChange(speed)}
                className={`min-h-[36px] rounded-md px-2.5 text-xs font-mono tabular-nums font-medium transition-colors whitespace-nowrap ${
                  playbackSpeed === speed
                    ? "bg-[#047857] text-white"
                    : "text-[#47594F] hover:text-[#18241E]"
                }`}
              >
                {speed}x
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={handleDownload}
            className="flex min-h-[40px] items-center gap-1.5 rounded-lg border border-[#FDE68A] bg-white px-3 py-2 text-xs font-semibold text-[#B45309] transition-all duration-200 hover:-translate-y-0.5 hover:bg-[#FFFBEB] whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#B45309]"
          >
            <Download className="h-3.5 w-3.5 text-[#B45309]" />
            <span>Save WAV</span>
          </button>
        </div>
      </div>

      <div className="mt-3 flex items-center gap-3">
        <input
          type="range"
          min={0}
          max={duration || 1}
          step={0.05}
          value={currentTime}
          onChange={handleSeek}
          aria-label="Audio playback timeline"
          className="h-1.5 w-full cursor-pointer accent-[#047857]"
        />
        <span className="font-mono text-xs tabular-nums font-medium text-[#065F46] whitespace-nowrap shrink-0">
          {formatTime(currentTime)} / {formatTime(duration)}
        </span>
      </div>
    </div>
  );
}
