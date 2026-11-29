import { useEffect, useRef, useState } from "react";
import { Play, Pause } from "lucide-react";
import { formatDuration } from "../../utils/api";

const WAVEFORM_BARS = [35, 65, 45, 85, 55, 95, 70, 40, 80, 60, 90, 50, 75, 45, 65, 85, 50, 70, 40, 60];

const VoicePlayer = ({ url, durationHint = 0, isOwn = false }) => {
  const audioRef = useRef(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(durationHint || 0);

  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;

    const onTimeUpdate = () => setCurrentTime(audio.currentTime || 0);
    const onLoadedMetadata = () => {
      if (audio.duration && Number.isFinite(audio.duration)) {
        setDuration(audio.duration);
      }
    };
    const onEnded = () => {
      setIsPlaying(false);
      setCurrentTime(0);
    };

    audio.addEventListener("timeupdate", onTimeUpdate);
    audio.addEventListener("loadedmetadata", onLoadedMetadata);
    audio.addEventListener("ended", onEnded);

    return () => {
      audio.removeEventListener("timeupdate", onTimeUpdate);
      audio.removeEventListener("loadedmetadata", onLoadedMetadata);
      audio.removeEventListener("ended", onEnded);
    };
  }, [url]);

  const togglePlay = () => {
    const audio = audioRef.current;
    if (!audio) return;
    if (isPlaying) {
      audio.pause();
      setIsPlaying(false);
    } else {
      audio.play().then(() => setIsPlaying(true)).catch(() => {});
    }
  };

  const handleSeek = (barIdx) => {
    const audio = audioRef.current;
    if (!audio || !duration) return;
    const ratio = (barIdx + 1) / WAVEFORM_BARS.length;
    audio.currentTime = ratio * duration;
    setCurrentTime(audio.currentTime);
  };

  const progressRatio = duration > 0 ? Math.min(1, currentTime / duration) : 0;

  return (
    <div className="flex items-center gap-3 min-w-[200px] sm:min-w-[235px] py-0.5">
      <audio ref={audioRef} src={url} preload="metadata" className="hidden" />
      <button
        type="button"
        onClick={togglePlay}
        title={isPlaying ? "Pause voice message" : "Play voice message"}
        aria-label={isPlaying ? "Pause voice message" : "Play voice message"}
        className={`w-9 h-9 rounded-full flex-center shrink-0 cursor-pointer transition-transform active:scale-95 ${
          isOwn
            ? "bg-current/15 hover:bg-current/25 text-current"
            : "btn-primary"
        }`}
      >
        {isPlaying ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4 ml-0.5" />}
      </button>

      <div className="flex-1 flex flex-col gap-1">
        <div className="flex items-center gap-[3px] h-7">
          {WAVEFORM_BARS.map((height, idx) => {
            const active = idx / WAVEFORM_BARS.length <= progressRatio;
            return (
              <button
                key={idx}
                type="button"
                onClick={() => handleSeek(idx)}
                aria-label={`Seek audio to ${Math.round(((idx + 1) / WAVEFORM_BARS.length) * 100)}%`}
                className={`w-1 rounded-full transition-all duration-150 cursor-pointer ${
                  active
                    ? isOwn
                      ? "bg-current"
                      : "bg-[var(--color-primary)]"
                    : isOwn
                    ? "bg-current/35"
                    : "bg-[var(--border-strong)]"
                }`}
                style={{ height: `${Math.max(24, height)}%` }}
              />
            );
          })}
        </div>
        <div className="flex items-center justify-between text-[10px] tabular-nums opacity-80">
          <span>{formatDuration(isPlaying ? currentTime : duration)}</span>
          <span>Voice</span>
        </div>
      </div>
    </div>
  );
};

export default VoicePlayer;
