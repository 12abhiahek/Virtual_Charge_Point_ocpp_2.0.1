"use strict";

// Storage Keys
export const KEY_WSURL = 'ocpp201_wsurl';
export const KEY_CSID = 'ocpp201_csid';
export const KEY_DEFAULT_TOKEN = 'ocpp201_default_token';
export const KEY_EVSE_COUNT = 'ocpp201_evse_count';

// Charging Station Status
export const CS_DISCONNECTED = 'disconnected';
export const CS_CONNECTING = 'connecting';
export const CS_CONNECTED = 'connected';
export const CS_IN_TRANSACTION = 'in_transaction';
export const CS_ERROR = 'error';

// Connector Status (OCPP 2.0.1)
export const CONN_AVAILABLE = 'Available';
export const CONN_OCCUPIED = 'Occupied';
export const CONN_RESERVED = 'Reserved';
export const CONN_UNAVAILABLE = 'Unavailable';
export const CONN_FAULTED = 'Faulted';
export const CONN_PREPARING = 'Preparing';
export const CONN_CHARGING = 'Charging';
export const CONN_SUSPENDED_EVSE = 'SuspendedEVSE';
export const CONN_SUSPENDED_EV = 'SuspendedEV';
export const CONN_FINISHING = 'Finishing';

// Transaction Event Types
export const EVENT_TYPE_STARTED = 'Started';
export const EVENT_TYPE_UPDATED = 'Updated';
export const EVENT_TYPE_ENDED = 'Ended';

// Trigger Reasons
export const TRIGGER_AUTHORIZED = 'Authorized';
export const TRIGGER_CABLE_PLUGGED = 'CablePluggedIn';
export const TRIGGER_CHARGING_STATE_CHANGED = 'ChargingStateChanged';
export const TRIGGER_STOP_AUTHORIZED = 'StopAuthorized';
export const TRIGGER_EV_DEPARTED = 'EVDeparted';
export const TRIGGER_REMOTE_START = 'RemoteStart';
export const TRIGGER_REMOTE_STOP = 'RemoteStop';
export const TRIGGER_DEAUTHORIZED = 'Deauthorized';
export const TRIGGER_ENERGY_LIMIT_REACHED = 'EnergyLimitReached';
export const TRIGGER_POWER_LOSS = 'PowerLoss';
export const TRIGGER_POWER_QUALITY = 'PowerQuality';
export const TRIGGER_TRIGGER = 'Trigger';
export const TRIGGER_SIGNED_DATA_RECEIVED = 'SignedDataReceived';
export const TRIGGER_TIME_LIMIT_REACHED = 'TimeLimitReached';
export const TRIGGER_REBOOT = 'Reboot';

// ID Token Types
export const TOKEN_TYPE_ISO14443 = 'ISO14443';
export const TOKEN_TYPE_ISO15693 = 'ISO15693';
export const TOKEN_TYPE_KEY_CODE = 'KeyCode';
export const TOKEN_TYPE_LOCAL = 'Local';
export const TOKEN_TYPE_CENTRAL = 'Central';

// Measurands
export const MEASURAND_ENERGY = 'Energy.Active.Import.Register';
export const MEASURAND_POWER = 'Power.Active.Import';
export const MEASURAND_CURRENT = 'Current.Import';
export const MEASURAND_VOLTAGE = 'Voltage';
export const MEASURAND_SOC = 'SoC';
export const MEASURAND_TEMPERATURE = 'Temperature';

// Units
export const UNIT_WH = 'Wh';
export const UNIT_KWH = 'kWh';
export const UNIT_W = 'W';
export const UNIT_KW = 'kW';
export const UNIT_A = 'A';
export const UNIT_V = 'V';
export const UNIT_CELSIUS = 'Celsius';
export const UNIT_PERCENT = 'Percent';

// Boot Reasons
export const BOOT_REASON_POWER_UP = 'PowerUp';
export const BOOT_REASON_RESET = 'Reset';
export const BOOT_REASON_LOCAL_RESET = 'LocalReset';
export const BOOT_REASON_REMOTE_RESET = 'RemoteReset';

// Message Types
export const MESSAGE_CALL = 2;
export const MESSAGE_CALL_RESULT = 3;
export const MESSAGE_CALL_ERROR = 4;

// Default Values
export const DEFAULT_HEARTBEAT_INTERVAL = 60;
export const DEFAULT_METER_VALUE_INTERVAL = 60;
export const DEFAULT_MAX_POWER = 22000;
export const DEFAULT_VOLTAGE = 230;