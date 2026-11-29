import type { RemotePlaybackSnapshot } from '../../types/remote';

export type RoomNotice =
    | { type: 'remote:apps' }
    | { type: 'remote:state'; appId: string; playback: RemotePlaybackSnapshot }
    | { type: 'UPDATE'; hash: string };

type RoomSocketMessage = RoomNotice | { type: 'pong' };
type ConnectionStatus = 'WS_CONNECTING' | 'WS_ONLINE' | 'POLLING_IDLE' | 'OFFLINE';

interface RoomConnectionOptions {
    roomId: string;
    nickname: string;
    isActive: () => boolean;
    isWebSocketMode: () => boolean;
    onStatus: (status: ConnectionStatus) => void;
    onSocketError: () => void;
    onPoll: () => void;
    onRecovery: () => void;
    onNotice: (notice: RoomNotice) => void;
}

const WS_PING_INTERVAL = 20000;
const WS_PONG_TIMEOUT = 10000;

export function useRoomConnection({
    roomId, nickname, isActive, isWebSocketMode, onStatus, onSocketError, onPoll, onRecovery, onNotice,
}: RoomConnectionOptions) {
    const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const wsUrl = `${protocol}//${window.location.host}/api/ws?roomId=${roomId}&nickname=${encodeURIComponent(nickname || '')}`;

    let socket: WebSocket | null = null;
    let pollingTimer: ReturnType<typeof setInterval> | undefined;
    let reconnectTimer: ReturnType<typeof setTimeout> | undefined;
    let pingTimer: ReturnType<typeof setInterval> | undefined;
    let pongTimer: ReturnType<typeof setTimeout> | undefined;
    let recoverySyncTimer: ReturnType<typeof setTimeout> | undefined;

    const clearHeartbeat = () => {
        clearInterval(pingTimer);
        clearTimeout(pongTimer);
        pingTimer = undefined;
        pongTimer = undefined;
    };

    const closeSocket = () => {
        clearHeartbeat();
        if (!socket) return;
        const ws = socket;
        socket = null;
        ws.onopen = ws.onmessage = ws.onclose = ws.onerror = null;
        ws.close();
    };

    // 合并 pageshow、visibilitychange、online 和连接成功的相邻通知。
    const requestRecoverySync = () => {
        if (!isActive() || recoverySyncTimer !== undefined) return;
        recoverySyncTimer = setTimeout(() => {
            recoverySyncTimer = undefined;
            if (!isActive()) return;
            onRecovery();
        }, 100);
    };

    const onVisibilityChange = () => {
        if (document.visibilityState === 'visible') requestRecoverySync();
    };

    const stop = () => {
        clearTimeout(recoverySyncTimer);
        recoverySyncTimer = undefined;
        clearTimeout(reconnectTimer);
        reconnectTimer = undefined;
        closeSocket();
        if (pollingTimer) {
            clearInterval(pollingTimer);
            pollingTimer = undefined;
            console.log("Interval HTTP disabled")
        }
    };

    const initWebSocket = () => {
        clearTimeout(reconnectTimer);
        reconnectTimer = undefined;
        if (!isActive() || !isWebSocketMode()) return;
        closeSocket();
        const ws = new WebSocket(wsUrl);
        socket = ws;
        const isCurrent = () => socket === ws && isActive() && isWebSocketMode();
        const reconnect = () => {
            if (!isCurrent()) return;
            closeSocket();
            onStatus('OFFLINE');
            // 不等待失效连接的 close 事件，避免关闭握手阻塞重连。
            clearTimeout(reconnectTimer);
            reconnectTimer = setTimeout(initWebSocket, 3000);
        };
        onStatus('WS_CONNECTING');
        console.log("WebSocket connecting...");

        ws.onopen = () => {
            if (!isCurrent()) return;
            onStatus('WS_ONLINE');
            requestRecoverySync();
            console.log("WebSocket connected");
            pingTimer = setInterval(() => {
                if (!isCurrent() || pongTimer !== undefined) return;
                if (ws.readyState !== WebSocket.OPEN) return reconnect();
                pongTimer = setTimeout(() => {
                    if (!isCurrent()) return;
                    console.warn('WS pong 超时，3秒后尝试重连...');
                    reconnect();
                }, WS_PONG_TIMEOUT);
                try {
                    ws.send(JSON.stringify({ type: 'ping' }));
                } catch (err) {
                    console.error('WS 心跳发送失败:', err);
                    reconnect();
                }
            }, WS_PING_INTERVAL);
        };

        ws.onmessage = async (event) => {
            if (!isCurrent()) return;
            try {
                const data: RoomSocketMessage = JSON.parse(event.data);
                if (data.type === 'pong') {
                    clearTimeout(pongTimer);
                    pongTimer = undefined;
                    return;
                }
                onNotice(data);
            } catch (e) {
                console.error("WS Message Error:", e);
            }
        };

        ws.onclose = () => {
            if (!isCurrent()) return;
            console.warn('WS 连接已断开，3秒后尝试重连...');
            reconnect();
        };

        ws.onerror = (err) => {
            if (!isCurrent()) return;
            onSocketError();
            console.error('WS 发生错误:', err);
            reconnect();
        };
    };

    // HTTP轮询
    const initPolling = () => {
        if (pollingTimer) return;
        onStatus('POLLING_IDLE');
        pollingTimer = setInterval(onPoll, 5000);
        console.log("Interval HTTP enabled")
    };

    const start = () => {
        if (isWebSocketMode()) {
            initWebSocket();
        } else {
            initPolling();
        }
    };

    const listenForRecovery = () => {
        document.addEventListener('visibilitychange', onVisibilityChange);
        window.addEventListener('pageshow', requestRecoverySync);
        window.addEventListener('online', requestRecoverySync);
    };

    const stopListeningForRecovery = () => {
        document.removeEventListener('visibilitychange', onVisibilityChange);
        window.removeEventListener('pageshow', requestRecoverySync);
        window.removeEventListener('online', requestRecoverySync);
    };

    const isSocketOpen = () => socket !== null && socket.readyState === WebSocket.OPEN;

    const send = (message: object) => {
        if (!socket || socket.readyState !== WebSocket.OPEN) return false;
        socket.send(JSON.stringify(message));
        return true;
    };

    return { start, stop, listenForRecovery, stopListeningForRecovery, isSocketOpen, send };
}
