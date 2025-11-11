"use strict";
/*global $ */

import ChargePoint from './ocpp_chargepoint.js';
import * as ocpp from './ocpp_constants.js';

// ChargePoint instance
let _cp = new ChargePoint();
let evseCount = 2;

// Log message function
function logMsg(msg) {
    console.log(msg);
    const console_el = $('#console');
    const timestamp = new Date().toLocaleTimeString();
    console_el.append(`\n[${timestamp}] ${msg}`);
    console_el.scrollTop(console_el[0].scrollHeight);
}

// Get configuration values
function getConfig(key, defaultValue) {
    return localStorage.getItem(key) || defaultValue;
}

function setConfig(key, value) {
    localStorage.setItem(key, value);
}

// Status change callback
function statusChangeCb(status, msg) {
    $('.badge').hide();
    
    switch(status) {
        case ocpp.CS_DISCONNECTED:
            $('#badge_disconnected').show();
            $('#connect').show();
            $('#disconnect, #bootNotification, #heartbeat').hide();
            $('#authorize, #startTransaction, #stopTransaction').hide();
            $('#sendStatusNotification').hide();

            // Clear EVSE UI when disconnected
            $('#evseStatusContainer').empty();
            $('#evseCardsContainer').empty();
            $('#transactionContainer').html('<p class="text-muted">No active transactions</p>');
            break;
            
        case ocpp.CS_CONNECTING:
            $('#badge_connecting').show();
            $('#connect').hide();
            $('#disconnect').show();
            break;
            
        case ocpp.CS_CONNECTED:
            $('#badge_connected').show();
            $('#connect').hide();
            $('#disconnect, #bootNotification, #heartbeat').show();
            $('#authorize, #startTransaction, #stopTransaction').show();
            $('#sendStatusNotification').show();
            createEvseStatusCards();
            createEvseCards();
            updateEvseSelector();
           // updateAllEvseStatusDisplay();
            updateStatusNotificationSelectors();
            
            break;
            
        case ocpp.CS_IN_TRANSACTION:
            $('#badge_transaction').show();
            break;
            
        case ocpp.CS_ERROR:
            $('#badge_error').show();
            if (msg) logMsg(msg);
            break;
    }
}

// Transaction update callback
function transactionUpdateCb(evseId, transaction) {
    updateTransactionDisplay();
    updateEvseStatus(evseId, transaction);
}



// NEW: Get badge class based on status
function getStatusBadgeClass(status) {
    switch(status) {
        case ocpp.CONN_AVAILABLE:
            return 'badge-success';
        case ocpp.CONN_OCCUPIED:
            return 'badge-primary';
        case ocpp.CONN_RESERVED:
            return 'badge-info';
        case ocpp.CONN_UNAVAILABLE:
            return 'badge-secondary';
        case ocpp.CONN_FAULTED:
            return 'badge-danger';
        case ocpp.CONN_PREPARING:
            return 'badge-warning';
        case ocpp.CONN_CHARGING:
            return 'badge-success';
        default:
            return 'badge-secondary';
    }
}



// Get status label text
function getStatusLabel(status) {
    switch(status) {
        case ocpp.CONN_AVAILABLE:
            return 'Available';
        case ocpp.CONN_OCCUPIED:
            return 'Occupied';
        case ocpp.CONN_CHARGING:
            return 'Charging';
        case ocpp.CONN_RESERVED:
            return 'Reserved';
        case ocpp.CONN_PREPARING:
            return 'Preparing';
        case ocpp.CONN_UNAVAILABLE:
            return 'Unavailable';
        case ocpp.CONN_FAULTED:
            return 'Faulted';
        case ocpp.CONN_FINISHING:
            return 'Finishing';
        case ocpp.CONN_SUSPENDED_EVSE:
            return 'Suspended (EVSE)';
        case ocpp.CONN_SUSPENDED_EV:
            return 'Suspended (EV)';
        default:
            return 'Unknown';
    }
}

// NEW: Update Status Notification Selectors Dynamically
function updateStatusNotificationSelectors() {
    const evseSelector = $('#EvseSelector');
    evseSelector.empty();
    
    // Populate EVSE dropdown based on configured EVSE count
    for (let i = 1; i <= evseCount; i++) {
        evseSelector.append(`<option value="${i}">EVSE ${i}</option>`);
    }
    
    // Populate Status dropdown with all available statuses
    const statusSelector = $('#StatusSelector');
    statusSelector.empty();
    
    const statuses = [
        { value: ocpp.CONN_AVAILABLE, label: 'Available', class: 'text-success' },
        { value: ocpp.CONN_OCCUPIED, label: 'Occupied', class: 'text-primary' },
        { value: ocpp.CONN_RESERVED, label: 'Reserved', class: 'text-info' },
        { value: ocpp.CONN_UNAVAILABLE, label: 'Unavailable', class: 'text-secondary' },
        { value: ocpp.CONN_FAULTED, label: 'Faulted', class: 'text-danger' },
        { value: ocpp.CONN_PREPARING, label: 'Preparing', class: 'text-warning' },
        { value: ocpp.CONN_CHARGING, label: 'Charging', class: 'text-success' }
    ];
    
    statuses.forEach(status => {
        statusSelector.append(`<option value="${status.value}">${status.label}</option>`);
    });
    
    // Show current status of selected EVSE
    updateEvseStatus();
}


// Update EVSE status display
function updateEvseStatus(evseId, transaction) {
    const card = $(`#evse-${evseId}`);
    if (!card.length) return;

    const statusBadge = card.find('.evse-status-badge');
    const energyDisplay = card.find('.evse-energy');
    const txDisplay = card.find('.evse-transaction-id');

     if (transaction) {
        // When transaction starts
        card.removeClass('available faulted unavailable reserved').addClass('occupied');
        statusBadge.text('Occupied').removeClass().addClass('badge badge-primary evse-status-badge');
        energyDisplay.text(`${(transaction.energy / 1000).toFixed(3)} kWh`);
        txDisplay.text(transaction.transactionId.substring(0, 8) + '...');
    } else {
        // When transaction stops or no active session
        const currentStatus = _cp.evseStates[evseId] || ocpp.CONN_AVAILABLE;
        const badgeClass = getStatusBadgeClass(currentStatus);

        card.removeClass('occupied faulted unavailable reserved').addClass('available');
        statusBadge.text('Available').removeClass().addClass(`badge ${badgeClass} evse-status-badge`);
        energyDisplay.text('0.000 kWh');
        txDisplay.text('-');
    }

    // Also update the top overview status
    const overviewBadge = $(`#evse-status-${evseId}`);
    const overviewEnergy = $(`#evse-energy-${evseId}`);

    if (transaction) {
        overviewBadge.text('Occupied').removeClass().addClass('badge badge-primary ml-2');
        overviewEnergy.text(`${(transaction.energy / 1000).toFixed(3)} kWh`);
    } else {
        overviewBadge.text('Available').removeClass().addClass('badge badge-success ml-2');
        overviewEnergy.text('0.000 kWh');
    }
    // updateAllEvseStatusDisplay();
}


// Update transaction display
function updateTransactionDisplay() {
    const container = $('#transactionContainer');
    const transactions = Object.values(_cp.activeTransactions);
    
    if (transactions.length === 0) {
        container.html('<p class="text-muted">No active transactions</p>');
        return;
    }
    
    container.html(
        transactions.map(tx => `
            <div class="transaction-item">
                <strong>EVSE ${tx.evseId}</strong> - 
                TX: ${tx.transactionId.substring(0, 8)}... - 
                Energy: ${(tx.energy / 1000).toFixed(3)} kWh - 
                Token: ${tx.idToken}
            </div>
        `).join('')
    );
}

// Create EVSE status cards
function createEvseStatusCards() {
    const container = $('#evseStatusContainer');
    container.empty();
    
    for (let i = 1; i <= evseCount; i++) {
        container.append(`
            <div class="d-flex justify-content-between align-items-center mb-2">
                <div>
                    <strong>EVSE ${i}:</strong>
                    <span id="evse-status-${i}" class="badge badge-success ml-2">Available</span>
                </div>
                <span class="text-muted" id="evse-energy-${i}">0.000 kWh</span>
            </div>
        `);
    }
}

// Create EVSE detail cards
function createEvseCards() {
    const container = $('#evseCardsContainer');
    container.empty();
    
    for (let i = 1; i <= evseCount; i++) {
        container.append(`
            <div class="col-md-6">
                <div class="evse-card available" id="evse-${i}">
                    <div class="d-flex justify-content-between align-items-center mb-3">
                        <h5 class="mb-0">EVSE ${i}</h5>
                        <span class="badge badge-success evse-status-badge">Available</span>
                
                    </div>
                    
                    <div class="meter-display">
                        <div class="meter-row">
                            <span class="meter-label">Energy:</span>
                            <span class="meter-value evse-energy">0.000 kWh</span>
                        </div>
                        <div class="meter-row">
                            <span class="meter-label">Transaction ID:</span>
                            <span class="meter-value evse-transaction-id">-</span>
                        </div>
                        <div class="meter-row">
                            <span class="meter-label">TAG:</span>
                            <input type="text" class="form-control form-control-sm evse-token-input" 
                                   placeholder="Enter token">
                        </div>
                    </div>
                    
                    <div class="mt-3">
                        <button class="btn btn-primary btn-sm btn-block btn-evse-start" data-evse="${i}">
                            Start Transaction
                        </button>
                        <button class="btn btn-danger btn-sm btn-block btn-evse-stop" data-evse="${i}">
                            Stop Transaction
                        </button>
                    </div>
                </div>
            </div>
        `);
    }
    
    // Attach event listeners
    $('.btn-evse-start').click(function() {
        const evseId = parseInt($(this).data('evse'));
        const token = $(`#evse-${evseId} .evse-token-input`).val() || 
                     $('#tokenInput').val() || 
                     getConfig(ocpp.KEY_DEFAULT_TOKEN, 'TOKEN_001');
        _cp.startTransaction(token, evseId);
    });
    
    $('.btn-evse-stop').click(function() {
        const evseId = parseInt($(this).data('evse'));
        _cp.stopTransaction(evseId);
    });
}

// Update EVSE selector dropdown
function updateEvseSelector() {
    const selector = $('#evseSelector');
    selector.empty();
    
    for (let i = 1; i <= evseCount; i++) {
        selector.append(`<option value="${i}">EVSE ${i}</option>`);
    }
}

// Initialize application
$(document).ready(function() {
    // Set callbacks
    _cp.setLoggingCallback(logMsg);
    _cp.setStatusChangeCallback(statusChangeCb);
    _cp.setTransactionUpdateCallback(transactionUpdateCb);
    
    // Set initial status
    _cp.setStatus(ocpp.CS_DISCONNECTED);
    
    // Load saved configuration
    // IMPORTANT: Configure for Java backend running on port 8080
    $('#WSURL').val(getConfig(ocpp.KEY_WSURL, 'ws://localhost:8080/ocpp/'));
    $('#CSID').val(getConfig(ocpp.KEY_CSID, 'CS001'));
    $('#DEFAULT_TOKEN').val(getConfig(ocpp.KEY_DEFAULT_TOKEN, 'RFID_TOKEN_001'));
    $('#EVSE_COUNT').val(getConfig(ocpp.KEY_EVSE_COUNT, '2'));
    evseCount = parseInt(getConfig(ocpp.KEY_EVSE_COUNT, '2'));
    
    // Initialize UI
    createEvseStatusCards();
    createEvseCards();
    updateEvseSelector();
      updateStatusNotificationSelectors();
    
    // Settings form submit
    $('#settingsForm').submit(function(e) {
        e.preventDefault();
        
        const wsurl = $('#WSURL').val();
        const csid = $('#CSID').val();
        const defaultToken = $('#DEFAULT_TOKEN').val();
        const newEvseCount = parseInt($('#EVSE_COUNT').val());
        
        setConfig(ocpp.KEY_WSURL, wsurl);
        setConfig(ocpp.KEY_CSID, csid);
        setConfig(ocpp.KEY_DEFAULT_TOKEN, defaultToken);
        setConfig(ocpp.KEY_EVSE_COUNT, newEvseCount);
        
        if (newEvseCount !== evseCount) {
            evseCount = newEvseCount;
            createEvseStatusCards();
            createEvseCards();
            updateEvseSelector();
            updateStatusNotificationSelectors();
        }
        
        logMsg('Settings saved');
        alert('Settings saved successfully!');
    });
    
    // Connect button
    $('#connect').click(function() {
        const wsurl = $('#WSURL').val();
        const csid = $('#CSID').val();
        
        if (!wsurl || !csid) {
            alert('Please configure WebSocket URL and Charging Station ID');
            return;
        }
        
        logMsg(`Connecting to: ${wsurl}${csid}`);
        _cp.wsConnect(wsurl, csid);
    });
    
    // Disconnect button
    $('#disconnect').click(function() {
        _cp.wsDisconnect();
    });
    
    // Boot Notification button
    $('#bootNotification').click(function() {
        _cp.sendBootNotification();
    });
    
    // Heartbeat button
    $('#heartbeat').click(function() {
        _cp.sendHeartbeat();
    });
    
    // Authorize button
    $('#authorize').click(function() {
        const token = $('#tokenInput').val() || getConfig(ocpp.KEY_DEFAULT_TOKEN, 'TOKEN_001');
        _cp.authorize(token);
    });
    
    // Start Transaction button
    $('#startTransaction').click(function() {
        const evseId = parseInt($('#evseSelector').val());
        const token = $('#tokenInput').val() || getConfig(ocpp.KEY_DEFAULT_TOKEN, 'TOKEN_001');
        _cp.startTransaction(token, evseId);
    });
    
    // Stop Transaction button
    $('#stopTransaction').click(function() {
        const evseId = parseInt($('#evseSelector').val());
        _cp.stopTransaction(evseId);
    });
    
    // Clear console button
    $('#clearConsole').click(function() {
        $('#console').val('');
        logMsg('Console cleared');
    });


    $('#sendStatusNotification').click(function () {
    const evseId = parseInt($('#evseSelector').val());
    const status = $('#statusSelector').val();

    logMsg(`Sending StatusNotification for EVSE ${evseId}: ${status}`);
    _cp.sendStatusNotification(evseId, status);

    // Update EVSE state in simulator memory
    _cp.evseStates[evseId] = status;

    // Reflect instantly in UI
    const card = $(`#evse-${evseId}`);
    const badgeClass = getStatusBadgeClass(status);

    card.removeClass('available occupied faulted reserved unavailable')
        .addClass(status.toLowerCase());
    card.find('.evse-status-badge')
        .text(status.charAt(0).toUpperCase() + status.slice(1).toLowerCase())
        .removeClass()
        .addClass(`badge ${badgeClass} evse-status-badge`);

    // Also update overview
    const overviewBadge = $(`#evse-status-${evseId}`);
    overviewBadge.text(status.charAt(0).toUpperCase() + status.slice(1).toLowerCase())
                  .removeClass()
                  .addClass(`badge ${badgeClass} ml-2`);

    logMsg(`EVSE ${evseId} manually set to status: ${status}`);
});
    
    // Sync only to selected EVSE when selector changes
$('#evseSelector').change(function() {
    const selectedEvseId = $(this).val();
    const token = $('#tokenInput').val();
    if (token) {
        $(`#evse-${selectedEvseId} .evse-token-input`).val(token);
    }
});

// Sync to selected EVSE only when typing in Transaction Control
$('#tokenInput').on('input', function() {
    const token = $(this).val();
    const selectedEvseId = $('#evseSelector').val();
    $(`#evse-${selectedEvseId} .evse-token-input`).val(token);
});

     // NEW: Update current status when EVSE selection changes
    $('#EvseSelector').change(function() {
        updateEvseStatus();
    });
    
    
    logMsg('OCPP 2.0.1 ChargePoint Simulator ready');
    logMsg('Make sure Java backend is running on same port');
    logMsg('Configure settings and click Connect to start');
});





// "use strict";
// /*global $ */

// import ChargePoint from './ocpp_chargepoint.js';
// import * as ocpp from './ocpp_constants.js';

// // ChargePoint instance
// let _cp = new ChargePoint();
// let evseCount = 2;

// // Log message function
// function logMsg(msg) {
//     console.log(msg);
//     const console_el = $('#console');
//     const timestamp = new Date().toLocaleTimeString();
//     console_el.append(`\n[${timestamp}] ${msg}`);
//     console_el.scrollTop(console_el[0].scrollHeight);
// }

// // Get configuration values
// function getConfig(key, defaultValue) {
//     return localStorage.getItem(key) || defaultValue;
// }

// function setConfig(key, value) {
//     localStorage.setItem(key, value);
// }

// // Get status label text
// function getStatusLabel(status) {
//     switch(status) {
//         case ocpp.CONN_AVAILABLE:
//             return 'Available';
//         case ocpp.CONN_OCCUPIED:
//             return 'Occupied';
//         case ocpp.CONN_CHARGING:
//             return 'Charging';
//         case ocpp.CONN_RESERVED:
//             return 'Reserved';
//         case ocpp.CONN_PREPARING:
//             return 'Preparing';
//         case ocpp.CONN_UNAVAILABLE:
//             return 'Unavailable';
//         case ocpp.CONN_FAULTED:
//             return 'Faulted';
//         case ocpp.CONN_FINISHING:
//             return 'Finishing';
//         case ocpp.CONN_SUSPENDED_EVSE:
//             return 'Suspended (EVSE)';
//         case ocpp.CONN_SUSPENDED_EV:
//             return 'Suspended (EV)';
//         default:
//             return 'Unknown';
//     }
// }

// // Get badge class based on status
// function getStatusBadgeClass(status) {
//     switch(status) {
//         case ocpp.CONN_AVAILABLE:
//             return 'badge-success';
//         case ocpp.CONN_OCCUPIED:
//         case ocpp.CONN_CHARGING:
//             return 'badge-primary';
//         case ocpp.CONN_RESERVED:
//         case ocpp.CONN_PREPARING:
//             return 'badge-info';
//         case ocpp.CONN_UNAVAILABLE:
//         case ocpp.CONN_FINISHING:
//             return 'badge-secondary';
//         case ocpp.CONN_FAULTED:
//             return 'badge-danger';
//         case ocpp.CONN_SUSPENDED_EVSE:
//         case ocpp.CONN_SUSPENDED_EV:
//             return 'badge-warning';
//         default:
//             return 'badge-secondary';
//     }
// }

// // Status change callback
// function statusChangeCb(status, msg) {
//     $('.badge').hide();
    
//     switch(status) {
//         case ocpp.CS_DISCONNECTED:
//             $('#badge_disconnected').show();
//             $('#connect').show();
//             $('#disconnect, #bootNotification, #heartbeat').hide();
//             $('#authorize, #startTransaction, #stopTransaction').hide();
//             $('#sendStatusNotification').hide();

//             // Clear EVSE UI when disconnected
//             $('#evseStatusContainer').empty();
//             $('#evseCardsContainer').empty();
//             $('#transactionContainer').html('<p class="text-muted">No active transactions</p>');
//             break;
            
//         case ocpp.CS_CONNECTING:
//             $('#badge_connecting').show();
//             $('#connect').hide();
//             $('#disconnect').show();
//             break;
            
//         case ocpp.CS_CONNECTED:
//             $('#badge_connected').show();
//             $('#connect').hide();
//             $('#disconnect, #bootNotification, #heartbeat').show();
//             $('#authorize, #startTransaction, #stopTransaction').show();
//             $('#sendStatusNotification').show();
//             createEvseStatusCards();
//             createEvseCards();
//             updateEvseSelector();
//             updateAllEvseStatusDisplay();
//             updateStatusNotificationSelectors();
//             break;
            
//         case ocpp.CS_IN_TRANSACTION:
//             $('#badge_transaction').show();
//             break;
            
//         case ocpp.CS_ERROR:
//             $('#badge_error').show();
//             if (msg) logMsg(msg);
//             break;
//     }
// }

// // Status notification callback - called when EVSE status changes via StatusNotification
// function statusNotificationCb(evseId, status) {
//     logMsg(`UI Update: EVSE ${evseId} status changed to ${status}`);
//     updateEvseStatusDisplay(evseId, status);
// }

// // Transaction update callback
// function transactionUpdateCb(evseId, transaction) {
//     updateTransactionDisplay();
//     updateEvseStatusFromTransaction(evseId, transaction);
// }

// // Update EVSE status display from StatusNotification
// function updateEvseStatusDisplay(evseId, status) {
//     const statusLabel = getStatusLabel(status);
//     const badgeClass = getStatusBadgeClass(status);
//     const statusClass = (status || 'available').toLowerCase();

//     // Update detail card
//     const card = $(`#evse-${evseId}`);
//     if (card.length) {
//         card.removeClass('available occupied charging faulted reserved unavailable preparing finishing suspended')
//             .addClass(statusClass);
//         card.find('.evse-status-badge')
//             .text(statusLabel)
//             .removeClass()
//             .addClass(`badge ${badgeClass} evse-status-badge`);
//     }

//     // Update overview badge
//     const overviewBadge = $(`#evse-status-${evseId}`);
//     if (overviewBadge.length) {
//         overviewBadge.text(statusLabel)
//                       .removeClass()
//                       .addClass(`badge ${badgeClass} ml-2`);
//     }
// }

// // Update EVSE display from transaction data
// function updateEvseStatusFromTransaction(evseId, transaction) {
//     const card = $(`#evse-${evseId}`);
//     if (!card.length) return;

//     const energyDisplay = card.find('.evse-energy');
//     const txDisplay = card.find('.evse-transaction-id');
//     const overviewEnergy = $(`#evse-energy-${evseId}`);

//     if (transaction) {
//         // Update energy and transaction ID
//         energyDisplay.text(`${(transaction.energy / 1000).toFixed(3)} kWh`);
//         txDisplay.text(transaction.transactionId.substring(0, 8) + '...');
//         overviewEnergy.text(`${(transaction.energy / 1000).toFixed(3)} kWh`);
//     } else {
//         // Clear transaction data
//         energyDisplay.text('0.000 kWh');
//         txDisplay.text('-');
//         overviewEnergy.text('0.000 kWh');
//     }
// }

// // Update all EVSE status in Status Overview section
// function updateAllEvseStatusDisplay() {
//     for (let i = 1; i <= evseCount; i++) {
//         const currentStatus = _cp.evseStates[i] || ocpp.CONN_AVAILABLE;
//         const transaction = _cp.activeTransactions[i];
        
//         updateEvseStatusDisplay(i, currentStatus);
//         if (transaction) {
//             updateEvseStatusFromTransaction(i, transaction);
//         }
//     }
// }

// // Update transaction display
// function updateTransactionDisplay() {
//     const container = $('#transactionContainer');
//     const transactions = Object.values(_cp.activeTransactions);
    
//     if (transactions.length === 0) {
//         container.html('<p class="text-muted">No active transactions</p>');
//         return;
//     }
    
//     container.html(
//         transactions.map(tx => `
//             <div class="transaction-item">
//                 <strong>EVSE ${tx.evseId}</strong> - 
//                 TX: ${tx.transactionId.substring(0, 8)}... - 
//                 Energy: ${(tx.energy / 1000).toFixed(3)} kWh - 
//                 Token: ${tx.idToken}
//             </div>
//         `).join('')
//     );
// }

// // Create EVSE status cards
// function createEvseStatusCards() {
//     const container = $('#evseStatusContainer');
//     container.empty();
    
//     for (let i = 1; i <= evseCount; i++) {
//         const currentStatus = _cp.evseStates[i] || ocpp.CONN_AVAILABLE;
//         const badgeClass = getStatusBadgeClass(currentStatus);
//         const statusLabel = getStatusLabel(currentStatus);
        
//         container.append(`
//             <div class="d-flex justify-content-between align-items-center mb-2">
//                 <div>
//                     <strong>EVSE ${i}:</strong>
//                     <span id="evse-status-${i}" class="badge ${badgeClass} ml-2">${statusLabel}</span>
//                 </div>
//                 <span class="text-muted" id="evse-energy-${i}">0.000 kWh</span>
//             </div>
//         `);
//     }
// }

// // Create EVSE detail cards
// function createEvseCards() {
//     const container = $('#evseCardsContainer');
//     container.empty();
    
//     for (let i = 1; i <= evseCount; i++) {
//         const currentStatus = _cp.evseStates[i] || ocpp.CONN_AVAILABLE;
//         const badgeClass = getStatusBadgeClass(currentStatus);
//         const statusLabel = getStatusLabel(currentStatus);
//         const statusClass = (currentStatus || 'available').toLowerCase();
        
//         container.append(`
//             <div class="col-md-6">
//                 <div class="evse-card ${statusClass}" id="evse-${i}">
//                     <div class="d-flex justify-content-between align-items-center mb-3">
//                         <h5 class="mb-0">EVSE ${i}</h5>
//                         <span class="badge ${badgeClass} evse-status-badge">${statusLabel}</span>
//                     </div>
                    
//                     <div class="meter-display">
//                         <div class="meter-row">
//                             <span class="meter-label">Energy:</span>
//                             <span class="meter-value evse-energy">0.000 kWh</span>
//                         </div>
//                         <div class="meter-row">
//                             <span class="meter-label">Transaction ID:</span>
//                             <span class="meter-value evse-transaction-id">-</span>
//                         </div>
//                         <div class="meter-row">
//                             <span class="meter-label">TAG:</span>
//                             <input type="text" class="form-control form-control-sm evse-token-input" 
//                                    placeholder="Enter token">
//                         </div>
//                     </div>
                    
//                     <div class="mt-3">
//                         <button class="btn btn-primary btn-sm btn-block btn-evse-start" data-evse="${i}">
//                             Start Transaction
//                         </button>
//                         <button class="btn btn-danger btn-sm btn-block btn-evse-stop" data-evse="${i}">
//                             Stop Transaction
//                         </button>
//                     </div>
//                 </div>
//             </div>
//         `);
//     }
    
//     // Attach event listeners
//     $('.btn-evse-start').click(function() {
//         const evseId = parseInt($(this).data('evse'));
//         const token = $(`#evse-${evseId} .evse-token-input`).val() || 
//                      $('#tokenInput').val() || 
//                      getConfig(ocpp.KEY_DEFAULT_TOKEN, 'TOKEN_001');
        
//         logMsg(`Starting transaction on EVSE ${evseId} with token: ${token}`);
//         _cp.startTransaction(token, evseId);
//     });
    
//     $('.btn-evse-stop').click(function() {
//         const evseId = parseInt($(this).data('evse'));
//         logMsg(`Stopping transaction on EVSE ${evseId}`);
//         _cp.stopTransaction(evseId);
//     });
// }

// // Update EVSE selector dropdown
// function updateEvseSelector() {
//     const selector = $('#evseSelector');
//     selector.empty();
    
//     for (let i = 1; i <= evseCount; i++) {
//         selector.append(`<option value="${i}">EVSE ${i}</option>`);
//     }
// }

// // Update Status Notification Selectors
// function updateStatusNotificationSelectors() {
//     const evseSelector = $('#EvseSelector');
//     evseSelector.empty();
    
//     for (let i = 1; i <= evseCount; i++) {
//         evseSelector.append(`<option value="${i}">EVSE ${i}</option>`);
//     }
    
//     const statusSelector = $('#StatusSelector');
//     statusSelector.empty();
    
//     const statuses = [
//         { value: ocpp.CONN_AVAILABLE, label: 'Available' },
//         { value: ocpp.CONN_OCCUPIED, label: 'Occupied' },
//         { value: ocpp.CONN_CHARGING, label: 'Charging' },
//         { value: ocpp.CONN_RESERVED, label: 'Reserved' },
//         { value: ocpp.CONN_UNAVAILABLE, label: 'Unavailable' },
//         { value: ocpp.CONN_FAULTED, label: 'Faulted' },
//         { value: ocpp.CONN_PREPARING, label: 'Preparing' },
//         { value: ocpp.CONN_FINISHING, label: 'Finishing' },
//         { value: ocpp.CONN_SUSPENDED_EVSE, label: 'Suspended (EVSE)' },
//         { value: ocpp.CONN_SUSPENDED_EV, label: 'Suspended (EV)' }
//     ];
    
//     statuses.forEach(status => {
//         statusSelector.append(`<option value="${status.value}">${status.label}</option>`);
//     });
    
//     updateCurrentEvseStatusDisplay();
// }

// // Update current EVSE status display
// function updateCurrentEvseStatusDisplay() {
//     const evseId = parseInt($('#EvseSelector').val());
//     const currentStatus = _cp.evseStates[evseId] || ocpp.CONN_AVAILABLE;
//     const statusLabel = getStatusLabel(currentStatus);
    
//     $('#StatusSelector').val(currentStatus);
//     logMsg(`Current status of EVSE ${evseId}: ${statusLabel}`);
// }

// // Initialize application
// $(document).ready(function() {
//     // Set callbacks
//     _cp.setLoggingCallback(logMsg);
//     _cp.setStatusChangeCallback(statusChangeCb);
//     _cp.setTransactionUpdateCallback(transactionUpdateCb);
//     _cp.setStatusNotificationCallback(statusNotificationCb);
    
//     // Set initial status
//     _cp.setStatus(ocpp.CS_DISCONNECTED);
    
//     // Load saved configuration
//     $('#WSURL').val(getConfig(ocpp.KEY_WSURL, 'ws://localhost:8080/ocpp/'));
//     $('#CSID').val(getConfig(ocpp.KEY_CSID, 'CS001'));
//     $('#DEFAULT_TOKEN').val(getConfig(ocpp.KEY_DEFAULT_TOKEN, 'RFID_TOKEN_001'));
//     $('#EVSE_COUNT').val(getConfig(ocpp.KEY_EVSE_COUNT, '2'));
//     evseCount = parseInt(getConfig(ocpp.KEY_EVSE_COUNT, '2'));
    
//     // Set EVSE count in ChargePoint
//     _cp.setEvseCount(evseCount);
    
//     // Initialize UI
//     createEvseStatusCards();
//     createEvseCards();
//     updateEvseSelector();
//     updateStatusNotificationSelectors();
    
//     // Settings form submit
//     $('#settingsForm').submit(function(e) {
//         e.preventDefault();
        
//         const wsurl = $('#WSURL').val();
//         const csid = $('#CSID').val();
//         const defaultToken = $('#DEFAULT_TOKEN').val();
//         const newEvseCount = parseInt($('#EVSE_COUNT').val());
        
//         setConfig(ocpp.KEY_WSURL, wsurl);
//         setConfig(ocpp.KEY_CSID, csid);
//         setConfig(ocpp.KEY_DEFAULT_TOKEN, defaultToken);
//         setConfig(ocpp.KEY_EVSE_COUNT, newEvseCount);
        
//         if (newEvseCount !== evseCount) {
//             evseCount = newEvseCount;
//             _cp.setEvseCount(newEvseCount);
//             createEvseStatusCards();
//             createEvseCards();
//             updateEvseSelector();
//             updateStatusNotificationSelectors();
//         }
        
//         logMsg('Settings saved');
//         alert('Settings saved successfully!');
//     });
    
//     // Connect button
//     $('#connect').click(function() {
//         const wsurl = $('#WSURL').val();
//         const csid = $('#CSID').val();
        
//         if (!wsurl || !csid) {
//             alert('Please configure WebSocket URL and Charging Station ID');
//             return;
//         }
        
//         logMsg(`Connecting to: ${wsurl}${csid}`);
//         _cp.wsConnect(wsurl, csid);
//     });
    
//     // Disconnect button
//     $('#disconnect').click(function() {
//         _cp.wsDisconnect();
//     });
    
//     // Boot Notification button
//     $('#bootNotification').click(function() {
//         _cp.sendBootNotification();
//     });
    
//     // Heartbeat button
//     $('#heartbeat').click(function() {
//         _cp.sendHeartbeat();
//     });
    
//     // Authorize button
//     $('#authorize').click(function() {
//         const token = $('#tokenInput').val() || getConfig(ocpp.KEY_DEFAULT_TOKEN, 'TOKEN_001');
//         _cp.authorize(token);
//     });
    
//     // Start Transaction button
//     $('#startTransaction').click(function() {
//         const evseId = parseInt($('#evseSelector').val());
//         const token = $('#tokenInput').val() || getConfig(ocpp.KEY_DEFAULT_TOKEN, 'TOKEN_001');
//         logMsg(`Starting transaction on EVSE ${evseId} with token: ${token}`);
//         _cp.startTransaction(token, evseId);
//     });
    
//     // Stop Transaction button
//     $('#stopTransaction').click(function() {
//         const evseId = parseInt($('#evseSelector').val());
//         logMsg(`Stopping transaction on EVSE ${evseId}`);
//         _cp.stopTransaction(evseId);
//     });
    
//     // Clear console button
//     $('#clearConsole').click(function() {
//         $('#console').val('');
//         logMsg('Console cleared');
//     });

//     // Send StatusNotification button
//     $('#sendStatusNotification').click(function () {
//         const evseId = parseInt($('#EvseSelector').val());
//         const status = $('#StatusSelector').val();

//         if (!status) {
//             logMsg('Error: No status selected');
//             return;
//         }

//         logMsg(`Manually sending StatusNotification for EVSE ${evseId}: ${status}`);
//         _cp.sendStatusNotification(evseId, status);
//     });

//     // Sync to selected EVSE only when selector changes
//     $('#evseSelector').change(function() {
//         const selectedEvseId = $(this).val();
//         const token = $('#tokenInput').val();
//         if (token) {
//             $(`#evse-${selectedEvseId} .evse-token-input`).val(token);
//         }
//     });

//     // Sync to selected EVSE only when typing in Transaction Control
//     $('#tokenInput').on('input', function() {
//         const token = $(this).val();
//         const selectedEvseId = $('#evseSelector').val();
//         $(`#evse-${selectedEvseId} .evse-token-input`).val(token);
//     });

//     // Update current status when EVSE selection changes
//     $('#EvseSelector').change(function() {
//         updateCurrentEvseStatusDisplay();
//     });
    
//     logMsg('OCPP 2.0.1 ChargePoint Simulator ready');
//     logMsg('Configure settings and click Connect to start');
// });

