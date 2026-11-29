import axios from "axios";
import Cookies from "js-cookie";
import { config } from "../config";

const rawServerUrl =
  config.serverUrl && config.serverUrl !== "undefined" ? config.serverUrl.trim() : "";

export const API_BASE_URL = rawServerUrl || "https://chat-app-server-se59.onrender.com";

export const apiClient = axios.create({
  baseURL: API_BASE_URL,
  withCredentials: true,
});

apiClient.interceptors.request.use((reqConfig) => {
  const token = Cookies.get("chat-app-token");
  if (token) {
    reqConfig.headers.token = token;
  }
  return reqConfig;
});

apiClient.interceptors.response.use(
  (response) => response,
  (error) => {
    const status = error?.response?.status;
    const reqUrl = error?.config?.url || "";
    const isAuthRoute = reqUrl.includes("/users/login") || reqUrl.includes("/users/create");
    if (status === 401 && !isAuthRoute && typeof window !== "undefined") {
      window.dispatchEvent(new CustomEvent("vidchat:unauthorized"));
    }
    return Promise.reject(error);
  }
);

export const formatFileSize = (bytes = 0) => {
  if (!bytes || bytes <= 0) return "0 B";
  const units = ["B", "KB", "MB", "GB"];
  const idx = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), units.length - 1);
  const val = bytes / Math.pow(1024, idx);
  return `${val >= 10 || idx === 0 ? Math.round(val) : val.toFixed(1)} ${units[idx]}`;
};

export const formatDuration = (seconds = 0) => {
  const safe = Math.max(0, Math.floor(seconds || 0));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
};

export const formatTimeAgoOrClock = (dateStr) => {
  if (!dateStr) return "";
  const date = new Date(dateStr);
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
};
