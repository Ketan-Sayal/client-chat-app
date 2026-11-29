import { useEffect, useRef } from "react";

const Video = ({ localstream, className = "", muted = false }) => {
  const videoRef = useRef(null);

  useEffect(() => {
    const el = videoRef.current;
    if (!el) return;
    el.srcObject = localstream || null;
    if (localstream) {
      el.play().catch(() => {});
    }
  }, [localstream]);

  return (
    <video
      ref={videoRef}
      autoPlay
      playsInline
      muted={muted}
      className={className}
    />
  );
};

export default Video;
