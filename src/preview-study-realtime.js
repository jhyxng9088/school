    state = {
    topic,
    listeners: new Set(),
    socket: null,
    joinRef: 0,
    heartbeatTimer: 0,
    reconnectTimer: 0,
    reconnectAttempt: 0,
    stopped: false,
    }