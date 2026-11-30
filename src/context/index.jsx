import { useState, useEffect, useCallback, useRef } from 'react';
import { socket } from "../server";
import { AuthContext } from './AuthContext';
import Cookies from "js-cookie";
import { useNavigate } from 'react-router-dom';
import { apiClient } from '../utils/api';

const sortStoryBuckets = (buckets) =>
  [...buckets].sort((a, b) => {
    if (a.isOwn !== b.isOwn) return a.isOwn ? -1 : 1;
    if (a.hasUnviewed !== b.hasUnviewed) return a.hasUnviewed ? -1 : 1;
    return 0;
  });

export const AuthContextProvider = ({ children }) => {
  const [isConnected, setIsConnected] = useState(socket.connected);
  const [reconnectSeq, setReconnectSeq] = useState(0);
  const [user, setUser] = useState(null);
  const [isLoading, setIsLoading] = useState(false);
  const [user2, setUser2State] = useState(null);
  const [selectedGroup, setSelectedGroupState] = useState(null);
  const [onlineUsers, setOnlineUsers] = useState([]);
  const [connections, setConnections] = useState([]);
  const [incomingRequests, setIncomingRequests] = useState([]);
  const [outgoingRequests, setOutgoingRequests] = useState([]);
  const [allUsers, setAllUsers] = useState([]);
  const [groups, setGroups] = useState([]);
  const [storyGroups, setStoryGroups] = useState([]);
  const [storiesLoading, setStoriesLoading] = useState(false);
  const hasLoadedStoriesRef = useRef(false);
  const [messages, setMessages] = useState([]);
  const [typingMap, setTypingMap] = useState({});
  const [unreadCounts, setUnreadCounts] = useState({});
  const [notifications, setNotifications] = useState([]);
  const [toastNotice, setToastNotice] = useState(null);
  const [onCall, setOnCall] = useState(false);
  const [calling, setCalling] = useState(false);
  const [callingUser, setCallingUser] = useState(null);
  const [localStream, setLocalStream] = useState(null);
  const [peer, setPeer] = useState(null);
  const [participants, setParticipants] = useState(null);
  const [themePreference, setThemePreferenceState] = useState(() => {
    try {
      const saved = localStorage.getItem("vidchat-theme");
      if (saved === "light" || saved === "dark" || saved === "system") return saved;
      return "light";
    } catch {
      return "light";
    }
  });
  const [systemPrefersDark, setSystemPrefersDark] = useState(() => {
    try {
      return window.matchMedia?.("(prefers-color-scheme: dark)").matches || false;
    } catch {
      return false;
    }
  });
  const navigate = useNavigate();

  // Refs for socket listeners so listeners never tear down on transient UI state changes
  const userRef = useRef(user);
  const user2Ref = useRef(user2);
  const selectedGroupRef = useRef(selectedGroup);
  const connectedUserIdRef = useRef(null);

  useEffect(() => { userRef.current = user; }, [user]);
  useEffect(() => { user2Ref.current = user2; }, [user2]);
  useEffect(() => { selectedGroupRef.current = selectedGroup; }, [selectedGroup]);

  useEffect(() => {
    const mq = window.matchMedia?.("(prefers-color-scheme: dark)");
    if (!mq) return;
    const handler = (e) => setSystemPrefersDark(e.matches);
    mq.addEventListener?.("change", handler);
    return () => mq.removeEventListener?.("change", handler);
  }, []);

  const theme =
    themePreference === "system"
      ? systemPrefersDark
        ? "dark"
        : "light"
      : themePreference;

  useEffect(() => {
    const root = document.documentElement;
    if (theme === "dark") {
      root.classList.remove("light");
      root.classList.add("dark");
    } else {
      root.classList.remove("dark");
      root.classList.add("light");
    }
    const metaTheme = document.querySelector('meta[name="theme-color"]');
    if (metaTheme) {
      metaTheme.setAttribute("content", theme === "dark" ? "#211B19" : "#F7F0EB");
    }
    try {
      localStorage.setItem("vidchat-theme", themePreference);
    } catch {
      // ignore storage errors
    }
  }, [theme, themePreference]);

  const setThemePreference = useCallback((nextPref) => {
    if (nextPref === "light" || nextPref === "dark" || nextPref === "system") {
      setThemePreferenceState(nextPref);
    }
  }, []);

  const toggleTheme = useCallback(() => {
    setThemePreferenceState((prev) => {
      const effective = prev === "system" ? (systemPrefersDark ? "dark" : "light") : prev;
      return effective === "dark" ? "light" : "dark";
    });
  }, [systemPrefersDark]);

  const showToast = useCallback((text, tone = "info") => {
    if (!text) return;
    setToastNotice({ id: Date.now() + Math.random(), text, tone });
  }, []);

  useEffect(() => {
    if (!toastNotice) return;
    const t = setTimeout(() => setToastNotice(null), 4500);
    return () => clearTimeout(t);
  }, [toastNotice]);

  const pushNotification = useCallback((item) => {
    setNotifications((prev) => [
      {
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
        createdAt: new Date().toISOString(),
        read: false,
        ...item,
      },
      ...prev.slice(0, 29),
    ]);
  }, []);

  const markAllNotificationsRead = useCallback(() => {
    setNotifications((prev) => prev.map((n) => (n.read ? n : { ...n, read: true })));
  }, []);

  const clearNotifications = useCallback(() => {
    setNotifications([]);
  }, []);

  const setUser2 = useCallback((nextUser) => {
    setUser2State(nextUser);
    if (nextUser?._id) {
      setSelectedGroupState(null);
      const pid = nextUser._id.toString();
      setUnreadCounts((prev) => {
        if (!prev[pid]) return prev;
        const copy = { ...prev };
        delete copy[pid];
        return copy;
      });
      setOnlineUsers((prev) =>
        (prev || []).map((u) =>
          u?.mongodbId?.toString() === pid ? { ...u, unreadMessages: 0 } : u
        )
      );
    }
  }, []);

  const setSelectedGroup = useCallback((nextGroup) => {
    setSelectedGroupState(nextGroup);
    if (nextGroup?._id) {
      setUser2State(null);
    }
  }, []);

  const refreshConnections = useCallback(async () => {
    try {
      const res = await apiClient.get("/api/v1/connections");
      const data = res?.data?.data || {};
      const nextConnections = data.connections || [];
      setConnections(nextConnections);
      setIncomingRequests(data.incomingRequests || []);
      setOutgoingRequests(data.outgoingRequests || []);
      setAllUsers(nextConnections.map((c) => c.user).filter(Boolean));

      const nextUnread = {};
      nextConnections.forEach((c) => {
        const uid = c?.user?._id?.toString();
        if (uid && (c.user.unreadCount || 0) > 0) {
          if (user2Ref.current?._id?.toString() !== uid) {
            nextUnread[uid] = c.user.unreadCount;
          }
        }
      });
      setUnreadCounts(nextUnread);
    } catch (err) {
      console.log("Failed to fetch connections:", err?.message);
    }
  }, []);

  const refreshGroups = useCallback(async () => {
    try {
      const res = await apiClient.get("/api/v1/groups/my-groups");
      setGroups(res?.data?.data?.groups || []);
    } catch (err) {
      console.log("Failed to fetch groups:", err?.message);
    }
  }, []);

  const refreshAllUsers = useCallback(async () => {
    await refreshConnections();
  }, [refreshConnections]);

  const refreshStories = useCallback(async () => {
    if (!hasLoadedStoriesRef.current) {
      setStoriesLoading(true);
    }
    try {
      const res = await apiClient.get("/api/v1/stories");
      setStoryGroups(res?.data?.data?.storyGroups || []);
      hasLoadedStoriesRef.current = true;
    } catch (err) {
      console.log("Failed to fetch stories:", err?.message);
    } finally {
      setStoriesLoading(false);
    }
  }, []);

  const logout = useCallback(() => {
    Cookies.remove("chat-app-token");
    connectedUserIdRef.current = null;
    setUser(null);
    setUser2State(null);
    setSelectedGroupState(null);
    setMessages([]);
    setGroups([]);
    setStoryGroups([]);
    setConnections([]);
    setIncomingRequests([]);
    setOutgoingRequests([]);
    setOnlineUsers([]);
    setAllUsers([]);
    setTypingMap({});
    setUnreadCounts({});
    setNotifications([]);
    socket.disconnect();
    navigate("/login");
  }, [navigate]);

  // Check if user is already logged in (through js cookies)
  useEffect(() => {
    const token = Cookies.get("chat-app-token");
    if (token) {
      setIsLoading(true);
      apiClient
        .get("/api/v1/users/user/info")
        .then((res) => {
          setUser(res.data?.data.user);
          setIsLoading(false);
          navigate("/");
        })
        .catch((err) => {
          console.log(err);
          setIsLoading(false);
          navigate("/login");
        });
    } else {
      navigate("/login");
    }
  }, []);

  // Handle expired/invalid sessions cleanly
  useEffect(() => {
    const onUnauthorized = () => {
      if (userRef.current) {
        showToast("Your session expired. Please sign in again.", "error");
        logout();
      }
    };
    window.addEventListener("vidchat:unauthorized", onUnauthorized);
    return () => window.removeEventListener("vidchat:unauthorized", onUnauthorized);
  }, [logout, showToast]);

  // Connect authenticated socket and sync initial state on login / user switch
  useEffect(() => {
    const uid = user?._id?.toString() || null;
    if (uid) {
      if (connectedUserIdRef.current && connectedUserIdRef.current !== uid && socket.connected) {
        socket.disconnect();
      }
      connectedUserIdRef.current = uid;
      if (!socket.connected) {
        socket.connect();
      }
      refreshConnections();
      refreshGroups();
      refreshStories();
    } else {
      connectedUserIdRef.current = null;
      if (socket.connected) {
        socket.disconnect();
      }
    }
  }, [user?._id, refreshConnections, refreshGroups, refreshStories]);

  // Register global real-time Socket.IO listeners ONCE per authenticated user
  useEffect(() => {
    const currentUid = user?._id?.toString();
    if (!currentUid) return;

    function onConnect() {
      setIsConnected(true);
      setReconnectSeq((s) => s + 1);
      socket.emit("user-joined");
      refreshConnections();
      refreshGroups();
      refreshStories();
    }

    function onDisconnect() {
      setIsConnected(false);
    }

    function onConnectError(err) {
      setIsConnected(false);
      console.log("Socket auth/connect warning:", err?.message);
    }

    const handleOnlineUsers = ({ users, disconnectedUser, newUser }) => {
      if (!disconnectedUser && !newUser) {
        const nextList = users || [];
        setOnlineUsers(nextList);
        const onlineSet = new Set(nextList.map((u) => u?.mongodbId?.toString()).filter(Boolean));
        setConnections((prev) =>
          prev.map((c) => {
            const cid = c.user?._id?.toString();
            if (!cid) return c;
            const online = onlineSet.has(cid);
            return c.user.isOnline === online ? c : { ...c, user: { ...c.user, isOnline: online } };
          })
        );
        return;
      }
      if (newUser) {
        const nid = newUser.mongodbId?.toString();
        setOnlineUsers((prev) => {
          const filtered = (prev || []).filter((u) => u && u.mongodbId?.toString() !== nid);
          return [...filtered, newUser];
        });
      }
      if (disconnectedUser) {
        const did = disconnectedUser.mongodbId?.toString();
        setOnlineUsers((prev) =>
          (prev || []).filter((u) => u && u.mongodbId?.toString() !== did)
        );
      }
    };

    const handleConnectionOnline = ({ userId: onlineUid, userDetails }) => {
      if (!onlineUid) return;
      const oid = onlineUid.toString();
      setConnections((prev) =>
        prev.map((c) =>
          c.user?._id?.toString() === oid
            ? { ...c, user: { ...c.user, isOnline: true } }
            : c
        )
      );
      setOnlineUsers((prev) => {
        if ((prev || []).some((u) => u?.mongodbId?.toString() === oid)) return prev;
        return [
          ...(prev || []),
          {
            mongodbId: oid,
            unreadMessages: 0,
            userDetails: userDetails || {},
          },
        ];
      });
    };

    const handleConnectionOffline = ({ userId: offlineUid, lastSeen }) => {
      if (!offlineUid) return;
      const oid = offlineUid.toString();
      setConnections((prev) =>
        prev.map((c) =>
          c.user?._id?.toString() === oid
            ? { ...c, user: { ...c.user, isOnline: false, lastSeen: lastSeen ?? null } }
            : c
        )
      );
      setOnlineUsers((prev) =>
        (prev || []).filter((u) => u && u.mongodbId?.toString() !== oid)
      );
    };

    const handleGlobalMessageCreated = ({ message: incoming }) => {
      if (!incoming) return;
      const senderId = incoming.user?._id ? incoming.user._id.toString() : incoming.user?.toString();

      if (incoming.group) {
        const gId = incoming.group?._id ? incoming.group._id.toString() : incoming.group?.toString();
        // Refresh groups so sidebar lastMessage & unreadCount stay current across tabs
        refreshGroups();
        if (selectedGroupRef.current?._id?.toString() !== gId && senderId !== currentUid) {
          // unreadCount is returned accurately by refreshGroups
        }
        return;
      }

      if (senderId === currentUid) return;

      if (incoming.status === "sent") {
        socket.emit("message-delivered", { messageId: incoming._id });
      }

      if (user2Ref.current?._id?.toString() !== senderId) {
        setUnreadCounts((prev) => ({
          ...prev,
          [senderId]: (prev[senderId] || 0) + 1,
        }));
      }
    };

    const handleMessagesSeenSelf = ({ partnerId, groupId }) => {
      if (partnerId) {
        const pid = partnerId.toString();
        setUnreadCounts((prev) => {
          if (!prev[pid]) return prev;
          const copy = { ...prev };
          delete copy[pid];
          return copy;
        });
      }
      if (groupId) {
        refreshGroups();
      }
    };

    const handleGlobalMessageDeleted = ({ message: deletedMsg }) => {
      if (!deletedMsg) return;
      if (deletedMsg.group) {
        refreshGroups();
        return;
      }
      const senderId = deletedMsg.user?._id
        ? deletedMsg.user._id.toString()
        : deletedMsg.user?.toString();
      if (senderId && senderId !== currentUid) {
        refreshConnections();
      }
    };

    const handleGlobalMessageDeletedForMe = ({ groupId, partnerId }) => {
      if (groupId) {
        refreshGroups();
      } else if (partnerId) {
        refreshConnections();
      }
    };

    const handleUserTyping = ({ sender, user2Id, groupId, isTyping }) => {
      if (!sender?._id || sender._id.toString() === currentUid) return;
      const key = groupId ? `group:${groupId}` : `user:${user2Id || sender._id}`;
      setTypingMap((prev) => {
        const current = prev[key] || [];
        if (isTyping) {
          if (current.some((t) => t._id === sender._id)) return prev;
          return { ...prev, [key]: [...current, sender] };
        }
        return { ...prev, [key]: current.filter((t) => t._id !== sender._id) };
      });
    };

    // Real-time Stories synchronization (create, update, reorder, delete, delete-all, expire, view, feed refresh)
    const sortBucketStories = (list) =>
      [...list].sort((a, b) => {
        const posDiff = (a.position ?? 0) - (b.position ?? 0);
        if (posDiff !== 0) return posDiff;
        return new Date(a.createdAt || 0).getTime() - new Date(b.createdAt || 0).getTime();
      });

    const handleStoryCreated = ({ story }) => {
      if (!story?._id || !story?.user?._id) return;
      if (story.expiresAt && new Date(story.expiresAt).getTime() <= Date.now()) return;

      const authorId = story.user._id.toString();
      const isOwnStory = authorId === currentUid;

      setStoryGroups((prev) => {
        const next = [...prev];
        const idx = next.findIndex((b) => b.user?._id?.toString() === authorId);
        const enrichedStory = { ...story, isViewedByMe: isOwnStory };

        if (idx >= 0) {
          const existingBucket = next[idx];
          if (existingBucket.stories.some((s) => s._id === story._id)) return prev;
          const updatedStories = sortBucketStories([...existingBucket.stories, enrichedStory]);
          next[idx] = {
            ...existingBucket,
            user: story.user,
            stories: updatedStories,
            hasUnviewed: isOwnStory ? false : updatedStories.some((s) => !s.isViewedByMe),
          };
        } else {
          next.push({
            user: story.user,
            isOwn: isOwnStory,
            hasUnviewed: isOwnStory ? false : true,
            stories: [enrichedStory],
          });
        }

        return sortStoryBuckets(next);
      });
    };

    const handleStoryUpdated = ({ story }) => {
      if (!story?._id) return;
      const targetId = story._id.toString();
      setStoryGroups((prev) =>
        prev.map((bucket) => ({
          ...bucket,
          stories: (bucket.stories || []).map((s) =>
            s._id?.toString() === targetId ? { ...s, ...story, isViewedByMe: s.isViewedByMe } : s
          ),
        }))
      );
    };

    const handleStoryDeleted = ({ storyId }) => {
      if (!storyId) return;
      const targetId = storyId.toString();
      setStoryGroups((prev) =>
        sortStoryBuckets(
          prev
            .map((bucket) => {
              const remaining = (bucket.stories || []).filter(
                (s) => s._id?.toString() !== targetId
              );
              if (remaining.length === 0) return null;
              return {
                ...bucket,
                stories: remaining,
                hasUnviewed: bucket.isOwn ? false : remaining.some((s) => !s.isViewedByMe),
              };
            })
            .filter(Boolean)
        )
      );
    };

    const handleStoryDeletedAll = ({ userId: targetUid, storyIds }) => {
      const idSet = Array.isArray(storyIds) ? new Set(storyIds.map(String)) : null;
      setStoryGroups((prev) =>
        sortStoryBuckets(
          prev
            .map((bucket) => {
              if (targetUid && bucket.user?._id?.toString() === targetUid.toString()) {
                return null;
              }
              if (idSet) {
                const remaining = (bucket.stories || []).filter((s) => !idSet.has(s._id?.toString()));
                if (remaining.length === 0) return null;
                return { ...bucket, stories: remaining };
              }
              return bucket;
            })
            .filter(Boolean)
        )
      );
    };

    const handleStoryReordered = ({ userId: ownerUid, orderedIds }) => {
      if (!ownerUid || !Array.isArray(orderedIds)) return;
      const orderIndex = new Map(orderedIds.map((id, idx) => [id.toString(), idx]));
      setStoryGroups((prev) =>
        prev.map((bucket) => {
          if (bucket.user?._id?.toString() !== ownerUid.toString()) return bucket;
          const reordered = [...(bucket.stories || [])].sort((a, b) => {
            const idxA = orderIndex.has(a._id?.toString()) ? orderIndex.get(a._id.toString()) : 9999;
            const idxB = orderIndex.has(b._id?.toString()) ? orderIndex.get(b._id.toString()) : 9999;
            return idxA - idxB;
          });
          return { ...bucket, stories: reordered };
        })
      );
    };

    const handleStoryViewed = ({ storyId, viewer, viewedAt, viewsCount }) => {
      if (!storyId || !viewer?._id) return;
      const targetStoryId = storyId.toString();
      setStoryGroups((prev) =>
        prev.map((bucket) => {
          if (!bucket.isOwn) return bucket;
          return {
            ...bucket,
            stories: bucket.stories.map((s) => {
              if (s._id?.toString() !== targetStoryId) return s;
              const existing = s.viewers || [];
              const alreadyInList = existing.some(
                (v) => (v.user?._id || v.user)?.toString() === viewer._id.toString()
              );
              const nextViewers = alreadyInList
                ? existing
                : [{ user: viewer, viewedAt }, ...existing];
              return {
                ...s,
                viewers: nextViewers,
                viewsCount:
                  typeof viewsCount === "number"
                    ? viewsCount
                    : Math.max((s.viewsCount || 0) + (alreadyInList ? 0 : 1), nextViewers.length),
              };
            }),
          };
        })
      );
    };

    const handleStoryViewedSelf = ({ storyId, authorId }) => {
      if (!storyId) return;
      const targetStoryId = storyId.toString();
      setStoryGroups((prev) =>
        sortStoryBuckets(
          prev.map((bucket) => {
            if (authorId && bucket.user?._id?.toString() !== authorId.toString()) {
              return bucket;
            }
            const updatedStories = (bucket.stories || []).map((s) =>
              s._id?.toString() === targetStoryId ? { ...s, isViewedByMe: true } : s
            );
            return {
              ...bucket,
              stories: updatedStories,
              hasUnviewed: bucket.isOwn ? false : updatedStories.some((s) => !s.isViewedByMe),
            };
          })
        )
      );
    };

    const handleStoryFeedRefresh = () => {
      refreshStories();
    };

    // Real-time Connection Events
    const handleConnectionRequestSent = ({ connectionId, createdAt, user: target }) => {
      if (!connectionId || !target?._id) return;
      setOutgoingRequests((prev) => {
        if (prev.some((r) => r.connectionId === connectionId)) return prev;
        return [{ connectionId, createdAt, user: target }, ...prev];
      });
    };

    const handleConnectionRequestReceived = ({ connectionId, createdAt, user: sender }) => {
      if (!connectionId || !sender?._id) return;
      setIncomingRequests((prev) => {
        if (prev.some((r) => r.connectionId === connectionId)) return prev;
        return [{ connectionId, createdAt, user: sender }, ...prev];
      });
      const text = `${sender.username} sent you a connection request`;
      pushNotification({ type: "connection_request", text, user: sender, connectionId });
      showToast(text);
    };

    const handleConnectionAccepted = ({ connectionId, user: partner }) => {
      if (!partner?._id) return;
      const partnerId = partner._id.toString();

      setIncomingRequests((prev) =>
        prev.filter((r) => r.connectionId !== connectionId && r.user?._id !== partnerId)
      );
      setOutgoingRequests((prev) =>
        prev.filter((r) => r.connectionId !== connectionId && r.user?._id !== partnerId)
      );
      setConnections((prev) => {
        if (prev.some((c) => c.user?._id?.toString() === partnerId)) return prev;
        return [{ connectionId, connectedAt: new Date().toISOString(), user: partner }, ...prev];
      });
      setAllUsers((prev) => {
        if (prev.some((u) => u._id?.toString() === partnerId)) return prev;
        return [...prev, partner];
      });

      if (partner.isOnline) {
        setOnlineUsers((prev) => {
          if ((prev || []).some((u) => u?.mongodbId?.toString() === partnerId)) return prev;
          return [
            ...(prev || []),
            {
              mongodbId: partnerId,
              unreadMessages: 0,
              userDetails: {
                username: partner.username,
                name: partner.name || "",
                email: partner.email,
                image: partner.pic || "",
              },
            },
          ];
        });
      }

      refreshStories();
      const text = `You are now connected with ${partner.username}`;
      pushNotification({ type: "connection_accepted", text, user: partner, connectionId });
      showToast(text);
    };

    const handleConnectionRejected = ({ connectionId }) => {
      setIncomingRequests((prev) => prev.filter((r) => r.connectionId !== connectionId));
      setOutgoingRequests((prev) => prev.filter((r) => r.connectionId !== connectionId));
    };

    const handleConnectionCancelled = ({ connectionId }) => {
      setIncomingRequests((prev) => prev.filter((r) => r.connectionId !== connectionId));
      setOutgoingRequests((prev) => prev.filter((r) => r.connectionId !== connectionId));
    };

    const handleConnectionRemoved = ({ connectionId, otherUserId }) => {
      const targetId = otherUserId?.toString();
      setConnections((prev) =>
        prev.filter(
          (c) => c.connectionId !== connectionId && c.user?._id?.toString() !== targetId
        )
      );
      setAllUsers((prev) => prev.filter((u) => u._id?.toString() !== targetId));
      setOnlineUsers((prev) =>
        (prev || []).filter((u) => u && u.mongodbId?.toString() !== targetId)
      );
      setStoryGroups((prev) =>
        prev.filter((b) => b.user?._id?.toString() !== targetId)
      );
      if (targetId) {
        setUnreadCounts((prev) => {
          if (!prev[targetId]) return prev;
          const copy = { ...prev };
          delete copy[targetId];
          return copy;
        });
      }

      if (user2Ref.current?._id?.toString() === targetId) {
        setUser2State(null);
        showToast("Connection was removed. Messaging is now restricted.", "warn");
      }
    };

    const handleUserProfileUpdated = ({ user: updated }) => {
      if (!updated?._id) return;
      const uid = updated._id.toString();
      if (uid === currentUid) {
        setUser((prev) => (prev ? { ...prev, ...updated } : prev));
      }
      setConnections((prev) =>
        prev.map((c) =>
          c.user?._id?.toString() === uid ? { ...c, user: { ...c.user, ...updated } } : c
        )
      );
      setAllUsers((prev) =>
        prev.map((u) => (u._id?.toString() === uid ? { ...u, ...updated } : u))
      );
      if (user2Ref.current?._id?.toString() === uid) {
        setUser2State((prev) =>
          prev ? { ...prev, ...updated, image: updated.pic || prev.image } : prev
        );
      }
      setStoryGroups((prev) =>
        prev.map((b) =>
          b.user?._id?.toString() === uid
            ? { ...b, user: { ...b.user, username: updated.username, name: updated.name, pic: updated.pic } }
            : b
        )
      );
    };

    const handleGroupUpdated = ({ group }) => {
      refreshGroups();
      if (group?._id && selectedGroupRef.current?._id === group._id) {
        setSelectedGroupState(group);
      }
    };

    const handleGroupRemoved = ({ groupId }) => {
      refreshGroups();
      if (selectedGroupRef.current?._id === groupId) {
        setSelectedGroupState(null);
      }
    };

    socket.on("connect", onConnect);
    socket.on("disconnect", onDisconnect);
    socket.on("connect_error", onConnectError);
    socket.on("get-online-users", handleOnlineUsers);
    socket.on("connection:online", handleConnectionOnline);
    socket.on("connection:offline", handleConnectionOffline);
    socket.on("message-created", handleGlobalMessageCreated);
    socket.on("message-deleted", handleGlobalMessageDeleted);
    socket.on("message:deleted:for-me", handleGlobalMessageDeletedForMe);
    socket.on("messages:seen:self", handleMessagesSeenSelf);
    socket.on("user-typing", handleUserTyping);
    socket.on("story:created", handleStoryCreated);
    socket.on("story:updated", handleStoryUpdated);
    socket.on("story:deleted", handleStoryDeleted);
    socket.on("story:deleted:all", handleStoryDeletedAll);
    socket.on("story:reordered", handleStoryReordered);
    socket.on("story:expired", handleStoryDeleted);
    socket.on("story:viewed", handleStoryViewed);
    socket.on("story:viewed:self", handleStoryViewedSelf);
    socket.on("story:feed:refresh", handleStoryFeedRefresh);
    socket.on("connection:request", handleConnectionRequestSent);
    socket.on("connection:request:received", handleConnectionRequestReceived);
    socket.on("connection:request:accepted", handleConnectionAccepted);
    socket.on("connection:request:rejected", handleConnectionRejected);
    socket.on("connection:request:cancelled", handleConnectionCancelled);
    socket.on("connection:removed", handleConnectionRemoved);
    socket.on("user:profile:updated", handleUserProfileUpdated);
    socket.on("group-created", handleGroupUpdated);
    socket.on("group-updated", handleGroupUpdated);
    socket.on("group-removed", handleGroupRemoved);

    return () => {
      socket.off("connect", onConnect);
      socket.off("disconnect", onDisconnect);
      socket.off("connect_error", onConnectError);
      socket.off("get-online-users", handleOnlineUsers);
      socket.off("connection:online", handleConnectionOnline);
      socket.off("connection:offline", handleConnectionOffline);
      socket.off("message-created", handleGlobalMessageCreated);
      socket.off("message-deleted", handleGlobalMessageDeleted);
      socket.off("message:deleted:for-me", handleGlobalMessageDeletedForMe);
      socket.off("messages:seen:self", handleMessagesSeenSelf);
      socket.off("user-typing", handleUserTyping);
      socket.off("story:created", handleStoryCreated);
      socket.off("story:updated", handleStoryUpdated);
      socket.off("story:deleted", handleStoryDeleted);
      socket.off("story:deleted:all", handleStoryDeletedAll);
      socket.off("story:reordered", handleStoryReordered);
      socket.off("story:expired", handleStoryDeleted);
      socket.off("story:viewed", handleStoryViewed);
      socket.off("story:viewed:self", handleStoryViewedSelf);
      socket.off("story:feed:refresh", handleStoryFeedRefresh);
      socket.off("connection:request", handleConnectionRequestSent);
      socket.off("connection:request:received", handleConnectionRequestReceived);
      socket.off("connection:request:accepted", handleConnectionAccepted);
      socket.off("connection:request:rejected", handleConnectionRejected);
      socket.off("connection:request:cancelled", handleConnectionCancelled);
      socket.off("connection:removed", handleConnectionRemoved);
      socket.off("user:profile:updated", handleUserProfileUpdated);
      socket.off("group-created", handleGroupUpdated);
      socket.off("group-updated", handleGroupUpdated);
      socket.off("group-removed", handleGroupRemoved);
    };
  }, [
    user?._id,
    pushNotification,
    refreshConnections,
    refreshGroups,
    refreshStories,
    showToast,
  ]);

  return (
    <AuthContext.Provider
      value={{
        isConnected,
        reconnectSeq,
        setUser,
        user,
        isLoading,
        onlineUsers,
        connections,
        setConnections,
        incomingRequests,
        setIncomingRequests,
        outgoingRequests,
        setOutgoingRequests,
        refreshConnections,
        allUsers,
        setAllUsers,
        refreshAllUsers,
        groups,
        setGroups,
        refreshGroups,
        selectedGroup,
        setSelectedGroup,
        storyGroups,
        setStoryGroups,
        storiesLoading,
        refreshStories,
        typingMap,
        setTypingMap,
        unreadCounts,
        setUnreadCounts,
        notifications,
        pushNotification,
        markAllNotificationsRead,
        clearNotifications,
        toastNotice,
        setToastNotice,
        showToast,
        theme,
        themePreference,
        setThemePreference,
        toggleTheme,
        logout,
        user2,
        onCall,
        setCalling,
        setOnCall,
        calling,
        setUser2,
        setOnlineUsers,
        messages,
        setMessages,
        callingUser,
        setCallingUser,
        localStream,
        setLocalStream,
        peer,
        setPeer,
        participants,
        setParticipants,
      }}
    >
      {isLoading ? (
        <div className="min-h-dvh w-full bg-[var(--bg-app)] flex-center flex-col gap-4 px-4">
          <div className="w-12 h-12 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] flex-center shadow-sm">
            <div className="w-5 h-5 rounded-full border-2 border-[var(--border-strong)] border-t-[var(--color-primary)] animate-spin" />
          </div>
          <div className="text-center space-y-1">
            <p className="font-semibold text-base tracking-tight text-[var(--text-primary)]">
              VidChat
            </p>
            <p className="text-xs sm:text-sm text-[var(--text-secondary)]">
              Connecting your workspace...
            </p>
          </div>
        </div>
      ) : (
        children
      )}
    </AuthContext.Provider>
  );
};
