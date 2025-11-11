"use strict";

import * as ocpp from './ocpp_constants.js';

// Utility Functions
function formatDate(date) {
    return date.toISOString();
}

function generateId() {
    return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, function(c) {
        const r = Math.random() * 16 | 0;
        const v = c === 'x' ? r : (r & 0x3 | 0x8);
        return v.toString(16);
    });
}

function setSessionKey(key, value) {
    sessionStorage.setItem(key, value);
}

function getSessionKey(key, defaultValue = "") {
    return sessionStorage.getItem(key) || defaultValue;
}

function setLocalKey(key, value) {
    localStorage.setItem(key, value);
}

function getLocalKey(key, defaultValue = "") {
    return localStorage.getItem(key) || defaultValue;
}

// OCPP 2.0.1 ChargePoint Class
export default class ChargePoint {
    constructor() {
        this._websocket = null;
        this._heartbeatInterval = null;
        this._statusChangeCb = null;
        this._loggingCb = null;
        this._transactionUpdateCb = null;
        this._statusNotificationCb = null;

        this.activeTransactions = {};
        this.meterIntervals = {};
        this.evseStates = {};
        this.chargingStationId = '';
        this.isConnected = false;
        
        this.config = {
            heartbeatInterval: ocpp.DEFAULT_HEARTBEAT_INTERVAL,
            meterValueInterval: ocpp.DEFAULT_METER_VALUE_INTERVAL,
            maxPower: ocpp.DEFAULT_MAX_POWER,
            voltage: ocpp.DEFAULT_VOLTAGE,
            reconnectAttempts: 0,
            maxReconnectAttempts: 5,
            reconnectDelay: 5000
        };
    }

    // Callbacks
    setLoggingCallback(cb) {
        this._loggingCb = cb;
    }

    setStatusChangeCallback(cb) {
        this._statusChangeCb = cb;
    }

    setTransactionUpdateCallback(cb) {
        this._transactionUpdateCb = cb;
    }
    setStatusNotificationCallback(cb) {
        this._statusNotificationCb = cb;
    }

    logMsg(msg) {
        if (this._loggingCb) {
            this._loggingCb("[OCPP 2.0.1] " + msg);
        }
        console.log("[OCPP 2.0.1]", msg);
    }

    setStatus(status, msg = "") {
        setSessionKey('cs_status', status);
        if (this._statusChangeCb) {
            this._statusChangeCb(status, msg);
        }
    }

     setStatusNotificationCallback(cb) {
        this._statusNotificationCb = cb;
    }

    setEvseCount(count) {
        this.evseCount = count;
        for (let i = 1; i <= count; i++) {
            if (!this.evseStates[i]) {
                this.evseStates[i] = ocpp.CONN_AVAILABLE;
            }
        }
    }
    
    // Updated WebSocket Connection - FIXED FOR BACKEND
    wsConnect(wsurl, csid) {
        if (this._websocket && this._websocket.readyState === WebSocket.OPEN) {
            this.logMsg("Already connected. Disconnect first.");
            return;
        }

        this.chargingStationId = csid;
        
        // IMPORTANT: Format the URL correctly for backend
        // Backend expects: ws://localhost:8081/ocpp/
        // Full connection: ws://localhost:8081/ocpp/CS001
        
        let fullUrl = wsurl;
        
        // Remove trailing slash and rebuild
        if (wsurl.endsWith('/')) {
            fullUrl = wsurl + csid;
        } else {
            fullUrl = wsurl + '/' + csid;
        }
        
        this.logMsg(`Attempting connection to: ${fullUrl}`);
        this.logMsg(`Charging Station ID: ${csid}`);
        
        this.setStatus(ocpp.CS_CONNECTING);

        try {
            // Connect to backend with OCPP 2.0.1 subprotocol
            this._websocket = new WebSocket(fullUrl, ['ocpp2.0.1']);
            const self = this;

            this._websocket.onopen = function(event) {
                self.logMsg(" WebSocket connection established with backend");
                self.isConnected = true;
                self.config.reconnectAttempts = 0; // Reset reconnect attempts
                
                // Send BootNotification immediately
                self.sendBootNotification();
            };

            this._websocket.onmessage = function(event) {
                self.logMsg(` RECV: ${event.data}`);
                try {
                    const message = JSON.parse(event.data);
                    self.handleMessage(message);
                } catch (error) {
                    self.logMsg(` JSON Parse Error: ${error.message}`);
                }
            };

            this._websocket.onerror = function(event) {
                self.logMsg(` WebSocket Error: Connection failed or protocol error`);
                self.logMsg(`Error details: ${JSON.stringify(event)}`);
                self.setStatus(ocpp.CS_ERROR, "WebSocket error - check backend URL");
            };

            this._websocket.onclose = function(event) {
                self.logMsg(`Connection closed - Code: ${event.code}, Reason: ${event.reason || 'No reason'}`);
                self.isConnected = false;
                self.setStatus(ocpp.CS_DISCONNECTED);
                self._websocket = null;
                
                // Clean up intervals
                if (self._heartbeatInterval) {
                    clearInterval(self._heartbeatInterval);
                    self._heartbeatInterval = null;
                }
                
                // Stop all meter intervals
                Object.keys(self.meterIntervals).forEach(evseId => {
                    self.stopMeterValues(parseInt(evseId));
                });
                
                // Attempt reconnection
                self.attemptReconnect();
            };

        } catch (error) {
            this.logMsg(` Connection Error: ${error.message}`);
            this.setStatus(ocpp.CS_ERROR, error.message);
        }
    }

    // Auto-reconnect logic
    attemptReconnect() {
        if (this.config.reconnectAttempts < this.config.maxReconnectAttempts) {
            this.config.reconnectAttempts++;
            const delay = this.config.reconnectDelay * this.config.reconnectAttempts;
            
            this.logMsg(`Reconnection attempt ${this.config.reconnectAttempts}/${this.config.maxReconnectAttempts} in ${delay/1000}s...`);
            
            setTimeout(() => {
                if (!this.isConnected) {
                    this.wsConnect(
                        getLocalKey(ocpp.KEY_WSURL, 'ws://localhost:8081/ocpp/'),
                        this.chargingStationId
                    );
                }
            }, delay);
        } else {
            this.logMsg(" Max reconnection attempts reached. Manual reconnect needed.");
        }
    }

    wsDisconnect() {
        if (this._websocket) {
            this._websocket.close(1000, 'User disconnected');
        }
        this.isConnected = false;
        this.setStatus(ocpp.CS_DISCONNECTED);
    }

    wsSend(message) {
        if (!this._websocket || this._websocket.readyState !== WebSocket.OPEN) {
            this.logMsg(" Cannot send: Not connected to backend");
            return false;
        }

        try {
            const msg = JSON.stringify(message);
            this._websocket.send(msg);
            this.logMsg(` SENT: ${msg}`);
            return true;
        } catch (error) {
            this.logMsg(` Send Error: ${error.message}`);
            return false;
        }
    }

    //  FIXED: Message Handling (OCPP 2.0.1 compliant)
handleMessage(message) {
    if (!Array.isArray(message) || message.length < 3) {
        this.logMsg(` Invalid message format received: ${JSON.stringify(message)}`);
        return;
    }

    const messageType = message[0];

    switch (messageType) {
        case ocpp.MESSAGE_CALL: { // [2, messageId, action, payload]
            const [ , messageId, action, payload ] = message;
            this.handleRequest(messageId, action, payload);
            break;
        }

        case ocpp.MESSAGE_CALL_RESULT: { // [3, messageId, payload]
            const [ , messageId, payload ] = message;
            this.handleResponse(messageId, payload);
            break;
        }

        case ocpp.MESSAGE_CALL_ERROR: { // [4, messageId, errorCode, errorDescription, errorDetails]
            const [ , messageId, errorCode, errorDescription, errorDetails ] = message;
            this.handleError(messageId, errorCode, errorDescription, errorDetails);
            break;
        }

        default:
            this.logMsg(` Unknown message type: ${messageType}`);
    }
}

//  FIXED: Response Handler
handleResponse(messageId, payload) {
    const lastAction = getSessionKey('last_action');

    if (!payload || typeof payload !== 'object') {
        this.logMsg(` Response received for messageId ${messageId}, but payload is empty or invalid`);
        return;
    }

    switch (lastAction) {
        case 'BootNotification':
            if (payload.status === 'Accepted') {
                this.logMsg(" BootNotification accepted by backend!");
                this.setStatus(ocpp.CS_CONNECTED);
                this.startHeartbeat(payload.interval || 60);

                // Send initial status notifications for all EVSEs
                Object.keys(this.evseStates).forEach(evseId => {
                    this.sendStatusNotification(parseInt(evseId), ocpp.CONN_AVAILABLE);
                });

            } else {
                this.logMsg(` BootNotification rejected with status: ${payload.status || 'unknown'}`);
                this.wsDisconnect();
            }
            break;

        case 'Authorize':
            const authStatus = payload?.idTokenInfo?.status;
            if (authStatus === 'Accepted') {
                this.logMsg(" Authorization accepted");
            } else {
                this.logMsg(` Authorization ${authStatus || 'invalid response'}`);
            }
            break;

        case 'TransactionEvent':
            this.logMsg(" TransactionEvent acknowledged by backend");
            break;

        case 'Heartbeat':
            if (payload.currentTime) {
                this.logMsg(` Heartbeat acknowledged at ${payload.currentTime}`);
            } else {
                this.logMsg(" Heartbeat acknowledged");
            }
            break;

        //  case 'StatusNotification':
        //     this.logMsg(" StatusNotification acknowledged by backend");
        //     break;

        case 'StatusNotification':
            const statusResp = payload?.status || "Acknowledged";
            const time = payload?.receivedAt ? ` at ${payload.receivedAt}` : "";
            this.logMsg(` StatusNotification ${statusResp} by backend${time}`);
            break;

        default:
            this.logMsg(` Unhandled response for last action: ${lastAction}`);
    }
}

  // REMOTE START/STOP REQUEST HANDLERS

   handleRequest(messageId, action, payload) {
        this.logMsg(` Received request: ${action}`);
        
        switch (action) {
            case 'RemoteStartTransaction':
                this.handleRequestStartTransaction(messageId, payload);
                break;
            case 'RemoteStopTransaction':
                this.handleRequestStopTransaction(messageId, payload);
                break;
            case 'Reset':
                this.handleReset(messageId, payload);
                break;
            case 'TriggerMessage':
                this.handleTriggerMessage(messageId, payload);
                break;
            case 'SetVariables':
                this.handleSetVariables(messageId, payload);
                break;
            default:
                this.sendCallError(messageId, 'NotImplemented', `Action ${action} not implemented`);
        }
    }


    handleError(messageId, errorCode, errorDescription) {
        this.logMsg(` Error ${errorCode}: ${errorDescription}`);
    }

    // Server Request Handlers
    handleRequestStartTransaction(messageId, payload) {
        const evseId = payload?.evseId || 1;
        const idToken = payload?.idToken?.idToken || 'REMOTE_START';
        this.logMsg(` Remote Start received for EVSE ${evseId} with token: ${idToken}`);
        
        this.sendCallResult(messageId, { status: 'Accepted' });
        setTimeout(() => this.startTransaction(idToken, evseId), 500);
    }

    handleRequestStopTransaction(messageId, payload) {
        const transactionId = payload?.transactionId;
        this.sendCallResult(messageId, { status: 'Accepted' });
        
        const evseId = this.findEvseByTransactionId(transactionId);
        if (evseId) {
            this.stopTransaction(evseId);
        }else{
             this.logMsg(` Transaction ${transactionId} not found`);
        this.sendCallResult(messageId, { status: 'Rejected' });
        }
    }

    handleReset(messageId, payload) {
        const resetType = payload?.type || 'Immediate';
        this.logMsg(` Reset requested: ${resetType}`);
        this.sendCallResult(messageId, { status: 'Accepted' });
        setTimeout(() => this.wsDisconnect(), 1000);
    }

    handleTriggerMessage(messageId, payload) {
        const requestedMessage = payload?.requestedMessage;
        this.sendCallResult(messageId, { status: 'Accepted' });
        
        if (requestedMessage === 'BootNotification') {
            this.sendBootNotification();
        } else if (requestedMessage === 'Heartbeat') {
            this.sendHeartbeat();
        } else if (requestedMessage === 'StatusNotification') {
            const evseId = payload?.evse?.id || 1;
            this.sendStatusNotification(evseId);
        }
    }

    handleSetVariables(messageId, payload) {
        const results = (payload?.setVariableData || []).map(variable => {
            if (variable?.component?.name === 'ClockCtrlr' && 
                variable?.variable?.name === 'HeartbeatInterval') {
                const newInterval = parseInt(variable?.attributeValue);
                if (!isNaN(newInterval) && newInterval > 0) {
                    this.config.heartbeatInterval = newInterval;
                    this.startHeartbeat(newInterval);
                    return { attributeStatus: 'Accepted' };
                }
            }
            return { attributeStatus: 'Rejected' };
        });
        
        this.sendCallResult(messageId, { setVariableResult: results });
    }

    sendCallResult(messageId, payload) {
        const message = [ocpp.MESSAGE_CALL_RESULT, messageId, payload];
        this.wsSend(message);
    }

    sendCallError(messageId, errorCode, errorDescription) {
        const message = [ocpp.MESSAGE_CALL_ERROR, messageId, errorCode, errorDescription, {}];
        this.wsSend(message);
    }

    // OCPP 2.0.1 Messages
    sendBootNotification() {
        setSessionKey('last_action', 'BootNotification');
        
        const message = [
            ocpp.MESSAGE_CALL,
            generateId(),
            'BootNotification',
            {
                reason: ocpp.BOOT_REASON_POWER_UP,
                chargingStation: {
                    model: 'Virtual-CP-2.0.1',
                    vendorName: 'OCPP Simulator',
                    serialNumber: generateId().substring(0, 12).toUpperCase(),
                    firmwareVersion: '2.0.1.0',
                    modem: { iccid: '', imsi: '' }
                }
            }
        ];
        
        this.wsSend(message);
    }

    sendHeartbeat() {
        setSessionKey('last_action', 'Heartbeat');
        const message = [ocpp.MESSAGE_CALL, generateId(), 'Heartbeat', {}];
        this.wsSend(message);
    }

    startHeartbeat(interval) {
        if (this._heartbeatInterval) {
            clearInterval(this._heartbeatInterval);
        }
        
        this._heartbeatInterval = setInterval(() => {
            if (this.isConnected) {
                this.sendHeartbeat();
            }
        }, interval * 1000);
        
        this.logMsg(` Heartbeat started (${interval}s interval)`);
    }

    authorize(idToken) {
        setSessionKey('last_action', 'Authorize');
        
        const message = [
            ocpp.MESSAGE_CALL,
            generateId(),
            'Authorize',
            {
                idToken: {
                    idToken: idToken,
                    type: ocpp.TOKEN_TYPE_ISO14443
                }
            }
        ];
        
        this.wsSend(message);
        this.logMsg(` Authorization requested: ${idToken}`);
    }

    startTransaction(idToken, evseId) {
        if (this.activeTransactions[evseId]) {
            this.logMsg(` Transaction already active on EVSE ${evseId}`);
            return;
        }

        const transactionId = generateId();
        const transaction = {
            transactionId,
            idToken,
            evseId,
            startTime: new Date(),
            energy: 0,
            seqNo: 0,
            lastMeterTime: new Date()
        };

        this.activeTransactions[evseId] = transaction;
        setSessionKey(`tx_${evseId}`, JSON.stringify(transaction));
        setSessionKey('last_action', 'TransactionEvent');

        const message = [
            ocpp.MESSAGE_CALL,
            generateId(),
            'TransactionEvent',
            {
                eventType: ocpp.EVENT_TYPE_STARTED,
                timestamp: formatDate(new Date()),
                triggerReason: ocpp.TRIGGER_AUTHORIZED,
                seqNo: 0,
                transactionInfo: { transactionId },
                idToken: {
                    idToken: idToken,
                    type: ocpp.TOKEN_TYPE_ISO14443
                },
                evse: { id: evseId, connectorId: 1 },
                meterValue: [{
                    timestamp: formatDate(new Date()),
                    sampledValue: [{
                        value: 0,
                        measurand: ocpp.MEASURAND_ENERGY,
                        unitOfMeasure: { unit: ocpp.UNIT_WH }
                    }]
                }]
            }
        ];

        this.wsSend(message);
        this.setStatus(ocpp.CS_IN_TRANSACTION);
        this.sendStatusNotification(evseId, ocpp.CONN_CHARGING);
        this.startMeterValues(evseId);
        this.logMsg(` Transaction started on EVSE ${evseId}`);

        if (this._transactionUpdateCb) {
            this._transactionUpdateCb(evseId, transaction);
        }
    }

    stopTransaction(evseId) {
        const transaction = this.activeTransactions[evseId];
        if (!transaction) {
            this.logMsg(` No active transaction on EVSE ${evseId}`);
            return;
        }

         // First update status to Finishing
        this.sendStatusNotification(evseId, ocpp.CONN_FINISHING);

        transaction.seqNo++;
        setSessionKey('last_action', 'TransactionEvent');

        const message = [
            ocpp.MESSAGE_CALL,
            generateId(),
            'TransactionEvent',
            {
                eventType: ocpp.EVENT_TYPE_ENDED,
                timestamp: formatDate(new Date()),
                triggerReason: ocpp.TRIGGER_STOP_AUTHORIZED,
                seqNo: transaction.seqNo,
                transactionInfo: {
                    transactionId: transaction.transactionId,
                    stoppedReason: 'Local'
                },
                idToken: {
                    idToken: transaction.idToken,
                    type: ocpp.TOKEN_TYPE_ISO14443
                },
                evse: { id: evseId, connectorId: 1 },
                meterValue: [{
                    timestamp: formatDate(new Date()),
                    sampledValue: [{
                        value: transaction.energy,
                        measurand: ocpp.MEASURAND_ENERGY,
                        unitOfMeasure: { unit: ocpp.UNIT_WH }
                    }]
                }]
            }
        ];

        this.wsSend(message);
        this.stopMeterValues(evseId);
        this.sendStatusNotification(evseId, ocpp.CONN_AVAILABLE);

        delete this.activeTransactions[evseId];

        if (Object.keys(this.activeTransactions).length === 0) {
            this.setStatus(ocpp.CS_CONNECTED);
        }

        this.logMsg(` Transaction stopped on EVSE ${evseId} (Energy: ${(transaction.energy / 1000).toFixed(2)} kWh)`);

        if (this._transactionUpdateCb) {
            this._transactionUpdateCb(evseId, null);
        }
    }


sendStatusNotification(evseId = 1, connectorStatus = ocpp.CONN_AVAILABLE, errorCode = "NoError") {
    setSessionKey('last_action', 'StatusNotification');

     // Auto-detect current status if not provided
    if (!connectorStatus) {
        connectorStatus = this.evseStates[evseId] || ocpp.CONN_AVAILABLE;
    }

    const message = [
        ocpp.MESSAGE_CALL,
        generateId(),
        'StatusNotification',
        {
            timestamp: new Date().toISOString(),
            evseId: evseId,
            connectorId: evseId,
            connectorStatus: connectorStatus,
            errorCode: errorCode
        }
    ];

    this.wsSend(message);
    this.logMsg(`StatusNotification sent → EVSE ${evseId}, Status: ${connectorStatus}`);
    
    // Save locally for UI state or later sync
    this.evseStates[evseId] = connectorStatus;
    setLocalKey(`evse_${evseId}_status`, connectorStatus);
}


    startMeterValues(evseId) {
        if (this.meterIntervals[evseId]) {
            return;
        }

        this.meterIntervals[evseId] = setInterval(() => {
            if (!this.isConnected) return;
            
            const transaction = this.activeTransactions[evseId];
            if (!transaction) {
                this.stopMeterValues(evseId);
                return;
            }

            const power = Math.floor(Math.random() * 3000) + 5000; // 5-8 kW
            const now = new Date();
            const timeDiff = (now - transaction.lastMeterTime) / 1000;
            const energy = Math.floor((power * timeDiff) / 3600);

            transaction.energy += energy;
            transaction.seqNo++;
            transaction.lastMeterTime = now;

            const voltage = this.config.voltage + (Math.random() * 10 - 5);
            const current = power / voltage;

            const message = [
                ocpp.MESSAGE_CALL,
                generateId(),
                'MeterValues',
                {
                    evseId: evseId,
                    meterValue: [{
                        timestamp: formatDate(now),
                        sampledValue: [
                            {
                                value: transaction.energy,
                                measurand: ocpp.MEASURAND_ENERGY,
                                unitOfMeasure: { unit: ocpp.UNIT_WH }
                            },
                            {
                                value: power,
                                measurand: ocpp.MEASURAND_POWER,
                                unitOfMeasure: { unit: ocpp.UNIT_W }
                            },
                            {
                                value: parseFloat(current.toFixed(2)),
                                measurand: ocpp.MEASURAND_CURRENT,
                                unitOfMeasure: { unit: ocpp.UNIT_A }
                            },
                            {
                                value: parseFloat(voltage.toFixed(1)),
                                measurand: ocpp.MEASURAND_VOLTAGE,
                                unitOfMeasure: { unit: ocpp.UNIT_V }
                            }
                        ]
                    }]
                }
            ];

            this.wsSend(message);

            if (this._transactionUpdateCb) {
                this._transactionUpdateCb(evseId, transaction);
            }
        }, this.config.meterValueInterval * 1000);
    }

    stopMeterValues(evseId) {
        if (this.meterIntervals[evseId]) {
            clearInterval(this.meterIntervals[evseId]);
            delete this.meterIntervals[evseId];
        }
    }

    findEvseByTransactionId(transactionId) {
        for (const [evseId, transaction] of Object.entries(this.activeTransactions)) {
            if (transaction.transactionId === transactionId) {
                return parseInt(evseId);
            }
        }
        return null;
    }

    getActiveTransactionCount() {
        return Object.keys(this.activeTransactions).length;
    }
}






// "use strict";

// import * as ocpp from './ocpp_constants.js';

// // Utility Functions
// function formatDate(date) {
//     return date.toISOString();
// }

// function generateId() {
//     return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, function(c) {
//         const r = Math.random() * 16 | 0;
//         const v = c === 'x' ? r : (r & 0x3 | 0x8);
//         return v.toString(16);
//     });
// }

// function setSessionKey(key, value) {
//     sessionStorage.setItem(key, value);
// }

// function getSessionKey(key, defaultValue = "") {
//     return sessionStorage.getItem(key) || defaultValue;
// }

// function setLocalKey(key, value) {
//     localStorage.setItem(key, value);
// }

// function getLocalKey(key, defaultValue = "") {
//     return localStorage.getItem(key) || defaultValue;
// }

// // OCPP 2.0.1 ChargePoint Class
// export default class ChargePoint {
//     constructor() {
//         this._websocket = null;
//         this._heartbeatInterval = null;
//         this._statusChangeCb = null;
//         this._loggingCb = null;
//         this._transactionUpdateCb = null;
//         this._statusNotificationCb = null;
        
//         this.activeTransactions = {};
//         this.meterIntervals = {};
//         this.evseStates = {};
//         this.chargingStationId = '';
//         this.isConnected = false;
//         this.evseCount = 2; // Default EVSE count
        
//         this.config = {
//             heartbeatInterval: ocpp.DEFAULT_HEARTBEAT_INTERVAL,
//             meterValueInterval: ocpp.DEFAULT_METER_VALUE_INTERVAL,
//             maxPower: ocpp.DEFAULT_MAX_POWER,
//             voltage: ocpp.DEFAULT_VOLTAGE,
//             reconnectAttempts: 0,
//             maxReconnectAttempts: 5,
//             reconnectDelay: 5000
//         };
//     }

//     // Callbacks
//     setLoggingCallback(cb) {
//         this._loggingCb = cb;
//     }

//     setStatusChangeCallback(cb) {
//         this._statusChangeCb = cb;
//     }

//     setTransactionUpdateCallback(cb) {
//         this._transactionUpdateCb = cb;
//     }

//     setStatusNotificationCallback(cb) {
//         this._statusNotificationCb = cb;
//     }

//     setEvseCount(count) {
//         this.evseCount = count;
//         // Initialize EVSE states for all EVSEs
//         for (let i = 1; i <= count; i++) {
//             if (!this.evseStates[i]) {
//                 this.evseStates[i] = ocpp.CONN_AVAILABLE;
//             }
//         }
//     }

//     logMsg(msg) {
//         if (this._loggingCb) {
//             this._loggingCb("[OCPP 2.0.1] " + msg);
//         }
//         console.log("[OCPP 2.0.1]", msg);
//     }

//     setStatus(status, msg = "") {
//         setSessionKey('cs_status', status);
//         if (this._statusChangeCb) {
//             this._statusChangeCb(status, msg);
//         }
//     }

//     // WebSocket Connection
//     wsConnect(wsurl, csid) {
//         if (this._websocket && this._websocket.readyState === WebSocket.OPEN) {
//             this.logMsg("Already connected. Disconnect first.");
//             return;
//         }

//         this.chargingStationId = csid;
        
//         let fullUrl = wsurl;
//         if (wsurl.endsWith('/')) {
//             fullUrl = wsurl + csid;
//         } else {
//             fullUrl = wsurl + '/' + csid;
//         }
        
//         this.logMsg(`Attempting connection to: ${fullUrl}`);
//         this.logMsg(`Charging Station ID: ${csid}`);
        
//         this.setStatus(ocpp.CS_CONNECTING);

//         try {
//             this._websocket = new WebSocket(fullUrl, ['ocpp2.0.1']);
//             const self = this;

//             this._websocket.onopen = function(event) {
//                 self.logMsg("✓ WebSocket connection established with backend");
//                 self.isConnected = true;
//                 self.config.reconnectAttempts = 0;
                
//                 // Send BootNotification immediately
//                 self.sendBootNotification();
//             };

//             this._websocket.onmessage = function(event) {
//                 self.logMsg(`← RECV: ${event.data}`);
//                 try {
//                     const message = JSON.parse(event.data);
//                     self.handleMessage(message);
//                 } catch (error) {
//                     self.logMsg(`✗ JSON Parse Error: ${error.message}`);
//                 }
//             };

//             this._websocket.onerror = function(event) {
//                 self.logMsg(`✗ WebSocket Error: Connection failed or protocol error`);
//                 self.setStatus(ocpp.CS_ERROR, "WebSocket error - check backend URL");
//             };

//             this._websocket.onclose = function(event) {
//                 self.logMsg(`✗ Connection closed - Code: ${event.code}, Reason: ${event.reason || 'No reason'}`);
//                 self.isConnected = false;
//                 self.setStatus(ocpp.CS_DISCONNECTED);
//                 self._websocket = null;
                
//                 if (self._heartbeatInterval) {
//                     clearInterval(self._heartbeatInterval);
//                     self._heartbeatInterval = null;
//                 }
                
//                 Object.keys(self.meterIntervals).forEach(evseId => {
//                     self.stopMeterValues(parseInt(evseId));
//                 });
                
//                 self.attemptReconnect();
//             };

//         } catch (error) {
//             this.logMsg(`✗ Connection Error: ${error.message}`);
//             this.setStatus(ocpp.CS_ERROR, error.message);
//         }
//     }

//     attemptReconnect() {
//         if (this.config.reconnectAttempts < this.config.maxReconnectAttempts) {
//             this.config.reconnectAttempts++;
//             const delay = this.config.reconnectDelay * this.config.reconnectAttempts;
            
//             this.logMsg(`↻ Reconnection attempt ${this.config.reconnectAttempts}/${this.config.maxReconnectAttempts} in ${delay/1000}s...`);
            
//             setTimeout(() => {
//                 if (!this.isConnected) {
//                     this.wsConnect(
//                         getLocalKey(ocpp.KEY_WSURL, 'ws://localhost:8080/ocpp/'),
//                         this.chargingStationId
//                     );
//                 }
//             }, delay);
//         } else {
//             this.logMsg("✗ Max reconnection attempts reached. Manual reconnect needed.");
//         }
//     }

//     wsDisconnect() {
//         if (this._websocket) {
//             this._websocket.close(1000, 'User disconnected');
//         }
//         this.isConnected = false;
//         this.setStatus(ocpp.CS_DISCONNECTED);
//     }

//     wsSend(message) {
//         if (!this._websocket || this._websocket.readyState !== WebSocket.OPEN) {
//             this.logMsg("✗ Cannot send: Not connected to backend");
//             return false;
//         }

//         try {
//             const msg = JSON.stringify(message);
//             this._websocket.send(msg);
//             this.logMsg(`→ SENT: ${msg}`);
//             return true;
//         } catch (error) {
//             this.logMsg(`✗ Send Error: ${error.message}`);
//             return false;
//         }
//     }

//     handleMessage(message) {
//         if (!Array.isArray(message) || message.length < 3) {
//             this.logMsg(`✗ Invalid message format received: ${JSON.stringify(message)}`);
//             return;
//         }

//         const messageType = message[0];

//         switch (messageType) {
//             case ocpp.MESSAGE_CALL: {
//                 const [ , messageId, action, payload ] = message;
//                 this.handleRequest(messageId, action, payload);
//                 break;
//             }

//             case ocpp.MESSAGE_CALL_RESULT: {
//                 const [ , messageId, payload ] = message;
//                 this.handleResponse(messageId, payload);
//                 break;
//             }

//             case ocpp.MESSAGE_CALL_ERROR: {
//                 const [ , messageId, errorCode, errorDescription, errorDetails ] = message;
//                 this.handleError(messageId, errorCode, errorDescription, errorDetails);
//                 break;
//             }

//             default:
//                 this.logMsg(`✗ Unknown message type: ${messageType}`);
//         }
//     }

//     handleResponse(messageId, payload) {
//         const lastAction = getSessionKey('last_action');

//         if (!payload || typeof payload !== 'object') {
//             this.logMsg(`⚠ Response received for messageId ${messageId}, but payload is empty or invalid`);
//             return;
//         }

//         switch (lastAction) {
//             case 'BootNotification':
//                 if (payload.status === 'Accepted') {
//                     this.logMsg("✓ BootNotification accepted by backend!");
//                     this.setStatus(ocpp.CS_CONNECTED);
//                     this.startHeartbeat(payload.interval || 60);

//                     // Send initial status notifications for all EVSEs
//                     this.logMsg(`→ Sending StatusNotification for ${this.evseCount} EVSEs...`);
//                     for (let i = 1; i <= this.evseCount; i++) {
//                         const status = this.evseStates[i] || ocpp.CONN_AVAILABLE;
//                         this.sendStatusNotification(i, status);
//                     }

//                 } else {
//                     this.logMsg(`✗ BootNotification rejected with status: ${payload.status || 'unknown'}`);
//                     this.wsDisconnect();
//                 }
//                 break;

//             case 'Authorize':
//                 const authStatus = payload?.idTokenInfo?.status;
//                 if (authStatus === 'Accepted') {
//                     this.logMsg("✓ Authorization accepted");
//                 } else {
//                     this.logMsg(`✗ Authorization ${authStatus || 'invalid response'}`);
//                 }
//                 break;

//             case 'TransactionEvent':
//                 this.logMsg("✓ TransactionEvent acknowledged by backend");
//                 break;

//             case 'Heartbeat':
//                 if (payload.currentTime) {
//                     this.logMsg(`♥ Heartbeat acknowledged at ${payload.currentTime}`);
//                 } else {
//                     this.logMsg("♥ Heartbeat acknowledged");
//                 }
//                 break;

//             case 'StatusNotification':
//                 this.logMsg(" StatusNotification acknowledged by backend");
//                 break;

//             case 'MeterValues':
//                 // Silent acknowledgment for meter values
//                 break;

//             default:
//                 this.logMsg(`⚠ Unhandled response for last action: ${lastAction}`);
//         }
//     }

//     handleRequest(messageId, action, payload) {
//         this.logMsg(`← Received request: ${action}`);
        
//         switch (action) {
//             case 'RemoteStartTransaction':
//                 this.handleRequestStartTransaction(messageId, payload);
//                 break;
//             case 'RemoteStopTransaction':
//                 this.handleRequestStopTransaction(messageId, payload);
//                 break;
//             case 'Reset':
//                 this.handleReset(messageId, payload);
//                 break;
//             case 'TriggerMessage':
//                 this.handleTriggerMessage(messageId, payload);
//                 break;
//             case 'SetVariables':
//                 this.handleSetVariables(messageId, payload);
//                 break;
//             default:
//                 this.sendCallError(messageId, 'NotImplemented', `Action ${action} not implemented`);
//         }
//     }

//     handleError(messageId, errorCode, errorDescription) {
//         this.logMsg(`✗ Error ${errorCode}: ${errorDescription}`);
//     }

//     handleRequestStartTransaction(messageId, payload) {
//         const evseId = payload?.evseId || 1;
//         const idToken = payload?.idToken?.idToken || 'REMOTE_START';
        
//         this.sendCallResult(messageId, { status: 'Accepted' });
//         setTimeout(() => this.startTransaction(idToken, evseId), 500);
//     }

//     handleRequestStopTransaction(messageId, payload) {
//         const transactionId = payload?.transactionId;
//         this.sendCallResult(messageId, { status: 'Accepted' });
        
//         const evseId = this.findEvseByTransactionId(transactionId);
//         if (evseId) {
//             this.stopTransaction(evseId);
//         }
//     }

//     handleReset(messageId, payload) {
//         const resetType = payload?.type || 'Immediate';
//         this.logMsg(`↻ Reset requested: ${resetType}`);
//         this.sendCallResult(messageId, { status: 'Accepted' });
//         setTimeout(() => this.wsDisconnect(), 1000);
//     }

//     handleTriggerMessage(messageId, payload) {
//         const requestedMessage = payload?.requestedMessage;
//         this.sendCallResult(messageId, { status: 'Accepted' });
        
//         if (requestedMessage === 'BootNotification') {
//             this.sendBootNotification();
//         } else if (requestedMessage === 'Heartbeat') {
//             this.sendHeartbeat();
//         } else if (requestedMessage === 'StatusNotification') {
//             const evseId = payload?.evse?.id || 1;
//             this.sendStatusNotification(evseId);
//         }
//     }

//     handleSetVariables(messageId, payload) {
//         const results = (payload?.setVariableData || []).map(variable => {
//             if (variable?.component?.name === 'ClockCtrlr' && 
//                 variable?.variable?.name === 'HeartbeatInterval') {
//                 const newInterval = parseInt(variable?.attributeValue);
//                 if (!isNaN(newInterval) && newInterval > 0) {
//                     this.config.heartbeatInterval = newInterval;
//                     this.startHeartbeat(newInterval);
//                     return { attributeStatus: 'Accepted' };
//                 }
//             }
//             return { attributeStatus: 'Rejected' };
//         });
        
//         this.sendCallResult(messageId, { setVariableResult: results });
//     }

//     sendCallResult(messageId, payload) {
//         const message = [ocpp.MESSAGE_CALL_RESULT, messageId, payload];
//         this.wsSend(message);
//     }

//     sendCallError(messageId, errorCode, errorDescription) {
//         const message = [ocpp.MESSAGE_CALL_ERROR, messageId, errorCode, errorDescription, {}];
//         this.wsSend(message);
//     }

//     sendBootNotification() {
//         setSessionKey('last_action', 'BootNotification');
        
//         const message = [
//             ocpp.MESSAGE_CALL,
//             generateId(),
//             'BootNotification',
//             {
//                 reason: ocpp.BOOT_REASON_POWER_UP,
//                 chargingStation: {
//                     model: 'Virtual-CP-2.0.1',
//                     vendorName: 'OCPP Simulator',
//                     serialNumber: generateId().substring(0, 12).toUpperCase(),
//                     firmwareVersion: '2.0.1.0',
//                     modem: { iccid: '', imsi: '' }
//                 }
//             }
//         ];
        
//         this.wsSend(message);
//     }

//     sendHeartbeat() {
//         setSessionKey('last_action', 'Heartbeat');
//         const message = [ocpp.MESSAGE_CALL, generateId(), 'Heartbeat', {}];
//         this.wsSend(message);
//     }

//     startHeartbeat(interval) {
//         if (this._heartbeatInterval) {
//             clearInterval(this._heartbeatInterval);
//         }
        
//         this._heartbeatInterval = setInterval(() => {
//             if (this.isConnected) {
//                 this.sendHeartbeat();
//             }
//         }, interval * 1000);
        
//         this.logMsg(`♥ Heartbeat started (${interval}s interval)`);
//     }

//     authorize(idToken) {
//         setSessionKey('last_action', 'Authorize');
        
//         const message = [
//             ocpp.MESSAGE_CALL,
//             generateId(),
//             'Authorize',
//             {
//                 idToken: {
//                     idToken: idToken,
//                     type: ocpp.TOKEN_TYPE_ISO14443
//                 }
//             }
//         ];
        
//         this.wsSend(message);
//         this.logMsg(`🔑 Authorization requested: ${idToken}`);
//     }

//     startTransaction(idToken, evseId) {
//         if (this.activeTransactions[evseId]) {
//             this.logMsg(`⚠ Transaction already active on EVSE ${evseId}`);
//             return;
//         }

//         // First, update EVSE status to Preparing
//         this.sendStatusNotification(evseId, ocpp.CONN_PREPARING);

//         const transactionId = generateId();
//         const transaction = {
//             transactionId,
//             idToken,
//             evseId,
//             startTime: new Date(),
//             energy: 0,
//             seqNo: 0,
//             lastMeterTime: new Date()
//         };

//         this.activeTransactions[evseId] = transaction;
//         setSessionKey(`tx_${evseId}`, JSON.stringify(transaction));
//         setSessionKey('last_action', 'TransactionEvent');

//         const message = [
//             ocpp.MESSAGE_CALL,
//             generateId(),
//             'TransactionEvent',
//             {
//                 eventType: ocpp.EVENT_TYPE_STARTED,
//                 timestamp: formatDate(new Date()),
//                 triggerReason: ocpp.TRIGGER_AUTHORIZED,
//                 seqNo: 0,
//                 transactionInfo: { transactionId },
//                 idToken: {
//                     idToken: idToken,
//                     type: ocpp.TOKEN_TYPE_ISO14443
//                 },
//                 evse: { id: evseId, connectorId: 1 },
//                 meterValue: [{
//                     timestamp: formatDate(new Date()),
//                     sampledValue: [{
//                         value: 0,
//                         measurand: ocpp.MEASURAND_ENERGY,
//                         unitOfMeasure: { unit: ocpp.UNIT_WH }
//                     }]
//                 }]
//             }
//         ];

//         this.wsSend(message);
        
//         // Update status to Charging after a short delay
//         setTimeout(() => {
//             this.sendStatusNotification(evseId, ocpp.CONN_CHARGING);
//             this.setStatus(ocpp.CS_IN_TRANSACTION);
//             this.startMeterValues(evseId);
//             this.logMsg(`⚡ Transaction started on EVSE ${evseId} - Status: Charging`);
            
//             if (this._transactionUpdateCb) {
//                 this._transactionUpdateCb(evseId, transaction);
//             }
//         }, 500);
//     }

//     stopTransaction(evseId) {
//         const transaction = this.activeTransactions[evseId];
//         if (!transaction) {
//             this.logMsg(`⚠ No active transaction on EVSE ${evseId}`);
//             return;
//         }

//         // First update status to Finishing
//         this.sendStatusNotification(evseId, ocpp.CONN_FINISHING);

//         transaction.seqNo++;
//         setSessionKey('last_action', 'TransactionEvent');

//         const message = [
//             ocpp.MESSAGE_CALL,
//             generateId(),
//             'TransactionEvent',
//             {
//                 eventType: ocpp.EVENT_TYPE_ENDED,
//                 timestamp: formatDate(new Date()),
//                 triggerReason: ocpp.TRIGGER_STOP_AUTHORIZED,
//                 seqNo: transaction.seqNo,
//                 transactionInfo: {
//                     transactionId: transaction.transactionId,
//                     stoppedReason: 'Local'
//                 },
//                 idToken: {
//                     idToken: transaction.idToken,
//                     type: ocpp.TOKEN_TYPE_ISO14443
//                 },
//                 evse: { id: evseId, connectorId: 1 },
//                 meterValue: [{
//                     timestamp: formatDate(new Date()),
//                     sampledValue: [{
//                         value: transaction.energy,
//                         measurand: ocpp.MEASURAND_ENERGY,
//                         unitOfMeasure: { unit: ocpp.UNIT_WH }
//                     }]
//                 }]
//             }
//         ];

//         this.wsSend(message);
//         this.stopMeterValues(evseId);

//         // Update status back to Available after transaction ends
//         setTimeout(() => {
//             this.sendStatusNotification(evseId, ocpp.CONN_AVAILABLE);
            
//             delete this.activeTransactions[evseId];

//             if (Object.keys(this.activeTransactions).length === 0) {
//                 this.setStatus(ocpp.CS_CONNECTED);
//             }

//             this.logMsg(`✓ Transaction stopped on EVSE ${evseId} (Energy: ${(transaction.energy / 1000).toFixed(2)} kWh)`);

//             if (this._transactionUpdateCb) {
//                 this._transactionUpdateCb(evseId, null);
//             }
//         }, 500);
//     }

//     sendStatusNotification(evseId = 1, connectorStatus = null, errorCode = "NoError") {
//         setSessionKey('last_action', 'StatusNotification');

//         // Auto-detect current status if not provided
//         if (!connectorStatus) {
//             connectorStatus = this.evseStates[evseId] || ocpp.CONN_AVAILABLE;
//         }

//         const message = [
//             ocpp.MESSAGE_CALL,
//             generateId(),
//             'StatusNotification',
//             {
//                 timestamp: new Date().toISOString(),
//                 evseId: evseId,
//                 connectorId: 1,
//                 connectorStatus: connectorStatus,
//                 errorCode: errorCode
//             }
//         ];

//         this.wsSend(message);
//         this.logMsg(`📡 StatusNotification → EVSE ${evseId}: ${connectorStatus}`);
        
//         // Update local state
//         this.evseStates[evseId] = connectorStatus;
//         setLocalKey(`evse_${evseId}_status`, connectorStatus);
        
//         // Notify UI callback if exists
//         if (this._statusNotificationCb) {
//             this._statusNotificationCb(evseId, connectorStatus);
//         }
//     }

//     startMeterValues(evseId) {
//         if (this.meterIntervals[evseId]) {
//             return;
//         }

//         this.meterIntervals[evseId] = setInterval(() => {
//             if (!this.isConnected) return;
            
//             const transaction = this.activeTransactions[evseId];
//             if (!transaction) {
//                 this.stopMeterValues(evseId);
//                 return;
//             }

//             const power = Math.floor(Math.random() * 3000) + 5000;
//             const now = new Date();
//             const timeDiff = (now - transaction.lastMeterTime) / 1000;
//             const energy = Math.floor((power * timeDiff) / 3600);

//             transaction.energy += energy;
//             transaction.seqNo++;
//             transaction.lastMeterTime = now;

//             const voltage = this.config.voltage + (Math.random() * 10 - 5);
//             const current = power / voltage;

//             const message = [
//                 ocpp.MESSAGE_CALL,
//                 generateId(),
//                 'MeterValues',
//                 {
//                     evseId: evseId,
//                     meterValue: [{
//                         timestamp: formatDate(now),
//                         sampledValue: [
//                             {
//                                 value: transaction.energy,
//                                 measurand: ocpp.MEASURAND_ENERGY,
//                                 unitOfMeasure: { unit: ocpp.UNIT_WH }
//                             },
//                             {
//                                 value: power,
//                                 measurand: ocpp.MEASURAND_POWER,
//                                 unitOfMeasure: { unit: ocpp.UNIT_W }
//                             },
//                             {
//                                 value: parseFloat(current.toFixed(2)),
//                                 measurand: ocpp.MEASURAND_CURRENT,
//                                 unitOfMeasure: { unit: ocpp.UNIT_A }
//                             },
//                             {
//                                 value: parseFloat(voltage.toFixed(1)),
//                                 measurand: ocpp.MEASURAND_VOLTAGE,
//                                 unitOfMeasure: { unit: ocpp.UNIT_V }
//                             }
//                         ]
//                     }]
//                 }
//             ];

//             this.wsSend(message);

//             if (this._transactionUpdateCb) {
//                 this._transactionUpdateCb(evseId, transaction);
//             }
//         }, this.config.meterValueInterval * 1000);
//     }

//     stopMeterValues(evseId) {
//         if (this.meterIntervals[evseId]) {
//             clearInterval(this.meterIntervals[evseId]);
//             delete this.meterIntervals[evseId];
//         }
//     }

//     findEvseByTransactionId(transactionId) {
//         for (const [evseId, transaction] of Object.entries(this.activeTransactions)) {
//             if (transaction.transactionId === transactionId) {
//                 return parseInt(evseId);
//             }
//         }
//         return null;
//     }

//     getActiveTransactionCount() {
//         return Object.keys(this.activeTransactions).length;
//     }
// }





