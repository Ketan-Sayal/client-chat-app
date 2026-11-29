import Peer from 'simple-peer/simplepeer.min.js';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useAuthContext } from '../../context/AuthContext';
import SideBar from '../../lib/components/SideBar';
import ChatArea from '../../lib/components/ChatArea';
import sound from "../../assets/sound.mp3";
import { socket } from '../../server';
import VideoNotification from '../../lib/components/VideoNotification';
import VideoComponent from '../../lib/components/VideoComponent';
import { config } from '../../config';
import { AlertCircle, Bell, X } from 'lucide-react';

const getReadableMediaError = (error) => {
  if (!navigator?.mediaDevices?.getUserMedia) {
    return "Camera and microphone access require a secure (HTTPS) browser context.";
  }
  const name = error?.name || "";
  if (name === "NotAllowedError" || name === "PermissionDeniedError") {
    return "Camera or microphone access was denied. Please allow device permissions in your browser and try again.";
  }
  if (name === "NotFoundError" || name === "DevicesNotFoundError") {
    return "No camera or microphone was detected on this device.";
  }
  if (name === "NotReadableError" || name === "TrackStartError") {
    return "Your camera or microphone is currently in use by another application.";
  }
  return error?.message || "Unable to access camera or microphone.";
};

const getReadableDisplayMediaError = (error) => {
  if (typeof window !== "undefined" && window.isSecureContext === false) {
    return "Screen sharing requires a secure (HTTPS) connection.";
  }
  if (!navigator?.mediaDevices?.getDisplayMedia) {
    return "Screen sharing is not supported in this browser or device.";
  }
  const name = error?.name || "";
  if (name === "NotAllowedError" || name === "PermissionDeniedError" || name === "AbortError") {
    return "Screen sharing permission was cancelled or denied.";
  }
  if (name === "NotFoundError" || name === "DevicesNotFoundError") {
    return "No screen, window, or tab source was available to share.";
  }
  if (name === "NotReadableError" || name === "TrackStartError") {
    return "Unable to capture the selected screen or window. Please try another source.";
  }
  return error?.message || "Unable to start screen sharing.";
};

const buildIceServers = () => {
  const servers = [
    { urls: "stun:stun.l.google.com:19302" },
    { urls: "stun:stun1.l.google.com:19302" },
  ];

  const username =
    config.meteredUsername && config.meteredUsername !== "undefined"
      ? config.meteredUsername.trim()
      : "";
  const credential =
    config.meteredPassword && config.meteredPassword !== "undefined"
      ? config.meteredPassword.trim()
      : "";

  if (username && credential) {
    servers.push(
      { urls: "turn:global.relay.metered.ca:80", username, credential },
      { urls: "turn:global.relay.metered.ca:80?transport=tcp", username, credential },
      { urls: "turn:global.relay.metered.ca:443", username, credential },
      { urls: "turns:global.relay.metered.ca:443?transport=tcp", username, credential }
    );
  }

  return servers;
};

const Home = () => {
  const {
    user,
    user2,
    selectedGroup,
    onlineUsers,
    toastNotice,
    setToastNotice,
    showToast,
    pushNotification,
    setOnCall,
    setMessages,
    messages,
    onCall,
    calling,
    setCalling,
    callingUser,
    setCallingUser,
    localStream,
    setLocalStream,
    setParticipants,
    peer,
    participants,
    setPeer,
  } = useAuthContext();

  const [isAcceptingCall, setIsAcceptingCall] = useState(false);
  const [mediaError, setMediaError] = useState("");
  const [isScreenSharing, setIsScreenSharing] = useState(false);
  const [isStartingScreenShare, setIsStartingScreenShare] = useState(false);
  const [remoteScreenShare, setRemoteScreenShare] = useState({
    isSharing: false,
    sharerName: "",
  });

  const audioRef = useRef();
  const userRef = useRef(user);
  const peerRef = useRef(peer);
  const peerStreamRef = useRef(null);
  const videoSenderRef = useRef(null);
  const localStreamRef = useRef(localStream);
  const cameraTrackRef = useRef(null);
  const hadCameraRef = useRef(false);
  const screenStreamRef = useRef(null);
  const isStartingScreenShareRef = useRef(false);
  const isStoppingScreenShareRef = useRef(false);
  const participantsRef = useRef(participants);
  const isInitializingPeerRef = useRef(false);
  const pendingSignalsRef = useRef([]);
  const callTimeoutRef = useRef(null);

  const user2Ref = useRef(user2);
  const callingRef = useRef(calling);
  const onCallRef = useRef(onCall);
  const callingUserRef = useRef(callingUser);
  const messagesRef = useRef(messages);

  useEffect(() => { userRef.current = user; }, [user]);
  useEffect(() => { peerRef.current = peer; }, [peer]);
  useEffect(() => { localStreamRef.current = localStream; }, [localStream]);
  useEffect(() => { participantsRef.current = participants; }, [participants]);
  useEffect(() => { user2Ref.current = user2; }, [user2]);
  useEffect(() => { callingRef.current = calling; }, [calling]);
  useEffect(() => { onCallRef.current = onCall; }, [onCall]);
  useEffect(() => { callingUserRef.current = callingUser; }, [callingUser]);
  useEffect(() => { messagesRef.current = messages; }, [messages]);

  const clearCallTimeout = useCallback(() => {
    if (callTimeoutRef.current) {
      clearTimeout(callTimeoutRef.current);
      callTimeoutRef.current = null;
    }
  }, []);

  const stopTracks = useCallback((stream) => {
    if (stream) {
      stream.getTracks().forEach((track) => track.stop());
    }
  }, []);

  const getOtherCallParticipant = useCallback(() => {
    const activeParts = participantsRef.current;
    const meId = userRef.current?._id?.toString();
    if (!activeParts || !meId) return null;
    const initiator = activeParts?.caller?.mongodbId?.toString() === meId;
    return initiator ? activeParts?.reciver : activeParts?.caller;
  }, []);

  const replaceOutgoingVideoTrack = useCallback(async (nextTrack) => {
    const currentPeer = peerRef.current?.peerInstance;
    const pc = currentPeer?._pc;
    if (!currentPeer || currentPeer.destroyed || !pc) {
      return false;
    }

    let sender = videoSenderRef.current;
    if (!sender) {
      sender =
        pc.getSenders().find((s) => s.track?.kind === "video") ||
        pc.getSenders().find((s) => !s.track && s !== pc.getSenders().find((a) => a.track?.kind === "audio")) ||
        null;
      if (sender) {
        videoSenderRef.current = sender;
      }
    }

    if (sender && typeof sender.replaceTrack === "function") {
      await sender.replaceTrack(nextTrack || null);
      return true;
    }

    if (nextTrack && peerStreamRef.current) {
      currentPeer.addTrack(nextTrack, peerStreamRef.current);
      const createdSender = pc.getSenders().find((s) => s.track === nextTrack) || null;
      if (createdSender) {
        videoSenderRef.current = createdSender;
      }
      return true;
    }

    return false;
  }, []);

  const stopScreenShareInternal = useCallback(async () => {
    if (isStoppingScreenShareRef.current) return;
    const activeScreenStream = screenStreamRef.current;
    if (!activeScreenStream) {
      setIsScreenSharing(false);
      return;
    }

    isStoppingScreenShareRef.current = true;
    try {
      const screenTrack = activeScreenStream.getVideoTracks()[0];
      if (screenTrack) {
        screenTrack.onended = null;
      }
      screenStreamRef.current = null;
      setIsScreenSharing(false);

      const currentStream = localStreamRef.current;
      const currentPeer = peerRef.current?.peerInstance;
      const audioTracks = currentStream ? currentStream.getAudioTracks() : [];

      let camTrack = cameraTrackRef.current;
      if ((!camTrack || camTrack.readyState === "ended") && hadCameraRef.current) {
        try {
          const camStream = await navigator.mediaDevices.getUserMedia({
            video: { width: 640, height: 480 },
          });
          camTrack = camStream.getVideoTracks()[0] || null;
          cameraTrackRef.current = camTrack;
        } catch {
          camTrack = null;
        }
      }

      if (currentPeer && !currentPeer.destroyed) {
        try {
          await replaceOutgoingVideoTrack(
            camTrack && camTrack.readyState !== "ended" ? camTrack : null
          );
        } catch (err) {
          console.warn("[webrtc] Failed to restore camera track:", err?.message);
          setMediaError("Screen sharing stopped, but camera could not be restored.");
        }
      }

      const restoredTracks =
        camTrack && camTrack.readyState !== "ended"
          ? [camTrack, ...audioTracks]
          : [...audioTracks];
      const restoredStream = new MediaStream(restoredTracks);
      localStreamRef.current = restoredStream;
      setLocalStream(restoredStream);

      const otherUser = getOtherCallParticipant();
      if (otherUser) {
        socket.emit("screen-share-state", {
          user: userRef.current,
          user2: otherUser,
          isSharing: false,
        });
      }

      stopTracks(activeScreenStream);
      console.log("[webrtc] Screen sharing stopped cleanly");
    } finally {
      isStoppingScreenShareRef.current = false;
    }
  }, [getOtherCallParticipant, replaceOutgoingVideoTrack, setLocalStream, stopTracks]);

  const toggleScreenShare = useCallback(async () => {
    if (isStartingScreenShareRef.current) return;

    if (isScreenSharing || screenStreamRef.current) {
      await stopScreenShareInternal();
      return;
    }

    const currentPeer = peerRef.current?.peerInstance;
    if (!currentPeer || currentPeer.destroyed || !onCallRef.current) {
      const msg = "Start or join a video call before sharing your screen.";
      setMediaError(msg);
      showToast(msg, "warn");
      return;
    }

    if (
      (typeof window !== "undefined" && window.isSecureContext === false) ||
      !navigator?.mediaDevices?.getDisplayMedia
    ) {
      const msg = getReadableDisplayMediaError(null);
      setMediaError(msg);
      showToast(msg, "error");
      return;
    }

    isStartingScreenShareRef.current = true;
    setIsStartingScreenShare(true);
    setMediaError("");

    try {
      const screenStream = await navigator.mediaDevices.getDisplayMedia({
        video: true,
        audio: false,
      });
      const screenTrack = screenStream.getVideoTracks()[0];
      if (!screenTrack) {
        stopTracks(screenStream);
        setMediaError("No video track was captured for screen sharing.");
        return;
      }

      // If the call ended while the browser picker was open, clean up immediately
      if (!peerRef.current?.peerInstance || peerRef.current.peerInstance.destroyed) {
        stopTracks(screenStream);
        setMediaError("Call ended before screen sharing could start.");
        return;
      }

      const currentStream = localStreamRef.current;
      const currentVideoTrack = currentStream?.getVideoTracks()[0] || null;
      if (currentVideoTrack && currentVideoTrack !== screenTrack) {
        cameraTrackRef.current = currentVideoTrack;
        hadCameraRef.current = true;
      }

      const replaced = await replaceOutgoingVideoTrack(screenTrack);
      if (!replaced) {
        stopTracks(screenStream);
        setMediaError("Unable to attach screen share to the active call.");
        return;
      }

      screenStreamRef.current = screenStream;
      const audioTracks = currentStream ? currentStream.getAudioTracks() : [];
      const previewStream = new MediaStream([screenTrack, ...audioTracks]);
      localStreamRef.current = previewStream;
      setLocalStream(previewStream);

      screenTrack.onended = () => {
        void stopScreenShareInternal();
      };

      setIsScreenSharing(true);
      const otherUser = getOtherCallParticipant();
      if (otherUser) {
        socket.emit("screen-share-state", {
          user: userRef.current,
          user2: otherUser,
          isSharing: true,
        });
      }
      console.log("[webrtc] Screen sharing started");
    } catch (err) {
      console.warn("[webrtc] Screen share error:", err?.name, err?.message);
      const msg = getReadableDisplayMediaError(err);
      setMediaError(msg);
      if (err?.name !== "AbortError" && err?.name !== "NotAllowedError") {
        showToast(msg, "error");
      }
    } finally {
      isStartingScreenShareRef.current = false;
      setIsStartingScreenShare(false);
    }
  }, [
    getOtherCallParticipant,
    isScreenSharing,
    replaceOutgoingVideoTrack,
    setLocalStream,
    showToast,
    stopScreenShareInternal,
    stopTracks,
  ]);

  const cancelCallNotification = useCallback((data) => {
    clearCallTimeout();
    setIsAcceptingCall(false);
    setMediaError("");
    isInitializingPeerRef.current = false;
    pendingSignalsRef.current = [];
    setCallingUser(null);
    setCalling(false);
    socket.emit("call-notification-rejected", data);
  }, [clearCallTimeout, setCalling, setCallingUser]);

  const cleanupCallState = useCallback(() => {
    clearCallTimeout();
    const activePeer = peerRef.current;
    const activeStream = localStreamRef.current;
    const activePeerStream = peerStreamRef.current;

    peerRef.current = null;
    peerStreamRef.current = null;
    videoSenderRef.current = null;
    localStreamRef.current = null;
    participantsRef.current = null;
    isInitializingPeerRef.current = false;
    isStartingScreenShareRef.current = false;
    isStoppingScreenShareRef.current = false;
    pendingSignalsRef.current = [];

    if (screenStreamRef.current) {
      screenStreamRef.current.getTracks().forEach((t) => {
        t.onended = null;
        t.stop();
      });
      screenStreamRef.current = null;
    }
    if (cameraTrackRef.current) {
      cameraTrackRef.current.stop();
      cameraTrackRef.current = null;
    }
    hadCameraRef.current = false;
    setIsScreenSharing(false);
    setIsStartingScreenShare(false);
    setRemoteScreenShare({ isSharing: false, sharerName: "" });

    if (activePeer?.peerInstance && !activePeer.peerInstance.destroyed) {
      activePeer.peerInstance.destroy();
    }
    setPeer(null);
    stopTracks(activeStream);
    if (activePeerStream && activePeerStream !== activeStream) {
      stopTracks(activePeerStream);
    }
    setCalling(false);
    setOnCall(false);
    setIsAcceptingCall(false);
    setCallingUser(null);
    setLocalStream(null);
    setParticipants(null);
  }, [clearCallTimeout, setCalling, setCallingUser, setLocalStream, setOnCall, setParticipants, setPeer, stopTracks]);

  const hungUpCall = useCallback(() => {
    const activeParticipants = participantsRef.current;
    const me = userRef.current;
    cleanupCallState();

    if (activeParticipants) {
      const initiator = activeParticipants?.caller?.mongodbId?.toString() === me?._id?.toString();
      const otherUser = initiator ? activeParticipants?.reciver : activeParticipants?.caller;
      if (otherUser) {
        socket.emit("end-call", { user: me, user2: otherUser });
      }
    }
  }, [cleanupCallState]);

  const getMediaDevices = useCallback(async () => {
    if (localStreamRef.current) return localStreamRef.current;
    if (!navigator?.mediaDevices?.getUserMedia) {
      setMediaError(getReadableMediaError(null));
      return null;
    }

    try {
      setMediaError("");
      const constraints = { video: { width: 640, height: 480 }, audio: true };
      const stream = await navigator.mediaDevices.getUserMedia(constraints);
      const camTrack = stream.getVideoTracks()[0] || null;
      cameraTrackRef.current = camTrack;
      hadCameraRef.current = Boolean(camTrack);
      localStreamRef.current = stream;
      setLocalStream(stream);
      return stream;
    } catch (error) {
      if (
        error?.name === "NotFoundError" ||
        error?.name === "DevicesNotFoundError" ||
        error?.name === "OverconstrainedError" ||
        error?.name === "NotReadableError"
      ) {
        try {
          const audioOnlyStream = await navigator.mediaDevices.getUserMedia({ video: false, audio: true });
          cameraTrackRef.current = null;
          hadCameraRef.current = false;
          localStreamRef.current = audioOnlyStream;
          setLocalStream(audioOnlyStream);
          return audioOnlyStream;
        } catch (audioError) {
          console.log("Error in getting audio fallback stream: ", audioError);
          setMediaError(getReadableMediaError(audioError));
          return null;
        }
      }
      console.log("Error in getting localStream: ", error);
      setMediaError(getReadableMediaError(error));
      return null;
    }
  }, [setLocalStream]);

  const createPeer = useCallback(async ({ initiator, stream, participants: callParts, user: me, otherUser }) => {
    peerStreamRef.current = stream;

    const peerInstance = new Peer({
      initiator,
      stream,
      trickle: true,
      config: {
        iceServers: buildIceServers(),
      },
    });

    if (peerInstance._pc) {
      const existingVideoSender = peerInstance._pc
        .getSenders()
        .find((s) => s.track?.kind === "video");
      videoSenderRef.current = existingVideoSender || null;

      peerInstance._pc.oniceconnectionstatechange = () => {
        console.log(`[webrtc] ICE state: ${peerInstance._pc?.iceConnectionState}`);
      };
      peerInstance._pc.onconnectionstatechange = () => {
        const state = peerInstance._pc?.connectionState;
        console.log(`[webrtc] Connection state: ${state}`);
        if (state === "failed") {
          showToast("Video connection failed. Please try calling again.", "error");
          hungUpCall();
        }
      };
    }

    peerInstance.on("signal", (data) => {
      participantsRef.current = callParts;
      setParticipants(callParts);
      socket.emit("peer-to-peer", {
        signalData: data,
        user: me,
        user2: otherUser,
        participants: callParts,
      });
    });

    peerInstance.on("stream", (remoteStream) => {
      setPeer((prev) => {
        const updated = {
          ...(prev || { peerInstance }),
          stream: remoteStream,
        };
        peerRef.current = updated;
        return updated;
      });
    });

    // Listen to 'track' as well so late-added tracks (e.g. screen share from an audio-only peer) render immediately
    peerInstance.on("track", (track, remoteStream) => {
      if (!remoteStream) return;
      const refreshRemoteStream = () => {
        const cloned = new MediaStream(remoteStream.getTracks());
        setPeer((prev) => {
          const updated = {
            ...(prev || { peerInstance }),
            stream: cloned,
          };
          peerRef.current = updated;
          return updated;
        });
      };
      refreshRemoteStream();
      track.addEventListener("unmute", refreshRemoteStream);
    });

    peerInstance.on("error", (err) => {
      console.error("[webrtc] Peer error:", err);
      hungUpCall();
    });

    peerInstance.on("close", () => {
      if (peerRef.current || localStreamRef.current) {
        hungUpCall();
      }
    });

    return peerInstance;
  }, [hungUpCall, setParticipants, setPeer, showToast]);

  const handleCompletePeerToPeer = useCallback(async (data) => {
    clearCallTimeout();
    const me = userRef.current;
    const initiator = data?.participants?.caller?.mongodbId?.toString() === me?._id?.toString();
    const otherUser = initiator ? data?.participants?.reciver : data?.participants?.caller;

    if (peerRef.current?.peerInstance) {
      if (data?.signalData) {
        peerRef.current.peerInstance.signal(data.signalData);
      }
      return;
    }

    if (isInitializingPeerRef.current) {
      if (data?.signalData) {
        pendingSignalsRef.current.push(data.signalData);
      }
      return;
    }

    isInitializingPeerRef.current = true;
    try {
      const stream = await getMediaDevices();
      if (!stream) {
        pendingSignalsRef.current = [];
        setCalling(false);
        setOnCall(false);
        setIsAcceptingCall(false);
        setCallingUser(null);
        setParticipants(null);
        if (otherUser) {
          socket.emit("end-call", { user: me, user2: otherUser });
        }
        return;
      }

      setOnCall(true);
      setCalling(false);
      setIsAcceptingCall(false);

      const newPeer = await createPeer({
        initiator,
        stream,
        participants: data?.participants,
        user: me,
        otherUser,
      });
      const peerObj = {
        peerInstance: newPeer,
        stream: null,
      };
      peerRef.current = peerObj;
      setPeer(peerObj);

      if (data?.signalData) {
        newPeer?.signal(data?.signalData);
      }

      while (pendingSignalsRef.current.length > 0) {
        const queuedSignal = pendingSignalsRef.current.shift();
        if (queuedSignal && !newPeer.destroyed) {
          newPeer.signal(queuedSignal);
        }
      }
    } finally {
      isInitializingPeerRef.current = false;
    }
  }, [clearCallTimeout, createPeer, getMediaDevices, setCalling, setCallingUser, setOnCall, setParticipants, setPeer]);

  const handleJoinCall = useCallback(async () => {
    if (isAcceptingCall) return;
    setIsAcceptingCall(true);
    setMediaError("");

    const stream = await getMediaDevices();
    if (!stream) {
      setIsAcceptingCall(false);
      return;
    }

    const nextParticipants = {
      caller: callingUserRef.current,
      reciver: userRef.current,
    };
    socket.emit("accepted-call", nextParticipants);
  }, [getMediaDevices, isAcceptingCall]);

  // Auto-timeout unanswered outgoing calls after 40 seconds
  useEffect(() => {
    if (calling && !callingUser && !onCall) {
      clearCallTimeout();
      callTimeoutRef.current = setTimeout(() => {
        const target = user2Ref.current;
        if (target?._id) {
          socket.emit("call-notification-rejected", {
            user: userRef.current,
            user2: target,
            reason: "missed",
          });
        }
        setCalling(false);
        setIsAcceptingCall(false);
        showToast("No answer — call timed out", "warn");
      }, 40000);
      return clearCallTimeout;
    }
    clearCallTimeout();
  }, [calling, callingUser, onCall, clearCallTimeout, setCalling, showToast]);

  // Play subtle sound on incoming notifications/messages
  useEffect(() => {
    if (toastNotice || (calling && callingUser)) {
      audioRef.current?.play().catch(() => {});
    }
  }, [toastNotice, calling, callingUser]);

  // Register WebRTC & call listeners ONCE per authenticated user (stable deps!)
  useEffect(() => {
    if (!user?._id) return;

    const handleReceivedMessages = ({ user: senderInfo, message }) => {
      audioRef.current?.play().catch(() => {});
      if (senderInfo?.mongodbId?.toString() === user2Ref.current?._id?.toString()) {
        setMessages([...(messagesRef.current || []), { left: true, message, user: senderInfo }]);
      }
    };

    const handleCallNotification = (data) => {
      if (!callingRef.current && !onCallRef.current && !callingUserRef.current) {
        setMediaError("");
        setIsAcceptingCall(false);
        setCalling(true);
        setCallingUser({
          ...data?.sender,
          socketId: data?.callerSocketId || data?.sender?.socketId || "",
        });
      } else {
        socket.emit("call-notification-rejected", {
          user: userRef.current,
          user2: data?.sender,
          reason: "busy",
        });
      }
    };

    const handleCallHandledElsewhere = ({ callerId }) => {
      const currentCallerId =
        callingUserRef.current?.mongodbId?.toString() || callingUserRef.current?._id?.toString();
      if (!onCallRef.current && currentCallerId && currentCallerId === callerId?.toString()) {
        setIsAcceptingCall(false);
        setCallingUser(null);
        setCalling(false);
      }
    };

    const handleCallError = ({ message }) => {
      clearCallTimeout();
      setCalling(false);
      setIsAcceptingCall(false);
      setCallingUser(null);
      showToast(message || "Call could not be completed.", "warn");
    };

    const handleToggleVideo = () => {
      const currentPeer = peerRef.current;
      if (currentPeer && currentPeer?.stream) {
        const videoTracks = currentPeer?.stream?.getVideoTracks()[0];
        if (videoTracks) videoTracks.enabled = !videoTracks.enabled;
      }
    };

    const handleToggleAudio = () => {
      const currentPeer = peerRef.current;
      if (currentPeer && currentPeer?.stream) {
        const audioTracks = currentPeer?.stream?.getAudioTracks()[0];
        if (audioTracks) audioTracks.enabled = !audioTracks.enabled;
      }
    };

    const isSameCallPartner = (fromUserId) => {
      if (!fromUserId) return true;
      const fid = fromUserId.toString();
      const activeCallerId = participantsRef.current?.caller?.mongodbId?.toString();
      const activeReciverId =
        participantsRef.current?.reciver?._id?.toString() ||
        participantsRef.current?.reciver?.mongodbId?.toString();
      const incomingCallerId =
        callingUserRef.current?.mongodbId?.toString() || callingUserRef.current?._id?.toString();
      const outgoingTargetId = user2Ref.current?._id?.toString();
      return (
        fid === activeCallerId ||
        fid === activeReciverId ||
        fid === incomingCallerId ||
        fid === outgoingTargetId
      );
    };

    const handleRemoteScreenShareState = (data) => {
      if (data?.fromUserId && !isSameCallPartner(data.fromUserId)) return;
      setRemoteScreenShare({
        isSharing: Boolean(data?.isSharing),
        sharerName: data?.sharerName || "Participant",
      });
    };

    const handleEndCall = (data) => {
      if (data?.fromUserId && !isSameCallPartner(data.fromUserId)) return;
      cleanupCallState();
      if (data?.reason === "connection_removed") {
        showToast("Connection was removed. Call ended.", "warn");
      } else if (data?.reason === "partner_disconnected") {
        showToast("Call ended because the other participant disconnected.", "warn");
      }
    };

    const handleRejectedNotification = (data) => {
      if (data?.fromUserId && !isSameCallPartner(data.fromUserId)) return;
      clearCallTimeout();
      setIsAcceptingCall(false);
      isInitializingPeerRef.current = false;
      pendingSignalsRef.current = [];
      setCallingUser(null);
      setCalling(false);

      if (data?.reason === "busy") {
        showToast("User is currently on another call.", "warn");
      } else if (data?.reason === "missed") {
        const msg = "Missed video call";
        pushNotification({ type: "missed_call", text: msg });
        showToast(msg, "warn");
      } else if (data?.reason === "declined") {
        showToast("Call declined", "info");
      }
    };

    socket.on("new-message-recived", handleReceivedMessages);
    socket.on("video-call-notification", handleCallNotification);
    socket.on("call-handled-elsewhere", handleCallHandledElsewhere);
    socket.on("call-error", handleCallError);
    socket.on("peer-to-peer", handleCompletePeerToPeer);
    socket.on("toggle-video", handleToggleVideo);
    socket.on("toggle-audio", handleToggleAudio);
    socket.on("screen-share-state", handleRemoteScreenShareState);
    socket.on("end-call", handleEndCall);
    socket.on("call-notification-rejected", handleRejectedNotification);

    return () => {
      socket.off("new-message-recived", handleReceivedMessages);
      socket.off("video-call-notification", handleCallNotification);
      socket.off("call-handled-elsewhere", handleCallHandledElsewhere);
      socket.off("call-error", handleCallError);
      socket.off("peer-to-peer", handleCompletePeerToPeer);
      socket.off("toggle-video", handleToggleVideo);
      socket.off("toggle-audio", handleToggleAudio);
      socket.off("screen-share-state", handleRemoteScreenShareState);
      socket.off("end-call", handleEndCall);
      socket.off("call-notification-rejected", handleRejectedNotification);
    };
  }, [
    user?._id,
    cleanupCallState,
    clearCallTimeout,
    handleCompletePeerToPeer,
    pushNotification,
    setCalling,
    setCallingUser,
    setMessages,
    showToast,
  ]);

  const hasActiveConversation = !!(user2 || selectedGroup);

  return (
    <div className="w-full h-dvh flex items-stretch overflow-hidden bg-[var(--bg-app)] relative">
      <audio ref={audioRef} src={sound} className="hidden"></audio>

      {toastNotice && (
        <div
          role="status"
          className={`fixed top-4 right-4 z-[60] max-w-sm surface-panel px-4 py-3 rounded-xl flex items-center gap-2.5 animate-fade-in-up ${
            toastNotice.tone === "error"
              ? "border-[var(--color-danger)]/40"
              : toastNotice.tone === "warn"
              ? "border-[var(--color-warning)]/40"
              : "border-[var(--border-strong)]"
          }`}
        >
          <Bell
            className={`w-4 h-4 shrink-0 ${
              toastNotice.tone === "error"
                ? "text-[var(--color-danger)]"
                : toastNotice.tone === "warn"
                ? "text-[var(--color-warning)]"
                : "text-[var(--color-primary)]"
            }`}
            strokeWidth={2}
          />
          <p className="text-xs sm:text-sm text-[var(--text-primary)] flex-1">{toastNotice.text}</p>
          <button
            type="button"
            onClick={() => setToastNotice(null)}
            aria-label="Dismiss notification"
            className="p-1 rounded-lg text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {mediaError && !calling && !onCall && (
        <div
          role="alert"
          className="fixed top-4 right-4 z-[60] max-w-sm surface-panel border-[var(--color-danger)]/40 px-4 py-3 rounded-xl flex items-start gap-2.5 animate-fade-in-up"
        >
          <AlertCircle className="text-[var(--color-danger)] w-5 h-5 shrink-0 mt-0.5" strokeWidth={2} />
          <p className="text-xs sm:text-sm text-[var(--text-primary)] leading-snug flex-1">{mediaError}</p>
          <button
            type="button"
            onClick={() => setMediaError("")}
            title="Dismiss"
            aria-label="Dismiss media error"
            className="p-1 rounded-lg text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      <div
        className={`h-full w-full md:w-[21.5rem] lg:w-[23rem] xl:w-[24.5rem] shrink-0 border-r border-[var(--border-subtle)] bg-[var(--bg-sidebar)] transition-all duration-200 ${
          hasActiveConversation ? "hidden md:block" : "block"
        }`}
      >
        <SideBar onlineUsers={onlineUsers} user={user} />
      </div>
      <div
        className={`flex-1 min-w-0 h-full bg-[var(--bg-app)] ${
          hasActiveConversation ? "block" : "hidden md:block"
        }`}
      >
        <ChatArea user1={user} user2={user2} />
      </div>
      <VideoNotification
        onlineUsers={onlineUsers}
        cancelCallNotification={cancelCallNotification}
        user={user}
        user2={user2}
        onCall={onCall}
        calling={calling}
        callingUser={callingUser}
        handleJoinCall={handleJoinCall}
        isAcceptingCall={isAcceptingCall}
        mediaError={mediaError}
      />
      <VideoComponent
        hungUpCall={hungUpCall}
        isScreenSharing={isScreenSharing}
        isStartingScreenShare={isStartingScreenShare}
        remoteScreenShare={remoteScreenShare}
        mediaError={mediaError}
        onClearMediaError={() => setMediaError("")}
        toggleScreenShare={toggleScreenShare}
      />
    </div>
  );
};

export default Home;
