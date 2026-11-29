import { io } from 'socket.io-client';
import Cookies from 'js-cookie';
import { config } from './config';

const rawUrl = config.serverUrl && config.serverUrl !== 'undefined' ? config.serverUrl.trim() : '';
const URL = rawUrl || 'https://chat-app-server-se59.onrender.com';

export const socket = io(URL, {
  withCredentials: true,
  autoConnect: false,
  auth: (cb) => {
    cb({ token: Cookies.get('chat-app-token') || '' });
  },
});
