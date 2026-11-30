import {
  ArrowLeft,
  Ban,
  Download,
  FileText,
  Image as ImageIcon,
  MessageSquare,
  Mic,
  Paperclip,
  Pin,
  Search,
  Send,
  Trash2,
  User as UserIcon,
  Users,
  Video,
  X,
} from "lucide-react";
import { useForm } from "react-hook-form";
import { socket } from "../../server";
import { useAuthContext } from "../../context/AuthContext";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import MessageBubble from "./MessageBubble";
import SearchMessagesModal from "./SearchMessagesModal";
import GroupInfoModal from "./GroupInfoModal";
import UserProfileModal from "./UserProfileModal";
import SafeAvatar from "./SafeAvatar";
import { apiClient, formatDuration, formatFileSize, formatTimeAgoOrClock } from "../../utils/api";

const MAX_FILE_BYTES = 25 * 1024 * 1024;

const ChatArea = ({ user1, user2 }) => {
  const {
    setMessages,
    setCalling,
    setUser2,
    connections,
    selectedGroup,
    setSelectedGroup,
    refreshGroups,
    refreshConnections,
    typingMap,
    reconnectSeq,
    showToast,
  } = useAuthContext();

  const [loading, setLoading] = useState(false);
  const [allMessages, setAllMessages] = useState([]);
  const [hasMoreMessages, setHasMoreMessages] = useState(false);
  const [nextCursor, setNextCursor] = useState(null);
  const [loadingOlder, setLoadingOlder] = useState(false);
  const [deleteWindowMs, setDeleteWindowMs] = useState(0);
  const [deletingMessageIds, setDeletingMessageIds] = useState({});
  const [confirmDeleteTarget, setConfirmDeleteTarget] = useState(null);
  const [sending, setSending] = useState(false);
  const [uploadError, setUploadError] = useState("");
  const [pendingFile, setPendingFile] = useState(null);
  const [pendingPreview, setPendingPreview] = useState("");

  // Voice recording state
  const [isRecording, setIsRecording] = useState(false);
  const [recordSeconds, setRecordSeconds] = useState(0);
  const [waveformLevels, setWaveformLevels] = useState(Array(18).fill(20));

  // Modals & Lightbox
  const [showSearchModal, setShowSearchModal] = useState(false);
  const [showGroupModal, setShowGroupModal] = useState(false);
  const [showUserProfileModal, setShowUserProfileModal] = useState(false);
  const [lightboxImage, setLightboxImage] = useState(null);
  const [activePinIndex, setActivePinIndex] = useState(0);

  const bottomRef = useRef(null);
  const scrollContainerRef = useRef(null);
  const skipNextBottomScrollRef = useRef(false);
  const deletingIdsRef = useRef(new Set());
  const formRef = useRef(null);
  const fileInputRef = useRef(null);
  const typingTimeoutRef = useRef(null);
  const isTypingSentRef = useRef(false);
  const mediaRecorderRef = useRef(null);
  const audioChunksRef = useRef([]);
  const recordTimerRef = useRef(null);
  const recordSecondsRef = useRef(0);
  const audioContextRef = useRef(null);
  const animFrameRef = useRef(null);
  const recordStreamRef = useRef(null);

  const isGroupChat = !!selectedGroup?._id;
  const activeConversationId = isGroupChat ? selectedGroup._id : user2?._id;

  const stopTypingEmit = useCallback(() => {
    if (!user1?._id || !isTypingSentRef.current) return;
    isTypingSentRef.current = false;
    socket.emit("typing-stop", {
      sender: { _id: user1._id, username: user1.username },
      user2Id: isGroupChat ? null : user2?._id,
      groupId: isGroupChat ? selectedGroup?._id : null,
    });
  }, [isGroupChat, selectedGroup?._id, user1?._id, user1?.username, user2?._id]);

  // Scroll to bottom when conversation changes or new messages arrive (except when prepending older history)
  useEffect(() => {
    if (skipNextBottomScrollRef.current) {
      skipNextBottomScrollRef.current = false;
      return;
    }
    bottomRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest", inline: "start" });
  }, [activeConversationId, allMessages.length]);

  const formatAndMergeDmMessages = useCallback((data) => {
    const currUserMessages = (data?.currUserMessages || []).map((userData) => ({
      ...userData,
      left: false,
    }));
    const otherUserMessages = (data?.otherUserMessages || []).map((userData) => ({
      ...userData,
      left: true,
    }));
    return [...currUserMessages, ...otherUserMessages].sort(
      (a, b) => new Date(a.createdAt) - new Date(b.createdAt)
    );
  }, []);

  // Load messages for 1-on-1 OR Group chat
  useEffect(() => {
    setMessages([]);
    setAllMessages([]);
    setHasMoreMessages(false);
    setNextCursor(null);
    setConfirmDeleteTarget(null);
    setPendingFile(null);
    setPendingPreview("");
    setUploadError("");
    setActivePinIndex(0);

    if (!activeConversationId || !user1?._id) return;

    let cancelled = false;
    setLoading(true);

    if (isGroupChat) {
      apiClient
        .get(`/api/v1/groups/${selectedGroup._id}/messages`, { params: { limit: 60 } })
        .then((res) => {
          if (cancelled) return;
          const payload = res?.data?.data || {};
          const msgs = payload.messages || [];
          setAllMessages(msgs);
          setHasMoreMessages(Boolean(payload.hasMore));
          setNextCursor(payload.nextCursor || null);
          setDeleteWindowMs(Number(payload.deleteForEveryoneWindowMs) || 0);
          setLoading(false);
          socket.emit("messages-seen", {
            viewerId: user1._id,
            groupId: selectedGroup._id,
          });
          refreshGroups();
        })
        .catch((err) => {
          console.log(err);
          if (!cancelled) setLoading(false);
        });
    } else if (user2?._id) {
      apiClient
        .get(`/api/v1/messages/messages/${user2._id}`, { params: { limit: 60 } })
        .then((res) => {
          if (cancelled) return;
          const payload = res?.data?.data || {};
          setAllMessages(formatAndMergeDmMessages(payload));
          setHasMoreMessages(Boolean(payload.hasMore));
          setNextCursor(payload.nextCursor || null);
          setDeleteWindowMs(Number(payload.deleteForEveryoneWindowMs) || 0);
          setLoading(false);

          socket.emit("messages-seen", {
            viewerId: user1._id,
            senderId: user2._id,
          });
        })
        .catch((err) => {
          console.log(err);
          if (!cancelled) setLoading(false);
        });
    }

    return () => {
      cancelled = true;
      stopTypingEmit();
    };
  }, [activeConversationId, formatAndMergeDmMessages, isGroupChat, refreshGroups, selectedGroup?._id, setMessages, stopTypingEmit, user1?._id, user2?._id]);

  const loadOlderMessages = useCallback(async () => {
    if (!nextCursor || loadingOlder || !activeConversationId) return;
    setLoadingOlder(true);
    const container = scrollContainerRef.current;
    const prevScrollHeight = container?.scrollHeight || 0;
    const prevScrollTop = container?.scrollTop || 0;

    try {
      let olderBatch = [];
      let nextHasMore = false;
      let updatedCursor = null;

      if (isGroupChat && selectedGroup?._id) {
        const res = await apiClient.get(`/api/v1/groups/${selectedGroup._id}/messages`, {
          params: { limit: 60, before: nextCursor },
        });
        const payload = res?.data?.data || {};
        olderBatch = payload.messages || [];
        nextHasMore = Boolean(payload.hasMore);
        updatedCursor = payload.nextCursor || null;
      } else if (user2?._id) {
        const res = await apiClient.get(`/api/v1/messages/messages/${user2._id}`, {
          params: { limit: 60, before: nextCursor },
        });
        const payload = res?.data?.data || {};
        olderBatch = formatAndMergeDmMessages(payload);
        nextHasMore = Boolean(payload.hasMore);
        updatedCursor = payload.nextCursor || null;
      }

      if (olderBatch.length > 0) {
        skipNextBottomScrollRef.current = true;
        setAllMessages((prev) => {
          const existingIds = new Set(prev.map((m) => m._id?.toString()));
          const filtered = olderBatch.filter((m) => !existingIds.has(m._id?.toString()));
          return [...filtered, ...prev];
        });
        requestAnimationFrame(() => {
          if (container) {
            const newScrollHeight = container.scrollHeight;
            container.scrollTop = prevScrollTop + (newScrollHeight - prevScrollHeight);
          }
        });
      }
      setHasMoreMessages(nextHasMore);
      setNextCursor(updatedCursor);
    } catch (err) {
      showToast(err?.response?.data?.message || "Could not load older messages.", "error");
    } finally {
      setLoadingOlder(false);
    }
  }, [
    activeConversationId,
    formatAndMergeDmMessages,
    isGroupChat,
    loadingOlder,
    nextCursor,
    selectedGroup?._id,
    showToast,
    user2?._id,
  ]);

  // Silent re-sync on Socket.IO reconnect so missed messages, deletions & read receipts are restored immediately
  useEffect(() => {
    if (!reconnectSeq || !activeConversationId || !user1?._id) return;
    let cancelled = false;

    const reconcileDeletions = async () => {
      try {
        const params = isGroupChat
          ? { groupId: selectedGroup?._id }
          : { user2Id: user2?._id };
        const syncRes = await apiClient.get("/api/v1/messages/deletion-sync", { params });
        if (cancelled) return;
        const syncData = syncRes?.data?.data || {};
        const deletedForMeSet = new Set((syncData.deletedForMeIds || []).map((id) => id.toString()));
        const forEveryoneMap = new Map(
          (syncData.deletedForEveryoneMessages || []).map((m) => [m._id?.toString(), m])
        );
        if (syncData.deleteForEveryoneWindowMs !== undefined) {
          setDeleteWindowMs(Number(syncData.deleteForEveryoneWindowMs) || 0);
        }

        setAllMessages((prev) =>
          prev
            .filter((m) => !deletedForMeSet.has(m._id?.toString()))
            .map((m) => {
              const globalDeleted = forEveryoneMap.get(m._id?.toString());
              return globalDeleted ? { ...globalDeleted, left: m.left } : m;
            })
        );
      } catch {
        // ignore silent sync error
      }
    };

    if (isGroupChat && selectedGroup?._id) {
      apiClient
        .get(`/api/v1/groups/${selectedGroup._id}/messages`, { params: { limit: 60 } })
        .then((res) => {
          if (cancelled) return;
          const payload = res?.data?.data || {};
          const latestBatch = payload.messages || [];
          setAllMessages((prev) => {
            if (!prev.length) return latestBatch;
            const latestMap = new Map(latestBatch.map((m) => [m._id?.toString(), m]));
            const keptOlder = prev
              .filter((m) => !latestMap.has(m._id?.toString()))
              .filter((m) => {
                const oldestLatest = latestBatch[0]?.createdAt
                  ? new Date(latestBatch[0].createdAt).getTime()
                  : Infinity;
                return new Date(m.createdAt).getTime() < oldestLatest;
              });
            return [...keptOlder, ...latestBatch];
          });
          socket.emit("messages-seen", { groupId: selectedGroup._id });
        })
        .catch(() => {})
        .finally(reconcileDeletions);
    } else if (user2?._id) {
      apiClient
        .get(`/api/v1/messages/messages/${user2._id}`, { params: { limit: 60 } })
        .then((res) => {
          if (cancelled) return;
          const payload = res?.data?.data || {};
          const latestBatch = formatAndMergeDmMessages(payload);
          setAllMessages((prev) => {
            if (!prev.length) return latestBatch;
            const latestMap = new Map(latestBatch.map((m) => [m._id?.toString(), m]));
            const keptOlder = prev
              .filter((m) => !latestMap.has(m._id?.toString()))
              .filter((m) => {
                const oldestLatest = latestBatch[0]?.createdAt
                  ? new Date(latestBatch[0].createdAt).getTime()
                  : Infinity;
                return new Date(m.createdAt).getTime() < oldestLatest;
              });
            return [...keptOlder, ...latestBatch];
          });
          socket.emit("messages-seen", { senderId: user2._id });
        })
        .catch(() => {})
        .finally(reconcileDeletions);
    }

    return () => {
      cancelled = true;
    };
  }, [
    reconnectSeq,
    activeConversationId,
    formatAndMergeDmMessages,
    isGroupChat,
    selectedGroup?._id,
    user1?._id,
    user2?._id,
  ]);

  // Real-time message sync (created, updated, deleted, delete-for-me, pinned, reacted, status)
  useEffect(() => {
    if (!activeConversationId || !user1?._id) return;

    const belongsToActiveChat = (msg) => {
      if (!msg) return false;
      if (isGroupChat) {
        const gId = msg.group?._id ? msg.group._id.toString() : msg.group?.toString();
        return gId === selectedGroup._id?.toString();
      }
      if (msg.group) return false;
      const u1 = msg.user?._id ? msg.user._id.toString() : msg.user?.toString();
      const u2 = msg.user2?._id ? msg.user2._id.toString() : msg.user2?.toString();
      const me = user1._id.toString();
      const partner = user2?._id?.toString();
      return (u1 === me && u2 === partner) || (u1 === partner && u2 === me);
    };

    const handleMessageCreated = ({ message: incoming }) => {
      if (!belongsToActiveChat(incoming)) return;
      const senderId = incoming.user?._id ? incoming.user._id.toString() : incoming.user?.toString();
      const isLeft = senderId !== user1._id.toString();

      setAllMessages((prev) => {
        if (prev.some((m) => m._id === incoming._id)) return prev;
        return [...prev, { ...incoming, left: isLeft }];
      });

      if (isLeft) {
        socket.emit("messages-seen", {
          viewerId: user1._id,
          senderId: isGroupChat ? null : user2?._id,
          groupId: isGroupChat ? selectedGroup?._id : null,
        });
      }
    };

    const handleMessageMutated = ({ message: updated }) => {
      if (!updated?._id || !belongsToActiveChat(updated)) return;
      setAllMessages((prev) =>
        prev.map((m) => (m._id === updated._id ? { ...updated, left: m.left } : m))
      );
      if (updated.deletedForEveryone || updated.isDeleted) {
        setConfirmDeleteTarget((curr) =>
          curr?._id?.toString() === updated._id?.toString() ? null : curr
        );
      }
    };

    const handleMessageDeletedForMe = ({ messageId }) => {
      if (!messageId) return;
      const targetId = messageId.toString();
      setAllMessages((prev) => prev.filter((m) => m._id?.toString() !== targetId));
      setConfirmDeleteTarget((curr) => (curr?._id?.toString() === targetId ? null : curr));
    };

    const STATUS_RANK = { sent: 1, delivered: 2, seen: 3 };
    const handleStatusUpdated = ({ messageIds, status, groupId: gId }) => {
      if (!Array.isArray(messageIds) || messageIds.length === 0) return;
      if (isGroupChat) {
        if (!gId || gId !== selectedGroup?._id?.toString()) return;
      } else if (gId) {
        return;
      }
      const nextRank = STATUS_RANK[status] || 0;
      const idSet = new Set(messageIds.map((id) => id.toString()));
      setAllMessages((prev) =>
        prev.map((m) => {
          if (!idSet.has(m._id?.toString())) return m;
          const curRank = STATUS_RANK[m.status] || 0;
          return nextRank >= curRank ? { ...m, status } : m;
        })
      );
    };

    socket.on("message-created", handleMessageCreated);
    socket.on("message-updated", handleMessageMutated);
    socket.on("message-deleted", handleMessageMutated);
    socket.on("message:deleted:for-me", handleMessageDeletedForMe);
    socket.on("message-pinned", handleMessageMutated);
    socket.on("message-reacted", handleMessageMutated);
    socket.on("message-status-updated", handleStatusUpdated);

    return () => {
      socket.off("message-created", handleMessageCreated);
      socket.off("message-updated", handleMessageMutated);
      socket.off("message-deleted", handleMessageMutated);
      socket.off("message:deleted:for-me", handleMessageDeletedForMe);
      socket.off("message-pinned", handleMessageMutated);
      socket.off("message-reacted", handleMessageMutated);
      socket.off("message-status-updated", handleStatusUpdated);
    };
  }, [activeConversationId, isGroupChat, selectedGroup?._id, user1?._id, user2?._id]);

  // Cleanup recording resources on unmount
  useEffect(() => {
    return () => {
      if (recordTimerRef.current) clearInterval(recordTimerRef.current);
      if (animFrameRef.current) cancelAnimationFrame(animFrameRef.current);
      if (audioContextRef.current) audioContextRef.current.close().catch(() => {});
      if (recordStreamRef.current) {
        recordStreamRef.current.getTracks().forEach((t) => t.stop());
      }
    };
  }, []);

  const { register, handleSubmit, reset } = useForm();

  const handleTypingChange = () => {
    if (!user1?._id || !activeConversationId) return;
    if (!isTypingSentRef.current) {
      isTypingSentRef.current = true;
      socket.emit("typing-start", {
        sender: { _id: user1._id, username: user1.username },
        user2Id: isGroupChat ? null : user2?._id,
        groupId: isGroupChat ? selectedGroup?._id : null,
      });
    }
    if (typingTimeoutRef.current) clearTimeout(typingTimeoutRef.current);
    typingTimeoutRef.current = setTimeout(() => {
      stopTypingEmit();
    }, 1500);
  };

  const handleFilePicked = (e) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    if (file.size > MAX_FILE_BYTES) {
      setUploadError("File exceeds 25 MB upload limit.");
      return;
    }
    setUploadError("");
    setPendingFile(file);
    if (file.type.startsWith("image/")) {
      setPendingPreview(URL.createObjectURL(file));
    } else {
      setPendingPreview("");
    }
  };

  const clearPendingFile = () => {
    setPendingFile(null);
    setPendingPreview("");
    setUploadError("");
  };

  const sendMessage = async (data) => {
    const text = data?.message?.trim() || "";
    if (!text && !pendingFile) return;

    stopTypingEmit();
    setSending(true);
    setUploadError("");

    try {
      if (pendingFile) {
        const formData = new FormData();
        formData.append("file", pendingFile);
        formData.append("message", text);
        if (isGroupChat) {
          formData.append("groupId", selectedGroup._id);
        } else {
          formData.append("user2Id", user2._id);
        }

        const res = await apiClient.post("/api/v1/messages/upload", formData, {
          headers: { "content-type": "multipart/form-data" },
        });
        const created = res?.data?.data?.message;
        if (created?._id) {
          setAllMessages((prev) =>
            prev.some((m) => m._id === created._id) ? prev : [...prev, { ...created, left: false }]
          );
        }
        clearPendingFile();
        reset();
      } else {
        reset();
        const payload = isGroupChat
          ? { message: text, groupId: selectedGroup._id }
          : { message: text, user2Id: user2._id };

        const res = await apiClient.post("/api/v1/messages/create", payload);
        const created = res?.data?.data?.message;
        if (created?._id) {
          setAllMessages((prev) =>
            prev.some((m) => m._id === created._id) ? prev : [...prev, { ...created, left: false }]
          );
        }
      }
      if (isGroupChat) refreshGroups();
    } catch (err) {
      setUploadError(err?.response?.data?.message || "Failed to send message.");
    } finally {
      setSending(false);
    }
  };

  // Voice Recording Controls
  const stopAudioVisualizer = () => {
    if (recordTimerRef.current) clearInterval(recordTimerRef.current);
    if (animFrameRef.current) cancelAnimationFrame(animFrameRef.current);
    if (audioContextRef.current) {
      audioContextRef.current.close().catch(() => {});
      audioContextRef.current = null;
    }
    if (recordStreamRef.current) {
      recordStreamRef.current.getTracks().forEach((t) => t.stop());
      recordStreamRef.current = null;
    }
  };

  const startRecording = async () => {
    if (!navigator?.mediaDevices?.getUserMedia || typeof MediaRecorder === "undefined") {
      setUploadError("Voice recording is not supported in this browser.");
      return;
    }
    try {
      setUploadError("");
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      recordStreamRef.current = stream;

      const mimeType = MediaRecorder.isTypeSupported("audio/webm")
        ? "audio/webm"
        : MediaRecorder.isTypeSupported("audio/mp4")
        ? "audio/mp4"
        : "";
      const recorder = mimeType ? new MediaRecorder(stream, { mimeType }) : new MediaRecorder(stream);
      mediaRecorderRef.current = recorder;
      audioChunksRef.current = [];
      recordSecondsRef.current = 0;
      setRecordSeconds(0);
      setIsRecording(true);

      // Web Audio waveform visualization
      try {
        const AudioCtx = window.AudioContext || window.webkitAudioContext;
        const audioCtx = new AudioCtx();
        audioContextRef.current = audioCtx;
        const source = audioCtx.createMediaStreamSource(stream);
        const analyser = audioCtx.createAnalyser();
        analyser.fftSize = 64;
        source.connect(analyser);
        const dataArray = new Uint8Array(analyser.frequencyBinCount);

        const updateWave = () => {
          analyser.getByteFrequencyData(dataArray);
          const bars = Array.from({ length: 18 }, (_, i) => {
            const val = dataArray[i % dataArray.length] || 0;
            return Math.max(18, Math.min(100, Math.round((val / 255) * 100)));
          });
          setWaveformLevels(bars);
          animFrameRef.current = requestAnimationFrame(updateWave);
        };
        updateWave();
      } catch {
        // Fallback if Web Audio API unavailable
      }

      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) {
          audioChunksRef.current.push(ev.data);
        }
      };

      recorder.start();
      recordTimerRef.current = setInterval(() => {
        recordSecondsRef.current += 1;
        setRecordSeconds(recordSecondsRef.current);
      }, 1000);
    } catch {
      setUploadError("Microphone permission denied.");
    }
  };

  const cancelRecording = () => {
    const recorder = mediaRecorderRef.current;
    if (recorder && recorder.state !== "inactive") {
      recorder.onstop = null;
      recorder.stop();
    }
    stopAudioVisualizer();
    setIsRecording(false);
    setRecordSeconds(0);
    audioChunksRef.current = [];
  };

  const sendVoiceMessage = () => {
    const recorder = mediaRecorderRef.current;
    if (!recorder || recorder.state === "inactive") return;

    const finalDuration = Math.max(1, recordSecondsRef.current);
    recorder.onstop = async () => {
      stopAudioVisualizer();
      setIsRecording(false);
      setRecordSeconds(0);

      const blobType = recorder.mimeType || "audio/webm";
      const blob = new Blob(audioChunksRef.current, { type: blobType });
      audioChunksRef.current = [];
      if (blob.size === 0) return;

      const ext = blobType.includes("mp4") ? "m4a" : "webm";
      const file = new File([blob], `voice-${Date.now()}.${ext}`, { type: blobType });

      setSending(true);
      try {
        const formData = new FormData();
        formData.append("file", file);
        formData.append("messageType", "voice");
        formData.append("duration", String(finalDuration));
        if (isGroupChat) {
          formData.append("groupId", selectedGroup._id);
        } else {
          formData.append("user2Id", user2._id);
        }

        const res = await apiClient.post("/api/v1/messages/upload", formData, {
          headers: { "content-type": "multipart/form-data" },
        });
        const created = res?.data?.data?.message;
        if (created?._id) {
          setAllMessages((prev) =>
            prev.some((m) => m._id === created._id) ? prev : [...prev, { ...created, left: false }]
          );
        }
      } catch (err) {
        setUploadError(err?.response?.data?.message || "Failed to send voice message.");
      } finally {
        setSending(false);
      }
    };

    recorder.stop();
  };

  // Message Actions (React, Pin, Edit, Delete)
  const handleReact = async (messageId, emoji) => {
    try {
      const res = await apiClient.post(`/api/v1/messages/message/${messageId}/react`, { emoji });
      const updated = res?.data?.data?.message;
      if (updated) {
        setAllMessages((prev) =>
          prev.map((m) => (m._id === updated._id ? { ...updated, left: m.left } : m))
        );
      }
    } catch (err) {
      console.log("Reaction error:", err?.message);
    }
  };

  const handlePin = async (messageId) => {
    try {
      const res = await apiClient.patch(`/api/v1/messages/message/${messageId}/pin`);
      const updated = res?.data?.data?.message;
      if (updated) {
        setAllMessages((prev) =>
          prev.map((m) => (m._id === updated._id ? { ...updated, left: m.left } : m))
        );
      }
    } catch (err) {
      console.log("Pin error:", err?.message);
    }
  };

  const handleEdit = async (messageId, nextText) => {
    try {
      const res = await apiClient.patch(`/api/v1/messages/message/${messageId}`, {
        message: nextText,
      });
      const updated = res?.data?.data?.message;
      if (updated) {
        setAllMessages((prev) =>
          prev.map((m) => (m._id === updated._id ? { ...updated, left: m.left } : m))
        );
      }
    } catch (err) {
      setUploadError(err?.response?.data?.message || "Could not edit message.");
    }
  };

  const setMessageDeleting = useCallback((messageId, active) => {
    if (!messageId) return;
    const idStr = messageId.toString();
    if (active) {
      deletingIdsRef.current.add(idStr);
    } else {
      deletingIdsRef.current.delete(idStr);
    }
    setDeletingMessageIds((prev) => {
      if (active) return { ...prev, [idStr]: true };
      const copy = { ...prev };
      delete copy[idStr];
      return copy;
    });
  }, []);

  const handleDeleteForMe = useCallback(
    async (messageId) => {
      if (!messageId) return;
      const idStr = messageId.toString();
      if (deletingIdsRef.current.has(idStr)) return;

      setMessageDeleting(idStr, true);
      setUploadError("");
      try {
        await apiClient.delete(`/api/v1/messages/message/${idStr}/for-me`);
        setAllMessages((prev) => prev.filter((m) => m._id?.toString() !== idStr));
        showToast("Message removed from your chat", "info");
        if (isGroupChat) {
          refreshGroups();
        } else {
          refreshConnections();
        }
      } catch (err) {
        const msg = err?.response?.data?.message || "Could not delete message for you.";
        setUploadError(msg);
        showToast(msg, "error");
      } finally {
        setMessageDeleting(idStr, false);
      }
    },
    [isGroupChat, refreshConnections, refreshGroups, setMessageDeleting, showToast]
  );

  const requestDeleteForEveryone = useCallback((messageData) => {
    if (!messageData?._id) return;
    if (deletingIdsRef.current.has(messageData._id.toString())) return;
    setConfirmDeleteTarget(messageData);
  }, []);

  const confirmDeleteForEveryone = useCallback(async () => {
    const target = confirmDeleteTarget;
    const idStr = target?._id?.toString();
    if (!idStr || deletingIdsRef.current.has(idStr)) return;

    setMessageDeleting(idStr, true);
    setUploadError("");
    try {
      const res = await apiClient.delete(`/api/v1/messages/message/${idStr}/for-everyone`);
      const updated = res?.data?.data?.message;
      if (updated) {
        setAllMessages((prev) =>
          prev.map((m) => (m._id?.toString() === updated._id?.toString() ? { ...updated, left: m.left } : m))
        );
      }
      setConfirmDeleteTarget(null);
      showToast("Message deleted for everyone", "info");
      if (isGroupChat) {
        refreshGroups();
      } else {
        refreshConnections();
      }
    } catch (err) {
      const msg = err?.response?.data?.message || "Could not delete message for everyone.";
      setUploadError(msg);
      showToast(msg, "error");
    } finally {
      setMessageDeleting(idStr, false);
    }
  }, [confirmDeleteTarget, isGroupChat, refreshConnections, refreshGroups, setMessageDeleting, showToast]);

  const handleDelete = useCallback(
    (messageId, mode = "everyone") => {
      if (mode === "me") {
        return handleDeleteForMe(messageId);
      }
      const target = allMessages.find((m) => m._id?.toString() === messageId?.toString());
      if (target) {
        requestDeleteForEveryone(target);
      }
    },
    [allMessages, handleDeleteForMe, requestDeleteForEveryone]
  );

  const pinnedMessages = useMemo(
    () => allMessages.filter((m) => m.isPinned && !m.isDeleted),
    [allMessages]
  );

  const activeTypingUsers = useMemo(() => {
    if (!activeConversationId) return [];
    const key = isGroupChat ? `group:${selectedGroup._id}` : `user:${user2?._id}`;
    return typingMap?.[key] || [];
  }, [activeConversationId, isGroupChat, selectedGroup?._id, typingMap, user2?._id]);

  // Empty state when neither user2 nor selectedGroup is selected
  if ((!user2 && !selectedGroup) || !user1) {
    return (
      <div className="w-full h-full flex-center p-6 bg-[var(--bg-app)]">
        <div className="surface-card rounded-2xl p-8 sm:p-10 max-w-md w-full text-center space-y-4 animate-fade-in-scale">
          <div className="w-12 h-12 mx-auto rounded-xl bg-[var(--color-accent-soft)] text-[var(--color-primary)] flex-center">
            <MessageSquare className="w-6 h-6" strokeWidth={1.8} />
          </div>
          <div className="space-y-1.5">
            <h2 className="text-lg sm:text-xl font-semibold text-[var(--text-primary)]">
              Select a conversation
            </h2>
            <p className="text-sm text-[var(--text-secondary)] leading-relaxed">
              Choose a connected contact or group chat to send messages, voice notes, files, or start an HD video call.
            </p>
          </div>
          <div className="pt-1 flex items-center justify-center gap-2 text-xs text-[var(--text-secondary)]">
            <span className="w-2 h-2 rounded-full bg-[var(--color-success)]" />
            <span>End-to-end Socket.IO &amp; WebRTC Ready</span>
          </div>
        </div>
      </div>
    );
  }

  const activeConnection = !isGroupChat
    ? connections?.find((c) => c.user?._id?.toString() === user2?._id?.toString())
    : null;
  const partnerOnline = activeConnection ? Boolean(activeConnection.user?.isOnline) : Boolean(user2?.isOnline);
  const partnerLastSeen = activeConnection?.user?.lastSeen || user2?.lastSeen;

  const headerTitle = isGroupChat ? selectedGroup.name : user2?.name || user2?.username;
  const headerSubtitle =
    activeTypingUsers.length > 0
      ? isGroupChat
        ? `${activeTypingUsers.map((t) => t.username).join(", ")} typing...`
        : "typing..."
      : isGroupChat
      ? `${selectedGroup.members?.length || 0} members`
      : partnerOnline
      ? "Online"
      : partnerLastSeen
      ? `Last seen ${formatTimeAgoOrClock(partnerLastSeen)}`
      : `@${user2?.username}`;

  const chatHeader = (
    <header className="shrink-0 flex items-center justify-between gap-3 px-3 sm:px-6 py-3 border-b border-[var(--border-subtle)] bg-[var(--bg-header)]">
      <div className="flex items-center gap-3 min-w-0 flex-1">
        <button
          type="button"
          onClick={() => {
            setUser2(null);
            setSelectedGroup(null);
          }}
          title="Back to chats"
          aria-label="Back to chats"
          className="md:hidden p-2 -ml-1 rounded-lg text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition-colors cursor-pointer shrink-0"
        >
          <ArrowLeft className="w-5 h-5" strokeWidth={1.8} />
        </button>

        <button
          type="button"
          onClick={() => (isGroupChat ? setShowGroupModal(true) : setShowUserProfileModal(true))}
          className="flex items-center gap-3 min-w-0 flex-1 text-left cursor-pointer group"
        >
          <div className="relative shrink-0">
            {isGroupChat ? (
              <div className="w-10 h-10 rounded-xl overflow-hidden bg-[var(--bg-secondary)] border border-[var(--border-subtle)] flex-center text-[var(--color-primary)]">
                <SafeAvatar
                  src={selectedGroup.avatar}
                  alt={selectedGroup.name}
                  className="w-full h-full object-cover"
                  fallback={<Users className="w-5 h-5" strokeWidth={1.8} />}
                />
              </div>
            ) : (
              <div className="w-10 h-10 rounded-full overflow-hidden bg-[var(--bg-secondary)] border border-[var(--border-strong)] flex-center text-[var(--text-secondary)]">
                <SafeAvatar
                  src={user2?.image || user2?.pic}
                  alt={user2?.username}
                  className="w-full h-full object-cover"
                  fallback={<UserIcon className="w-5 h-5" strokeWidth={1.8} />}
                />
              </div>
            )}
            {!isGroupChat && (
              <span
                className={`absolute bottom-0 right-0 w-2.5 h-2.5 rounded-full ring-2 ring-[var(--bg-header)] ${
                  partnerOnline ? "bg-[var(--color-success)]" : "bg-[var(--text-muted)]"
                }`}
              />
            )}
          </div>

          <div className="min-w-0 flex-1">
            <p className="text-sm sm:text-base font-semibold text-[var(--text-primary)] truncate group-hover:text-[var(--color-primary)] transition-colors">
              {headerTitle}
            </p>
            <p
              className={`text-xs truncate ${
                activeTypingUsers.length > 0 || (!isGroupChat && partnerOnline)
                  ? "text-[var(--color-success)] font-medium"
                  : "text-[var(--text-secondary)]"
              }`}
            >
              {headerSubtitle}
            </p>
          </div>
        </button>
      </div>

      <div className="flex items-center gap-1.5 shrink-0">
        <button
          type="button"
          onClick={() => setShowSearchModal(true)}
          title="Search messages in this chat"
          aria-label="Search messages in this chat"
          className="p-2 rounded-lg text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition-colors cursor-pointer"
        >
          <Search className="w-4 h-4 sm:w-5 sm:h-5" strokeWidth={1.8} />
        </button>

        {isGroupChat ? (
          <button
            type="button"
            onClick={() => setShowGroupModal(true)}
            title="Group info & members"
            aria-label="Group info and members"
            className="inline-flex items-center gap-2 px-3 py-2 rounded-lg btn-secondary text-xs font-medium cursor-pointer"
          >
            <Users className="w-4 h-4 text-[var(--color-primary)]" strokeWidth={1.8} />
            <span className="hidden sm:inline">Group Info</span>
          </button>
        ) : (
          <button
            type="button"
            onClick={() => {
              socket.emit("new-video-call", { user: user1, user2 });
              setCalling(true);
            }}
            title={`Video call ${user2?.username}`}
            aria-label={`Start video call with ${user2?.username}`}
            className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg btn-primary text-xs sm:text-sm font-medium cursor-pointer"
          >
            <Video className="w-4 h-4" strokeWidth={1.8} />
            <span className="hidden sm:inline">Video Call</span>
          </button>
        )}
      </div>
    </header>
  );

  if (loading) {
    return (
      <div className="flex flex-col h-full w-full bg-[var(--bg-app)]">
        {chatHeader}
        <div className="flex-1 p-4 sm:p-6 space-y-4 overflow-hidden">
          <div className="flex justify-start">
            <div className="w-52 sm:w-64 h-12 rounded-2xl rounded-bl-sm skeleton-shimmer" />
          </div>
          <div className="flex justify-end">
            <div className="w-44 sm:w-56 h-12 rounded-2xl rounded-br-sm skeleton-shimmer" />
          </div>
          <div className="flex justify-start">
            <div className="w-64 sm:w-80 h-16 rounded-2xl rounded-bl-sm skeleton-shimmer" />
          </div>
        </div>
      </div>
    );
  }

  const currentPin = pinnedMessages[activePinIndex % Math.max(1, pinnedMessages.length)];

  return (
    <div className="flex flex-col h-full w-full overflow-hidden bg-[var(--bg-app)]">
      {chatHeader}

      {/* Pinned Message Banner */}
      {pinnedMessages.length > 0 && currentPin && (
        <div className="shrink-0 flex items-center justify-between gap-3 px-4 py-2 border-b border-[var(--border-subtle)] bg-[var(--bg-secondary)]">
          <button
            type="button"
            onClick={() => {
              const el = document.getElementById(`msg-${currentPin._id}`);
              el?.scrollIntoView({ behavior: "smooth", block: "center" });
              setActivePinIndex((idx) => (idx + 1) % pinnedMessages.length);
            }}
            className="flex items-center gap-2.5 min-w-0 flex-1 text-left cursor-pointer"
          >
            <Pin className="w-4 h-4 text-[var(--color-primary)] shrink-0" strokeWidth={2} />
            <div className="min-w-0 flex-1">
              <p className="text-[11px] font-semibold text-[var(--color-primary)]">
                Pinned Message {pinnedMessages.length > 1 ? `(${(activePinIndex % pinnedMessages.length) + 1}/${pinnedMessages.length})` : ""}
              </p>
              <p className="text-xs text-[var(--text-primary)] truncate">
                {currentPin.message || currentPin.attachment?.fileName || `[${currentPin.messageType}]`}
              </p>
            </div>
          </button>
          <button
            type="button"
            onClick={() => handlePin(currentPin._id)}
            title="Unpin message"
            aria-label="Unpin message"
            className="p-1 rounded-lg text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Messages Feed */}
      <div
        ref={scrollContainerRef}
        className="flex-1 min-h-0 overflow-y-auto overflow-x-hidden scrollbar px-3 sm:px-6 py-5 flex flex-col gap-3"
      >
        {hasMoreMessages && (
          <div className="flex justify-center pb-1">
            <button
              type="button"
              onClick={loadOlderMessages}
              disabled={loadingOlder}
              className="px-3.5 py-1.5 rounded-full btn-secondary text-xs font-medium cursor-pointer disabled:opacity-60 inline-flex items-center gap-2"
            >
              {loadingOlder ? (
                <>
                  <span className="w-3 h-3 rounded-full border-2 border-current/30 border-t-current animate-spin" />
                  <span>Loading older messages...</span>
                </>
              ) : (
                <span>Load older messages</span>
              )}
            </button>
          </div>
        )}

        {allMessages.length === 0 && (
          <div className="m-auto text-center max-w-xs space-y-2 py-10 animate-fade-in-up">
            <div className="w-11 h-11 mx-auto rounded-xl bg-[var(--color-accent-soft)] text-[var(--color-primary)] flex-center">
              <MessageSquare className="w-5 h-5" strokeWidth={1.8} />
            </div>
            <p className="text-sm font-semibold text-[var(--text-primary)]">
              Start the conversation
            </p>
            <p className="text-xs text-[var(--text-secondary)]">
              Send a message, voice note, photo, or document to {headerTitle}.
            </p>
          </div>
        )}

        {allMessages.map((messageData, idx) => {
          const senderId = messageData?.user?._id
            ? messageData.user._id.toString()
            : messageData?.user?.toString();
          const isOwn = senderId === user1?._id?.toString();
          const msgIdStr = messageData?._id?.toString();

          return (
            <MessageBubble
              key={msgIdStr || `msg-${idx}`}
              messageData={messageData}
              isOwn={isOwn}
              isGroup={isGroupChat}
              currentUserId={user1?._id}
              onReact={handleReact}
              onPin={handlePin}
              onEdit={handleEdit}
              onDelete={handleDelete}
              onDeleteForMe={handleDeleteForMe}
              onDeleteForEveryone={requestDeleteForEveryone}
              isDeleting={Boolean(msgIdStr && deletingMessageIds[msgIdStr])}
              deleteWindowMs={deleteWindowMs}
              onImageClick={(url, name) => setLightboxImage({ url, name })}
            />
          );
        })}

        {/* Typing Bubble */}
        {activeTypingUsers.length > 0 && (
          <div className="flex items-center gap-2 text-xs text-[var(--text-secondary)] px-3 py-2 rounded-2xl rounded-bl-sm bg-[var(--bg-bubble-in)] border border-[var(--border-subtle)] w-fit animate-fade-in-up">
            <span className="flex gap-1">
              <span className="w-1.5 h-1.5 rounded-full bg-[var(--color-primary)] animate-bounce" />
              <span className="w-1.5 h-1.5 rounded-full bg-[var(--color-primary)] animate-bounce [animation-delay:0.15s]" />
              <span className="w-1.5 h-1.5 rounded-full bg-[var(--color-primary)] animate-bounce [animation-delay:0.3s]" />
            </span>
            <span>
              {isGroupChat
                ? `${activeTypingUsers.map((t) => t.username).join(", ")} typing`
                : "Typing"}
            </span>
          </div>
        )}

        <div ref={bottomRef} />
      </div>

      {/* Upload Error or Pending File Preview */}
      {uploadError && (
        <div className="mx-3 sm:mx-6 mb-2 px-3.5 py-2 rounded-xl bg-[var(--color-danger-soft)] border border-[var(--color-danger)]/30 text-[var(--color-danger)] text-xs flex items-center justify-between">
          <span>{uploadError}</span>
          <button type="button" onClick={() => setUploadError("")} className="cursor-pointer">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {pendingFile && (
        <div className="mx-3 sm:mx-6 mb-2 p-2.5 rounded-xl surface-card flex items-center gap-3">
          {pendingPreview ? (
            <img src={pendingPreview} alt="Preview" className="w-12 h-12 rounded-lg object-cover" />
          ) : (
            <div className="w-12 h-12 rounded-lg bg-[var(--color-accent-soft)] flex-center text-[var(--color-primary)]">
              <FileText className="w-6 h-6" />
            </div>
          )}
          <div className="min-w-0 flex-1">
            <p className="text-xs font-semibold text-[var(--text-primary)] truncate">
              {pendingFile.name}
            </p>
            <p className="text-[11px] text-[var(--text-secondary)]">
              {formatFileSize(pendingFile.size)}
            </p>
          </div>
          <button
            type="button"
            onClick={clearPendingFile}
            title="Remove attachment"
            aria-label="Remove attachment"
            className="p-1.5 rounded-lg text-[var(--text-secondary)] hover:text-[var(--color-danger)] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Composer Bar */}
      <div className="shrink-0 px-3 sm:px-6 py-3 border-t border-[var(--border-subtle)] bg-[var(--bg-header)]">
        {isRecording ? (
          <div className="flex items-center gap-3 bg-[var(--bg-input)] border border-[var(--color-danger)]/45 rounded-xl px-4 py-2">
            <span className="w-2.5 h-2.5 rounded-full bg-[var(--color-danger)] animate-ping shrink-0" />
            <span className="text-xs font-mono font-semibold text-[var(--color-danger)] tabular-nums shrink-0">
              {formatDuration(recordSeconds)}
            </span>

            {/* Live Audio Waveform */}
            <div className="flex-1 flex items-center gap-1 h-7 overflow-hidden">
              {waveformLevels.map((lvl, idx) => (
                <div
                  key={idx}
                  className="flex-1 rounded-full bg-[var(--color-primary)] transition-all duration-75"
                  style={{ height: `${lvl}%` }}
                />
              ))}
            </div>

            <button
              type="button"
              onClick={cancelRecording}
              title="Cancel recording"
              aria-label="Cancel voice recording"
              className="p-2 rounded-lg bg-[var(--color-danger-soft)] hover:opacity-90 text-[var(--color-danger)] cursor-pointer"
            >
              <Trash2 className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={sendVoiceMessage}
              title="Send voice message"
              aria-label="Send voice message"
              className="w-9 h-9 rounded-lg btn-primary flex-center cursor-pointer"
            >
              <Send className="w-4 h-4" />
            </button>
          </div>
        ) : (
          <form
            ref={formRef}
            onSubmit={handleSubmit(sendMessage)}
            className="flex items-center gap-1.5 input-field rounded-xl p-1.5 pl-2"
          >
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*,video/*,audio/*,.pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.txt,.csv,.zip"
              onChange={handleFilePicked}
              className="hidden"
            />

            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              title="Attach image, video, PDF, or document"
              aria-label="Attach file"
              className="p-2 rounded-lg text-[var(--text-secondary)] hover:text-[var(--color-primary)] hover:bg-[var(--bg-hover)] transition-colors cursor-pointer shrink-0"
            >
              <Paperclip className="w-4 h-4 sm:w-5 sm:h-5" strokeWidth={1.8} />
            </button>

            <button
              type="button"
              onClick={() => {
                if (fileInputRef.current) {
                  fileInputRef.current.accept = "image/*";
                  fileInputRef.current.click();
                  fileInputRef.current.accept =
                    "image/*,video/*,audio/*,.pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.txt,.csv,.zip";
                }
              }}
              title="Send image"
              aria-label="Upload image"
              className="hidden sm:flex p-2 rounded-lg text-[var(--text-secondary)] hover:text-[var(--color-primary)] hover:bg-[var(--bg-hover)] transition-colors cursor-pointer shrink-0"
            >
              <ImageIcon className="w-4 h-4 sm:w-5 sm:h-5" strokeWidth={1.8} />
            </button>

            <input
              {...register("message")}
              onChange={(e) => {
                register("message").onChange(e);
                handleTypingChange();
              }}
              type="text"
              autoComplete="off"
              aria-label="Message input"
              className="flex-1 min-w-0 bg-transparent text-sm sm:text-[15px] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] outline-none py-2 px-1"
              placeholder={
                pendingFile
                  ? "Add a caption (optional)..."
                  : `Message ${headerTitle || ""}...`
              }
            />

            <button
              type="button"
              onClick={startRecording}
              title="Record voice message"
              aria-label="Record voice message"
              className="p-2 rounded-lg text-[var(--text-secondary)] hover:text-[var(--color-danger)] hover:bg-[var(--bg-hover)] transition-colors cursor-pointer shrink-0"
            >
              <Mic className="w-4 h-4 sm:w-5 sm:h-5" strokeWidth={1.8} />
            </button>

            <button
              type="submit"
              disabled={sending}
              title="Send message"
              aria-label="Send message"
              className="shrink-0 w-9 h-9 rounded-lg btn-primary flex-center disabled:opacity-60 cursor-pointer"
            >
              {sending ? (
                <span className="w-4 h-4 rounded-full border-2 border-current/30 border-t-current animate-spin" />
              ) : (
                <Send className="w-4 h-4" strokeWidth={2} />
              )}
            </button>
          </form>
        )}
      </div>

      {/* Image Lightbox */}
      {lightboxImage && (
        <div
          role="dialog"
          aria-modal="true"
          onClick={() => setLightboxImage(null)}
          className="fixed inset-0 z-50 bg-[var(--bg-overlay)] flex-center p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="relative max-w-4xl max-h-[90dvh] flex flex-col items-center gap-3"
          >
            <div className="flex items-center gap-2 self-end">
              <a
                href={lightboxImage.url}
                download={lightboxImage.name || "image"}
                target="_blank"
                rel="noreferrer"
                title="Download image"
                className="p-2 rounded-lg surface-panel text-[var(--text-primary)]"
              >
                <Download className="w-4 h-4" />
              </a>
              <button
                type="button"
                onClick={() => setLightboxImage(null)}
                title="Close preview"
                className="p-2 rounded-lg surface-panel text-[var(--text-primary)] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <img
              src={lightboxImage.url}
              alt={lightboxImage.name || "Preview"}
              className="max-h-[80dvh] max-w-full rounded-xl object-contain border border-[var(--border-subtle)]"
            />
          </div>
        </div>
      )}

      {showSearchModal && (
        <SearchMessagesModal
          onClose={() => setShowSearchModal(false)}
          initialUser2Id={!isGroupChat ? user2?._id : ""}
          initialGroupId={isGroupChat ? selectedGroup?._id : ""}
        />
      )}

      {showGroupModal && isGroupChat && (
        <GroupInfoModal
          group={selectedGroup}
          onClose={() => setShowGroupModal(false)}
          onGroupUpdated={(updated) => {
            if (updated) setSelectedGroup(updated);
            refreshGroups();
          }}
          onLeftGroup={() => {
            setShowGroupModal(false);
            setSelectedGroup(null);
            refreshGroups();
          }}
        />
      )}

      {showUserProfileModal && !isGroupChat && user2?._id && (
        <UserProfileModal
          userId={user2._id}
          onClose={() => setShowUserProfileModal(false)}
        />
      )}

      {/* Delete for Everyone Confirmation Dialog */}
      {confirmDeleteTarget && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Delete message for everyone"
          onClick={() => {
            const targetId = confirmDeleteTarget?._id?.toString();
            if (!targetId || !deletingMessageIds[targetId]) {
              setConfirmDeleteTarget(null);
            }
          }}
          className="fixed inset-0 z-50 bg-[var(--bg-overlay)] flex-center p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="surface-panel rounded-2xl w-full max-w-md p-6 space-y-4 animate-fade-in-scale"
          >
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-xl bg-[var(--color-danger-soft)] text-[var(--color-danger)] flex-center shrink-0">
                <Ban className="w-5 h-5" strokeWidth={1.8} />
              </div>
              <div className="min-w-0 flex-1 space-y-1">
                <h3 className="text-base font-semibold text-[var(--text-primary)]">
                  Delete message for everyone?
                </h3>
                <p className="text-xs sm:text-sm text-[var(--text-secondary)] leading-relaxed">
                  This message will be permanently removed for all participants in this{" "}
                  {isGroupChat ? "group" : "conversation"} and replaced with{" "}
                  <span className="italic text-[var(--text-primary)]">&ldquo;This message was deleted&rdquo;</span>.
                </p>
              </div>
            </div>

            {confirmDeleteTarget?.message && (
              <div className="px-3.5 py-2.5 rounded-xl bg-[var(--bg-secondary)] border border-[var(--border-subtle)] text-xs text-[var(--text-secondary)] line-clamp-2">
                {confirmDeleteTarget.message}
              </div>
            )}

            {(() => {
              const targetId = confirmDeleteTarget?._id?.toString();
              const isBusy = Boolean(targetId && deletingMessageIds[targetId]);
              return (
                <div className="flex items-center justify-end gap-2.5 pt-1">
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => setConfirmDeleteTarget(null)}
                    className="px-4 py-2 rounded-xl btn-secondary text-xs sm:text-sm font-medium cursor-pointer disabled:opacity-50"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={confirmDeleteForEveryone}
                    className="px-4 py-2 rounded-xl bg-[var(--color-danger)] hover:opacity-95 text-[#FFFAF6] text-xs sm:text-sm font-medium inline-flex items-center gap-2 cursor-pointer disabled:opacity-60 transition-opacity"
                  >
                    {isBusy ? (
                      <>
                        <span className="w-3.5 h-3.5 rounded-full border-2 border-white/30 border-t-white animate-spin" />
                        <span>Deleting...</span>
                      </>
                    ) : (
                      <span>Delete for everyone</span>
                    )}
                  </button>
                </div>
              );
            })()}
          </div>
        </div>
      )}
    </div>
  );
};

export default ChatArea;
