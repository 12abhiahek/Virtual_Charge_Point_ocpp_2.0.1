// // Utility Functions
// export function formatDate(date) {
//     return date.toISOString();
// }

// export function generateId() {
//     return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, function(c) {
//         const r = Math.random() * 16 | 0;
//         const v = c === 'x' ? r : (r & 0x3 | 0x8);
//         return v.toString(16);
//     });
// }

// export function logMsg(msg, type = 'info') {
//     console.log(msg);
//     const consoleEl = document.getElementById('console');
//     if (!consoleEl) return;
    
//     const entry = document.createElement('div');
//     entry.className = `log-entry log-${type}`;
//     entry.textContent = `[${new Date().toLocaleTimeString()}] ${msg}`;
//     consoleEl.appendChild(entry);
//     consoleEl.scrollTop = consoleEl.scrollHeight;
// }

// export function saveToLocalStorage(key, value) {
//     localStorage.setItem(key, JSON.stringify(value));
// }

// export function getFromLocalStorage(key, defaultValue = null) {
//     const value = localStorage.getItem(key);
//     return value ? JSON.parse(value) : defaultValue;
// }