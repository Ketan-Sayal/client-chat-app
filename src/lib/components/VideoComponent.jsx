import {
  Video as VideoIcon,
  VideoOff,
  Mic,
  MicOff,
  PhoneOff,
  MonitorUp,
  MonitorOff,
  User as UserIcon,
  AlertCircle,
  X,
} from "lucide-react";
import { useAuthContext } from "../../context/AuthContext";
import Video from "./Video";
import { useEffect, useState } from "react";
import { socket } from "../../server";
import { formatDuration } from "../../utils/api";

const VideoComponent = ({
  hungUpCall,
  isScreenSharing = false,
  isStartingScreenShare = false,
  remoteScreenShare = { isSharing: false, sharerName: "" },
  mediaError = "",
  onClearMediaError,
  toggleScreenShare,
}) => {
  const { peer, localStream, participants, user } = useAuthContext();
  const [isMicOn, setIsMicOn] = useState(!!localStream?.getAudioTracks()[0]?.enabled);
  const [isCameraOn, setIsCameraOn] = useState(!!localStream?.getVideoTracks()[0]?.enabled);
  const [elapsedSeconds, setElapsedSeconds] = useState(0);

  const hasLocalVideoTrack = Boolean(localStream?.getVideoTracks()[0]);
  const hasRemoteVideoTrack = Boolean(
    peer?.stream?.getVideoTracks()?.some((t) => t.readyState !== "ended")
  );
  const displaySupported =
    typeof navigator !== "undefined" && Boolean(navigator?.mediaDevices?.getDisplayMedia);

  useEffect(() => {
    setIsCameraOn(!!localStream?.getVideoTracks()[0]?.enabled);
    setIsMicOn(!!localStream?.getAudioTracks()[0]?.enabled);
  }, [localStream]);

  useEffect(() => {
    if (!localStream || !peer) {
      setElapsedSeconds(0);
      return;
    }
    const timer = setInterval(() => {
      setElapsedSeconds((prev) => prev + 1);
    }, 1000);
    return () => clearInterval(timer);
  }, [localStream, peer]);

  const handleCameraOn = () => {
    const videoTracks = localStream?.getVideoTracks()[0];
    if (!videoTracks || isScreenSharing) return;
    videoTracks.enabled = !videoTracks.enabled;
    setIsCameraOn(videoTracks.enabled);
    const initiator = participants?.caller?.mongodbId.toString() === user?._id?.toString();
    const otherUser = initiator ? participants?.reciver : participants?.caller;

    socket.emit("toggle-video", { user, user2: otherUser });
  };

  const handleMicOn = () => {
    const audioTracks = localStream?.getAudioTracks()[0];
    if (!audioTracks) return;
    audioTracks.enabled = !audioTracks.enabled;
    setIsMicOn(audioTracks.enabled);
    const initiator = participants?.caller?.mongodbId.toString() === user?._id?.toString();
    const otherUser = initiator ? participants?.reciver : participants?.caller;

    socket.emit("toggle-audio", { user, user2: otherUser });
  };

  const initiator = participants?.caller?.mongodbId?.toString() === user?._id?.toString();
  const remoteParticipant = initiator ? participants?.reciver : participants?.caller;
  const remoteName =
    remoteParticipant?.userDetails?.name ||
    remoteParticipant?.userDetails?.username ||
    remoteParticipant?.username ||
    "Live Video Call";

  const isRemoteSharing = Boolean(remoteScreenShare?.isSharing);

  return (
    <>
      {localStream && peer && (
        <div className="fixed inset-0 z-50 bg-[#1B1513] flex flex-col items-center justify-center overflow-hidden animate-fade-in-scale">
          {/* Top Floating Status Pill */}
          <div className="absolute top-4 left-4 z-30 flex flex-wrap items-center gap-2 px-3.5 py-2 rounded-full bg-[#2D2421]/92 border border-[#493832] shadow-lg max-w-[calc(100vw-9rem)] sm:max-w-lg">
            <span className="w-2 h-2 rounded-full bg-[#91B49A] shrink-0" />
            <span className="text-xs sm:text-sm font-medium text-[#F5EAE3] max-w-[130px] sm:max-w-[200px] truncate">
              {remoteName}
            </span>
            {isScreenSharing && (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#D08A73]/20 text-[#D08A73] text-[10px] font-semibold shrink-0">
                <MonitorUp className="w-3 h-3" /> Sharing screen
              </span>
            )}
            {isRemoteSharing && (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#91B49A]/20 text-[#91B49A] text-[10px] font-semibold shrink-0">
                <MonitorUp className="w-3 h-3" /> {remoteScreenShare.sharerName || remoteName} is sharing
              </span>
            )}
            <span className="text-xs font-mono text-[#B5A39A] tabular-nums border-l border-[#493832] pl-2.5 shrink-0">
              {formatDuration(elapsedSeconds)}
            </span>
          </div>

          {/* In-call Error Banner */}
          {mediaError && (
            <div
              role="alert"
              className="absolute top-16 left-4 right-4 sm:left-1/2 sm:-translate-x-1/2 sm:max-w-md z-40 flex items-start gap-2 px-3.5 py-2.5 rounded-xl bg-[#2D2421] border border-[#E1847C]/45 text-[#F5EAE3] text-xs shadow-xl"
            >
              <AlertCircle className="w-4 h-4 text-[#E1847C] shrink-0 mt-0.5" />
              <span className="flex-1 leading-snug">{mediaError}</span>
              {onClearMediaError && (
                <button
                  type="button"
                  onClick={onClearMediaError}
                  aria-label="Dismiss call error"
                  className="p-0.5 rounded text-[#B5A39A] hover:text-[#F5EAE3] cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          )}

          {/* Remote Video Stage */}
          <div className="relative w-full h-full flex-center bg-[#211B19]">
            {peer?.stream && hasRemoteVideoTrack ? (
              <Video
                localstream={peer.stream}
                className={`w-full h-full ${
                  isRemoteSharing ? "object-contain bg-[#14100E]" : "object-contain sm:object-cover"
                }`}
              />
            ) : (
              <div className="flex-center flex-col gap-4 p-6 text-center">
                {peer?.stream && <Video localstream={peer.stream} className="hidden" />}
                <div className="relative flex-center">
                  <span className="absolute w-28 h-28 rounded-full border border-[#D08A73]/40 animate-ring-pulse" />
                  <div className="w-20 h-20 rounded-full bg-[#2D2421] border border-[#493832] flex-center text-[#B5A39A]">
                    <UserIcon className="w-9 h-9" strokeWidth={1.6} />
                  </div>
                </div>
                <div className="space-y-1">
                  <p className="text-base font-semibold text-[#F5EAE3]">
                    {peer?.stream ? "Audio Connected" : "Connecting video stream..."}
                  </p>
                  <p className="text-xs text-[#B5A39A]">
                    {peer?.stream
                      ? `${remoteName}'s camera is off`
                      : "Establishing peer-to-peer media channel"}
                  </p>
                </div>
              </div>
            )}
          </div>

          {/* Floating PiP Local Video */}
          {localStream && (
            <div className="absolute top-16 right-4 sm:top-5 sm:right-5 z-30 w-28 h-40 sm:w-44 sm:h-32 md:w-56 md:h-36 rounded-xl overflow-hidden bg-[#2D2421] border border-[#493832] shadow-xl">
              <Video
                localstream={localStream}
                muted
                className={`w-full h-full ${
                  isScreenSharing ? "object-contain bg-[#14100E]" : "object-cover -scale-x-100"
                } ${!isCameraOn && !isScreenSharing ? "opacity-20" : "opacity-100"}`}
              />
              {!isCameraOn && !isScreenSharing && (
                <div className="absolute inset-0 flex-center flex-col gap-1 bg-[#211B19]/80 text-[#B5A39A]">
                  <VideoOff className="w-5 h-5" />
                  <span className="text-[10px] font-medium">
                    {hasLocalVideoTrack ? "Camera Off" : "Audio Only"}
                  </span>
                </div>
              )}
              <span className="absolute bottom-2 left-2 px-2 py-0.5 rounded-md bg-[#211B19]/80 text-[10px] font-medium text-[#F5EAE3] border border-[#493832]">
                {isScreenSharing ? "Your Screen" : "You"}
              </span>
            </div>
          )}

          {/* Bottom Floating Control Dock */}
          <div className="absolute bottom-6 left-1/2 -translate-x-1/2 z-30 flex items-center gap-2 sm:gap-3 px-4 sm:px-5 py-2.5 rounded-full bg-[#2D2421]/92 border border-[#493832] shadow-xl">
            <button
              type="button"
              onClick={handleMicOn}
              title={isMicOn ? "Mute microphone" : "Unmute microphone"}
              aria-label={isMicOn ? "Mute microphone" : "Unmute microphone"}
              className={`w-11 h-11 rounded-full flex-center cursor-pointer transition-colors border ${
                isMicOn
                  ? "bg-[#382C28] hover:bg-[#493832] text-[#F5EAE3] border-[#493832]"
                  : "bg-[#E1847C]/20 hover:bg-[#E1847C]/30 text-[#E1847C] border-[#E1847C]/45"
              }`}
            >
              {isMicOn ? (
                <Mic className="w-5 h-5" strokeWidth={1.8} />
              ) : (
                <MicOff className="w-5 h-5" strokeWidth={1.8} />
              )}
            </button>

            <button
              type="button"
              onClick={handleCameraOn}
              disabled={isScreenSharing || !hasLocalVideoTrack}
              title={
                isScreenSharing
                  ? "Stop screen share to toggle camera"
                  : !hasLocalVideoTrack
                  ? "Camera unavailable"
                  : isCameraOn
                  ? "Turn camera off"
                  : "Turn camera on"
              }
              aria-label={isCameraOn ? "Turn camera off" : "Turn camera on"}
              className={`w-11 h-11 rounded-full flex-center transition-colors border ${
                isScreenSharing || !hasLocalVideoTrack
                  ? "bg-[#2D2421] text-[#96837A] border-[#493832] cursor-not-allowed"
                  : isCameraOn
                  ? "bg-[#382C28] hover:bg-[#493832] text-[#F5EAE3] border-[#493832] cursor-pointer"
                  : "bg-[#E1847C]/20 hover:bg-[#E1847C]/30 text-[#E1847C] border-[#E1847C]/45 cursor-pointer"
              }`}
            >
              {isCameraOn ? (
                <VideoIcon className="w-5 h-5" strokeWidth={1.8} />
              ) : (
                <VideoOff className="w-5 h-5" strokeWidth={1.8} />
              )}
            </button>

            {toggleScreenShare && (
              <button
                type="button"
                onClick={toggleScreenShare}
                disabled={isStartingScreenShare}
                title={
                  !displaySupported
                    ? "Screen sharing is not supported in this browser"
                    : isStartingScreenShare
                    ? "Starting screen share..."
                    : isScreenSharing
                    ? "Stop sharing screen"
                    : "Share screen"
                }
                aria-label={isScreenSharing ? "Stop sharing screen" : "Share screen"}
                className={`inline-flex items-center gap-2 px-3.5 h-11 rounded-full flex-center transition-colors border ${
                  isStartingScreenShare
                    ? "bg-[#382C28] text-[#B5A39A] border-[#493832] cursor-wait opacity-80"
                    : isScreenSharing
                    ? "bg-[#D08A73] hover:bg-[#DE9B84] text-[#211B19] border-[#D08A73] font-medium cursor-pointer"
                    : "bg-[#382C28] hover:bg-[#493832] text-[#F5EAE3] border-[#493832] cursor-pointer"
                }`}
              >
                {isStartingScreenShare ? (
                  <span className="w-4 h-4 rounded-full border-2 border-current/30 border-t-current animate-spin" />
                ) : isScreenSharing ? (
                  <MonitorOff className="w-4 h-4" strokeWidth={2} />
                ) : (
                  <MonitorUp className="w-4 h-4" strokeWidth={1.8} />
                )}
                <span className="hidden sm:inline text-xs font-medium">
                  {isStartingScreenShare
                    ? "Sharing..."
                    : isScreenSharing
                    ? "Stop Sharing"
                    : "Share Screen"}
                </span>
              </button>
            )}

            <button
              type="button"
              onClick={hungUpCall}
              title="End call"
              aria-label="End call"
              className="w-14 h-11 rounded-full flex-center cursor-pointer bg-[#B84E46] hover:bg-[#A6423B] text-[#FFFAF6] transition-colors"
            >
              <PhoneOff className="w-5 h-5" strokeWidth={2} />
            </button>
          </div>
        </div>
      )}
    </>
  );
};

export default VideoComponent;
