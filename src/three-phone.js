/*!
 * three-phone v0.3.0
 * Simplified mobile hardware access for three.js - handle motion sensors,
 * microphone, touch, camera, and browser gestures with ease.
 * Companion to p5-phone (https://github.com/npuckett/p5-phone).
 * https://github.com/npuckett/three-phone
 *
 * Copyright (c) 2025 Nick Puckett
 * Released under the MIT License
 * https://opensource.org/licenses/MIT
 *
 * Load this file as a classic <script> BEFORE your three.js import-map module.
 * All public functions are attached to `window` (enableGyroTap, rotationX, ...),
 * mirroring p5-phone's API surface as closely as the platform allows. `THREE`
 * is only touched when the three.js helpers are called, so the permission /
 * sensor / hardware features work with or without three.js present.
 */

// =============================================
// THREE-PHONE - Mobile Hardware Access for three.js
// =============================================

// Set up global error handling immediately when script loads
(function() {
  // Store original console methods before any overrides
  window._originalConsoleError = console.error;
  window._originalConsoleWarn = console.warn;

  // Only set up once
  if (window._debugErrorHandlersSet) return;
  window._debugErrorHandlersSet = true;

  // Initialize early error storage
  window._earlyErrors = window._earlyErrors || [];

  // Global error handler for JavaScript errors
  window.addEventListener('error', function(event) {
    const errorMsg = event.error?.message || event.message || 'Unknown error';
    const fileName = event.filename ? event.filename.split('/').pop() : 'unknown file';
    const line = event.lineno || 'unknown line';

    const fullError = `${errorMsg} (${fileName}:${line})`;

    console.error('🚨 Error caught:', fullError);
    if (event.error?.stack) {
      console.error('Stack:', event.error.stack);
    }

    // Store error for debug panel
    window._earlyErrors.push({
      type: 'error',
      message: 'JavaScript Error: ' + fullError,
      stack: event.error?.stack
    });

    // Auto-show debug panel when an error occurs (if SHOW_DEBUG is true)
    if (window.SHOW_DEBUG !== false && !window._debugVisible) {
      if (typeof showDebug === 'function') {
        showDebug();
      }
    }

    // If debug panel is already visible, show immediately
    if (window._debugVisible && typeof debugError === 'function') {
      debugError('JavaScript Error:', fullError);
      if (event.error?.stack) {
        debugError('Stack trace:', event.error.stack);
      }
    }
  });

  // Global handler for unhandled promise rejections
  window.addEventListener('unhandledrejection', function(event) {
    const errorMsg = event.reason?.message || event.reason || 'Unknown promise rejection';

    console.error('🚨 Promise rejection caught:', errorMsg);

    window._earlyErrors.push({
      type: 'error',
      message: 'Unhandled Promise Rejection: ' + errorMsg
    });

    if (window._debugVisible && typeof debugError === 'function') {
      debugError('Unhandled Promise Rejection:', errorMsg);
    }
  });
})();

// Global state flags
window.sensorsEnabled = false;
window.micEnabled = false;
window.soundEnabled = false;
window.gesturesLocked = false;
window.vibrationEnabled = false;
window.speechEnabled = false;
window.nfcEnabled = false;
window.cameraEnabled = false;
window.arEnabled = false;
window.xrSupported = null; // null until isXRSupported() runs; then true/false
window.xrEnabled = false;
window.xrActive = false;
window.torchEnabled = false;
window.torchSupported = false;
window.torchActive = false;
window.torchError = '';
window.torchCapability = undefined;
window.nfcError = '';
window.nfcStatus = 'idle';
window.nfcTagAliases = {};
window.lastNfcMessage = null;
window.lastNfcSerialNumber = null;
window.lastNfcAlias = '';
window.bleSupported = false;
window.bleConnected = false;
window.bleStatus = 'idle';
window.bleError = '';
window.bleDeviceName = '';
window.bleValues = {};
window.shareSupported = false;
window.shareConnected = false;
window.shareStatus = 'idle'; // idle | connecting | connected | error | unsupported
window.shareError = '';
window.shareRoom = '';
window.shareClientId = '';
window.shareIsHost = false;
window.shareKept = false; // true when the server confirmed it keeps this room (the keep option)
window.shareKeptUntil = 0; // ms timestamp when the kept copy is deleted if nothing changes, or 0
window.shareQuiet = false; // true when the server confirmed it will not send other phones' me changes (the quiet option)
window.shareOwned = false; // true in a room that belongs to someone, such as a robot's
window.shareOwner = ''; // the id of that room's owner, or '' while it is not here. Only the owner can have it
window.shared = {};
window.me = {};
window.guests = [];
window.screenAwake = false; // true while keepScreenOn() (or joining a Share room) holds a wake lock
window.geoEnabled = false;
window.geoStatus = 'idle'; // idle | requesting-permission | active | permission-denied | unsupported | secure-context-required | error | stopped
window.geoError = '';
window.lastGeoPosition = null;
window.micLevel = 0;

// Motion data (p5-compatible names, always in DEGREES).
// p5 varies these by angleMode(); three-phone has no angleMode, so rotation
// values are always degrees — the most intuitive default for three.js.
window.rotationX = 0;          // device beta  (front/back tilt, -180..180)
window.rotationY = 0;          // device gamma (left/right tilt, -90..90)
window.rotationZ = 0;          // device alpha (compass heading, 0..360)
window.pRotationX = 0;
window.pRotationY = 0;
window.pRotationZ = 0;
window.accelerationX = 0;      // m/s^2 (matches p5: acceleration * 2)
window.accelerationY = 0;
window.accelerationZ = 0;
window.pAccelerationX = null;  // null until the first devicemotion event
window.pAccelerationY = null;
window.pAccelerationZ = null;
window.rotationRateAlpha = 0;  // deg/s (three-phone extra; p5 has no rotationRate)
window.rotationRateBeta = 0;
window.rotationRateGamma = 0;
window.deviceOrientation = 'portrait';

// Touch data (p5-compatible names). Populated by the touch subsystem at load.
window.touches = [];
window.mouseX = 0;
window.mouseY = 0;
window.pmouseX = 0;
window.pmouseY = 0;

// three-phone version, for feature detection from sketches
window.THREE_PHONE_VERSION = '0.3.0';

// Internal state
let _nfcReader = null;
let _nfcAbortController = null;
let _geoWatchId = null;
// Coarse-by-default (battery-friendly, fast fix). Sketches opt into real GPS via
// setGeoOptions({ enableHighAccuracy: true }) BEFORE calling enableGeo*.
let _geoOpts = { enableHighAccuracy: false, timeout: 30000, maximumAge: 0 };
let _torchStream = null;
let _torchTrack = null;
let _torchVideo = null;
let _bleDevice = null;
let _bleServer = null;
let _bleChars = {};
let _bleProfile = null;
let _bleReconnectTimer = null;
let _bleReconnectAttempt = 0;
let _bleReconnectStopped = false;
let _bleNotifyHandlers = {};
const _BLE_RECONNECT_DELAYS = [1500, 3000, 6000, 12000];
const _BLE_DEFAULT_SERVICE_UUID = '19b10000-e8f2-537e-4f6c-d104768a1214';
const _BLE_VALID_TYPES = new Set([
  'bool', 'int8', 'uint8', 'int16', 'uint16', 'int32', 'uint32',
  'float', 'double', 'string', 'bytes'
]);

// Share (PartyServer multi-user) internals. Same protocol and worker as p5-phone's Share.
// v2: 'batch' messages, and the worker echoes shared patches to their sender.
const _SHARE_PROTOCOL_VERSION = 2;
const _SHARE_RECONNECT_DELAYS = [1500, 3000, 6000, 12000];
// Changes are batched and sent at most this often (ms). A drag that writes me.x and
// me.y every frame is then ~20 messages/s per phone instead of ~120, which keeps a
// class inside the Cloudflare free tier (2M incoming WebSocket messages/day).
const _SHARE_DEFAULT_SEND_INTERVAL = 50;
let _shareProfile = null;
let _shareSocket = null;
let _shareReconnectTimer = null;
let _shareReconnectAttempt = 0;
let _shareReconnectStopped = false;
let _shareApplyingRemote = false;
let _shareSharedRoot = {};
let _shareMeRoot = {};
let _shareGuestsById = new Map();
let _shareReadySent = false;
let _shareOutbox = []; // queued {scope, path, value} ops, in order, not yet sent
let _shareFlushTimer = null;
let _sharePending = new Map(); // shared path -> my sent writes the worker has not echoed yet
let _shareHiddenClosed = false; // socket closed because the page was hidden
let _shareVisibilityBound = false;
let _shareKeptSeen = false; // a welcome said this room is kept (cleared by shareSetup)
let _shareDirect = false; // this server can send an event to one member (welcome.direct)
let _shareListeners = []; // shareOn() listeners: { name, fn }

// Screen wake lock (keepScreenOn(), and joining a Share room)
let _wakeLockSentinel = null;
let _wakeLockWanted = false;
let _wakeLockBound = false;

// The three.js renderer canvas three-phone binds gestures / canvas-touch to.
let _phoneCanvas = null;
// The THREE.WebGLRenderer registered via setPhoneCanvas(renderer). WebXR needs
// the renderer (not just its canvas) to drive renderer.xr.* — stashed lazily.
let _phoneRenderer = null;
// Active WebXR hit-test source (immersive-ar), stored so getXRHitPose() can read
// it each frame. Reset when the session ends.
let _xrHitTestSource = null;
let _xrSession = null;

// Web Audio state (mic metering + audio-context unlock). p5-phone leans on
// p5.sound; three-phone uses the Web Audio API directly and resumes THREE's
// shared audio context so THREE.Audio / PositionalAudio work after the gesture.
let _audioContext = null;
let _micStream = null;
let _micAnalyser = null;
let _micData = null;
let _micRafId = null;

const _gestureLockState = {
  locked: false,
  mode: null,
  target: null,
  listeners: [],
  historyTrapped: false,
  savedHandlers: {},
  appliedStyles: {}
};

function _resetGestureLockState() {
  _gestureLockState.locked = false;
  _gestureLockState.mode = null;
  _gestureLockState.target = null;
  _gestureLockState.listeners = [];
  _gestureLockState.historyTrapped = false;
  _gestureLockState.savedHandlers = {};
  _gestureLockState.appliedStyles = {};
}

function _addTrackedListener(node, type, handler, options) {
  node.addEventListener(type, handler, options);
  _gestureLockState.listeners.push({ node, type, handler, options });
}

function _isPermissionUIElement(target) {
  if (!target) return false;
  return (
    target.id === 'tapOverlay' ||
    (target.closest && target.closest('#tapOverlay')) ||
    target.id === 'permissionButton' ||
    target.id === 'permissionStatus' ||
    target.id === 'permissionBanner' ||
    target.id === 'permissionHint' ||
    (target.closest && (target.closest('#permissionButton') ||
      target.closest('#permissionStatus') ||
      target.closest('#permissionBanner')))
  );
}

// =========================================
// THREE.JS CANVAS DISCOVERY
// three-phone needs to know which <canvas> your renderer draws to, so it can
// bind gesture-blocking and canvas-first-touch permissions to it.
// =========================================

/**
 * Tell three-phone which canvas (or renderer) to treat as the sketch canvas.
 * Pass a THREE.WebGLRenderer, an HTMLCanvasElement, or a CSS selector string.
 * Optional — three-phone auto-detects the three.js canvas otherwise.
 */
function setPhoneCanvas(rendererOrCanvas) {
  if (!rendererOrCanvas) return null;
  if (rendererOrCanvas.domElement instanceof HTMLCanvasElement) {
    _phoneCanvas = rendererOrCanvas.domElement;
    // A renderer was passed — keep it around so the WebXR helpers can reach
    // renderer.xr.* without asking the sketch for it again.
    _phoneRenderer = rendererOrCanvas;
  } else if (rendererOrCanvas instanceof HTMLCanvasElement) {
    _phoneCanvas = rendererOrCanvas;
  } else if (typeof rendererOrCanvas === 'string') {
    _phoneCanvas = document.querySelector(rendererOrCanvas);
  }
  return _phoneCanvas;
}

/**
 * Find the three.js renderer canvas. Preference order:
 *   1. a canvas registered via setPhoneCanvas()
 *   2. a canvas tagged by three.js WebGLRenderer (data-engine="three.js ...")
 *   3. the first <canvas> in the document
 */
function _findThreeCanvas() {
  if (_phoneCanvas && document.body && document.body.contains(_phoneCanvas)) {
    return _phoneCanvas;
  }
  const tagged = document.querySelector('canvas[data-engine^="three.js"]');
  if (tagged) return tagged;
  return document.querySelector('canvas') || null;
}

// =========================================
// DEVICE DETECTION (mobile vs desktop)
// Same checks as p5-phone's _isMobileDevice(), so window.isMobile /
// window.isDesktop mean the same thing in both libraries.
// =========================================

let _isMobileCached;

/**
 * Best-effort mobile-device detection. Combines user-agent, touch, and pointer
 * signals; evaluated once and cached.
 * @returns {boolean}
 */
function _isMobileDevice() {
  if (_isMobileCached !== undefined) return _isMobileCached;
  let mobile = false;
  try {
    const ua = (navigator.userAgent || '').toLowerCase();
    // Classic mobile UA tokens.
    if (/android|iphone|ipod|blackberry|iemobile|opera mini|mobile|windows phone/i.test(ua)) {
      mobile = true;
    }
    // iPadOS 13+ reports as Mac desktop UA but has touch.
    if (!mobile && /mac/i.test(ua) && navigator.maxTouchPoints > 1) {
      mobile = true;
    }
    // Coarse primary pointer (finger, not mouse).
    if (!mobile && window.matchMedia && window.matchMedia('(pointer: coarse)').matches) {
      mobile = true;
    }
    // Touch-only device with no fine pointer.
    if (!mobile && navigator.maxTouchPoints > 0 && window.matchMedia &&
        !window.matchMedia('(any-pointer: fine)').matches) {
      mobile = true;
    }
  } catch (e) {
    mobile = false;
  }
  _isMobileCached = mobile;
  return mobile;
}

// =========================================
// PUBLIC API - CALL THESE FROM YOUR SKETCH
// =========================================

/**
 * Lock mobile gestures to prevent browser interference
 * Call this in your setup() function
 * @param {Object} [options]
 * @param {'fullscreen'|'embedded'} [options.mode='fullscreen']
 * @param {HTMLElement} [options.element] - Canvas or container for embedded mode
 * @param {boolean} [options.warnBeforeLeave=false]
 * @param {boolean} [options.trapHistory] - Defaults to true in fullscreen mode
 */
function lockGestures(options = {}) {
  if (window.gesturesLocked) {
    unlockGestures();
  }

  const mode = options.mode === 'embedded' ? 'embedded' : 'fullscreen';
  const warnBeforeLeave = options.warnBeforeLeave === true;
  const trapHistory = options.trapHistory !== undefined
    ? options.trapHistory
    : mode === 'fullscreen';

  let target = options.element || null;
  if (mode === 'embedded') {
    if (!target) {
      target = _findThreeCanvas();
    }
    if (!target) {
      console.warn('three-phone: lockGestures embedded mode requires a canvas element. Falling back to document.');
      target = document;
    }
  }

  console.log(`🔒 Locking mobile gestures (${mode})...`);

  _gestureLockState.locked = true;
  _gestureLockState.mode = mode;
  _gestureLockState.target = target;

  if (mode === 'embedded') {
    _lockGesturesEmbedded(target);
  } else {
    _lockGesturesFullscreen({ warnBeforeLeave, trapHistory });
  }

  window.gesturesLocked = true;
  console.log('✅ Mobile gestures locked');
}

/**
 * Remove gesture blocking listeners and restore saved handlers
 */
function unlockGestures() {
  if (!_gestureLockState.locked && !window.gesturesLocked) return;

  _gestureLockState.listeners.forEach(({ node, type, handler, options }) => {
    node.removeEventListener(type, handler, options);
  });

  if (_gestureLockState.savedHandlers.onpopstate !== undefined) {
    window.onpopstate = _gestureLockState.savedHandlers.onpopstate;
  }

  if (_gestureLockState.savedHandlers.oncontextmenu !== undefined) {
    window.oncontextmenu = _gestureLockState.savedHandlers.oncontextmenu;
  }

  if (_gestureLockState.target && _gestureLockState.appliedStyles.touchAction !== undefined) {
    _gestureLockState.target.style.touchAction = _gestureLockState.appliedStyles.touchAction;
  }

  _resetGestureLockState();
  window.gesturesLocked = false;
  console.log('🔓 Mobile gestures unlocked');
}

/**
 * Enable gyroscope with a button interface
 */
function enableGyroButton(buttonText = 'ENABLE MOTION SENSORS', statusText = 'Requesting motion sensors...') {
  _createPermissionButton(buttonText, statusText, async () => {
    await _requestMotionPermissions();
    console.log('✅ Gyroscope enabled via button');
  });
}

/**
 * Enable gyroscope with tap-to-start
 */
function enableGyroTap(message = 'Tap screen to enable motion sensors') {
  _createTapToEnable(message, async () => {
    await _requestMotionPermissions();
    console.log('✅ Gyroscope enabled via tap');
  });
}

/**
 * Enable microphone with a button interface
 */
function enableMicButton(buttonText = 'ENABLE MICROPHONE', statusText = 'Requesting microphone access...') {
  _createPermissionButton(buttonText, statusText, async () => {
    await _requestMicrophonePermissions();
    console.log('✅ Microphone enabled via button');
  });
}

/**
 * Enable microphone with tap-to-start
 */
function enableMicTap(message = 'Tap screen to enable microphone') {
  _createTapToEnable(message, async () => {
    await _requestMicrophonePermissions();
    console.log('✅ Microphone enabled via tap');
  });
}

/**
 * Enable sound output with a button interface
 */
function enableSoundButton(buttonText = 'ENABLE SOUND', statusText = 'Enabling audio...') {
  _createPermissionButton(buttonText, statusText, async () => {
    await _requestSoundOutput();
    console.log('✅ Sound output enabled via button');
  });
}

/**
 * Enable sound output with tap-to-start
 */
function enableSoundTap(message = 'Tap screen to enable sound') {
  _createTapToEnable(message, async () => {
    await _requestSoundOutput();
    console.log('✅ Sound output enabled via tap');
  });
}

/**
 * Enable speech recognition with tap-to-start.
 * This only unlocks the audio context; create your own SpeechRecognition object.
 */
function enableSpeechTap(message = 'Tap to enable speech recognition') {
  _createTapToEnable(message, async () => {
    await _requestSpeechPermission();
    console.log('✅ Speech recognition enabled via tap');
  });
}

/**
 * Enable speech recognition with a button interface.
 */
function enableSpeechButton(buttonText = 'ENABLE SPEECH RECOGNITION', statusText = 'Enabling speech recognition...') {
  _createPermissionButton(buttonText, statusText, async () => {
    await _requestSpeechPermission();
    console.log('✅ Speech recognition enabled via button');
  });
}

/**
 * Enable vibration motor with a button interface (Android only).
 */
function enableVibrationButton(buttonText = 'ENABLE VIBRATION', statusText = 'Enabling vibration...') {
  _createPermissionButton(buttonText, statusText, async () => {
    await _requestVibrationPermission();
    console.log('✅ Vibration enabled via button');
  });
}

/**
 * Enable vibration motor with tap-to-start (Android only).
 */
function enableVibrationTap(message = 'Tap screen to enable vibration') {
  _createTapToEnable(message, async () => {
    await _requestVibrationPermission();
    console.log('✅ Vibration enabled via tap');
  });
}

/**
 * Enable camera torch/flashlight with a button interface (Android Chrome, HTTPS).
 */
function enableTorchButton(buttonText = 'ENABLE FLASHLIGHT', statusText = 'Starting flashlight...') {
  _createPermissionButton(buttonText, statusText, async () => {
    await _requestTorchPermission();
    console.log('✅ Torch enabled via button');
  });
}

/**
 * Enable camera torch/flashlight with tap-to-start.
 */
function enableTorchTap(message = 'Tap screen to enable flashlight') {
  _createTapToEnable(message, async () => {
    await _requestTorchPermission();
    console.log('✅ Torch enabled via tap');
  });
}

const enableFlashlightButton = enableTorchButton;
const enableFlashlightTap = enableTorchTap;

/**
 * Enable NFC tag reading with a button interface (Android Chrome 89+).
 */
function enableNfcButton(buttonText = 'ENABLE NFC', statusText = 'Enabling NFC...') {
  _createPermissionButton(buttonText, statusText, async () => {
    await _requestNfcPermission();
    console.log('✅ NFC enabled via button');
  });
}

/**
 * Enable NFC tag reading with tap-to-start (Android Chrome 89+).
 */
function enableNfcTap(message = 'Tap screen to enable NFC') {
  _createTapToEnable(message, async () => {
    await _requestNfcPermission();
    console.log('✅ NFC enabled via tap');
  });
}

/**
 * Enable GPS/geolocation with a button interface (HTTPS required).
 */
function enableGeoButton(buttonText = 'ENABLE LOCATION', statusText = 'Enabling GPS...') {
  _createPermissionButton(buttonText, statusText, async () => {
    await _requestGeoPermission();
    console.log('✅ GPS enabled via button');
  });
}

/**
 * Enable GPS/geolocation with tap-to-start (HTTPS required).
 */
function enableGeoTap(message = 'Tap screen to enable GPS') {
  _createTapToEnable(message, async () => {
    await _requestGeoPermission();
    console.log('✅ GPS enabled via tap');
  });
}

/**
 * Enable both motion sensors and microphone with a button interface.
 */
function enableAllButton(buttonText = 'ENABLE MOTION & MICROPHONE', statusText = 'Requesting permissions...') {
  _createPermissionButton(buttonText, statusText, async () => {
    await _requestMotionPermissionsCore();
    await _requestMicrophonePermissionsCore();
    _notifySketchReady();
    console.log('✅ Motion sensors and microphone enabled via button');
  });
}

/**
 * Enable both motion sensors and microphone with tap-to-start.
 */
function enableAllTap(message = 'Tap screen to enable motion sensors & microphone') {
  _createTapToEnable(message, async () => {
    await _requestMotionPermissionsCore();
    await _requestMicrophonePermissionsCore();
    _notifySketchReady();
    console.log('✅ Motion sensors and microphone enabled via tap');
  });
}

// =========================================
// MAGIC-WINDOW AR SUGAR — enableAR*()
// Sensor-fused "hold the phone up and look through it" AR needs the same two
// permissions every time: camera (the live feed behind the scene) + motion
// sensors (to steer the camera). These wrappers ask for both in one gesture, so
// sketches don't have to remember the pair. Not to be confused with WebXR
// (enableXR*), which enters the OS-level immersive-ar session.
// =========================================

/**
 * Enable magic-window AR (camera + motion sensors) with tap-to-start.
 */
function enableARTap(message = 'Tap to start AR') {
  enablePermissionsTap(['camera', 'sensors'], message);
}

/**
 * Enable magic-window AR (camera + motion sensors) with a button interface.
 */
function enableARButton(text = 'START AR', statusText) {
  enablePermissionsButton(['camera', 'sensors'], text, statusText);
}

/**
 * Enable magic-window AR (camera + motion sensors) on first canvas touch.
 */
function enableARCanvas(message = 'Tap to start AR') {
  enablePermissionsCanvas(['camera', 'sensors'], message);
}

/**
 * Enable magic-window AR (camera + motion sensors) with a banner.
 */
function enableARBanner(message = 'Tap to start AR', position = 'top') {
  enablePermissionsBanner(['camera', 'sensors'], message, position);
}

/**
 * Enable magic-window AR (camera + motion sensors) bound to a custom element.
 */
function enableAROn(selector) {
  enablePermissionsOn(selector, ['camera', 'sensors']);
}

/**
 * Enable any combination of hardware permissions with tap-to-start.
 * @param {string|string[]} permissions - e.g. ['sensors', 'mic', 'camera']
 * @param {string} message - Tap overlay message
 */
function enablePermissionsTap(permissions, message = 'Tap screen to enable hardware') {
  _createTapToEnable(message, async () => {
    const enabledPermissions = await _requestPermissionsCore(permissions);
    _notifySketchReady();
    console.log('Hardware permissions enabled via tap:', enabledPermissions);
  });
}

/**
 * Enable any combination of hardware permissions with a button interface.
 */
function enablePermissionsButton(permissions, buttonText = 'ENABLE HARDWARE', statusText = 'Requesting permissions...') {
  _createPermissionButton(buttonText, statusText, async () => {
    const enabledPermissions = await _requestPermissionsCore(permissions);
    _notifySketchReady();
    console.log('Hardware permissions enabled via button:', enabledPermissions);
  });
}

// =========================================
// CANVAS-FIRST-TOUCH — enableXxxCanvas()
// Permissions fire on the user's first touch/click on the three.js canvas.
// =========================================

function enableGyroCanvas(message = 'Touch to start') {
  _createCanvasToEnable(message, async () => {
    await _requestMotionPermissions();
    console.log('✅ Gyroscope enabled via canvas touch');
  });
}

function enableMicCanvas(message = 'Touch to start') {
  _createCanvasToEnable(message, async () => {
    await _requestMicrophonePermissions();
    console.log('✅ Microphone enabled via canvas touch');
  });
}

function enableSoundCanvas(message = 'Touch to start') {
  _createCanvasToEnable(message, async () => {
    await _requestSoundOutput();
    console.log('✅ Sound output enabled via canvas touch');
  });
}

function enableSpeechCanvas(message = 'Touch to start') {
  _createCanvasToEnable(message, async () => {
    await _requestSpeechPermission();
    console.log('✅ Speech recognition enabled via canvas touch');
  });
}

function enableVibrationCanvas(message = 'Touch to start') {
  _createCanvasToEnable(message, async () => {
    await _requestVibrationPermission();
    console.log('✅ Vibration enabled via canvas touch');
  });
}

function enableTorchCanvas(message = 'Touch to start') {
  _createCanvasToEnable(message, async () => {
    await _requestTorchPermission();
    console.log('✅ Torch enabled via canvas touch');
  });
}

const enableFlashlightCanvas = enableTorchCanvas;

function enableNfcCanvas(message = 'Touch to start') {
  _createCanvasToEnable(message, async () => {
    await _requestNfcPermission();
    console.log('✅ NFC enabled via canvas touch');
  });
}

function enableGeoCanvas(message = 'Touch to start') {
  _createCanvasToEnable(message, async () => {
    await _requestGeoPermission();
    console.log('✅ GPS enabled via canvas touch');
  });
}

function enableAllCanvas(message = 'Touch to start') {
  _createCanvasToEnable(message, async () => {
    await _requestMotionPermissionsCore();
    await _requestMicrophonePermissionsCore();
    _notifySketchReady();
    console.log('✅ Motion sensors and microphone enabled via canvas touch');
  });
}

/**
 * Enable camera with tap-to-start.
 */
function enableCameraTap(message = 'Tap screen to enable camera') {
  _createTapToEnable(message, async () => {
    await _requestCameraPermission();
    console.log('✅ Camera enabled via tap');
  });
}

/**
 * Enable camera with a button interface.
 */
function enableCameraButton(buttonText = 'ENABLE CAMERA', statusText = 'Requesting camera...') {
  _createPermissionButton(buttonText, statusText, async () => {
    await _requestCameraPermission();
    console.log('✅ Camera enabled via button');
  });
}

function enableCameraCanvas(message = 'Touch to start') {
  _createCanvasToEnable(message, async () => {
    await _requestCameraPermission();
    console.log('✅ Camera enabled via canvas touch');
  });
}

function enablePermissionsCanvas(permissions, message = 'Touch to start') {
  _createCanvasToEnable(message, async () => {
    const enabledPermissions = await _requestPermissionsCore(permissions);
    _notifySketchReady();
    console.log('Hardware permissions enabled via canvas touch:', enabledPermissions);
  });
}

// =========================================
// BANNER UI — enableXxxBanner()
// =========================================

function enableGyroBanner(message = 'Tap to enable motion sensors', position = 'top') {
  _createBannerToEnable(message, position, async () => {
    await _requestMotionPermissions();
    console.log('✅ Gyroscope enabled via banner');
  });
}

function enableMicBanner(message = 'Tap to enable microphone', position = 'top') {
  _createBannerToEnable(message, position, async () => {
    await _requestMicrophonePermissions();
    console.log('✅ Microphone enabled via banner');
  });
}

function enableSoundBanner(message = 'Tap to enable sound', position = 'top') {
  _createBannerToEnable(message, position, async () => {
    await _requestSoundOutput();
    console.log('✅ Sound output enabled via banner');
  });
}

function enableSpeechBanner(message = 'Tap to enable speech recognition', position = 'top') {
  _createBannerToEnable(message, position, async () => {
    await _requestSpeechPermission();
    console.log('✅ Speech recognition enabled via banner');
  });
}

function enableVibrationBanner(message = 'Tap to enable vibration', position = 'top') {
  _createBannerToEnable(message, position, async () => {
    await _requestVibrationPermission();
    console.log('✅ Vibration enabled via banner');
  });
}

function enableTorchBanner(message = 'Tap to enable flashlight', position = 'top') {
  _createBannerToEnable(message, position, async () => {
    await _requestTorchPermission();
    console.log('✅ Torch enabled via banner');
  });
}

const enableFlashlightBanner = enableTorchBanner;

function enableNfcBanner(message = 'Tap to enable NFC', position = 'top') {
  _createBannerToEnable(message, position, async () => {
    await _requestNfcPermission();
    console.log('✅ NFC enabled via banner');
  });
}

function enableGeoBanner(message = 'Tap to enable GPS', position = 'top') {
  _createBannerToEnable(message, position, async () => {
    await _requestGeoPermission();
    console.log('✅ GPS enabled via banner');
  });
}

function enableAllBanner(message = 'Tap to enable sensors & microphone', position = 'top') {
  _createBannerToEnable(message, position, async () => {
    await _requestMotionPermissionsCore();
    await _requestMicrophonePermissionsCore();
    _notifySketchReady();
    console.log('✅ Motion sensors and microphone enabled via banner');
  });
}

function enableCameraBanner(message = 'Tap to enable camera', position = 'top') {
  _createBannerToEnable(message, position, async () => {
    await _requestCameraPermission();
    console.log('✅ Camera enabled via banner');
  });
}

function enablePermissionsBanner(permissions, message = 'Tap to enable hardware', position = 'top') {
  _createBannerToEnable(message, position, async () => {
    const enabledPermissions = await _requestPermissionsCore(permissions);
    _notifySketchReady();
    console.log('Hardware permissions enabled via banner:', enabledPermissions);
  });
}

// =========================================
// CUSTOM ELEMENT BINDING — enableXxxOn()
// =========================================

function enableGyroOn(selector) {
  _bindPermissionTo(selector, async () => {
    await _requestMotionPermissions();
    console.log('✅ Gyroscope enabled via custom element');
  });
}

function enableMicOn(selector) {
  _bindPermissionTo(selector, async () => {
    await _requestMicrophonePermissions();
    console.log('✅ Microphone enabled via custom element');
  });
}

function enableSoundOn(selector) {
  _bindPermissionTo(selector, async () => {
    await _requestSoundOutput();
    console.log('✅ Sound output enabled via custom element');
  });
}

function enableSpeechOn(selector) {
  _bindPermissionTo(selector, async () => {
    await _requestSpeechPermission();
    console.log('✅ Speech recognition enabled via custom element');
  });
}

function enableVibrationOn(selector) {
  _bindPermissionTo(selector, async () => {
    await _requestVibrationPermission();
    console.log('✅ Vibration enabled via custom element');
  });
}

function enableTorchOn(selector) {
  _bindPermissionTo(selector, async () => {
    await _requestTorchPermission();
    console.log('✅ Torch enabled via custom element');
  });
}

const enableFlashlightOn = enableTorchOn;

function enableNfcOn(selector) {
  _bindPermissionTo(selector, async () => {
    await _requestNfcPermission();
    console.log('✅ NFC enabled via custom element');
  });
}

function enableGeoOn(selector) {
  _bindPermissionTo(selector, async () => {
    await _requestGeoPermission();
    console.log('✅ GPS enabled via custom element');
  });
}

function _bleConnectFromUI(source) {
  if (!_bleProfile) {
    debugWarn('Call bleSetup() in setup() before connecting.');
    return;
  }
  bleConnect().then(() => {
    console.log('✅ BLE connect initiated via ' + source);
  }).catch(() => {});
}

function enableBleButton(options = {}) {
  const label = options.label || 'Connect device';
  const status = options.statusText || 'Connecting...';
  _createPermissionButton(label, status, () => {
    _bleConnectFromUI('button');
  });
}

function enableBleTap(options = {}) {
  const message = options.label || options.message || 'Tap to connect Bluetooth device';
  _createTapToEnable(message, () => {
    _bleConnectFromUI('tap');
  });
}

function enableBleCanvas(options = {}) {
  const message = options.label || options.message || 'Touch to connect';
  _createCanvasToEnable(message, () => {
    _bleConnectFromUI('canvas');
  });
}

function enableBleBanner(options = {}) {
  const message = options.label || options.message || 'Tap to connect Bluetooth';
  const position = options.position || 'top';
  _createBannerToEnable(message, position, () => {
    _bleConnectFromUI('banner');
  });
}

function enableBleOn(selector) {
  _bindPermissionTo(selector, () => {
    _bleConnectFromUI('custom element');
  });
}

// enableShare*('Tap to join') works like the other enable* helpers; an options object
// ({ label, statusText, position, ... }) is also accepted.
function _shareUiOptions(options) {
  if (typeof options === 'string') return { label: options };
  return options && typeof options === 'object' ? options : {};
}

function _shareConnectFromUI(source) {
  if (!_shareProfile) {
    debugWarn('Call shareSetup() before connecting.');
    return;
  }
  shareConnect().then(() => {
    console.log('✅ Share connect initiated via ' + source);
  }).catch(() => {});
  // Like every other enable* helper, the join tap runs userSetupComplete().
  _notifySketchReady();
}

function enableShareButton(options = {}) {
  options = _shareUiOptions(options);
  const label = options.label || 'Join room';
  const status = options.statusText || 'Connecting...';
  _createPermissionButton(label, status, () => {
    _shareConnectFromUI('button');
  });
}

function enableShareTap(options = {}) {
  options = _shareUiOptions(options);
  const message = options.label || options.message || 'Tap to join shared room';
  _createTapToEnable(message, () => {
    _shareConnectFromUI('tap');
  });
}

function enableShareCanvas(options = {}) {
  options = _shareUiOptions(options);
  const message = options.label || options.message || 'Touch to join room';
  _createCanvasToEnable(message, () => {
    _shareConnectFromUI('canvas');
  });
}

function enableShareBanner(options = {}) {
  options = _shareUiOptions(options);
  const message = options.label || options.message || 'Tap to join shared room';
  const position = options.position || 'top';
  _createBannerToEnable(message, position, () => {
    _shareConnectFromUI('banner');
  });
}

function enableShareOn(selector) {
  _bindPermissionTo(selector, () => {
    _shareConnectFromUI('custom element');
  });
}

function enableAllOn(selector) {
  _bindPermissionTo(selector, async () => {
    await _requestMotionPermissionsCore();
    await _requestMicrophonePermissionsCore();
    _notifySketchReady();
    console.log('✅ Motion sensors and microphone enabled via custom element');
  });
}

function enableCameraOn(selector) {
  _bindPermissionTo(selector, async () => {
    await _requestCameraPermission();
    console.log('✅ Camera enabled via custom element');
  });
}

function enablePermissionsOn(selector, permissions) {
  _bindPermissionTo(selector, async () => {
    const enabledPermissions = await _requestPermissionsCore(permissions);
    _notifySketchReady();
    console.log('Hardware permissions enabled via custom element:', enabledPermissions);
  });
}

/**
 * Trigger vibration on device.
 * @param {number|number[]} pattern - Duration in ms or [vibrate, pause, vibrate, ...]
 */
function vibrate(pattern) {
  if (!window.vibrationEnabled) {
    console.warn('⚠️ Vibration not enabled. Call enableVibrationTap() or enableVibrationButton() first.');
    return false;
  }

  if (!navigator.vibrate) {
    console.warn('⚠️ Vibration API not supported on this device');
    return false;
  }

  return navigator.vibrate(pattern);
}

/**
 * Stop any ongoing vibration
 */
function stopVibration() {
  if (navigator.vibrate) {
    navigator.vibrate(0);
  }
}

/**
 * Check whether the current torch stream reports controllable torch support.
 */
function isTorchSupported() {
  return !!window.torchSupported;
}

/**
 * Set camera torch/flashlight state. Starts a rear camera stream if needed.
 * @param {boolean} enabled - true to turn on, false to turn off
 * @returns {Promise<boolean>}
 */
async function setTorch(enabled) {
  try {
    window.torchError = '';

    if (!_torchTrack || _torchTrack.readyState !== 'live') {
      await _requestTorchPermissionCore();
    }

    if (!_torchTrack || _torchTrack.readyState !== 'live') {
      window.torchError = 'No live rear camera track is available for torch control.';
      return false;
    }

    await _torchTrack.applyConstraints({ advanced: [{ torch: !!enabled }] });
    window.torchActive = !!enabled;
    _refreshTorchState();
    return true;
  } catch (error) {
    window.torchError = error && error.message ? error.message : String(error);
    console.warn('⚠️ Torch control failed:', error);
    if (_debugVisible) {
      debugWarn('Torch control failed: ' + window.torchError);
    }
    return false;
  }
}

function torchOn() {
  return setTorch(true);
}

function torchOff() {
  return setTorch(false);
}

function toggleTorch() {
  return setTorch(!window.torchActive);
}

const flashlightOn = torchOn;
const flashlightOff = torchOff;
const toggleFlashlight = toggleTorch;
const setFlashlight = setTorch;

/**
 * Turn the torch off and release the internal camera stream.
 */
async function stopTorch() {
  if (_torchTrack && _torchTrack.readyState === 'live') {
    try {
      await _torchTrack.applyConstraints({ advanced: [{ torch: false }] });
    } catch (error) {
      window.torchError = error && error.message ? error.message : String(error);
    }
  }

  if (_torchStream) {
    _torchStream.getTracks().forEach(track => track.stop());
  }

  if (_torchVideo) {
    _torchVideo.pause();
    _torchVideo.srcObject = null;
  }

  _torchStream = null;
  _torchTrack = null;
  _torchVideo = null;
  window.torchEnabled = false;
  window.torchSupported = false;
  window.torchActive = false;
  window.torchCapability = undefined;
}

const stopFlashlight = stopTorch;

/**
 * Stop NFC scanning
 */
function stopNfc() {
  if (_nfcAbortController) {
    _nfcAbortController.abort();
    _nfcAbortController = null;
  }
  _nfcReader = null;
  window.nfcEnabled = false;
  window.nfcStatus = 'stopped';
  console.log('NFC scanning stopped');
}

// =========================================
// GPS / GEOLOCATION (navigator.geolocation)
// Cross-platform. HTTPS required. Coarse-by-default.
// =========================================

/**
 * Stop GPS watch and release the position subscription.
 */
function stopGeo() {
  if (_geoWatchId !== null && typeof navigator !== 'undefined' && 'geolocation' in navigator) {
    try { navigator.geolocation.clearWatch(_geoWatchId); } catch (e) { /* ignore */ }
  }
  _geoWatchId = null;
  window.geoEnabled = false;
  window.geoStatus = 'stopped';
  console.log('GPS watch stopped');
}

/**
 * Update GPS options. Call BEFORE enableGeo* for the options to apply.
 * Defaults: { enableHighAccuracy: false, timeout: 30000, maximumAge: 0 }
 */
function setGeoOptions(opts) {
  if (opts && typeof opts === 'object') {
    if (typeof opts.enableHighAccuracy === 'boolean') _geoOpts.enableHighAccuracy = opts.enableHighAccuracy;
    if (typeof opts.timeout === 'number') _geoOpts.timeout = opts.timeout;
    if (typeof opts.maximumAge === 'number') _geoOpts.maximumAge = opts.maximumAge;
  }
  return _geoOpts;
}

/**
 * Return the most recent normalized position synchronously, or null.
 */
function getGeoPosition() {
  return window.lastGeoPosition;
}

/**
 * Great-circle distance between two lat/lon points (Haversine).
 * units: 'm' (meters, default), 'km', or 'mi'.
 */
function geoDistance(lat1, lon1, lat2, lon2, units) {
  const R = units === 'km' ? 6371 : (units === 'mi' ? 3959 : 6371000);
  const toRad = Math.PI / 180;
  const dLat = (lat2 - lat1) * toRad;
  const dLon = (lon2 - lon1) * toRad;
  const a = Math.sin(dLat / 2) * Math.sin(dLat / 2) +
            Math.cos(lat1 * toRad) * Math.cos(lat2 * toRad) *
            Math.sin(dLon / 2) * Math.sin(dLon / 2);
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

/**
 * Point-in-geofence test via ray casting (pnpoly).
 * polygon: array of { lat, lon } vertices. point: { lat, lon }.
 */
function geoInPolygon(polygon, point) {
  if (!Array.isArray(polygon) || polygon.length < 3 || !point) return false;
  const px = point.lon;
  const py = point.lat;
  let inside = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const xi = polygon[i].lon, yi = polygon[i].lat;
    const xj = polygon[j].lon, yj = polygon[j].lat;
    const intersect = ((yi > py) !== (yj > py)) &&
      (px < (xj - xi) * (py - yi) / ((yj - yi) || 1e-15) + xi);
    if (intersect) inside = !inside;
  }
  return inside;
}

/**
 * Normalize a GeolocationPosition DOM object into a plain object.
 */
function _normalizeGeoPosition(position) {
  const c = position.coords;
  return {
    latitude: c.latitude,
    longitude: c.longitude,
    accuracy: c.accuracy,
    altitude: c.altitude,
    altitudeAccuracy: c.altitudeAccuracy,
    heading: c.heading,
    speed: c.speed,
    timestamp: position.timestamp
  };
}

function _handleGeoPosition(position) {
  const normalized = _normalizeGeoPosition(position);
  window.lastGeoPosition = normalized;
  window.geoStatus = 'active';
  window.geoError = '';
  window.geoEnabled = true;
  if (typeof geoRead === 'function') {
    try { geoRead(normalized); } catch (e) { console.error('geoRead callback error:', e); }
  }
  if (_debugVisible) {
    debug('GPS: ' + normalized.latitude.toFixed(5) + ', ' + normalized.longitude.toFixed(5) + ' ±' + Math.round(normalized.accuracy) + 'm');
  }
}

function _handleGeoError(error, isStream) {
  // PositionError.code: 1=PERMISSION_DENIED, 2=POSITION_UNAVAILABLE, 3=TIMEOUT
  if (error && error.code === 1) {
    window.geoStatus = 'permission-denied';
    window.geoError = 'Location permission denied. Check browser site settings and OS-level Location Services (iOS: Settings → Privacy & Security → Location Services → Safari; Android: Settings → Location).';
    if (_debugVisible) debugWarn('GPS permission denied');
  } else if (error && error.code === 3) {
    if (!window.lastGeoPosition) {
      window.geoStatus = 'error';
      window.geoError = 'GPS timeout. Cold start can take 5-30s — try again, preferably outdoors.';
    }
    if (_debugVisible) debugWarn('GPS timeout (cold start can take 5-30s)');
  } else {
    window.geoStatus = 'error';
    window.geoError = (error && error.message)
      ? 'Location unavailable: ' + error.message + '. Move outdoors or retry.'
      : 'Location unavailable. Move outdoors or retry.';
    if (_debugVisible) debugWarn('GPS error: ' + (error && error.message ? error.message : 'unavailable'));
  }
  if (error && error.code !== 3) {
    window.geoEnabled = false;
  }
  if (typeof onGeoError === 'function') {
    try { onGeoError(error); } catch (e) { console.error('onGeoError callback error:', e); }
  }
}

async function _requestGeoPermissionCore() {
  try {
    if (window.geoEnabled && _geoWatchId !== null) {
      return true;
    }
    window.geoError = '';

    if (typeof window !== 'undefined' && window.isSecureContext === false) {
      console.warn('⚠️ GPS requires HTTPS (or localhost). Blocked on insecure origins.');
      window.geoEnabled = false;
      window.geoStatus = 'secure-context-required';
      window.geoError = 'GPS requires HTTPS. Serve this sketch from an HTTPS URL, not plain HTTP.';
      if (_debugVisible) debugWarn('GPS requires HTTPS');
      return false;
    }

    if (typeof navigator === 'undefined' || !('geolocation' in navigator)) {
      console.warn('⚠️ Geolocation API not supported on this device/browser');
      window.geoEnabled = false;
      window.geoStatus = 'unsupported';
      window.geoError = 'Geolocation is not supported in this browser.';
      if (_debugVisible) debugWarn('Geolocation not supported');
      return false;
    }

    window.geoStatus = 'requesting-permission';

    await new Promise((resolve, reject) => {
      navigator.geolocation.getCurrentPosition(resolve, reject, _geoOpts);
    }).then(_handleGeoPosition, (err) => { throw err; });

    _geoWatchId = navigator.geolocation.watchPosition(_handleGeoPosition, (err) => {
      _handleGeoError(err, true);
    }, _geoOpts);

    console.log('✅ GPS watch active');
    return true;

  } catch (error) {
    _handleGeoError(error, false);
    return false;
  }
}

function _normalizeNfcText(value) {
  return value == null ? '' : String(value).trim();
}

function _normalizeNfcTagId(serialNumber) {
  return _normalizeNfcText(serialNumber).toLowerCase();
}

function _nfcTextMatches(firstValue, secondValue) {
  const firstText = _normalizeNfcText(firstValue).toLowerCase();
  const secondText = _normalizeNfcText(secondValue).toLowerCase();
  return firstText !== '' && firstText === secondText;
}

/**
 * Give an NFC tag a human-friendly alias. Empty alias removes the stored name.
 */
function setNfcTagAlias(serialNumber, alias) {
  const tagId = _normalizeNfcTagId(serialNumber);
  const tagAlias = _normalizeNfcText(alias);

  if (!tagId) {
    console.warn('three-phone: setNfcTagAlias() needs an NFC serial number');
    return '';
  }

  if (!tagAlias) {
    delete window.nfcTagAliases[tagId];
  } else {
    window.nfcTagAliases[tagId] = tagAlias;
  }

  if (_normalizeNfcTagId(window.lastNfcSerialNumber) === tagId) {
    window.lastNfcAlias = tagAlias;
    if (window.lastNfcMessage) {
      window.lastNfcMessage.alias = tagAlias;
    }
  }

  return tagAlias;
}

/**
 * Get the human-friendly alias for an NFC tag serial number.
 */
function getNfcTagAlias(serialNumber = window.lastNfcSerialNumber) {
  const tagId = _normalizeNfcTagId(serialNumber);
  return tagId ? (window.nfcTagAliases[tagId] || '') : '';
}

/**
 * Check whether the most recently read NFC tag matches an alias or serial number.
 */
function isNfcTag(aliasOrSerialNumber, serialNumber = window.lastNfcSerialNumber) {
  const tagId = _normalizeNfcTagId(serialNumber);
  const targetText = _normalizeNfcText(aliasOrSerialNumber);

  if (!tagId || !targetText) {
    return false;
  }

  if (tagId === _normalizeNfcTagId(targetText)) {
    return true;
  }

  return _nfcTextMatches(getNfcTagAlias(serialNumber), targetText);
}

// =========================================
// INTERNAL PERMISSION HANDLERS
// =========================================

// Core permission logic (without notification) — used by combo functions.
async function _requestMotionPermissionsCore() {
  try {
    // Request motion sensor permissions (iOS 13+)
    if (typeof DeviceOrientationEvent !== 'undefined' &&
        typeof DeviceOrientationEvent.requestPermission === 'function') {

      const orientationPermission = await DeviceOrientationEvent.requestPermission();
      console.log('Orientation permission:', orientationPermission);

      if (typeof DeviceMotionEvent !== 'undefined' &&
          typeof DeviceMotionEvent.requestPermission === 'function') {
        const motionPermission = await DeviceMotionEvent.requestPermission();
        console.log('Motion permission:', motionPermission);
      }
    }

    _installMotionListeners();
    window.sensorsEnabled = true;

  } catch (error) {
    console.error('Motion sensor permission error:', error);
    if (_debugVisible) {
      debugError('Motion sensor permission error:', error);
    }
    // Enable anyway for non-iOS devices (Android doesn't require requestPermission)
    _installMotionListeners();
    window.sensorsEnabled = true;
  }
}

// =========================================
// AUDIO: microphone level + sound/speech unlock (Web Audio)
// =========================================

/**
 * Get (lazily create) the shared Web Audio AudioContext three-phone uses.
 * Returns null if the browser has no Web Audio support.
 */
function getAudioContext() {
  if (!_audioContext) {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    _audioContext = new AC();
  }
  return _audioContext;
}

// Resume three-phone's context AND three.js's shared audio context (if present),
// so THREE.Audio/PositionalAudio start after the user gesture.
async function _resumeAudioContext() {
  const ctx = getAudioContext();
  if (ctx && ctx.state === 'suspended') {
    try { await ctx.resume(); } catch (e) { /* ignore */ }
  }
  if (window.THREE && window.THREE.AudioContext &&
      typeof window.THREE.AudioContext.getContext === 'function') {
    try {
      const tctx = window.THREE.AudioContext.getContext();
      if (tctx && tctx.state === 'suspended') await tctx.resume();
    } catch (e) { /* ignore */ }
  }
  return ctx;
}

/**
 * Current microphone input level, 0..1 (RMS). Read this in your animate loop.
 */
function getMicLevel() {
  return window.micLevel;
}

/**
 * The live microphone MediaStream (for THREE.AudioAnalyser, ml5, etc.), or null.
 */
function getMicStream() {
  return _micStream;
}

function _startMicLevelLoop() {
  if (_micRafId) return;
  const tick = () => {
    if (_micAnalyser && _micData) {
      _micAnalyser.getByteTimeDomainData(_micData);
      let sum = 0;
      for (let i = 0; i < _micData.length; i++) {
        const v = (_micData[i] - 128) / 128;
        sum += v * v;
      }
      window.micLevel = Math.sqrt(sum / _micData.length);
    }
    _micRafId = requestAnimationFrame(tick);
  };
  _micRafId = requestAnimationFrame(tick);
}

async function _requestMicrophonePermissionsCore() {
  try {
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      console.warn('⚠️ getUserMedia not available; microphone unavailable.');
      if (_debugVisible) debugWarn('Microphone unavailable (no getUserMedia)');
      window.micEnabled = false;
      return;
    }

    const ctx = await _resumeAudioContext();

    if (!_micStream) {
      _micStream = await navigator.mediaDevices.getUserMedia({ audio: true, video: false });
    }

    if (ctx && !_micAnalyser) {
      const source = ctx.createMediaStreamSource(_micStream);
      _micAnalyser = ctx.createAnalyser();
      _micAnalyser.fftSize = 1024;
      _micAnalyser.smoothingTimeConstant = 0.8;
      source.connect(_micAnalyser);
      _micData = new Uint8Array(_micAnalyser.fftSize);
      _startMicLevelLoop();
    }

    window.micEnabled = true;
    console.log('✅ Microphone level metering active');
  } catch (error) {
    console.error('Microphone permission error:', error);
    if (_debugVisible) {
      debugError('Microphone permission error:', error);
    }
    window.micEnabled = false;
  }
}

async function _requestSoundOutputCore() {
  try {
    await _resumeAudioContext();
    window.soundEnabled = true;
    console.log('✅ Sound output enabled (audio context resumed)');
  } catch (error) {
    console.error('Sound output error:', error);
    if (_debugVisible) {
      debugError('Sound output error:', error);
    }
    window.soundEnabled = true; // no permission needed; enable anyway
  }
}

async function _requestSpeechPermissionCore() {
  // Unlock the audio context for the Web Speech API WITHOUT creating a mic
  // analyser (that would conflict with SpeechRecognition on some browsers).
  try {
    await _resumeAudioContext();
    window.speechEnabled = true;
    console.log('✅ Speech recognition audio unlocked');
  } catch (error) {
    console.error('Speech permission error:', error);
    if (_debugVisible) {
      debugError('Speech permission error:', error);
    }
    window.speechEnabled = true;
  }
}

async function _requestCameraPermissionCore() {
  // Initialize any PhoneCamera instances created before the gesture. Deferring
  // init until here fixes the iOS bug where a camera started before permission
  // came up rotated.
  try {
    let cameraStarted = false;
    if (Array.isArray(window._phoneCameras)) {
      for (const cam of window._phoneCameras) {
        if (!cam) continue;
        if (!cam._ready && !cam._video) {
          await cam._initializeCamera();
        }
        if (cam._ready || cam._video) cameraStarted = true;
      }
    }
    window.cameraEnabled = cameraStarted;
    if (!cameraStarted) {
      console.warn('three-phone: No PhoneCamera found. Create one with createPhoneCamera() before enabling camera permissions.');
      return false;
    }
    if (typeof userCameraReady === 'function') {
      try { userCameraReady(); } catch (e) { console.error('userCameraReady callback error:', e); }
    }
    return true;
  } catch (error) {
    console.error('Camera permission error:', error);
    if (_debugVisible) {
      debugError('Camera permission error:', error);
    }
    window.cameraEnabled = false;
    return false;
  }
}

// =========================================
// MOTION DATA ENGINE
// p5-phone delegates motion data to p5's built-in globals. three.js has none,
// so three-phone owns the DeviceOrientation/DeviceMotion listeners and exposes
// the same window globals p5 does (rotationX/Y/Z, accelerationX/Y/Z, ...),
// plus three.js-native helpers below.
// =========================================

let _moveThreshold = 0.5;   // p5 default
let _shakeThreshold = 30;   // p5 default

/**
 * Set the movement threshold for deviceMoved(). Default 0.5.
 */
function setMoveThreshold(value) {
  if (typeof value === 'number') _moveThreshold = value;
}

/**
 * Set the shake threshold for deviceShaken(). Default 30.
 */
function setShakeThreshold(value) {
  if (typeof value === 'number') _shakeThreshold = value;
}

// --- Pure, testable motion math (see test-motion-contract.js) ---

// Map a DeviceOrientationEvent's (alpha, beta, gamma) to p5's rotation globals.
function _computeOrientationGlobals(alpha, beta, gamma) {
  return {
    rotationX: (beta == null ? 0 : beta),   // p5 rotationX = beta
    rotationY: (gamma == null ? 0 : gamma),  // p5 rotationY = gamma
    rotationZ: (alpha == null ? 0 : alpha)   // p5 rotationZ = alpha
  };
}

// Shake metric (matches p5): |ΔaccelX| + |ΔaccelY|.
function _shakeDelta(accX, accY, pAccX, pAccY) {
  return Math.abs(accX - pAccX) + Math.abs(accY - pAccY);
}

// Move test (matches p5): any per-axis acceleration delta exceeds the threshold.
function _moveExceeded(accX, accY, accZ, pAccX, pAccY, pAccZ, threshold) {
  return Math.abs(accX - pAccX) > threshold ||
         Math.abs(accY - pAccY) > threshold ||
         Math.abs(accZ - pAccZ) > threshold;
}

// Device orientation (alpha,beta,gamma in DEGREES) + screen angle (DEGREES) to a
// world quaternion for driving an Object3D. Standard three.js
// DeviceOrientationControls math, implemented without a THREE dependency so it
// can be unit-tested and used before THREE loads. Returns {x,y,z,w} (normalized).
function _orientationToQuaternion(alpha, beta, gamma, screenAngleDeg) {
  const deg2rad = Math.PI / 180;
  const x = (beta || 0) * deg2rad;   // Euler X = beta
  const y = (alpha || 0) * deg2rad;  // Euler Y = alpha
  const z = -(gamma || 0) * deg2rad; // Euler Z = -gamma
  const orient = (screenAngleDeg || 0) * deg2rad;

  // Quaternion from Euler, order 'YXZ'
  const c1 = Math.cos(x / 2), s1 = Math.sin(x / 2);
  const c2 = Math.cos(y / 2), s2 = Math.sin(y / 2);
  const c3 = Math.cos(z / 2), s3 = Math.sin(z / 2);
  let qx = s1 * c2 * c3 + c1 * s2 * s3;
  let qy = c1 * s2 * c3 - s1 * c2 * s3;
  let qz = c1 * c2 * s3 - s1 * s2 * c3;
  let qw = c1 * c2 * c3 + s1 * s2 * s3;

  // Multiply by q1 = quaternion(-sqrt(0.5), 0, 0, sqrt(0.5)) — camera/object
  // looks out the back of the device rather than the top.
  const h = Math.sqrt(0.5);
  const b1x = -h, b1y = 0, b1z = 0, b1w = h;
  let rx = qw * b1x + qx * b1w + qy * b1z - qz * b1y;
  let ry = qw * b1y - qx * b1z + qy * b1w + qz * b1x;
  let rz = qw * b1z + qx * b1y - qy * b1x + qz * b1w;
  let rw = qw * b1w - qx * b1x - qy * b1y - qz * b1z;

  // Multiply by q0 = axis-angle about world Z by -orient (screen rotation).
  const s = Math.sin(-orient / 2), cw = Math.cos(-orient / 2);
  const b0x = 0, b0y = 0, b0z = s, b0w = cw;
  const ox = rw * b0x + rx * b0w + ry * b0z - rz * b0y;
  const oy = rw * b0y - rx * b0z + ry * b0w + rz * b0x;
  const oz = rw * b0z + rx * b0y - ry * b0x + rz * b0w;
  const ow = rw * b0w - rx * b0x - ry * b0y - rz * b0z;

  const len = Math.sqrt(ox * ox + oy * oy + oz * oz + ow * ow) || 1;
  return { x: ox / len, y: oy / len, z: oz / len, w: ow / len };
}

// --- Listeners + dispatch ---

function _currentScreenAngle() {
  if (typeof screen !== 'undefined' && screen.orientation && typeof screen.orientation.angle === 'number') {
    return screen.orientation.angle;
  }
  if (typeof window.orientation === 'number') return window.orientation;
  return 0;
}

function _updateDeviceOrientationLabel() {
  const angle = _currentScreenAngle();
  window.deviceOrientation = (angle === 90 || angle === -90 || angle === 270)
    ? 'landscape' : 'portrait';
}

function _onDeviceOrientation(e) {
  window.pRotationX = window.rotationX;
  window.pRotationY = window.rotationY;
  window.pRotationZ = window.rotationZ;
  const g = _computeOrientationGlobals(e.alpha, e.beta, e.gamma);
  window.rotationX = g.rotationX;
  window.rotationY = g.rotationY;
  window.rotationZ = g.rotationZ;
}

function _onDeviceMotion(e) {
  window.pAccelerationX = window.accelerationX;
  window.pAccelerationY = window.accelerationY;
  window.pAccelerationZ = window.accelerationZ;

  const acc = e.acceleration || { x: 0, y: 0, z: 0 };
  window.accelerationX = (acc.x || 0) * 2;
  window.accelerationY = (acc.y || 0) * 2;
  window.accelerationZ = (acc.z || 0) * 2;

  const rr = e.rotationRate || {};
  window.rotationRateAlpha = rr.alpha || 0;
  window.rotationRateBeta = rr.beta || 0;
  window.rotationRateGamma = rr.gamma || 0;

  _handleMotionCallbacks();
}

function _handleMotionCallbacks() {
  if (typeof deviceMoved === 'function') {
    if (_moveExceeded(window.accelerationX, window.accelerationY, window.accelerationZ,
        window.pAccelerationX || 0, window.pAccelerationY || 0, window.pAccelerationZ || 0,
        _moveThreshold)) {
      try { deviceMoved(); } catch (err) { console.error('deviceMoved callback error:', err); }
    }
  }
  if (typeof deviceShaken === 'function') {
    if (window.pAccelerationX !== null &&
        _shakeDelta(window.accelerationX, window.accelerationY,
          window.pAccelerationX, window.pAccelerationY) > _shakeThreshold) {
      try { deviceShaken(); } catch (err) { console.error('deviceShaken callback error:', err); }
    }
  }
}

function _installMotionListeners() {
  if (window._threePhoneMotionInstalled) return;
  window._threePhoneMotionInstalled = true;
  window.addEventListener('deviceorientation', _onDeviceOrientation, false);
  window.addEventListener('devicemotion', _onDeviceMotion, false);
  _updateDeviceOrientationLabel();
  window.addEventListener('orientationchange', _updateDeviceOrientationLabel, false);
  if (typeof screen !== 'undefined' && screen.orientation && screen.orientation.addEventListener) {
    screen.orientation.addEventListener('change', _updateDeviceOrientationLabel);
  }
}

// =========================================
// THREE.JS-NATIVE MOTION HELPERS
// These touch window.THREE lazily; they warn (once) if three.js is absent.
// =========================================

let _tmpDeviceQuat = null;

function _deviceQuaternionRaw() {
  // DeviceOrientationControls mapping: alpha=rotationZ, beta=rotationX, gamma=rotationY
  return _orientationToQuaternion(window.rotationZ, window.rotationX, window.rotationY, _currentScreenAngle());
}

/**
 * Get the device's world rotation as a quaternion.
 * @param {THREE.Quaternion} [target] - optional quaternion to fill
 * @returns {THREE.Quaternion|{x,y,z,w}}
 */
function getRotationQuaternion(target) {
  const q = _deviceQuaternionRaw();
  if (target && typeof target.set === 'function') {
    target.set(q.x, q.y, q.z, q.w);
    return target;
  }
  if (window.THREE && window.THREE.Quaternion) {
    return new window.THREE.Quaternion(q.x, q.y, q.z, q.w);
  }
  return q;
}

/**
 * Get the device's world rotation as a THREE.Euler.
 * @param {THREE.Euler} [target] - optional euler to fill
 */
function getRotationEuler(target) {
  if (!window.THREE || !window.THREE.Euler) {
    debugError('getRotationEuler() needs three.js — load THREE before calling it.');
    return { x: window.rotationX, y: window.rotationY, z: window.rotationZ };
  }
  const q = getRotationQuaternion();
  const e = target || new window.THREE.Euler();
  e.setFromQuaternion(q);
  return e;
}

/**
 * Rotate an Object3D to match the device's current attitude. Call every frame.
 * @param {THREE.Object3D} object3D
 * @param {Object} [opts]
 * @param {number} [opts.smooth=0] - 0 = snap; higher (up to ~0.9) = smoother slerp
 */
function applyDeviceRotation(object3D, opts = {}) {
  if (!object3D || !object3D.quaternion) {
    debugError('applyDeviceRotation() needs a THREE.Object3D.');
    return;
  }
  const smooth = Math.max(0, Math.min(0.99, opts.smooth || 0));
  const q = _deviceQuaternionRaw();
  if (window.THREE && smooth > 0 && typeof object3D.quaternion.slerp === 'function') {
    if (!_tmpDeviceQuat) _tmpDeviceQuat = new window.THREE.Quaternion();
    _tmpDeviceQuat.set(q.x, q.y, q.z, q.w);
    object3D.quaternion.slerp(_tmpDeviceQuat, 1 - smooth);
  } else {
    object3D.quaternion.set(q.x, q.y, q.z, q.w);
  }
}

// =========================================
// TOUCH SUBSYSTEM
// p5 gives sketches touches[]/mouseX/touchStarted() for free. three-phone
// installs pointer listeners at load and exposes the same globals + callbacks.
// =========================================

const _activePointers = new Map();

function _rebuildTouches() {
  window.touches = Array.from(_activePointers.values()).map(p => ({ x: p.x, y: p.y, id: p.id }));
}

function _updateMouse(e) {
  window.pmouseX = window.mouseX;
  window.pmouseY = window.mouseY;
  window.mouseX = e.clientX;
  window.mouseY = e.clientY;
}

function _installTouchListeners() {
  if (window._threePhoneTouchInstalled) return;
  window._threePhoneTouchInstalled = true;

  const onDown = (e) => {
    _activePointers.set(e.pointerId, { id: e.pointerId, x: e.clientX, y: e.clientY });
    _rebuildTouches();
    _updateMouse(e);
    if (typeof touchStarted === 'function') {
      try { touchStarted(e); } catch (err) { console.error('touchStarted callback error:', err); }
    }
  };
  const onMove = (e) => {
    _updateMouse(e);
    if (_activePointers.has(e.pointerId)) {
      const p = _activePointers.get(e.pointerId);
      p.x = e.clientX;
      p.y = e.clientY;
      _rebuildTouches();
      if (typeof touchMoved === 'function') {
        try { touchMoved(e); } catch (err) { console.error('touchMoved callback error:', err); }
      }
    }
  };
  const onUp = (e) => {
    _activePointers.delete(e.pointerId);
    _rebuildTouches();
    _updateMouse(e);
    if (typeof touchEnded === 'function') {
      try { touchEnded(e); } catch (err) { console.error('touchEnded callback error:', err); }
    }
  };

  window.addEventListener('pointerdown', onDown, { passive: true });
  window.addEventListener('pointermove', onMove, { passive: true });
  window.addEventListener('pointerup', onUp, { passive: true });
  window.addEventListener('pointercancel', onUp, { passive: true });
}

/**
 * Convert screen (client) coordinates to normalized device coordinates using
 * the three.js canvas rect.
 */
function _screenToNDC(x, y) {
  const canvas = _findThreeCanvas();
  const rect = canvas && canvas.getBoundingClientRect
    ? canvas.getBoundingClientRect()
    : { left: 0, top: 0, width: window.innerWidth, height: window.innerHeight };
  const nx = ((x - rect.left) / rect.width) * 2 - 1;
  const ny = -(((y - rect.top) / rect.height) * 2 - 1);
  return { x: nx, y: ny };
}

/**
 * Build (or reuse) a THREE.Raycaster aimed from the camera through a screen point.
 * @param {number} x - client X (e.g. touches[0].x or mouseX)
 * @param {number} y - client Y
 * @param {THREE.Camera} camera
 * @param {THREE.Raycaster} [raycaster] - optional raycaster to reuse
 */
function getTouchRaycaster(x, y, camera, raycaster) {
  if (!window.THREE || !window.THREE.Raycaster) {
    debugError('getTouchRaycaster() needs three.js — load THREE before calling it.');
    return null;
  }
  const rc = raycaster || new window.THREE.Raycaster();
  const ndc = _screenToNDC(x, y);
  rc.setFromCamera(new window.THREE.Vector2(ndc.x, ndc.y), camera);
  return rc;
}

/**
 * Project a screen point into the 3D world at depth z (world Z plane).
 * @param {number} x - client X
 * @param {number} y - client Y
 * @param {THREE.Camera} camera
 * @param {number} [z=0] - target world Z
 * @returns {THREE.Vector3|null}
 */
function screenToWorld(x, y, camera, z = 0) {
  if (!window.THREE || !window.THREE.Vector3) {
    debugError('screenToWorld() needs three.js — load THREE before calling it.');
    return null;
  }
  const ndc = _screenToNDC(x, y);
  const v = new window.THREE.Vector3(ndc.x, ndc.y, 0.5);
  v.unproject(camera);
  if (camera.isPerspectiveCamera) {
    v.sub(camera.position).normalize();
    const dist = (z - camera.position.z) / v.z;
    return camera.position.clone().add(v.multiplyScalar(dist));
  }
  v.z = z;
  return v;
}

async function _requestVibrationPermissionCore() {
  try {
    if (!navigator.vibrate) {
      console.warn('⚠️ Vibration API not supported on this device (likely iOS)');
      if (_debugVisible) {
        debugWarn('Vibration API not supported on this device');
      }
      window.vibrationEnabled = false;
      return;
    }

    const vibrateSuccess = navigator.vibrate(1);

    if (vibrateSuccess) {
      window.vibrationEnabled = true;
      console.log('✅ Vibration enabled');
    } else {
      console.warn('⚠️ Vibration API available but vibration failed');
      window.vibrationEnabled = false;
    }

  } catch (error) {
    console.error('Vibration permission error:', error);
    if (_debugVisible) {
      debugError('Vibration permission error:', error);
    }
    window.vibrationEnabled = false;
  }
}

async function _requestTorchPermissionCore() {
  try {
    window.torchError = '';

    if (_torchTrack && _torchTrack.readyState === 'live') {
      _refreshTorchState();
      return true;
    }

    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      window.torchError = 'getUserMedia is not available in this browser.';
      window.torchEnabled = false;
      return false;
    }

    _torchStream = await navigator.mediaDevices.getUserMedia({
      video: {
        facingMode: { ideal: 'environment' },
        width: { ideal: 640 },
        height: { ideal: 480 }
      },
      audio: false
    });

    _torchTrack = _torchStream.getVideoTracks()[0] || null;
    if (!_torchTrack) {
      window.torchError = 'No video track was returned for torch control.';
      window.torchEnabled = false;
      return false;
    }

    _torchVideo = document.createElement('video');
    _torchVideo.muted = true;
    _torchVideo.autoplay = true;
    _torchVideo.playsInline = true;
    _torchVideo.srcObject = _torchStream;

    try {
      await _torchVideo.play();
    } catch (error) {
      console.warn('three-phone: Torch video preview could not play, continuing with live track.', error);
    }

    _refreshTorchState();
    window.torchEnabled = _torchTrack.readyState === 'live';
    console.log('✅ Torch camera stream ready');
    return window.torchEnabled;
  } catch (error) {
    window.torchError = error && error.message ? error.message : String(error);
    console.error('Torch permission error:', error);
    if (_debugVisible) {
      debugError('Torch permission error:', error);
    }
    await stopTorch();
    return false;
  }
}

function _refreshTorchState() {
  window.torchSupported = false;
  window.torchCapability = undefined;

  if (!_torchTrack || _torchTrack.readyState !== 'live') {
    window.torchEnabled = false;
    window.torchActive = false;
    return;
  }

  window.torchEnabled = true;

  if (_torchTrack.getCapabilities) {
    try {
      const capabilities = _torchTrack.getCapabilities();
      window.torchCapability = capabilities ? capabilities.torch : undefined;
      window.torchSupported = _canControlTorch(window.torchCapability);
    } catch (error) {
      window.torchError = error && error.message ? error.message : String(error);
    }
  }

  if (_torchTrack.getSettings) {
    try {
      const settings = _torchTrack.getSettings();
      if (typeof settings.torch === 'boolean') {
        window.torchActive = settings.torch;
      }
    } catch (error) {
      window.torchError = error && error.message ? error.message : String(error);
    }
  }
}

function _canControlTorch(value) {
  if (Array.isArray(value)) {
    return value.includes(true) && value.includes(false);
  }

  return value === true;
}

async function _requestNfcPermissionCore() {
  try {
    if (window.nfcEnabled && _nfcReader) {
      return true;
    }

    window.nfcError = '';
    window.nfcStatus = 'starting';

    if (!('NDEFReader' in window)) {
      console.warn('⚠️ Web NFC API not supported on this device/browser (Android Chrome 89+ required)');
      if (_debugVisible) {
        debugWarn('Web NFC not supported on this device/browser');
      }
      window.nfcEnabled = false;
      window.nfcStatus = 'unsupported';
      window.nfcError = window.isSecureContext === false
        ? 'NFC requires HTTPS. Serve this sketch from an HTTPS URL, not plain HTTP.'
        : 'Web NFC is not supported in this browser. Use Android Chrome 89+ over HTTPS.';
      return false;
    }

    window.nfcStatus = 'requesting-permission';
    _nfcAbortController = new AbortController();
    _nfcReader = new NDEFReader();

    _nfcReader.onreading = (event) => {
      const serialNumber = event.serialNumber || '';
      const decoder = new TextDecoder();
      const records = [];

      for (const record of event.message.records) {
        const entry = {
          recordType: record.recordType,
          mediaType: record.mediaType || null,
          id: record.id || null,
          data: null,
          raw: record.data
        };

        if (record.recordType === 'text' || record.recordType === 'url') {
          entry.data = decoder.decode(record.data);
        } else if (record.recordType === 'mime' && record.mediaType) {
          try {
            const text = decoder.decode(record.data);
            if (record.mediaType.includes('json')) {
              entry.data = JSON.parse(text);
            } else {
              entry.data = text;
            }
          } catch (e) {
            entry.data = record.data;
          }
        } else {
          entry.data = record.data;
        }

        records.push(entry);
      }

      const alias = getNfcTagAlias(serialNumber);
      const message = { serialNumber: serialNumber, alias: alias, records: records };
      window.lastNfcMessage = message;
      window.lastNfcSerialNumber = serialNumber;
      window.lastNfcAlias = alias;
      window.nfcStatus = 'tag-read';
      window.nfcError = '';

      if (typeof nfcRead === 'function') {
        nfcRead(message, serialNumber);
      }

      console.log('NFC tag read — serial:', serialNumber, 'records:', records.length);
      if (_debugVisible) {
        debug('NFC tag read: ' + serialNumber);
      }
    };

    _nfcReader.onreadingerror = (event) => {
      console.warn('⚠️ NFC read error — tag may be incompatible or out of range');
      window.nfcError = 'NFC read error. Make sure the tag is NDEF formatted and hold it near the phone NFC antenna.';
      if (_debugVisible) {
        debugWarn('NFC read error — tag incompatible or out of range');
      }
    };

    await _nfcReader.scan({ signal: _nfcAbortController.signal });
    window.nfcEnabled = true;
    window.nfcStatus = 'scanning';
    console.log('✅ NFC scanning active');
    return true;

  } catch (error) {
    if (error.name === 'NotAllowedError') {
      console.warn('⚠️ NFC permission denied by user');
      window.nfcStatus = 'permission-denied';
      window.nfcError = 'NFC permission was denied. Reload and tap Allow if Chrome asks.';
      if (_debugVisible) {
        debugWarn('NFC permission denied');
      }
    } else if (error.name === 'NotSupportedError') {
      console.warn('⚠️ NFC not supported on this device');
      window.nfcStatus = 'unsupported';
      window.nfcError = 'NFC is not supported on this device/browser, or this page is not using HTTPS.';
      if (_debugVisible) {
        debugWarn('NFC not supported on this device');
      }
    } else if (error.name === 'SecurityError') {
      console.warn('⚠️ NFC requires a secure HTTPS context');
      window.nfcStatus = 'secure-context-required';
      window.nfcError = 'NFC requires HTTPS. Serve this sketch from an HTTPS URL, not plain HTTP.';
      if (_debugVisible) {
        debugWarn('NFC requires HTTPS');
      }
    } else {
      console.error('NFC permission error:', error);
      window.nfcStatus = 'error';
      window.nfcError = error && error.message ? error.message : 'NFC could not start.';
      if (_debugVisible) {
        debugError('NFC error: ' + error.message);
      }
    }
    window.nfcEnabled = false;
    _nfcReader = null;
    _nfcAbortController = null;
    return false;
  }
}

// =========================================
// BLUETOOTH LOW ENERGY (Web Bluetooth)
// Typed characteristics, little-endian wire format.
// =========================================

function _bleDeriveUUID(serviceUUID, index) {
  const normalized = String(serviceUUID).toLowerCase();
  const parts = normalized.split('-');
  if (parts.length !== 5 || parts[0].length < 4) {
    return normalized;
  }
  parts[0] = parts[0].slice(0, -4) + index.toString(16).padStart(4, '0');
  return parts.join('-');
}

function isBleSupported() {
  if (window.isSecureContext === false) {
    window.bleSupported = false;
    window.bleStatus = 'unsupported';
    window.bleError = 'Web Bluetooth requires HTTPS. Serve this sketch from an HTTPS URL, not plain HTTP.';
    return false;
  }

  if (!('bluetooth' in navigator)) {
    window.bleSupported = false;
    window.bleStatus = 'unsupported';
    window.bleError =
      'Web Bluetooth is unavailable. Use Chrome/Edge on desktop or Chrome on Android, ' +
      'over HTTPS. On iPhone/iPad, install the free "Bluefy" browser app and open this ' +
      'page there.';
    return false;
  }

  window.bleSupported = true;
  if (window.bleStatus === 'unsupported') {
    window.bleStatus = 'idle';
    window.bleError = '';
  }
  return true;
}

function bleSetup(config) {
  if (!config || !Array.isArray(config.characteristics) || config.characteristics.length === 0) {
    debugError('bleSetup() requires a characteristics array with at least one entry.');
    return false;
  }

  const serviceUUID = (config.serviceUUID || _BLE_DEFAULT_SERVICE_UUID).toLowerCase();
  const characteristics = [];
  const seenNames = new Set();

  const uuidParts = serviceUUID.split('-');
  if (uuidParts.length !== 5 || uuidParts[0].length < 4) {
    debugWarn('bleSetup(): serviceUUID should be a hyphenated 128-bit UUID; auto-derivation requires that format.');
  }

  for (let i = 0; i < config.characteristics.length; i++) {
    const entry = config.characteristics[i];
    const name = entry && entry.name;
    const type = entry && entry.type;

    if (!name || typeof name !== 'string') {
      debugError('bleSetup(): each characteristic needs a name string.');
      return false;
    }
    if (seenNames.has(name)) {
      debugError('bleSetup(): duplicate characteristic name "' + name + '".');
      return false;
    }
    seenNames.add(name);
    if (!_BLE_VALID_TYPES.has(type)) {
      debugError('bleSetup(): unknown type "' + type + '" for "' + name + '".');
      return false;
    }
    if (!entry.read && !entry.write && !entry.notify) {
      debugError('bleSetup(): characteristic "' + name + '" needs read, write, and/or notify.');
      return false;
    }
    if (entry.read && !entry.write && !entry.notify) {
      debugWarn('bleSetup(): "' + name + '" is read-only; call bleRead("' + name + '") to poll values.');
    }

    characteristics.push({
      name: name,
      uuid: (entry.uuid || _bleDeriveUUID(serviceUUID, i + 1)).toLowerCase(),
      type: type,
      read: !!entry.read,
      write: !!entry.write,
      notify: !!entry.notify
    });
  }

  _bleProfile = {
    serviceUUID: serviceUUID,
    namePrefix: config.namePrefix || '',
    autoReconnect: config.autoReconnect === true,
    characteristics: characteristics
  };

  window.bleValues = {};
  window.bleStatus = isBleSupported() ? 'idle' : 'unsupported';
  debug('BLE profile ready: ' + characteristics.length + ' characteristic(s)');
  return true;
}

function _bleEncode(type, value) {
  let view;
  switch (type) {
    case 'bool':
      view = new DataView(new ArrayBuffer(1));
      view.setUint8(0, value ? 1 : 0);
      return view.buffer;
    case 'int8':
      view = new DataView(new ArrayBuffer(1));
      view.setInt8(0, value);
      return view.buffer;
    case 'uint8':
      view = new DataView(new ArrayBuffer(1));
      view.setUint8(0, value);
      return view.buffer;
    case 'int16':
      view = new DataView(new ArrayBuffer(2));
      view.setInt16(0, value, true);
      return view.buffer;
    case 'uint16':
      view = new DataView(new ArrayBuffer(2));
      view.setUint16(0, value, true);
      return view.buffer;
    case 'int32':
      view = new DataView(new ArrayBuffer(4));
      view.setInt32(0, value, true);
      return view.buffer;
    case 'uint32':
      view = new DataView(new ArrayBuffer(4));
      view.setUint32(0, value, true);
      return view.buffer;
    case 'float':
      view = new DataView(new ArrayBuffer(4));
      view.setFloat32(0, value, true);
      return view.buffer;
    case 'double':
      view = new DataView(new ArrayBuffer(8));
      view.setFloat64(0, value, true);
      return view.buffer;
    case 'string':
      return new TextEncoder().encode(String(value));
    case 'bytes':
      if (value instanceof ArrayBuffer) return value;
      if (ArrayBuffer.isView(value)) return value.buffer.slice(value.byteOffset, value.byteOffset + value.byteLength);
      return value;
    default:
      return new ArrayBuffer(0);
  }
}

function _bleDecode(type, dataView) {
  switch (type) {
    case 'bool':
      return dataView.getUint8(0) !== 0;
    case 'int8':
      return dataView.getInt8(0);
    case 'uint8':
      return dataView.getUint8(0);
    case 'int16':
      return dataView.getInt16(0, true);
    case 'uint16':
      return dataView.getUint16(0, true);
    case 'int32':
      return dataView.getInt32(0, true);
    case 'uint32':
      return dataView.getUint32(0, true);
    case 'float':
      return dataView.getFloat32(0, true);
    case 'double':
      return dataView.getFloat64(0, true);
    case 'string': {
      const decoded = new TextDecoder().decode(dataView);
      if (decoded.length > 20) {
        debugWarn('BLE notified string exceeds 20 bytes; phase 1 may truncate or miss data.');
      }
      return decoded;
    }
    case 'bytes':
      return new Uint8Array(dataView.buffer, dataView.byteOffset, dataView.byteLength);
    default:
      return undefined;
  }
}

function _bleHandleNotify(name, type, event) {
  const value = _bleDecode(type, event.target.value);
  window.bleValues[name] = value;
  debug('BLE ' + name + ' = ' + value);
  if (typeof bleReceive === 'function') {
    bleReceive(name, value);
  }
}

function _bleDetachNotificationListeners() {
  for (const name in _bleNotifyHandlers) {
    const entry = _bleNotifyHandlers[name];
    if (entry && entry.ch && entry.handler) {
      entry.ch.removeEventListener('characteristicvaluechanged', entry.handler);
    }
  }
  _bleNotifyHandlers = {};
}

async function _bleAttachCharacteristics(service) {
  _bleDetachNotificationListeners();
  _bleChars = {};
  for (const c of _bleProfile.characteristics) {
    const ch = await service.getCharacteristic(c.uuid);
    _bleChars[c.name] = { ch: ch, type: c.type };
    if (c.notify) {
      await ch.startNotifications();
      const handler = (e) => {
        _bleHandleNotify(c.name, c.type, e);
      };
      ch.addEventListener('characteristicvaluechanged', handler);
      _bleNotifyHandlers[c.name] = { ch: ch, handler: handler };
    }
  }
}

function _bleScheduleReconnect() {
  if (!_bleProfile || !_bleProfile.autoReconnect || !_bleDevice || _bleReconnectStopped) {
    return;
  }
  if (_bleReconnectTimer) {
    clearTimeout(_bleReconnectTimer);
  }
  const delay = _BLE_RECONNECT_DELAYS[
    Math.min(_bleReconnectAttempt, _BLE_RECONNECT_DELAYS.length - 1)
  ];
  _bleReconnectTimer = setTimeout(async () => {
    _bleReconnectTimer = null;
    if (!_bleDevice || !_bleDevice.gatt || _bleReconnectStopped) {
      return;
    }
    try {
      window.bleStatus = 'connecting';
      _bleServer = await _bleDevice.gatt.connect();
      const service = await _bleServer.getPrimaryService(_bleProfile.serviceUUID);
      await _bleAttachCharacteristics(service);
      window.bleConnected = true;
      window.bleStatus = 'connected';
      _bleReconnectAttempt = 0;
      debug('BLE reconnected: ' + (window.bleDeviceName || 'device'));
      if (typeof bleReady === 'function') {
        bleReady(window.bleDeviceName);
      }
    } catch (e) {
      _bleReconnectAttempt++;
      window.bleStatus = 'disconnected';
      debugWarn('BLE auto-reconnect failed (attempt ' + _bleReconnectAttempt + ')');
      _bleScheduleReconnect();
    }
  }, delay);
}

async function bleConnect() {
  if (!isBleSupported()) {
    debugError(window.bleError || 'Web Bluetooth is not supported.');
    return false;
  }
  if (!_bleProfile) {
    debugError('Call bleSetup() in setup() before bleConnect().');
    return false;
  }

  try {
    if (navigator.bluetooth.getAvailability) {
      const available = await navigator.bluetooth.getAvailability();
      if (!available) {
        window.bleStatus = 'error';
        window.bleError = 'Bluetooth adapter is unavailable or powered off.';
        debugError(window.bleError);
        return false;
      }
    }

    window.bleStatus = 'requesting';
    window.bleError = '';

    const filters = _bleProfile.namePrefix
      ? [{ namePrefix: _bleProfile.namePrefix, services: [_bleProfile.serviceUUID] }]
      : [{ services: [_bleProfile.serviceUUID] }];

    _bleDevice = await navigator.bluetooth.requestDevice({
      filters: filters,
      optionalServices: [_bleProfile.serviceUUID]
    });

    _bleDevice.addEventListener('gattserverdisconnected', _bleOnDisconnected);

    window.bleStatus = 'connecting';
    _bleServer = await _bleDevice.gatt.connect();
    const service = await _bleServer.getPrimaryService(_bleProfile.serviceUUID);
    await _bleAttachCharacteristics(service);

    window.bleConnected = true;
    window.bleStatus = 'connected';
    window.bleDeviceName = _bleDevice.name || 'device';
    _bleReconnectStopped = false;
    _bleReconnectAttempt = 0;
    debug('BLE connected: ' + window.bleDeviceName);
    if (typeof bleReady === 'function') {
      bleReady(window.bleDeviceName);
    }
    return true;
  } catch (err) {
    if (err.name === 'NotFoundError') {
      window.bleStatus = 'idle';
      window.bleError = '';
      debug('BLE device picker cancelled.');
      return false;
    }
    window.bleStatus = 'error';
    window.bleConnected = false;
    window.bleError = err && err.message ? err.message : 'BLE connect failed.';
    debugError('BLE connect failed: ' + window.bleError);
    return false;
  }
}

function _bleOnDisconnected() {
  window.bleConnected = false;
  window.bleStatus = 'disconnected';
  _bleServer = null;
  _bleDetachNotificationListeners();
  _bleChars = {};
  debugWarn('BLE disconnected');
  if (typeof bleClosed === 'function') {
    bleClosed();
  }

  if (_bleProfile && _bleProfile.autoReconnect && _bleDevice && !_bleReconnectStopped) {
    _bleScheduleReconnect();
  }
}

function bleDisconnect() {
  _bleReconnectStopped = true;
  _bleReconnectAttempt = 0;
  if (_bleReconnectTimer) {
    clearTimeout(_bleReconnectTimer);
    _bleReconnectTimer = null;
  }
  if (_bleDevice && _bleDevice.gatt && _bleDevice.gatt.connected) {
    _bleDevice.gatt.disconnect();
  }
  window.bleConnected = false;
  window.bleStatus = 'idle';
  _bleServer = null;
  _bleDetachNotificationListeners();
  _bleChars = {};
  debug('BLE disconnected by sketch');
}

async function bleRead(name) {
  const entry = _bleChars[name];
  if (!entry) {
    debugError('BLE no characteristic named "' + name + '"');
    return undefined;
  }
  const profileEntry = _bleProfile && _bleProfile.characteristics.find((c) => c.name === name);
  if (!profileEntry || !profileEntry.read) {
    debugError('BLE characteristic "' + name + '" is not declared with read: true');
    return undefined;
  }
  try {
    const dataView = await entry.ch.readValue();
    const value = _bleDecode(entry.type, dataView);
    window.bleValues[name] = value;
    debug('BLE read ' + name + ' = ' + value);
    if (typeof bleReceive === 'function') {
      bleReceive(name, value);
    }
    return value;
  } catch (err) {
    debugError('BLE read "' + name + '" failed: ' + (err && err.message ? err.message : err));
    return undefined;
  }
}

async function bleWrite(name, value, opts = {}) {
  const entry = _bleChars[name];
  if (!entry) {
    debugError('BLE no characteristic named "' + name + '"');
    return false;
  }
  if (entry.type === 'string') {
    const byteLength = new TextEncoder().encode(String(value)).byteLength;
    if (byteLength > 20) {
      debugWarn('BLE write string exceeds 20 bytes; many peripherals truncate without MTU negotiation.');
    }
  }
  const data = _bleEncode(entry.type, value);
  try {
    if (opts.ack === false) {
      await entry.ch.writeValueWithoutResponse(data);
    } else {
      await entry.ch.writeValueWithResponse(data);
    }
    return true;
  } catch (err) {
    debugError('BLE write "' + name + '" failed: ' + (err && err.message ? err.message : err));
    return false;
  }
}

// =========================================
// SHARE (PartyServer multi-user shared state)
// Ported from p5-phone 1.16.0: same API names, same wire protocol, same worker
// (p5-phone/companion/P5PhoneShare). Call shareSetup() in init(); connect via
// enableShare* or shareConnect() from a user gesture. Mutate shared / me like
// plain objects; read guests in animate().
// =========================================

function _shareIsJsonSerializable(value, depth) {
  if (depth === undefined) depth = 0;
  if (depth > 32) return false;
  if (value === null) return true;
  const t = typeof value;
  if (t === 'string' || t === 'boolean') return true;
  if (t === 'number') return Number.isFinite(value);
  if (t === 'undefined' || t === 'function' || t === 'symbol' || t === 'bigint') return false;
  if (Array.isArray(value)) {
    for (let i = 0; i < value.length; i++) {
      if (!_shareIsJsonSerializable(value[i], depth + 1)) return false;
    }
    return true;
  }
  if (t === 'object') {
    const proto = Object.getPrototypeOf(value);
    if (proto !== Object.prototype && proto !== null) {
      return false;
    }
    const keys = Object.keys(value);
    for (let i = 0; i < keys.length; i++) {
      if (!_shareIsJsonSerializable(value[keys[i]], depth + 1)) return false;
    }
    return true;
  }
  return false;
}

function _shareCloneJson(value) {
  return JSON.parse(JSON.stringify(value));
}

function _shareParsePath(path) {
  if (typeof path !== 'string' || path.length === 0) return [];
  return path.split('.').filter(function(p) { return p.length > 0; });
}

// Path segments that would walk into Object.prototype. A patch from another phone
// with one of these must never be applied.
const _SHARE_BLOCKED_KEYS = new Set(['__proto__', 'prototype', 'constructor']);

function _shareIsSafePath(path) {
  const parts = _shareParsePath(path);
  if (parts.length === 0) return false;
  for (let i = 0; i < parts.length; i++) {
    if (_SHARE_BLOCKED_KEYS.has(parts[i])) return false;
  }
  return true;
}

function _shareGetAtPath(obj, path) {
  const parts = _shareParsePath(path);
  let cur = obj;
  for (let i = 0; i < parts.length; i++) {
    if (cur === null || typeof cur !== 'object') return undefined;
    cur = cur[parts[i]];
  }
  return cur;
}

function _shareApplyPatchInPlace(obj, path, value) {
  if (!_shareIsSafePath(path)) return false;
  const parts = _shareParsePath(path);

  let cur = obj;
  for (let i = 0; i < parts.length - 1; i++) {
    const part = parts[i];
    const next = cur[part];
    // Arrays are walked into, so 'list.2' sets an element (array writes send index paths).
    if (next === null || typeof next !== 'object') {
      const created = {};
      cur[part] = created;
      cur = created;
    } else {
      cur = next;
    }
  }

  const leaf = parts[parts.length - 1];
  if (value === undefined) {
    delete cur[leaf];
  } else {
    cur[leaf] = value;
  }
  return true;
}

function _shareRoomKey(app, room) {
  const a = (app && String(app).trim()) || 'default';
  const r = (room && String(room).trim()) || 'main';
  return a + ':' + r;
}

// The keep option: a room that holds on to `shared` after the last phone leaves.
const _SHARE_KEEP_DEFAULT_MS = 7 * 24 * 60 * 60 * 1000;
const _SHARE_KEEP_MAX_MS = 30 * 24 * 60 * 60 * 1000;
const _SHARE_KEEP_MIN_MS = 1000;

// The quiet option: true asks the server not to send this phone the other phones' `me`
// changes. guests then holds who is here and what each had when this phone joined (and at
// each later join and leave), not their live values.
function _shareParseQuiet(value) {
  if (value === undefined || value === null || value === false) return { quiet: false };
  if (value === true) return { quiet: true };
  return { quiet: false, error: 'shareSetup(): quiet must be true or false.' };
}

// A time as milliseconds: a number of ms, or a string like '30m', '24h', '7d', '90s', '500ms'.
// Returns NaN for anything else (including a string with no unit).
function _shareParseDuration(value) {
  if (typeof value === 'number') return Number.isFinite(value) && value > 0 ? value : NaN;
  if (typeof value !== 'string') return NaN;
  const m = /^\s*(\d+(?:\.\d+)?)\s*(ms|s|m|h|d)\s*$/i.exec(value);
  if (!m) return NaN;
  const unit = { ms: 1, s: 1000, m: 60000, h: 3600000, d: 86400000 }[m[2].toLowerCase()];
  const ms = parseFloat(m[1]) * unit;
  return ms > 0 ? ms : NaN;
}

// keep: true | ms | '24h' | { expire: ms | '24h' }  ->  { expire, note? } | { error } | null (no keep).
// A time under 1 second or over 30 days is moved to the limit, with a note.
function _shareParseKeep(keep) {
  if (keep === undefined || keep === null || keep === false) return null;
  let expire = _SHARE_KEEP_DEFAULT_MS;
  if (keep === true) {
    // the default
  } else if (typeof keep === 'object' && !Array.isArray(keep)) {
    if (keep.expire !== undefined) expire = _shareParseDuration(keep.expire);
  } else {
    expire = _shareParseDuration(keep);
  }
  if (!(expire > 0)) {
    return {
      error: 'shareSetup(): keep must be true, a number of milliseconds, a string like \'24h\' (s, m, h, d) ' +
        'or { expire: \'24h\' }.'
    };
  }
  expire = Math.round(expire);
  if (expire > _SHARE_KEEP_MAX_MS) {
    return { expire: _SHARE_KEEP_MAX_MS, note: 'shareSetup(): keep is at most 30 days. Using 30 days.' };
  }
  if (expire < _SHARE_KEEP_MIN_MS) {
    return { expire: _SHARE_KEEP_MIN_MS, note: 'shareSetup(): keep is at least 1 second. Using 1 second.' };
  }
  return { expire: expire };
}

/**
 * Read Share join params from the page URL.
 * Accepts: shareHost (or host), shareRoom (or room), shareApp (or app).
 * URL values are intended for workshop link sharing.
 */
function _shareReadUrlParams(search) {
  const out = {};
  if (typeof search !== 'string') {
    if (typeof window === 'undefined' || !window.location) return out;
    search = window.location.search || '';
  }
  let params;
  try {
    params = new URLSearchParams(search.charAt(0) === '?' ? search.slice(1) : search);
  } catch (e) {
    return out;
  }
  const host = params.get('shareHost') || params.get('host');
  const room = params.get('shareRoom') || params.get('room');
  const app = params.get('shareApp') || params.get('app');
  if (host) out.host = String(host).trim();
  if (room) out.room = String(room).trim();
  if (app) out.app = String(app).trim();
  return out;
}

/**
 * Build a sketch URL that carries Share join params so phones need no code edits.
 * @param {string} [baseUrl]
 * @param {{host?: string, room?: string, app?: string}} [profile]
 * @returns {string}
 */
function _shareBuildJoinUrl(baseUrl, profile) {
  const base = baseUrl || (typeof window !== 'undefined' && window.location ? window.location.href : '');
  if (!base) return '';
  let url;
  try {
    url = new URL(base, typeof window !== 'undefined' ? window.location.href : undefined);
  } catch (e) {
    return base;
  }
  const host = profile && profile.host;
  const room = profile && profile.room;
  const app = profile && profile.app;
  if (host) {
    url.searchParams.set('shareHost', String(host).replace(/\/$/, ''));
  }
  if (room) {
    url.searchParams.set('room', String(room));
  }
  if (app && app !== 'default') {
    url.searchParams.set('app', String(app));
  } else {
    url.searchParams.delete('app');
    url.searchParams.delete('shareApp');
  }
  // Prefer canonical names; drop aliases that could confuse scanners.
  url.searchParams.delete('host');
  url.searchParams.delete('shareRoom');
  url.searchParams.delete('shareApp');
  return url.toString();
}

/**
 * Return the current page URL with shareHost / room / app query params from
 * the active shareSetup() profile (or from an explicit profile object).
 */
function getShareJoinUrl(baseUrl, profile) {
  const p = profile || _shareProfile;
  if (!p || !p.host) {
    return baseUrl || (typeof window !== 'undefined' && window.location ? window.location.href : '');
  }
  return _shareBuildJoinUrl(baseUrl, p);
}

function _shareRebuildGuestsArray() {
  const list = [];
  _shareGuestsById.forEach(function(data, id) {
    if (id === window.shareClientId) return;
    const entry = data && typeof data === 'object' ? data : {};
    // Expose id for sketches without requiring a nested {id,data} shape.
    if (entry.id !== id) {
      try {
        // Enumerable, so console.log(guests) and JSON.stringify(guests) show who is who.
        Object.defineProperty(entry, 'id', {
          value: id,
          enumerable: true,
          configurable: true,
          writable: false
        });
      } catch (e) {
        entry.id = id;
      }
    }
    list.push(entry);
  });
  window.guests = list;
}

// Objects and arrays are both wrapped, so shared.list.push(3) and shared.list[0] = 9
// sync like shared.score = 1 does (arrays send index paths plus length).
function _shareCreateProxy(target, scope, pathPrefix) {
  return new Proxy(target, {
    get: function(obj, prop) {
      if (prop === '__shareRaw') return obj;
      const val = Reflect.get(obj, prop);
      if (
        val !== null &&
        typeof val === 'object' &&
        typeof prop === 'string' &&
        Object.prototype.hasOwnProperty.call(obj, prop)
      ) {
        const nextPath = pathPrefix ? pathPrefix + '.' + prop : prop;
        return _shareCreateProxy(val, scope, nextPath);
      }
      return val;
    },
    set: function(obj, prop, value) {
      if (typeof prop === 'symbol') {
        obj[prop] = value;
        return true;
      }
      if (_SHARE_BLOCKED_KEYS.has(prop)) {
        debugError('share: "' + prop + '" cannot be used as a key');
        return false;
      }
      if (!_shareApplyingRemote && value !== undefined && !_shareIsJsonSerializable(value)) {
        debugError('share: value for "' + prop + '" must be JSON-serializable');
        return false;
      }
      const isObject = value !== null && typeof value === 'object';
      // me.x = mouseX every frame should cost nothing while the value is unchanged.
      if (!isObject && Object.prototype.hasOwnProperty.call(obj, prop) && Object.is(obj[prop], value)) {
        return true;
      }
      const path = pathPrefix ? pathPrefix + '.' + prop : String(prop);
      // Store a copy: later edits to the sketch's own object (or another shared proxy)
      // must not change shared state without syncing.
      const stored = isObject ? _shareCloneJson(value) : value;
      const ok = Reflect.set(obj, prop, stored);
      if (ok && !_shareApplyingRemote) {
        _shareQueuePatch(scope, path, stored);
      }
      return ok;
    },
    deleteProperty: function(obj, prop) {
      if (typeof prop === 'symbol') {
        return Reflect.deleteProperty(obj, prop);
      }
      if (!Object.prototype.hasOwnProperty.call(obj, prop)) return true;
      const path = pathPrefix ? pathPrefix + '.' + prop : String(prop);
      const ok = Reflect.deleteProperty(obj, prop);
      if (ok && !_shareApplyingRemote) {
        _shareQueuePatch(scope, path, undefined);
      }
      return ok;
    }
  });
}

function _shareBindProxies() {
  window.shared = _shareCreateProxy(_shareSharedRoot, 'shared', '');
  window.me = _shareCreateProxy(_shareMeRoot, 'me', '');
}

function _shareResetLocalState(seedShared, seedMe) {
  _shareSharedRoot = seedShared && typeof seedShared === 'object' && !Array.isArray(seedShared)
    ? _shareCloneJson(seedShared)
    : {};
  _shareMeRoot = seedMe && typeof seedMe === 'object' && !Array.isArray(seedMe)
    ? _shareCloneJson(seedMe)
    : {};
  _shareGuestsById = new Map();
  window.guests = [];
  _shareBindProxies();
}

function isShareSupported() {
  if (typeof WebSocket === 'undefined') {
    window.shareSupported = false;
    window.shareStatus = 'unsupported';
    window.shareError = 'WebSocket is not available in this environment.';
    return false;
  }
  window.shareSupported = true;
  if (window.shareStatus === 'unsupported') {
    window.shareStatus = 'idle';
    window.shareError = '';
  }
  return true;
}

function shareSetup(config) {
  config = config && typeof config === 'object' ? config : {};
  const fromUrl = _shareReadUrlParams();

  // URL params win so a shared / QR link configures every phone without edits.
  const host = (fromUrl.host || config.host || '').trim();
  const room = (fromUrl.room || config.room || '').trim();
  if (fromUrl.room && config.room && fromUrl.room !== config.room) {
    console.info('three-phone Share: the address has ?room=' + fromUrl.room + ', so it is used instead of ' +
      "room: '" + config.room + "' in shareSetup().");
  }
  if (fromUrl.host && config.host && fromUrl.host.replace(/\/$/, '') !== String(config.host).replace(/\/$/, '')) {
    console.info('three-phone Share: the address has ?shareHost=' + fromUrl.host + ', so it is used instead of ' +
      'the host in shareSetup().');
  }
  const app = (fromUrl.app || config.app || 'default').trim() || 'default';

  if (!host) {
    debugError(
      'shareSetup() needs a host: pass host in config, or open a link with ?shareHost=https://….workers.dev'
    );
    return false;
  }
  if (!room) {
    debugError(
      'shareSetup() needs a room: pass room in config, or open a link with ?room=demo'
    );
    return false;
  }

  isShareSupported();

  const sharedInit =
    config.shared && typeof config.shared === 'object' && !Array.isArray(config.shared)
      ? config.shared
      : {};
  const meInit =
    config.me && typeof config.me === 'object' && !Array.isArray(config.me)
      ? config.me
      : {};

  if (!_shareIsJsonSerializable(sharedInit) || !_shareIsJsonSerializable(meInit)) {
    debugError('shareSetup(): shared and me must be JSON-serializable plain objects.');
    return false;
  }

  const keepOption = _shareParseKeep(config.keep);
  if (keepOption && keepOption.error) {
    debugError(keepOption.error);
    return false;
  }
  if (keepOption && keepOption.note) debugWarn(keepOption.note);

  const quietOption = _shareParseQuiet(config.quiet);
  if (quietOption.error) {
    debugError(quietOption.error);
    return false;
  }

  _shareProfile = {
    host: String(host).replace(/\/$/, ''),
    room: String(room),
    app: String(app),
    shared: _shareCloneJson(sharedInit),
    me: _shareCloneJson(meInit),
    // Ask the server to keep this room's `shared` after the last phone leaves. Only the
    // first phone to create the room sets this; the welcome says what the room does.
    keep: keepOption ? { expire: keepOption.expire } : null,
    // Ask the server not to send other phones' `me` changes. Every phone chooses for itself.
    quiet: quietOption.quiet,
    autoReconnect: config.autoReconnect !== false,
    sendInterval: Number.isFinite(config.sendInterval) && config.sendInterval >= 0
      ? config.sendInterval
      : _SHARE_DEFAULT_SEND_INTERVAL,
    // A locked or backgrounded phone leaves the room right away instead of lingering
    // in everyone's guests (and possibly as host) until its socket times out.
    disconnectWhenHidden: config.disconnectWhenHidden !== undefined
      ? !!config.disconnectWhenHidden
      : !!window.isMobile,
    // A phone whose screen locks leaves the room, so joining asks for a wake lock.
    keepScreenOn: config.keepScreenOn !== false
  };
  _shareBindVisibility();

  window.shareRoom = _shareRoomKey(_shareProfile.app, _shareProfile.room);
  _shareClearQueues();
  _shareResetLocalState(_shareProfile.shared, _shareProfile.me);
  window.shareStatus = 'idle';
  window.shareError = '';
  window.shareConnected = false;
  window.shareClientId = '';
  window.shareIsHost = false;
  window.shareKept = false;
  window.shareKeptUntil = 0;
  window.shareQuiet = false;
  _shareSetOwner(undefined);
  _shareKeptSeen = false;
  _shareReadySent = false;
  debug(
    'shareSetup room=' + window.shareRoom + ' host=' + _shareProfile.host +
    (fromUrl.host || fromUrl.room ? ' (from URL)' : '')
  );
  return true;
}

function _shareWsUrl() {
  const host = _shareProfile.host;
  const key = encodeURIComponent(_shareRoomKey(_shareProfile.app, _shareProfile.room));
  const wsBase = host.replace(/^http/i, 'ws');
  return wsBase + '/parties/share-room/' + key;
}

function _shareSend(obj) {
  if (!_shareSocket || _shareSocket.readyState !== WebSocket.OPEN) return false;
  try {
    _shareSocket.send(JSON.stringify(obj));
    return true;
  } catch (err) {
    debugError('share send failed: ' + (err && err.message ? err.message : err));
    return false;
  }
}

// Queue a change and send it with the next batch. A queued op that this one overwrites
// (same path, or a path inside it) is dropped; everything else keeps its order.
function _shareQueuePatch(scope, path, value) {
  if (!window.shareConnected) return;
  if (!_shareIsSafePath(path)) {
    debugError('share patch rejected: invalid path ' + path);
    return;
  }
  if (value !== undefined && !_shareIsJsonSerializable(value)) {
    debugError('share patch rejected: non-JSON value at ' + path);
    return;
  }
  const inside = path + '.';
  _shareOutbox = _shareOutbox.filter(function(op) {
    return !(op.scope === scope && (op.path === path || op.path.indexOf(inside) === 0));
  });
  const op = { scope: scope, path: path };
  if (value !== undefined) op.value = _shareCloneJson(value);
  _shareOutbox.push(op);

  const interval = _shareProfile ? _shareProfile.sendInterval : 0;
  if (interval <= 0) {
    _shareFlush();
  } else if (!_shareFlushTimer) {
    _shareFlushTimer = setTimeout(_shareFlush, interval);
  }
}

function _shareFlush() {
  if (_shareFlushTimer) {
    clearTimeout(_shareFlushTimer);
    _shareFlushTimer = null;
  }
  if (_shareOutbox.length === 0) return;
  const ops = _shareOutbox;
  _shareOutbox = [];
  if (!window.shareConnected) return;
  const msg = ops.length === 1
    ? Object.assign({ type: 'patch', v: _SHARE_PROTOCOL_VERSION }, ops[0])
    : { type: 'batch', v: _SHARE_PROTOCOL_VERSION, ops: ops };
  if (!_shareSend(msg)) return;
  for (let i = 0; i < ops.length; i++) {
    if (ops[i].scope === 'shared') {
      _sharePending.set(ops[i].path, (_sharePending.get(ops[i].path) || 0) + 1);
    }
  }
}

function _shareClearQueues() {
  if (_shareFlushTimer) {
    clearTimeout(_shareFlushTimer);
    _shareFlushTimer = null;
  }
  _shareOutbox = [];
  _sharePending = new Map();
}

// Shared paths with a local write the worker has not applied yet: queued or unechoed.
function _shareUnconfirmedPaths() {
  const paths = [];
  _sharePending.forEach(function(count, p) { paths.push(p); });
  for (let i = 0; i < _shareOutbox.length; i++) {
    if (_shareOutbox[i].scope === 'shared') paths.push(_shareOutbox[i].path);
  }
  return paths;
}

function shareSet(path, value) {
  if (typeof path !== 'string' || !_shareIsSafePath(path)) {
    debugError('shareSet(path, value) requires a non-empty path string (no __proto__ / prototype / constructor).');
    return false;
  }
  if (value !== undefined && !_shareIsJsonSerializable(value)) {
    debugError('shareSet(): value must be JSON-serializable.');
    return false;
  }
  _shareApplyingRemote = true;
  try {
    _shareApplyPatchInPlace(_shareSharedRoot, path, value === undefined ? undefined : _shareCloneJson(value));
  } finally {
    _shareApplyingRemote = false;
  }
  _shareQueuePatch('shared', path, value);
  return true;
}

function shareSetMe(path, value) {
  if (typeof path !== 'string' || !_shareIsSafePath(path)) {
    debugError('shareSetMe(path, value) requires a non-empty path string (no __proto__ / prototype / constructor).');
    return false;
  }
  if (value !== undefined && !_shareIsJsonSerializable(value)) {
    debugError('shareSetMe(): value must be JSON-serializable.');
    return false;
  }
  _shareApplyingRemote = true;
  try {
    _shareApplyPatchInPlace(_shareMeRoot, path, value === undefined ? undefined : _shareCloneJson(value));
  } finally {
    _shareApplyingRemote = false;
  }
  _shareQueuePatch('me', path, value);
  return true;
}

/**
 * Send a one-shot event. Everyone else in the room gets it, or one member with { to: id }.
 * @param {string} name
 * @param {*} [data]
 * @param {{to?: string}} [options] to: the id of one guest, such as guests[0].id or shareOwner
 * @returns {boolean} false if it was not sent
 */
function shareEmit(name, data, options) {
  if (!window.shareConnected) {
    debugWarn('shareEmit(): not connected.');
    return false;
  }
  if (typeof name !== 'string' || name.length === 0) {
    debugError('shareEmit(name, data?) requires a non-empty name.');
    return false;
  }
  if (data !== undefined && !_shareIsJsonSerializable(data)) {
    debugError('shareEmit(): data must be JSON-serializable.');
    return false;
  }
  // An event meant for one member is never sent to everyone instead, so { to: undefined } and
  // an older server both refuse it.
  let to = null;
  if (options && typeof options === 'object' && 'to' in options) {
    to = options.to;
    if (typeof to !== 'string' || to.length === 0) {
      debugError('shareEmit(): to must be the id of a guest, such as guests[0].id.');
      return false;
    }
    if (!_shareGuestsById.has(to) || to === window.shareClientId) {
      debugWarn('shareEmit(): nobody else in the room has the id ' + to + '.');
      return false;
    }
    if (!_shareDirect) {
      debugWarn('shareEmit(): this server cannot send to one guest (redeploy P5PhoneShare). Not sent.');
      return false;
    }
  }
  // Send queued changes first, so others see the state the event refers to.
  _shareFlush();
  const msg = {
    type: 'emit',
    v: _SHARE_PROTOCOL_VERSION,
    name: name
  };
  if (data !== undefined) {
    msg.data = _shareCloneJson(data);
  }
  if (to !== null) msg.to = to;
  return _shareSend(msg);
}

/**
 * Listen for one event by name, as many times as you like. The sketch's own shareEvent()
 * still runs, so an add-on can listen without taking it.
 * @param {string} name
 * @param {function(*, string|null)} fn called with (data, from)
 * @returns {function()} call it to stop listening
 */
function shareOn(name, fn) {
  if (typeof name !== 'string' || name.length === 0 || typeof fn !== 'function') {
    debugError('shareOn(name, fn) needs an event name and a function.');
    return function() {};
  }
  const listener = { name: name, fn: fn };
  _shareListeners.push(listener);
  return function() {
    _shareListeners = _shareListeners.filter(function(l) { return l !== listener; });
  };
}

function _shareTellListeners(name, data, from) {
  const listeners = _shareListeners; // a listener may stop itself while this runs
  for (let i = 0; i < listeners.length; i++) {
    if (listeners[i].name !== name) continue;
    try {
      listeners[i].fn(data, from);
    } catch (err) {
      console.error(err); // one add-on's mistake does not stop the others or the sketch
    }
  }
}

// The room's owner, from a welcome or presence message. The server leaves the field out for
// an ordinary room, and sends null while the owner is not here. An older server never has it.
function _shareSetOwner(owner) {
  window.shareOwned = owner !== undefined;
  window.shareOwner = typeof owner === 'string' ? owner : '';
}

// ---- Share helpers -------------------------------------------------------------

// Joining from a tap in enablePermissionsTap(['gyro', 'share']). It does not wait for
// the room, so the other permissions and userSetupComplete() run straight away.
function _requestShareJoinCore() {
  if (!_shareProfile) {
    debugError("'share' in the permission list needs shareSetup() first.");
    return false;
  }
  shareConnect().catch(function() {});
  return true;
}

/**
 * The guest with this id, or `me` when the id is this phone's own.
 * Use it with the third argument of shareEvent(name, data, from) to find who sent an event.
 * @param {string} id
 * @returns {object|null} that phone's me, or null if it is not in the room
 */
function shareGuest(id) {
  if (!id) return null;
  if (id === window.shareClientId) return window.me;
  return _shareGuestsById.get(id) || null;
}

/**
 * The guests that have a field, or that have it set to a value.
 * guestsWith('value') skips phones that have not sent a value yet.
 * guestsWith('role', 'phone') skips a projector page in the same room.
 * @param {string} field
 * @param {*} [value]
 * @returns {object[]}
 */
function guestsWith(field, value) {
  const list = Array.isArray(window.guests) ? window.guests : [];
  if (arguments.length < 2) {
    return list.filter(function(g) { return g && g[field] !== undefined && g[field] !== null; });
  }
  return list.filter(function(g) { return g && g[field] === value; });
}

/**
 * One plain sentence about the room connection, to show on screen (a DOM label or a text sprite).
 * @returns {string}
 */
function shareStatusText() {
  if (window.shareStatus === 'unsupported' || window.shareSupported === false) {
    return 'This browser cannot join a room.';
  }
  if (!_shareProfile) {
    return 'No room yet. Call shareSetup({ host, room }) first.';
  }
  const room = _shareProfile.room;
  if (window.shareConnected) {
    const n = Array.isArray(window.guests) ? window.guests.length : 0;
    return 'In room ' + room + ' · ' + (n === 0 ? 'nobody else here yet' : n === 1 ? '1 other here' : n + ' others here');
  }
  if (window.shareStatus === 'connecting') return 'Joining room ' + room + '…';
  if (window.shareStatus === 'error') {
    const why = window.shareError || 'Share WebSocket error';
    if (/protocol/i.test(why)) return 'The server is a different version of Share. Redeploy it. (' + why + ')';
    return _shareReconnectTimer
      ? 'Cannot reach the room. Trying again. (' + why + ')'
      : 'Cannot reach the room. (' + why + ')';
  }
  return 'Tap to join room ' + room + '.';
}

// ---- Keep the screen on ----------------------------------------------------------
// A phone leaves its Share room when the screen locks. Share asks for a wake lock when
// it joins; keepScreenOn() asks for one in any sketch. The lock is dropped by the
// browser when the page is hidden, so it is asked for again when the page comes back.
// (Its state is with the other internals at the top of the file.)

/**
 * Keep the screen on while the page is showing. Call it from a tap on iPhone.
 * keepScreenOn(false) lets the screen sleep again.
 * @param {boolean} [on=true]
 * @returns {Promise<boolean>} true if the screen is being kept on
 */
function keepScreenOn(on) {
  return _keepScreenOnCore(on !== false);
}

function _keepScreenOnCore(on) {
  if (!on) {
    _wakeLockWanted = false;
    const sentinel = _wakeLockSentinel;
    _wakeLockSentinel = null;
    window.screenAwake = false;
    if (sentinel && !sentinel.released) sentinel.release().catch(function() {});
    return Promise.resolve(false);
  }
  _wakeLockWanted = true;
  if (!_wakeLockBound && typeof document !== 'undefined') {
    _wakeLockBound = true;
    document.addEventListener('visibilitychange', function() {
      if (_wakeLockWanted && document.visibilityState === 'visible') _requestWakeLock();
    });
  }
  return _requestWakeLock();
}

function _requestWakeLock() {
  if (typeof navigator === 'undefined' || !navigator.wakeLock ||
      typeof navigator.wakeLock.request !== 'function') {
    return Promise.resolve(false);
  }
  if (_wakeLockSentinel && !_wakeLockSentinel.released) return Promise.resolve(true);
  if (typeof document !== 'undefined' && document.visibilityState === 'hidden') {
    return Promise.resolve(false);
  }
  let request;
  try {
    request = navigator.wakeLock.request('screen');
  } catch (err) {
    return Promise.resolve(false);
  }
  return Promise.resolve(request).then(function(sentinel) {
    if (!_wakeLockWanted) {
      sentinel.release().catch(function() {});
      return false;
    }
    _wakeLockSentinel = sentinel;
    window.screenAwake = true;
    sentinel.addEventListener('release', function() {
      if (_wakeLockSentinel === sentinel) {
        _wakeLockSentinel = null;
        window.screenAwake = false;
      }
    });
    return true;
  }).catch(function(err) {
    debug('keepScreenOn: ' + (err && err.message ? err.message : err));
    window.screenAwake = false;
    return false;
  });
}

// Put `shared` back to the value given to shareSetup() (or {}) for everyone in the room, and
// erase the kept copy. Any phone in the room can call it. `me` and guests are not touched.
function shareClear() {
  if (!window.shareConnected) {
    debugWarn('shareClear(): not connected.');
    return false;
  }
  // Changes made just before the clear are sent first, so the clear removes them too.
  _shareFlush();
  return _shareSend({
    type: 'clear',
    v: _SHARE_PROTOCOL_VERSION,
    shared: _shareCloneJson(_shareProfile.shared)
  });
}

// The worker applies patches in one order and sends every shared patch to everyone,
// the sender included. A phone keeps its own unconfirmed writes on screen and skips
// remote writes that one of them will override on the worker, so all phones settle
// on the worker's value even when two write the same key at once.
function _shareApplySharedPatch(path, value, clientId) {
  if (clientId && clientId === window.shareClientId && _sharePending.has(path)) {
    // Echo of my own write: the worker has applied it. Local state already shows it.
    // (An echo with no pending write comes after a reset or an error cleared the list:
    // the room's value was not on screen, so it is applied below.)
    const left = _sharePending.get(path) - 1;
    if (left > 0) _sharePending.set(path, left);
    else _sharePending.delete(path);
    return false;
  }
  const unconfirmed = _shareUnconfirmedPaths();
  const inside = [];
  for (let i = 0; i < unconfirmed.length; i++) {
    const p = unconfirmed[i];
    // My write to this path, or to an object containing it, reaches the worker later.
    if (p === path || path.indexOf(p + '.') === 0) return false;
    if (p.indexOf(path + '.') === 0) inside.push(p);
  }
  // A remote write replaces an object I have unconfirmed writes inside: apply it, then
  // put my writes back on top, as the worker will.
  const keep = inside.map(function(p) {
    const v = _shareGetAtPath(_shareSharedRoot, p);
    return [p, v === undefined ? undefined : _shareCloneJson(v)];
  });
  _shareApplyPatchInPlace(_shareSharedRoot, path, value);
  for (let i = 0; i < keep.length; i++) {
    _shareApplyPatchInPlace(_shareSharedRoot, keep[i][0], keep[i][1]);
  }
  return true;
}

function _shareApplyRemotePatch(msg, fromId) {
  const scope = msg.scope;
  const path = msg.path;
  const value = Object.prototype.hasOwnProperty.call(msg, 'value') ? msg.value : undefined;
  const clientId = fromId || msg.clientId;
  if (!_shareIsSafePath(path)) return;

  _shareApplyingRemote = true;
  try {
    if (scope === 'shared') {
      if (_shareApplySharedPatch(path, value, clientId) && typeof shareReceive === 'function') {
        shareReceive(path, value);
      }
    } else if (scope === 'me') {
      if (clientId && clientId === window.shareClientId) {
        _shareApplyPatchInPlace(_shareMeRoot, path, value);
      } else if (clientId) {
        let guest = _shareGuestsById.get(clientId);
        if (!guest) {
          guest = {};
          _shareGuestsById.set(clientId, guest);
        }
        _shareApplyPatchInPlace(guest, path, value);
        _shareRebuildGuestsArray();
      }
      if (typeof shareReceive === 'function') {
        shareReceive(path, value);
      }
    }
  } finally {
    _shareApplyingRemote = false;
  }
}

// The server's keep status (welcome.keep or a 'kept' message): { expire, remaining } in ms.
// Without it (an older server, or a room that is not kept) shareKept is false.
function _shareSetKept(keep) {
  const remaining = keep && Number.isFinite(keep.remaining) ? Math.max(0, keep.remaining) : null;
  if (keep && typeof keep === 'object' && remaining !== null) {
    window.shareKept = true;
    _shareKeptSeen = true;
    // The server sends time left, not a clock time, so a phone's clock being off does not matter.
    window.shareKeptUntil = Date.now() + remaining;
  } else {
    window.shareKept = false;
    window.shareKeptUntil = 0;
  }
}

// The room's `shared` was replaced as a whole: shareClear(), or the server refused a write
// and sends its real state back. Writes of mine the server has not applied yet come after
// this on the server, so they stay on screen on top of it.
function _shareApplyReset(sharedValue) {
  const unconfirmed = _shareUnconfirmedPaths();
  const keep = unconfirmed.map(function(p) {
    const v = _shareGetAtPath(_shareSharedRoot, p);
    return [p, v === undefined ? undefined : _shareCloneJson(v)];
  });
  _shareApplyingRemote = true;
  try {
    _shareSharedRoot = sharedValue && typeof sharedValue === 'object' && !Array.isArray(sharedValue)
      ? _shareCloneJson(sharedValue)
      : {};
    for (let i = 0; i < keep.length; i++) {
      _shareApplyPatchInPlace(_shareSharedRoot, keep[i][0], keep[i][1]);
    }
    _shareBindProxies();
  } finally {
    _shareApplyingRemote = false;
  }
}

function _shareHandleMessage(raw) {
  let msg;
  try {
    msg = JSON.parse(raw);
  } catch (e) {
    debugWarn('share: ignoring non-JSON message');
    return;
  }
  if (!msg || typeof msg.type !== 'string') return;

  switch (msg.type) {
    case 'welcome': {
      window.shareClientId = msg.clientId || '';
      window.shareIsHost = !!msg.isHost;
      _shareClearQueues();
      _shareApplyingRemote = true;
      try {
        _shareSharedRoot = msg.shared && typeof msg.shared === 'object' ? _shareCloneJson(msg.shared) : {};
        _shareMeRoot = msg.you && typeof msg.you === 'object' ? _shareCloneJson(msg.you) : _shareCloneJson(_shareMeRoot);
        _shareBindProxies();
        _shareGuestsById = new Map();
        const guests = Array.isArray(msg.guests) ? msg.guests : [];
        for (let i = 0; i < guests.length; i++) {
          const g = guests[i];
          if (g && g.id) {
            _shareGuestsById.set(g.id, g.data && typeof g.data === 'object' ? _shareCloneJson(g.data) : {});
          }
        }
        _shareRebuildGuestsArray();
      } finally {
        _shareApplyingRemote = false;
      }
      _shareSetKept(msg.keep);
      if (_shareProfile && _shareProfile.keep && !window.shareKept) {
        debugWarn('share: keep was asked for, but this room is not kept. Either the room was ' +
          'created without keep and is still open, or the server is older (redeploy the P5PhoneShare worker from p5-phone).');
      }
      _shareSetOwner(msg.owner);
      _shareDirect = msg.direct === true;
      // The welcome says whether the server used the quiet option. An older server ignores it.
      window.shareQuiet = msg.quiet === true;
      if (_shareProfile && _shareProfile.quiet && !window.shareQuiet) {
        debugWarn('share: quiet was asked for, but the server does not support it, so it sends ' +
          'everything (redeploy the P5PhoneShare worker from p5-phone). guests will still update live.');
      }
      window.shareConnected = true;
      window.shareStatus = 'connected';
      window.shareError = '';
      if (!_shareReadySent) {
        _shareReadySent = true;
        if (typeof shareReady === 'function') {
          shareReady();
        }
      }
      debug('share welcome id=' + window.shareClientId + ' host=' + window.shareIsHost);
      break;
    }
    case 'patch':
      _shareApplyRemotePatch(msg, msg.clientId);
      break;
    case 'batch': {
      const ops = Array.isArray(msg.ops) ? msg.ops : [];
      for (let i = 0; i < ops.length; i++) {
        if (ops[i] && typeof ops[i] === 'object') _shareApplyRemotePatch(ops[i], msg.clientId);
      }
      break;
    }
    case 'presence': {
      const before = _shareGuestsById;
      _shareGuestsById = new Map();
      const guests = Array.isArray(msg.guests) ? msg.guests : [];
      for (let i = 0; i < guests.length; i++) {
        const g = guests[i];
        if (g && g.id && g.id !== window.shareClientId) {
          _shareGuestsById.set(g.id, g.data && typeof g.data === 'object' ? _shareCloneJson(g.data) : {});
        }
      }
      _shareRebuildGuestsArray();
      _shareSetOwner(msg.owner);
      // The worker names who joined or left. guests is already up to date when these run.
      if (typeof msg.joined === 'string' && msg.joined !== window.shareClientId &&
          _shareGuestsById.has(msg.joined) && typeof shareJoined === 'function') {
        shareJoined(msg.joined, _shareGuestsById.get(msg.joined));
      }
      if (typeof msg.left === 'string' && msg.left !== window.shareClientId &&
          typeof shareLeft === 'function') {
        shareLeft(msg.left, before.get(msg.left) || {});
      }
      break;
    }
    case 'host': {
      const wasHost = window.shareIsHost;
      window.shareIsHost = !!msg.isHost;
      if (wasHost !== window.shareIsHost && typeof shareHostChanged === 'function') {
        shareHostChanged(window.shareIsHost);
      }
      break;
    }
    case 'emit': {
      // The worker stamps every event with the sender's id, so a sketch can tell who sent it.
      const from = typeof msg.clientId === 'string' ? msg.clientId : null;
      _shareTellListeners(msg.name, msg.data, from);
      if (typeof shareEvent === 'function') {
        shareEvent(msg.name, msg.data, from);
      }
      break;
    }
    case 'kept':
      // Each change moves the deadline; the server says where it is now.
      _shareSetKept(msg);
      break;
    case 'reset':
      _shareApplyReset(msg.shared);
      break;
    case 'error':
      // A write the worker rejected is never echoed; stop waiting on pending writes.
      _sharePending = new Map();
      window.shareError = msg.message || 'Share server error';
      // A rejected write leaves the connection up; only a failed join is an error state.
      if (!window.shareConnected) window.shareStatus = 'error';
      debugError('share: ' + window.shareError);
      break;
    default:
      break;
  }
}

function _shareClearReconnect() {
  if (_shareReconnectTimer) {
    clearTimeout(_shareReconnectTimer);
    _shareReconnectTimer = null;
  }
}

function _shareScheduleReconnect() {
  if (!_shareProfile || !_shareProfile.autoReconnect || _shareReconnectStopped) return;
  if (_shareReconnectTimer) return;
  const delay = _SHARE_RECONNECT_DELAYS[
    Math.min(_shareReconnectAttempt, _SHARE_RECONNECT_DELAYS.length - 1)
  ];
  _shareReconnectAttempt += 1;
  debug('share reconnect in ' + delay + 'ms (attempt ' + _shareReconnectAttempt + ')');
  _shareReconnectTimer = setTimeout(function() {
    _shareReconnectTimer = null;
    shareConnect().catch(function() {});
  }, delay);
}

function shareConnect() {
  if (!_shareProfile) {
    debugError('Call shareSetup() before shareConnect().');
    return Promise.reject(new Error('shareSetup required'));
  }
  if (!isShareSupported()) {
    return Promise.reject(new Error(window.shareError || 'WebSocket unsupported'));
  }

  _shareReconnectStopped = false;
  _shareHiddenClosed = false;
  _shareClearReconnect();
  if (_shareProfile.keepScreenOn) _keepScreenOnCore(true);

  if (_shareSocket && (_shareSocket.readyState === WebSocket.OPEN || _shareSocket.readyState === WebSocket.CONNECTING)) {
    return Promise.resolve();
  }

  window.shareStatus = 'connecting';
  window.shareError = '';
  window.shareConnected = false;
  _shareReadySent = false;

  return new Promise(function(resolve, reject) {
    let settled = false;
    const url = _shareWsUrl();
    debug('share connecting ' + url);

    let socket;
    try {
      socket = new WebSocket(url);
    } catch (err) {
      window.shareStatus = 'error';
      window.shareError = err && err.message ? err.message : String(err);
      reject(err);
      return;
    }

    _shareSocket = socket;

    socket.onopen = function() {
      _shareReconnectAttempt = 0;
      const hello = {
        type: 'hello',
        v: _SHARE_PROTOCOL_VERSION,
        app: _shareProfile.app,
        room: _shareProfile.room,
        // Current state, not the shareSetup() seed: me set before joining or before a
        // reconnect survives, and an emptied room is reseeded from where it was. A kept
        // room is the exception: its content must be able to expire, so a phone that
        // comes back to a room that was kept offers only its starting value.
        me: _shareCloneJson(_shareMeRoot),
        shared: _shareCloneJson(_shareKeptSeen ? _shareProfile.shared : _shareSharedRoot)
      };
      if (_shareProfile.keep) hello.keep = { expire: _shareProfile.keep.expire };
      if (_shareProfile.quiet) hello.quiet = true;
      _shareSend(hello);
      if (!settled) {
        settled = true;
        resolve();
      }
    };

    socket.onmessage = function(event) {
      if (_shareSocket !== socket) return; // replaced by a newer connection
      _shareHandleMessage(event.data);
    };

    socket.onerror = function() {
      window.shareStatus = 'error';
      if (!window.shareError) {
        window.shareError = 'Share WebSocket error';
      }
      if (!settled) {
        settled = true;
        reject(new Error(window.shareError));
      }
    };

    socket.onclose = function() {
      if (_shareSocket && _shareSocket !== socket) return; // replaced by a newer connection
      const wasConnected = window.shareConnected;
      window.shareConnected = false;
      if (window.shareStatus !== 'unsupported') {
        window.shareStatus = _shareReconnectStopped || _shareHiddenClosed ? 'idle' : 'error';
      }
      if (_shareSocket === socket) {
        _shareSocket = null;
      }
      _shareClearQueues();
      // A page that is out of the room must not keep counting phones it can no longer see.
      _shareGuestsById = new Map();
      _shareRebuildGuestsArray();
      window.shareOwner = ''; // still an owned room, and nobody is here as far as this page knows
      if (wasConnected && typeof shareClosed === 'function') {
        shareClosed();
      }
      if (!_shareReconnectStopped && !_shareHiddenClosed) {
        _shareScheduleReconnect();
      }
    };
  });
}

// Close with an explicit code. A bare close() sends no status, and PartyServer cannot
// echo the reserved 1005 back, so the socket would sit half-open on the phone.
function _shareCloseSocket(reason) {
  if (!_shareSocket) return;
  try {
    _shareSocket.close(1000, reason || 'bye');
  } catch (e) { /* ignore */ }
}

function shareDisconnect() {
  _shareReconnectStopped = true;
  _shareHiddenClosed = false;
  _shareClearReconnect();
  _shareClearQueues();
  if (_shareSocket) {
    _shareCloseSocket('disconnect');
    _shareSocket = null;
  }
  window.shareConnected = false;
  window.shareStatus = 'idle';
  window.shareIsHost = false;
  window.shareClientId = '';
  window.shareKept = false;
  window.shareKeptUntil = 0;
  window.shareQuiet = false;
  _shareSetOwner(undefined);
  _shareReadySent = false;
  _shareGuestsById = new Map();
  _shareRebuildGuestsArray();
}

function _shareBindVisibility() {
  if (_shareVisibilityBound || typeof document === 'undefined') return;
  _shareVisibilityBound = true;
  document.addEventListener('visibilitychange', function() {
    if (!_shareProfile || !_shareProfile.disconnectWhenHidden || _shareReconnectStopped) return;
    if (document.visibilityState === 'hidden') {
      if (!_shareSocket && !_shareReconnectTimer) return;
      _shareHiddenClosed = true;
      _shareClearReconnect();
      _shareFlush();
      _shareCloseSocket('hidden');
    } else if (_shareHiddenClosed) {
      shareConnect().catch(function() {});
    }
  });
}

function _normalizePermissionList(permissions) {
  const aliasMap = {
    sensor: 'sensors',
    sensors: 'sensors',
    motion: 'sensors',
    orientation: 'sensors',
    gyro: 'sensors',
    gyroscope: 'sensors',
    accelerometer: 'sensors',
    mic: 'mic',
    microphone: 'mic',
    audioin: 'mic',
    sound: 'sound',
    audio: 'sound',
    audiooutput: 'sound',
    output: 'sound',
    speech: 'speech',
    voice: 'speech',
    recognition: 'speech',
    vibration: 'vibration',
    vibrate: 'vibration',
    haptic: 'vibration',
    haptics: 'vibration',
    torch: 'torch',
    flashlight: 'torch',
    flash: 'torch',
    light: 'torch',
    nfc: 'nfc',
    tag: 'nfc',
    tags: 'nfc',
    geo: 'geo',
    gps: 'geo',
    location: 'geo',
    geolocation: 'geo',
    camera: 'camera',
    video: 'camera',
    webcam: 'camera',
    share: 'share',
    room: 'share',
    rooms: 'share'
  };

  const source = Array.isArray(permissions)
    ? permissions
    : (typeof permissions === 'string' ? permissions.split(/[\s,]+/) : []);
  const normalized = [];

  for (const permission of source) {
    const key = String(permission).trim().toLowerCase().replace(/[-_]/g, '');
    if (!key) continue;

    if (key === 'all') {
      for (const defaultPermission of ['sensors', 'mic']) {
        if (!normalized.includes(defaultPermission)) {
          normalized.push(defaultPermission);
        }
      }
      continue;
    }

    // Magic-window AR expands to the camera+sensors pair (see enableAR*). A
    // compound branch, not an aliasMap entry, since aliasMap is strictly 1:1.
    if (key === 'ar' || key === 'magicwindow') {
      for (const defaultPermission of ['camera', 'sensors']) {
        if (!normalized.includes(defaultPermission)) {
          normalized.push(defaultPermission);
        }
      }
      continue;
    }

    const normalizedPermission = aliasMap[key];
    if (!normalizedPermission) {
      console.warn('three-phone: Unknown permission type:', permission);
      continue;
    }

    if (!normalized.includes(normalizedPermission)) {
      normalized.push(normalizedPermission);
    }
  }

  if (normalized.length === 0) {
    console.warn('three-phone: No valid permission types provided. Use sensors, mic, sound, speech, vibration, torch, nfc, geo, camera or share.');
  }

  return normalized;
}

async function _requestPermissionsCore(permissions) {
  const normalized = _normalizePermissionList(permissions);

  // Joining keeps the screen on, and a wake lock is surest asked for inside the tap.
  if (normalized.includes('share') && (!_shareProfile || _shareProfile.keepScreenOn)) _keepScreenOnCore(true);

  for (const permission of normalized) {
    if (permission === 'sensors') {
      await _requestMotionPermissionsCore();
    } else if (permission === 'mic') {
      await _requestMicrophonePermissionsCore();
    } else if (permission === 'sound') {
      await _requestSoundOutputCore();
    } else if (permission === 'speech') {
      await _requestSpeechPermissionCore();
    } else if (permission === 'vibration') {
      await _requestVibrationPermissionCore();
    } else if (permission === 'torch') {
      await _requestTorchPermissionCore();
    } else if (permission === 'nfc') {
      await _requestNfcPermissionCore();
    } else if (permission === 'geo') {
      await _requestGeoPermissionCore();
    } else if (permission === 'camera') {
      await _requestCameraPermissionCore();
    } else if (permission === 'share') {
      _requestShareJoinCore();
    }
  }

  return normalized;
}

// Wrapped versions that notify the sketch (used by single-permission functions).
async function _requestMotionPermissions() {
  await _requestMotionPermissionsCore();
  _notifySketchReady();
}

async function _requestMicrophonePermissions() {
  await _requestMicrophonePermissionsCore();
  _notifySketchReady();
}

async function _requestSoundOutput() {
  await _requestSoundOutputCore();
  _notifySketchReady();
}

async function _requestSpeechPermission() {
  await _requestSpeechPermissionCore();
  _notifySketchReady();
}

async function _requestVibrationPermission() {
  await _requestVibrationPermissionCore();
  _notifySketchReady();
}

async function _requestTorchPermission() {
  const enabled = await _requestTorchPermissionCore();
  _notifySketchReady();
  return enabled;
}

async function _requestNfcPermission() {
  const enabled = await _requestNfcPermissionCore();
  _notifySketchReady();
  return enabled;
}

async function _requestGeoPermission() {
  const enabled = await _requestGeoPermissionCore();
  _notifySketchReady();
  return enabled;
}

async function _requestCameraPermission() {
  const enabled = await _requestCameraPermissionCore();
  _notifySketchReady();
  return enabled;
}

function _notifySketchReady() {
  if (typeof userSetupComplete === 'function') {
    userSetupComplete();
  }

  // Magic-window AR is "ready" once both of its ingredients are granted.
  window.arEnabled = !!(window.cameraEnabled && window.sensorsEnabled);

  window.dispatchEvent(new CustomEvent('permissionsReady', {
    detail: {
      sensors: window.sensorsEnabled,
      microphone: window.micEnabled,
      sound: window.soundEnabled,
      speech: window.speechEnabled,
      vibration: window.vibrationEnabled,
      torch: window.torchEnabled,
      nfc: window.nfcEnabled,
      geo: window.geoEnabled,
      camera: window.cameraEnabled,
      ar: window.arEnabled,
      xr: window.xrActive,
      gestures: window.gesturesLocked
    }
  }));
}

// =========================================
// UI CREATION HELPERS
// =========================================

// Bind click, touch and pointer activation to a permission UI element.
// Never stopPropagation here: the touch subsystem (_installTouchListeners) tracks
// presses with pointerdown/pointerup on window. The press has already reached it by
// the time the release arrives, so swallowing the release leaves a ghost entry in
// touches[] until the next complete tap and touchEnded() never fires. preventDefault
// on touchend still suppresses the synthesized click so it cannot land on the page
// once the UI is removed; the handler's own guard absorbs the click/touchend/pointerup
// repeat.
function _addActivationListeners(element, handler) {
  element.addEventListener('click', handler);
  element.addEventListener('touchend', function(e) {
    e.preventDefault();
    handler();
  });
  element.addEventListener('pointerup', function(e) {
    e.preventDefault();
    // A touch pointerup is followed by touchend on the same element. A fast handler
    // would remove the element in between, and a touchend dispatched to a detached
    // element never reaches window, so a sketch's own window touchend listener would
    // miss the release. Let touchend activate instead; click still covers browsers
    // without touch events. Pen counts too: Apple Pencil also fires touch events on iPad.
    if (e.pointerType !== 'mouse' && 'ontouchend' in window) return;
    handler();
  });
}

function _createPermissionButton(buttonText, statusText, onClickHandler) {
  _removeExistingUI();
  let activating = false;

  const button = document.createElement('button');
  button.id = 'permissionButton';
  button.textContent = buttonText;
  button.style.cssText = `
    position: fixed;
    top: 50%;
    left: 50%;
    transform: translate(-50%, -50%);
    padding: 20px 40px;
    font-size: 18px;
    font-weight: bold;
    background: linear-gradient(135deg, #7c4dff 0%, #6a1b9a 100%);
    color: white;
    border: none;
    border-radius: 12px;
    cursor: pointer;
    z-index: 999999;
    font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;
    box-shadow: 0 4px 15px rgba(0,0,0,0.2);
    transition: transform 0.2s ease;
    touch-action: manipulation;
  `;

  const status = document.createElement('div');
  status.id = 'permissionStatus';
  status.textContent = statusText;
  status.style.cssText = `
    position: fixed;
    top: 60%;
    left: 50%;
    transform: translate(-50%, 0);
    color: white;
    font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;
    text-align: center;
    z-index: 999998;
    display: none;
  `;

  button.addEventListener('mouseenter', () => {
    button.style.transform = 'translate(-50%, -50%) scale(1.05)';
  });

  button.addEventListener('mouseleave', () => {
    button.style.transform = 'translate(-50%, -50%) scale(1)';
  });

  const handleButtonClick = async () => {
    if (!activating && button.parentNode) {
      activating = true;
      button.style.display = 'none';
      status.style.display = 'block';

      await onClickHandler();

      status.style.display = 'none';
      _removeExistingUI();
    }
  };

  _addActivationListeners(button, handleButtonClick);

  document.body.appendChild(button);
  document.body.appendChild(status);
}

function _createTapToEnable(message, onTapHandler) {
  _removeExistingUI();
  let activating = false;

  const overlay = document.createElement('div');
  overlay.id = 'tapOverlay';
  overlay.style.cssText = `
    position: fixed;
    top: 0;
    left: 0;
    width: 100%;
    height: 100%;
    background: rgba(0, 0, 0, 0.8);
    display: flex;
    align-items: center;
    justify-content: center;
    z-index: 999999;
    cursor: pointer;
    touch-action: manipulation;
  `;

  const messageDiv = document.createElement('div');
  messageDiv.textContent = message;
  messageDiv.style.cssText = `
    color: white;
    font-size: 24px;
    font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;
    text-align: center;
    padding: 40px;
    border: 2px solid rgba(255, 255, 255, 0.3);
    border-radius: 12px;
    background: rgba(255, 255, 255, 0.1);
    backdrop-filter: blur(10px);
  `;

  overlay.appendChild(messageDiv);

  const handleActivation = async () => {
    if (!activating && overlay.parentNode) {
      activating = true;
      messageDiv.textContent = 'Enabling...';
      await onTapHandler();
      if (overlay.parentNode) {
        document.body.removeChild(overlay);
      }
    }
  };

  _addActivationListeners(overlay, handleActivation);

  document.body.appendChild(overlay);
}

function _removeExistingUI() {
  const button = document.getElementById('permissionButton');
  const status = document.getElementById('permissionStatus');
  const overlay = document.getElementById('tapOverlay');
  const banner = document.getElementById('permissionBanner');
  const hint = document.getElementById('permissionHint');

  if (button) button.remove();
  if (status) status.remove();
  if (overlay) overlay.remove();
  if (banner) banner.remove();
  if (hint) hint.remove();
}

// =========================================
// ALTERNATIVE UI STYLES
// =========================================

/**
 * Canvas-first-touch: permissions fire on the first touch/click on the three.js
 * canvas. No blocking overlay; an optional DOM hint floats over the canvas.
 * @param {string|null} message - Optional hint text (or null for no hint)
 * @param {function} onActivateHandler - Async permission handler
 */
function _createCanvasToEnable(message, onActivateHandler) {
  _removeExistingUI();

  let activated = false;
  let canvasWaitTimer = null;
  let documentFallbackAttached = false;
  let hintEl = null;
  const maxAttempts = 50;
  let attempts = 0;

  const removeHint = () => {
    if (hintEl && hintEl.parentNode) hintEl.remove();
    hintEl = null;
  };

  const cleanupListeners = () => {
    if (canvasWaitTimer) {
      clearTimeout(canvasWaitTimer);
      canvasWaitTimer = null;
    }
    document.removeEventListener('touchstart', handleFirstInteraction, true);
    document.removeEventListener('mousedown', handleFirstInteraction, true);
  };

  // Show an optional floating hint (three.js has no built-in text drawing, so
  // this is a DOM overlay rather than something painted on the canvas).
  if (message) {
    hintEl = document.createElement('div');
    hintEl.id = 'permissionHint';
    hintEl.textContent = message;
    hintEl.style.cssText = `
      position: fixed;
      left: 50%;
      bottom: 8%;
      transform: translateX(-50%);
      color: white;
      font-size: 16px;
      font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;
      padding: 10px 16px;
      background: rgba(0, 0, 0, 0.55);
      border-radius: 8px;
      z-index: 999999;
      pointer-events: none;
      text-align: center;
    `;
    document.body.appendChild(hintEl);
  }

  const handleFirstInteraction = async () => {
    if (activated) return;
    activated = true;

    removeHint();
    cleanupListeners();

    await onActivateHandler();
  };

  const attachDocumentFallback = () => {
    if (documentFallbackAttached) return;
    documentFallbackAttached = true;
    document.addEventListener('touchstart', handleFirstInteraction, { once: true, capture: true });
    document.addEventListener('mousedown', handleFirstInteraction, { once: true, capture: true });
  };

  const waitForCanvas = () => {
    attempts++;
    const canvas = _findThreeCanvas();
    if (canvas) {
      canvas.addEventListener('touchstart', handleFirstInteraction, { once: true, capture: true });
      canvas.addEventListener('mousedown', handleFirstInteraction, { once: true, capture: true });
    } else if (attempts < maxAttempts) {
      attachDocumentFallback();
      canvasWaitTimer = setTimeout(waitForCanvas, 50);
    } else {
      attachDocumentFallback();
      debugWarn('three-phone: canvas not found after waiting; using document fallback for permission tap.');
    }
  };

  waitForCanvas();
}

/**
 * Banner UI: a slim notification-style banner at top or bottom of screen.
 */
function _createBannerToEnable(message, position, onActivateHandler) {
  _removeExistingUI();
  let activating = false;

  const banner = document.createElement('div');
  banner.id = 'permissionBanner';

  const isTop = position === 'top';
  banner.style.cssText = `
    position: fixed;
    ${isTop ? 'top: 0;' : 'bottom: 0;'}
    left: 0;
    width: 100%;
    padding: 16px 20px;
    background: linear-gradient(135deg, #7c4dff 0%, #6a1b9a 100%);
    color: white;
    font-size: 16px;
    font-weight: 600;
    font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;
    text-align: center;
    z-index: 999999;
    cursor: pointer;
    touch-action: manipulation;
    box-shadow: ${isTop ? '0 2px 10px rgba(0,0,0,0.3)' : '0 -2px 10px rgba(0,0,0,0.3)'};
    transition: opacity 0.3s ease, transform 0.3s ease;
    transform: translateY(${isTop ? '-100%' : '100%'});
  `;

  banner.textContent = message;
  document.body.appendChild(banner);

  requestAnimationFrame(() => {
    requestAnimationFrame(() => {
      banner.style.transform = 'translateY(0)';
    });
  });

  const handleActivation = async () => {
    if (activating || !banner.parentNode) return;
    activating = true;

    banner.textContent = 'Enabling...';
    banner.style.pointerEvents = 'none';

    await onActivateHandler();

    banner.style.transform = `translateY(${isTop ? '-100%' : '100%'})`;
    banner.style.opacity = '0';
    setTimeout(() => {
      if (banner.parentNode) banner.remove();
    }, 300);
  };

  _addActivationListeners(banner, handleActivation);
}

/**
 * Custom element binding: attach a permission trigger to any existing element.
 */
function _bindPermissionTo(selector, onActivateHandler) {
  let activated = false;

  const attach = () => {
    const element = document.querySelector(selector);
    if (!element) {
      console.warn(`three-phone: Element "${selector}" not found. Retrying...`);
      setTimeout(attach, 100);
      return;
    }

    const handleActivation = async () => {
      if (activated) return;
      activated = true;

      await onActivateHandler();
    };

    // No stopPropagation: a sketch's window listeners must see this touchend
    // (see _addActivationListeners)
    element.addEventListener('click', handleActivation);
    element.addEventListener('touchend', function(e) {
      e.preventDefault();
      handleActivation();
    });
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', attach);
  } else {
    attach();
  }
}

// =========================================
// GESTURE BLOCKING IMPLEMENTATION
// =========================================

function _lockGesturesEmbedded(target) {
  _gestureLockState.appliedStyles.touchAction = target.style.touchAction;
  target.style.touchAction = 'none';

  let touchStartX = 0;
  let touchStartY = 0;
  let touchStartedOnTarget = false;

  const touchStartHandler = function(e) {
    touchStartedOnTarget = target.contains(e.target);
    if (!touchStartedOnTarget || !e.touches || e.touches.length === 0) return;

    touchStartX = e.touches[0].clientX;
    touchStartY = e.touches[0].clientY;
  };

  const touchMoveHandler = function(e) {
    if (!touchStartedOnTarget || !target.contains(e.target)) return;
    if (!e.touches || e.touches.length === 0) return;

    const currentY = e.touches[0].clientY;
    const deltaY = currentY - touchStartY;

    if (window.pageYOffset === 0 && deltaY > 0) {
      e.preventDefault();
      return;
    }

    if (_isPermissionUIElement(e.target)) return;

    e.preventDefault();
  };

  let lastTouchEnd = 0;
  const touchEndHandler = function(e) {
    if (!touchStartedOnTarget || !target.contains(e.target)) return;
    if (_isPermissionUIElement(e.target)) return;

    const now = Date.now();
    if (now - lastTouchEnd <= 300) {
      e.preventDefault();
    }
    lastTouchEnd = now;
  };

  const gestureHandler = function(e) {
    if (target.contains(e.target)) {
      e.preventDefault();
    }
  };

  const contextMenuHandler = function(e) {
    if (target.contains(e.target)) {
      e.preventDefault();
      e.stopPropagation();
    }
  };

  const captureOptions = { passive: false, capture: true };
  _addTrackedListener(target, 'touchstart', touchStartHandler, captureOptions);
  _addTrackedListener(target, 'touchmove', touchMoveHandler, captureOptions);
  _addTrackedListener(target, 'touchend', touchEndHandler, false);
  _addTrackedListener(target, 'gesturestart', gestureHandler, false);
  _addTrackedListener(target, 'gesturechange', gestureHandler, false);
  _addTrackedListener(target, 'gestureend', gestureHandler, false);
  _addTrackedListener(target, 'contextmenu', contextMenuHandler, false);
}

function _lockGesturesFullscreen(options) {
  const { warnBeforeLeave, trapHistory } = options;

  if (trapHistory) {
    _gestureLockState.savedHandlers.onpopstate = window.onpopstate;
    window.history.pushState(null, '', window.location.href);
    _gestureLockState.historyTrapped = true;

    const popstateHandler = function() {
      window.history.pushState(null, '', window.location.href);
    };
    window.onpopstate = popstateHandler;
  }

  if (warnBeforeLeave) {
    const beforeUnloadHandler = function(e) {
      e.preventDefault();
      e.returnValue = '';
    };
    _addTrackedListener(window, 'beforeunload', beforeUnloadHandler, false);
  }

  let touchStartX = 0;
  let touchStartY = 0;
  const edgeThreshold = 20;

  const touchStartHandler = function(e) {
    if (e.touches && e.touches.length > 0) {
      touchStartX = e.touches[0].clientX;
      touchStartY = e.touches[0].clientY;

      if (touchStartX < edgeThreshold ||
          touchStartX > window.innerWidth - edgeThreshold) {
        e.preventDefault();
      }
    }
  };

  const touchMoveHandler = function(e) {
    if (!e.touches || e.touches.length === 0) return;

    const currentX = e.touches[0].clientX;
    const currentY = e.touches[0].clientY;
    const deltaX = currentX - touchStartX;
    const deltaY = currentY - touchStartY;

    if ((touchStartX < edgeThreshold && deltaX > 0) ||
        (touchStartX > window.innerWidth - edgeThreshold && deltaX < 0)) {
      e.preventDefault();
      e.stopPropagation();
    }

    if (window.pageYOffset === 0 && deltaY > 0) {
      e.preventDefault();
    }

    if (e.target && e.target.tagName === 'CANVAS' &&
        !document.getElementById('tapOverlay') &&
        !document.getElementById('permissionButton')) {
      e.preventDefault();
    }
  };

  const captureOptions = { passive: false, capture: true };
  _addTrackedListener(document, 'touchstart', touchStartHandler, captureOptions);
  _addTrackedListener(document, 'touchmove', touchMoveHandler, captureOptions);

  const gestureHandler = function(e) {
    e.preventDefault();
  };
  _addTrackedListener(document, 'gesturestart', gestureHandler, false);
  _addTrackedListener(document, 'gesturechange', gestureHandler, false);
  _addTrackedListener(document, 'gestureend', gestureHandler, false);

  let lastTouchEnd = 0;
  const touchEndHandler = function(e) {
    if (_isPermissionUIElement(e.target)) return;

    const now = Date.now();
    if (now - lastTouchEnd <= 300) {
      e.preventDefault();
    }
    lastTouchEnd = now;
  };
  _addTrackedListener(document, 'touchend', touchEndHandler, false);

  _gestureLockState.savedHandlers.oncontextmenu = window.oncontextmenu;
  window.oncontextmenu = function(e) {
    e.preventDefault();
    e.stopPropagation();
    return false;
  };
}

// =========================================
// DEBUG SYSTEM - ON-SCREEN CONSOLE
// =========================================

let _debugPanel = null;
let _debugVisible = false;
let _debugMessages = [];
const MAX_DEBUG_MESSAGES = 20;

/**
 * Show the on-screen debug panel
 */
function showDebug() {
  _createDebugPanel();
  _debugPanel.style.display = 'block';
  _debugVisible = true;
  window._debugVisible = true;

  _setupConsoleOverrides();
  _displayEarlyErrors();
}

/**
 * Hide the on-screen debug panel
 */
function hideDebug() {
  if (_debugPanel) {
    _debugPanel.style.display = 'none';
    _debugVisible = false;
  }
}

/**
 * Toggle the debug panel visibility
 */
function toggleDebug() {
  if (_debugVisible) {
    hideDebug();
  } else {
    showDebug();
  }
}

/**
 * Debug function - works like console.log but shows on screen.
 */
function debug(...args) {
  console.log(...args);

  const message = args.map(arg => {
    if (typeof arg === 'object' && arg !== null) {
      try {
        return JSON.stringify(arg, null, 2);
      } catch (e) {
        return String(arg);
      }
    }
    return String(arg);
  }).join(' ');

  _addDebugMessage(message, 'log');
}

/**
 * Error function - shows errors on screen with red styling.
 */
function debugError(...args) {
  const originalError = window._originalConsoleError || console.error;
  originalError.apply(console, args);

  const message = args.map(arg => {
    if (typeof arg === 'object' && arg !== null) {
      try {
        return JSON.stringify(arg, null, 2);
      } catch (e) {
        return String(arg);
      }
    }
    return String(arg);
  }).join(' ');

  _addDebugMessage(`❌ ERROR: ${message}`, 'error');
}

/**
 * Warning function - shows warnings on screen with yellow styling.
 */
function debugWarn(...args) {
  const originalWarn = window._originalConsoleWarn || console.warn;
  originalWarn.apply(console, args);

  const message = args.map(arg => {
    if (typeof arg === 'object' && arg !== null) {
      try {
        return JSON.stringify(arg, null, 2);
      } catch (e) {
        return String(arg);
      }
    }
    return String(arg);
  }).join(' ');

  _addDebugMessage(`⚠️ WARNING: ${message}`, 'warning');
}

function _addDebugMessage(message, type = 'log') {
  const timestamp = new Date().toLocaleTimeString('en-US', {
    hour12: false,
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    fractionalSecondDigits: 3
  });

  const timestampedMessage = {
    text: `[${timestamp}] ${message}`,
    type: type
  };

  _debugMessages.push(timestampedMessage);
  if (_debugMessages.length > MAX_DEBUG_MESSAGES) {
    _debugMessages.shift();
  }

  if (_debugPanel) {
    _updateDebugDisplay();
  }
}

debug.clear = function() {
  _debugMessages = [];
  if (_debugPanel) {
    _updateDebugDisplay();
  }
  console.clear();
};

function _setupConsoleOverrides() {
  if (window._consoleOverrideSet) return;
  window._consoleOverrideSet = true;

  if (typeof console.error === 'function') {
    window._originalConsoleError = console.error;
  }
  if (typeof console.warn === 'function') {
    window._originalConsoleWarn = console.warn;
  }

  console.error = function(...args) {
    try {
      window._originalConsoleError.apply(console, args);
    } catch (e) { /* prevent override from breaking error flow */ }
    if (_debugVisible) {
      debugError(...args);
    }
  };

  console.warn = function(...args) {
    try {
      window._originalConsoleWarn.apply(console, args);
    } catch (e) { /* prevent override from breaking warn flow */ }
    if (_debugVisible) {
      debugWarn(...args);
    }
  };
}

function _displayEarlyErrors() {
  if (window._earlyErrors && window._earlyErrors.length > 0) {
    debugError(`🚨 Found ${window._earlyErrors.length} early error(s):`);
    window._earlyErrors.forEach(error => {
      debugError(error.message);
      if (error.stack) {
        debugError('Stack trace:', error.stack);
      }
    });
    window._earlyErrors = [];
  }
}

function _createDebugPanel() {
  if (_debugPanel) return;

  _debugPanel = document.createElement('div');
  _debugPanel.id = 'mobile-debug-panel';
  _debugPanel.innerHTML = `
    <div id="mobile-debug-header">
      <span>Debug</span>
      <button id="mobile-debug-close">×</button>
    </div>
    <div id="mobile-debug-content"></div>
  `;

  const style = document.createElement('style');
  style.textContent = `
    #mobile-debug-panel {
      position: fixed;
      top: 20px;
      right: 20px;
      width: 350px;
      max-width: calc(100vw - 40px);
      max-height: 400px;
      background: rgba(0, 0, 0, 0.9);
      color: #ffffff;
      font-family: 'Courier New', monospace;
      font-size: 12px;
      border-radius: 8px;
      box-shadow: 0 4px 20px rgba(0, 0, 0, 0.3);
      z-index: 10000;
      display: none;
    }

    #mobile-debug-header {
      background: rgba(255, 255, 255, 0.1);
      padding: 8px 12px;
      border-bottom: 1px solid rgba(255, 255, 255, 0.2);
      display: flex;
      justify-content: space-between;
      align-items: center;
      border-radius: 8px 8px 0 0;
    }

    #mobile-debug-header span {
      font-weight: bold;
      font-size: 13px;
    }

    #mobile-debug-close {
      background: none;
      border: none;
      color: #ffffff;
      font-size: 18px;
      cursor: pointer;
      padding: 0;
      width: 20px;
      height: 20px;
      display: flex;
      align-items: center;
      justify-content: center;
    }

    #mobile-debug-close:hover {
      background: rgba(255, 255, 255, 0.1);
      border-radius: 4px;
    }

    #mobile-debug-content {
      padding: 12px;
      max-height: 340px;
      overflow-y: auto;
      word-wrap: break-word;
      line-height: 1.4;
    }

    .debug-message {
      margin-bottom: 4px;
      white-space: pre-wrap;
    }

    .debug-message.error {
      color: #ff6b6b;
      background: rgba(255, 107, 107, 0.1);
      padding: 4px;
      border-radius: 3px;
      border-left: 3px solid #ff6b6b;
    }

    .debug-message.warning {
      color: #ffd93d;
      background: rgba(255, 217, 61, 0.1);
      padding: 4px;
      border-radius: 3px;
      border-left: 3px solid #ffd93d;
    }

    .debug-timestamp {
      color: #888;
      font-size: 10px;
    }

    @media (max-width: 480px) {
      #mobile-debug-panel {
        width: calc(100vw - 20px);
        right: 10px;
        top: 10px;
      }
    }
  `;

  document.head.appendChild(style);
  document.body.appendChild(_debugPanel);

  document.getElementById('mobile-debug-close').onclick = hideDebug;

  _updateDebugDisplay();
}

function _updateDebugDisplay() {
  if (!_debugPanel) return;

  const content = document.getElementById('mobile-debug-content');
  if (!content) return;

  content.replaceChildren();
  for (const msg of _debugMessages) {
    const div = document.createElement('div');
    div.className = 'debug-message';
    if (typeof msg === 'object' && msg !== null && msg.type) {
      div.classList.add(msg.type);
      div.textContent = msg.text;
    } else {
      div.textContent = typeof msg === 'string' ? msg : String(msg);
    }
    content.appendChild(div);
  }

  content.scrollTop = content.scrollHeight;
}

// =========================================
// PHONE CAMERA - native getUserMedia + three.js VideoTexture
// Same public shape as p5-phone's PhoneCamera, minus p5 internals. Coordinate
// mapping (mapPoint/mapKeypoint/mapBox) matches p5-phone so ml5 code ports over;
// getTexture()/createBackgroundMesh() replace p5's image() override for three.js.
// =========================================

class PhoneCamera {
  constructor(active = 'user', mirror = true, mode = 'fitHeight') {
    this._active = active;
    this._mirror = mirror;
    this._mode = mode;
    this._fixedWidth = 640;
    this._fixedHeight = 480;
    this._video = null;   // native HTMLVideoElement
    this._stream = null;
    this._ready = false;
    this._onReadyCallback = null;
    this._texture = null;
    this._bgMesh = null;
    this._bgWidth = 0;
    this._bgHeight = 0;
    this._bgScene = null;  // scene whose .background we drive (attachBackground)
    this._oldTextures = []; // textures from replaced feeds, disposed once the new feed is bound
    this._switching = false;

    if (!window._phoneCameras) window._phoneCameras = [];
    window._phoneCameras.push(this);
    // Not initialized until an enableCamera* gesture (iOS rotation-bug fix).
  }

  // --- read-only ---
  get ready() { return this._ready; }
  get video() { return this._video; }
  get videoElement() { return this._video; } // native element (ml5-friendly)
  get width() { return this._ready ? this.getDimensions().width : 0; }
  get height() { return this._ready ? this.getDimensions().height : 0; }

  // --- read-write ---
  get active() { return this._active; }
  set active(value) {
    if (value !== 'user' && value !== 'environment') {
      debugError('PhoneCamera: active must be "user" or "environment"');
      return;
    }
    if (this._active !== value) {
      this._active = value;
      if (this._ready || this._video || this._switching) this._switchCamera();
    }
  }
  get mirror() { return this._mirror; }
  set mirror(value) { this._mirror = !!value; }
  get mode() { return this._mode; }
  set mode(value) {
    const valid = ['fitWidth', 'fitHeight', 'cover', 'contain', 'fixed'];
    if (!valid.includes(value)) {
      debugError('PhoneCamera: mode must be one of: ' + valid.join(', '));
      return;
    }
    this._mode = value;
  }
  get fixedWidth() { return this._fixedWidth; }
  set fixedWidth(value) { this._fixedWidth = Math.max(1, value); }
  get fixedHeight() { return this._fixedHeight; }
  set fixedHeight(value) { this._fixedHeight = Math.max(1, value); }

  /**
   * Run callback once the feed is live (immediately if it already is). One-shot,
   * as in p5-phone: a camera switch does not re-fire it — call onReady() again
   * after setting `active` to know when the new feed is live.
   */
  onReady(callback) {
    this._onReadyCallback = callback;
    if (this._ready && this._video && this._video.readyState >= 2) {
      callback();
      this._onReadyCallback = null;
    }
  }

  // --- internal ---
  async _initializeCamera() {
    if (this._ready || this._video) return;
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      debugError('PhoneCamera: getUserMedia is not available in this browser.');
      return;
    }
    try {
      this._stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: this._active },
        audio: false
      });
      const v = document.createElement('video');
      v.setAttribute('playsinline', '');
      v.playsInline = true;
      v.muted = true;
      v.autoplay = true;
      v.srcObject = this._stream;
      // Keep it in the DOM (some browsers pause detached video) but invisible.
      v.style.cssText = 'position:absolute;top:0;left:0;width:1px;height:1px;opacity:0;pointer-events:none;';
      document.body.appendChild(v);
      this._video = v;
      try { await v.play(); } catch (e) { /* will play on loadeddata */ }

      const markReady = () => {
        if (this._video !== v) return; // a later switch already replaced this feed
        this._ready = true;
        this._rebindBackground();
        if (this._onReadyCallback) {
          const cb = this._onReadyCallback;
          this._onReadyCallback = null;
          cb();
        }
      };
      if (v.readyState >= 2) markReady();
      else v.addEventListener('loadeddata', markReady, { once: true });
      console.log('✅ PhoneCamera ready');
    } catch (err) {
      debugError('PhoneCamera init failed: ' + (err && err.message ? err.message : err));
    }
  }

  async _switchCamera() {
    // A toggle that lands while a switch is still opening its stream is picked
    // up by the loop, so the feed always ends on the latest `active`.
    if (this._switching) return;
    this._switching = true;
    try {
      let facing;
      do {
        facing = this._active;
        this._stopFeed();
        await this._initializeCamera();
      } while (this._video && this._active !== facing);
      console.log('✅ PhoneCamera switched to ' + this._active + ' camera');
    } finally {
      this._switching = false;
    }
  }

  // Stop the stream and drop the <video>. The texture is not disposed here:
  // scene.background / the overlay mesh may still show it, and three.js would
  // just re-upload a disposed texture it still renders. _rebindBackground()
  // swaps those over to the new feed and disposes it then.
  _stopFeed() {
    if (this._stream) this._stream.getTracks().forEach(t => t.stop());
    if (this._video && this._video.parentNode) this._video.parentNode.removeChild(this._video);
    if (this._texture) this._oldTextures.push(this._texture);
    this._video = null;
    this._stream = null;
    this._texture = null;
    this._ready = false;
  }

  // Runs when a new feed goes live (before onReady fires). Re-points every
  // background still showing a replaced feed at the new texture, re-fits it
  // (the new stream can have a different aspect), and disposes the old
  // textures. A background the sketch has since reassigned is left alone.
  _rebindBackground() {
    if (!this._oldTextures.length) return;
    const old = this._oldTextures;
    this._oldTextures = [];
    const tex = this.getTexture();
    if (tex) {
      const mat = this._bgMesh && this._bgMesh.material;
      if (mat && old.includes(mat.map)) {
        mat.map = tex;
        mat.needsUpdate = true;
      }
      if (this._bgScene && old.includes(this._bgScene.background)) {
        this._bgScene.background = tex;
      }
      this.updateBackground();
    }
    old.forEach(t => { if (t.dispose) t.dispose(); });
  }

  _canvasSize() {
    const c = _findThreeCanvas();
    const w = c ? (c.clientWidth || c.width) : window.innerWidth;
    const h = c ? (c.clientHeight || c.height) : window.innerHeight;
    return { w, h };
  }

  remove() {
    this._stopFeed();
    this._oldTextures.forEach(t => { if (t.dispose) t.dispose(); });
    this._oldTextures = [];
    if (window._phoneCameras && Array.isArray(window._phoneCameras)) {
      const idx = window._phoneCameras.indexOf(this);
      if (idx !== -1) window._phoneCameras.splice(idx, 1);
    }
  }

  /**
   * Dimensions of the video as drawn on the canvas for the current mode.
   * Returns { x, y, width, height, scaleX, scaleY } in canvas (CSS) pixels.
   */
  getDimensions() {
    if (!this._ready || !this._video) {
      return { x: 0, y: 0, width: 0, height: 0, scaleX: 1, scaleY: 1 };
    }
    const videoWidth = this._video.videoWidth;
    const videoHeight = this._video.videoHeight;
    if (!videoWidth || !videoHeight) {
      return { x: 0, y: 0, width: 0, height: 0, scaleX: 1, scaleY: 1 };
    }

    const size = this._canvasSize();
    const canvasWidth = size.w;
    const canvasHeight = size.h;
    let drawWidth, drawHeight, drawX, drawY;

    if (this._mode === 'fixed') {
      drawWidth = this._fixedWidth;
      drawHeight = this._fixedHeight;
      drawX = (canvasWidth - drawWidth) / 2;
      drawY = (canvasHeight - drawHeight) / 2;
    } else if (this._mode === 'fitWidth') {
      drawWidth = canvasWidth;
      drawHeight = (videoHeight / videoWidth) * drawWidth;
      drawX = 0;
      drawY = (canvasHeight - drawHeight) / 2;
    } else if (this._mode === 'fitHeight') {
      drawHeight = canvasHeight;
      drawWidth = (videoWidth / videoHeight) * drawHeight;
      drawX = (canvasWidth - drawWidth) / 2;
      drawY = 0;
    } else if (this._mode === 'cover') {
      const scale = Math.max(canvasWidth / videoWidth, canvasHeight / videoHeight);
      drawWidth = videoWidth * scale;
      drawHeight = videoHeight * scale;
      drawX = (canvasWidth - drawWidth) / 2;
      drawY = (canvasHeight - drawHeight) / 2;
    } else { // contain
      const scale = Math.min(canvasWidth / videoWidth, canvasHeight / videoHeight);
      drawWidth = videoWidth * scale;
      drawHeight = videoHeight * scale;
      drawX = (canvasWidth - drawWidth) / 2;
      drawY = (canvasHeight - drawHeight) / 2;
    }

    return {
      x: drawX,
      y: drawY,
      width: drawWidth,
      height: drawHeight,
      scaleX: drawWidth / videoWidth,
      scaleY: drawHeight / videoHeight
    };
  }

  /** Map a video-space point to canvas coordinates (mirror-aware). */
  mapPoint(x, y) {
    const dims = this.getDimensions();
    let scaledX = x * dims.scaleX;
    const scaledY = y * dims.scaleY;
    if (this._mirror) scaledX = dims.width - scaledX;
    return { x: scaledX + dims.x, y: scaledY + dims.y };
  }

  mapKeypoint(keypoint) {
    if (!keypoint || typeof keypoint.x === 'undefined' || typeof keypoint.y === 'undefined') {
      debugWarn('PhoneCamera.mapKeypoint: invalid keypoint');
      return keypoint;
    }
    const mapped = this.mapPoint(keypoint.x, keypoint.y);
    return { ...keypoint, x: mapped.x, y: mapped.y };
  }

  mapKeypoints(keypoints) {
    if (!Array.isArray(keypoints)) {
      debugWarn('PhoneCamera.mapKeypoints: expected array');
      return keypoints;
    }
    return keypoints.map(kp => this.mapKeypoint(kp));
  }

  mapBox(box) {
    if (!box) {
      debugWarn('PhoneCamera.mapBox: invalid box');
      return box;
    }
    const boxX = typeof box.x !== 'undefined' ? box.x : box.xMin;
    const boxY = typeof box.y !== 'undefined' ? box.y : box.yMin;
    const boxWidth = typeof box.width !== 'undefined' ? box.width : box.xMax - box.xMin;
    const boxHeight = typeof box.height !== 'undefined' ? box.height : box.yMax - box.yMin;
    const nx = Number(boxX), ny = Number(boxY), nw = Number(boxWidth), nh = Number(boxHeight);
    if (!Number.isFinite(nx) || !Number.isFinite(ny) || !Number.isFinite(nw) || !Number.isFinite(nh)) {
      debugWarn('PhoneCamera.mapBox: invalid box');
      return box;
    }
    const topLeft = this.mapPoint(nx, ny);
    const bottomRight = this.mapPoint(nx + nw, ny + nh);
    const mappedX = Math.min(topLeft.x, bottomRight.x);
    const mappedY = Math.min(topLeft.y, bottomRight.y);
    const mappedWidth = Math.abs(bottomRight.x - topLeft.x);
    const mappedHeight = Math.abs(bottomRight.y - topLeft.y);
    return {
      ...box,
      x: mappedX, y: mappedY, width: mappedWidth, height: mappedHeight,
      xMin: mappedX, yMin: mappedY, xMax: mappedX + mappedWidth, yMax: mappedY + mappedHeight
    };
  }

  mapBoxes(boxes) {
    if (!Array.isArray(boxes)) {
      debugWarn('PhoneCamera.mapBoxes: expected array');
      return boxes;
    }
    return boxes.map(box => this.mapBox(box));
  }

  // --- three.js integration ---

  /** Lazily create (and return) a THREE.VideoTexture for the camera feed. */
  getTexture() {
    if (!window.THREE || !window.THREE.VideoTexture) {
      debugError('PhoneCamera.getTexture() needs three.js — load THREE first.');
      return null;
    }
    if (!this._texture && this._video) {
      this._texture = new window.THREE.VideoTexture(this._video);
      if ('SRGBColorSpace' in window.THREE) this._texture.colorSpace = window.THREE.SRGBColorSpace;
    }
    return this._texture;
  }

  /**
   * Build a screen-filling background mesh (a plane with the camera VideoTexture)
   * for an orthographic overlay whose coordinate space is top-left origin,
   * 0..width by 0..height — the setup the ml5 examples use. Honors mode/mirror.
   * @param {number} [width] - defaults to the current canvas width
   * @param {number} [height] - defaults to the current canvas height
   * @returns {THREE.Mesh|null}
   */
  createBackgroundMesh(width, height) {
    if (!window.THREE || !window.THREE.PlaneGeometry) {
      debugError('PhoneCamera.createBackgroundMesh() needs three.js — load THREE first.');
      return null;
    }
    const size = this._canvasSize();
    const W = width || size.w;
    const H = height || size.h;
    const tex = this.getTexture();
    const geo = new window.THREE.PlaneGeometry(W, H);
    // DoubleSide: the y-down overlay camera (top=0, bottom=H) flips winding, which
    // would otherwise back-face-cull the plane. scale.y = -1 restores the image's
    // vertical orientation under that flipped projection.
    const mat = new window.THREE.MeshBasicMaterial({ map: tex, depthTest: false, depthWrite: false, side: window.THREE.DoubleSide });
    const mesh = new window.THREE.Mesh(geo, mat);
    mesh.position.set(W / 2, H / 2, -10);
    mesh.scale.y = -1;
    mesh.renderOrder = -1;
    this._bgMesh = mesh;
    this._bgWidth = W;
    this._bgHeight = H;
    this.updateBackground();
    return mesh;
  }

  /**
   * Cover-fit a texture's repeat/offset/center so the video fills a target
   * rect without distortion (center-crop), honoring mirror. Shared by both the
   * overlay-mesh path (updateBackground) and the scene.background path
   * (attachBackground). No-op until three.js, the video, and a target size are
   * all available.
   */
  _fitTextureCover(tex, targetW, targetH) {
    if (!tex || !tex.repeat || !this._video || !window.THREE) return;
    const vw = this._video.videoWidth, vh = this._video.videoHeight;
    if (!vw || !vh || !targetW || !targetH) return;
    const Ac = targetW / targetH;
    const Av = vw / vh;
    // With tex.center at (0.5, 0.5) the repeat already crops around the middle,
    // so no offset is needed; a negative x repeat mirrors about that same center.
    let rx = 1, ry = 1;
    if (Av > Ac) rx = Ac / Av;
    else ry = Av / Ac;
    if (this._mirror) rx = -rx;
    tex.wrapS = window.THREE.ClampToEdgeWrapping;
    tex.wrapT = window.THREE.ClampToEdgeWrapping;
    tex.center.set(0.5, 0.5);
    tex.repeat.set(rx, ry);
    tex.offset.set(0, 0);
    tex.needsUpdate = true;
  }

  /**
   * Use the camera feed as a scene's background (the simplest "camera behind my
   * 3D scene" setup — no overlay mesh, no ortho camera). Sets scene.background
   * to the VideoTexture and cover-fits it to the canvas. Call inside
   * cam.onReady() so the video is live. Re-fits automatically on updateBackground().
   * @param {THREE.Scene} scene
   */
  attachBackground(scene) {
    const tex = this.getTexture();
    if (!tex) {
      debugError('PhoneCamera.attachBackground() needs three.js and a ready camera — call it inside cam.onReady().');
      return;
    }
    if (!scene) {
      debugError('PhoneCamera.attachBackground() requires a THREE.Scene.');
      return;
    }
    scene.background = tex;
    this._bgScene = scene;
    const size = this._canvasSize();
    this._fitTextureCover(tex, size.w, size.h);
  }

  /** Re-fit the background texture (cover) to the canvas + video aspect. Call on resize. */
  updateBackground() {
    const tex = this._texture;
    if (!window.THREE || !tex) return;
    // Only the camera's own texture is fit; a background the sketch swapped in is left alone.
    // Overlay-mesh path (createBackgroundMesh): fit against the mesh's size.
    if (this._bgMesh && this._bgMesh.material && this._bgMesh.material.map === tex) {
      this._fitTextureCover(tex, this._bgWidth, this._bgHeight);
    }
    // scene.background path (attachBackground): re-fit against the live canvas.
    if (this._bgScene && this._bgScene.background === tex) {
      const size = this._canvasSize();
      this._fitTextureCover(tex, size.w, size.h);
    }
  }
}

/**
 * Create a new PhoneCamera.
 * @param {string} active - 'user' (front) or 'environment' (back)
 * @param {boolean} mirror - mirror the video horizontally (default true)
 * @param {string} mode - 'fitWidth'|'fitHeight'|'cover'|'contain'|'fixed'
 * @returns {PhoneCamera}
 */
function createPhoneCamera(active = 'user', mirror = true, mode = 'fitHeight') {
  return new PhoneCamera(active, mirror, mode);
}

// =========================================
// WEBXR - immersive-ar session helpers
// enableXR* enters the OS-level WebXR immersive-ar session (Android Chrome), as
// opposed to the sensor-fused magic-window AR of enableAR*. three.js drives the
// session through renderer.xr.*, so setPhoneCanvas(renderer) must have run first.
// Everything below is lazy — navigator.xr is never touched at load.
// =========================================

/**
 * Whether this device can enter a WebXR immersive-ar session. Resolves false
 * (never rejects) when WebXR is unavailable. Result is cached on
 * window.xrSupported.
 * @returns {Promise<boolean>}
 */
function isXRSupported() {
  if (!navigator.xr || typeof navigator.xr.isSessionSupported !== 'function') {
    window.xrSupported = false;
    return Promise.resolve(false);
  }
  return navigator.xr.isSessionSupported('immersive-ar')
    .then((ok) => { window.xrSupported = !!ok; return window.xrSupported; })
    .catch(() => { window.xrSupported = false; return false; });
}

/**
 * Read the latest WebXR hit-test pose for this animation frame. Returns null
 * unless a frame, an active hit-test source, and three.js are all present.
 * @param {XRFrame} frame - the frame passed to your renderer.setAnimationLoop callback
 * @returns {{position: THREE.Vector3, quaternion: THREE.Quaternion, matrix: THREE.Matrix4}|null}
 */
function getXRHitPose(frame) {
  if (!frame || !_xrHitTestSource || !window.THREE) return null;
  const renderer = _phoneRenderer;
  if (!renderer || !renderer.xr) return null;
  const refSpace = renderer.xr.getReferenceSpace();
  if (!refSpace) return null;
  const results = frame.getHitTestResults(_xrHitTestSource);
  if (!results || results.length === 0) return null;
  const pose = results[0].getPose(refSpace);
  if (!pose) return null;
  const matrix = new window.THREE.Matrix4();
  matrix.fromArray(pose.transform.matrix);
  const position = new window.THREE.Vector3();
  const quaternion = new window.THREE.Quaternion();
  const scale = new window.THREE.Vector3();
  matrix.decompose(position, quaternion, scale);
  return { position, quaternion, matrix };
}

/** End the active WebXR session. Safe no-op when no session is running. */
function endXR() {
  if (_xrSession && typeof _xrSession.end === 'function') {
    _xrSession.end();
  }
}

/**
 * Shared gesture handler: request the immersive-ar session and wire three.js +
 * hit-test + event bridging to it. Returns true once the session is running.
 * Called from inside the enableXR* tap/click handler (a user gesture).
 * @returns {Promise<boolean>}
 */
async function _requestXRSessionCore(sessionInit) {
  if (!navigator.xr || typeof navigator.xr.requestSession !== 'function') {
    debugError('WebXR unavailable — navigator.xr.requestSession is missing.');
    return false;
  }
  const renderer = _phoneRenderer;
  if (!renderer || !renderer.xr) {
    debugError('WebXR needs your THREE.WebGLRenderer — call setPhoneCanvas(renderer) in setup() before enableXR*.');
    return false;
  }

  const defaults = {
    requiredFeatures: ['local'],
    optionalFeatures: ['hit-test', 'dom-overlay'],
    domOverlay: { root: document.body }
  };
  const merged = Object.assign({}, defaults, sessionInit || {});

  let session;
  try {
    session = await navigator.xr.requestSession('immersive-ar', merged);
  } catch (err) {
    debugError('WebXR requestSession failed: ' + (err && err.message ? err.message : err));
    return false;
  }

  try {
    renderer.xr.enabled = true;
    renderer.xr.setReferenceSpaceType('local');
    await renderer.xr.setSession(session);
  } catch (err) {
    debugError('WebXR renderer.xr.setSession failed: ' + (err && err.message ? err.message : err));
    return false;
  }

  _xrSession = session;

  // Hit-test source, only when the feature was requested and the API exists.
  // Its absence must never break session start, so the whole thing is guarded.
  _xrHitTestSource = null;
  try {
    const optional = merged.optionalFeatures || [];
    if (optional.indexOf('hit-test') !== -1 && typeof session.requestHitTestSource === 'function') {
      const viewerSpace = await session.requestReferenceSpace('viewer');
      const source = await session.requestHitTestSource({ space: viewerSpace });
      _xrHitTestSource = source || null;
    }
  } catch (err) {
    debugWarn('WebXR hit-test source unavailable: ' + (err && err.message ? err.message : err));
    _xrHitTestSource = null;
  }

  window.xrEnabled = true;
  window.xrActive = true;

  if (typeof xrSessionStarted === 'function') {
    try { xrSessionStarted(); } catch (e) { debugError('xrSessionStarted() threw: ' + (e && e.message ? e.message : e)); }
  }

  _notifySketchReady();

  session.addEventListener('end', function () {
    window.xrActive = false;
    if (_xrHitTestSource && typeof _xrHitTestSource.cancel === 'function') {
      _xrHitTestSource.cancel();
    }
    _xrHitTestSource = null;
    _xrSession = null;
    if (typeof xrSessionEnded === 'function') {
      try { xrSessionEnded(); } catch (e) { debugError('xrSessionEnded() threw: ' + (e && e.message ? e.message : e)); }
    }
  });

  session.addEventListener('select', function () {
    // In immersive-ar, screen taps arrive as XR "select" events rather than DOM
    // touch/pointer events — bridge them to the sketch's touchStarted().
    if (typeof touchStarted === 'function') {
      try { touchStarted(); } catch (e) { debugError('touchStarted() threw: ' + (e && e.message ? e.message : e)); }
    }
  });

  return true;
}

/**
 * Arm an XR entry control once support is confirmed. `control` supplies the DOM
 * hooks the caller built: setText(str), arm(handler), remove(). When
 * immersive-ar is unsupported we rewrite the label and never arm the gesture.
 */
function _armXRControl(control, sessionInit) {
  let activating = false;
  isXRSupported().then((supported) => {
    if (!supported) {
      control.setText('AR not supported on this device — use Android Chrome');
      debugError('WebXR immersive-ar not supported on this device — use Android Chrome (or another WebXR-capable browser).');
      return;
    }
    control.arm(async () => {
      if (activating) return;
      activating = true;
      control.setText(control.busyText || 'Entering AR…');
      const started = await _requestXRSessionCore(sessionInit);
      if (started) {
        control.remove();
      } else {
        activating = false;
        control.setText(control.idleText);
      }
    });
  });
}

/**
 * Enter WebXR immersive-ar via a full-screen tap overlay.
 * @param {string} [message='Tap to enter AR']
 * @param {XRSessionInit} [sessionInit] - merged over the immersive-ar defaults
 */
function enableXRTap(message = 'Tap to enter AR', sessionInit) {
  _removeExistingUI();

  const overlay = document.createElement('div');
  overlay.id = 'tapOverlay';
  overlay.style.cssText = `
    position: fixed;
    top: 0;
    left: 0;
    width: 100%;
    height: 100%;
    background: rgba(0, 0, 0, 0.8);
    display: flex;
    align-items: center;
    justify-content: center;
    z-index: 999999;
    cursor: pointer;
    touch-action: manipulation;
  `;

  const messageDiv = document.createElement('div');
  messageDiv.textContent = message;
  messageDiv.style.cssText = `
    color: white;
    font-size: 24px;
    font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;
    text-align: center;
    padding: 40px;
    border: 2px solid rgba(255, 255, 255, 0.3);
    border-radius: 12px;
    background: rgba(255, 255, 255, 0.1);
    backdrop-filter: blur(10px);
  `;

  overlay.appendChild(messageDiv);
  document.body.appendChild(overlay);

  _armXRControl({
    idleText: message,
    setText: (t) => { messageDiv.textContent = t; },
    arm: (handler) => _addActivationListeners(overlay, handler),
    remove: () => { if (overlay.parentNode) overlay.remove(); }
  }, sessionInit);
}

/**
 * Enter WebXR immersive-ar via a centered button.
 * @param {string} [text='ENTER AR']
 * @param {string} [statusText='Entering AR…'] - button label while the session starts
 * @param {XRSessionInit} [sessionInit] - merged over the immersive-ar defaults
 */
function enableXRButton(text = 'ENTER AR', statusText = 'Entering AR…', sessionInit) {
  _removeExistingUI();

  const button = document.createElement('button');
  button.id = 'permissionButton';
  button.textContent = text;
  button.style.cssText = `
    position: fixed;
    top: 50%;
    left: 50%;
    transform: translate(-50%, -50%);
    padding: 20px 40px;
    font-size: 18px;
    font-weight: bold;
    background: linear-gradient(135deg, #7c4dff 0%, #6a1b9a 100%);
    color: white;
    border: none;
    border-radius: 12px;
    cursor: pointer;
    z-index: 999999;
    font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;
    box-shadow: 0 4px 15px rgba(0,0,0,0.2);
    transition: transform 0.2s ease;
    touch-action: manipulation;
  `;

  button.addEventListener('mouseenter', () => {
    button.style.transform = 'translate(-50%, -50%) scale(1.05)';
  });
  button.addEventListener('mouseleave', () => {
    button.style.transform = 'translate(-50%, -50%) scale(1)';
  });

  document.body.appendChild(button);

  _armXRControl({
    idleText: text,
    busyText: statusText,
    setText: (t) => { button.textContent = t; },
    arm: (handler) => _addActivationListeners(button, handler),
    remove: () => { if (button.parentNode) button.remove(); }
  }, sessionInit);
}

/**
 * Enter WebXR immersive-ar from a tap on your own element (by CSS selector).
 * @param {string} selector
 * @param {XRSessionInit} [sessionInit] - merged over the immersive-ar defaults
 */
function enableXROn(selector, sessionInit) {
  const attach = () => {
    const element = document.querySelector(selector);
    if (!element) {
      console.warn(`three-phone: Element "${selector}" not found. Retrying...`);
      setTimeout(attach, 100);
      return;
    }
    _armXRControl({
      idleText: '',
      setText: () => {},   // leave the user's own element text untouched
      arm: (handler) => {
        element.addEventListener('click', handler);
        // No stopPropagation: see _addActivationListeners
        element.addEventListener('touchend', function (e) { e.preventDefault(); handler(); });
      },
      remove: () => {}     // leave the user's element in place
    }, sessionInit);
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', attach);
  } else {
    attach();
  }
}

// =========================================
// GLOBAL EXPORTS
// =========================================

// Debug
window.debug = debug;
window.debugError = debugError;
window.debugWarn = debugWarn;
window.showDebug = showDebug;
window.hideDebug = hideDebug;
window.toggleDebug = toggleDebug;

// Canvas discovery
window.setPhoneCanvas = setPhoneCanvas;

// Device detection (set once at load, like p5-phone)
window.isMobile = _isMobileDevice();
window.isDesktop = !window.isMobile;

// Gesture locking
window.lockGestures = lockGestures;
window.unlockGestures = unlockGestures;

// Tap + Button styles
window.enableGyroTap = enableGyroTap;
window.enableGyroButton = enableGyroButton;
window.enableSensorTap = enableGyroTap;
window.enableSensorButton = enableGyroButton;
window.enableMicTap = enableMicTap;
window.enableMicButton = enableMicButton;
window.enableSoundTap = enableSoundTap;
window.enableSoundButton = enableSoundButton;
window.enableSpeechTap = enableSpeechTap;
window.enableSpeechButton = enableSpeechButton;
window.enableVibrationTap = enableVibrationTap;
window.enableVibrationButton = enableVibrationButton;
window.enableTorchTap = enableTorchTap;
window.enableTorchButton = enableTorchButton;
window.enableFlashlightTap = enableFlashlightTap;
window.enableFlashlightButton = enableFlashlightButton;
window.enableNfcTap = enableNfcTap;
window.enableNfcButton = enableNfcButton;
window.enableGeoTap = enableGeoTap;
window.enableGeoButton = enableGeoButton;
window.enableCameraTap = enableCameraTap;
window.enableCameraButton = enableCameraButton;
window.enableBleTap = enableBleTap;
window.enableShareTap = enableShareTap;
window.enableBleButton = enableBleButton;
window.enableShareButton = enableShareButton;
window.enableAllTap = enableAllTap;
window.enableAllButton = enableAllButton;
window.enableARTap = enableARTap;
window.enableARButton = enableARButton;
window.enablePermissionsTap = enablePermissionsTap;
window.enablePermissionsButton = enablePermissionsButton;
window.enableHardwareTap = enablePermissionsTap;
window.enableHardwareButton = enablePermissionsButton;

// Canvas-first-touch style
window.enableGyroCanvas = enableGyroCanvas;
window.enableSensorCanvas = enableGyroCanvas;
window.enableMicCanvas = enableMicCanvas;
window.enableSoundCanvas = enableSoundCanvas;
window.enableSpeechCanvas = enableSpeechCanvas;
window.enableVibrationCanvas = enableVibrationCanvas;
window.enableTorchCanvas = enableTorchCanvas;
window.enableFlashlightCanvas = enableFlashlightCanvas;
window.enableNfcCanvas = enableNfcCanvas;
window.enableGeoCanvas = enableGeoCanvas;
window.enableBleCanvas = enableBleCanvas;
window.enableShareCanvas = enableShareCanvas;
window.enableAllCanvas = enableAllCanvas;
window.enableARCanvas = enableARCanvas;
window.enableCameraCanvas = enableCameraCanvas;
window.enablePermissionsCanvas = enablePermissionsCanvas;
window.enableHardwareCanvas = enablePermissionsCanvas;

// Banner style
window.enableGyroBanner = enableGyroBanner;
window.enableSensorBanner = enableGyroBanner;
window.enableMicBanner = enableMicBanner;
window.enableSoundBanner = enableSoundBanner;
window.enableSpeechBanner = enableSpeechBanner;
window.enableVibrationBanner = enableVibrationBanner;
window.enableTorchBanner = enableTorchBanner;
window.enableFlashlightBanner = enableFlashlightBanner;
window.enableNfcBanner = enableNfcBanner;
window.enableGeoBanner = enableGeoBanner;
window.enableBleBanner = enableBleBanner;
window.enableShareBanner = enableShareBanner;
window.enableAllBanner = enableAllBanner;
window.enableARBanner = enableARBanner;
window.enableCameraBanner = enableCameraBanner;
window.enablePermissionsBanner = enablePermissionsBanner;
window.enableHardwareBanner = enablePermissionsBanner;

// Custom element binding
window.enableGyroOn = enableGyroOn;
window.enableSensorOn = enableGyroOn;
window.enableMicOn = enableMicOn;
window.enableSoundOn = enableSoundOn;
window.enableSpeechOn = enableSpeechOn;
window.enableVibrationOn = enableVibrationOn;
window.enableTorchOn = enableTorchOn;
window.enableFlashlightOn = enableFlashlightOn;
window.enableNfcOn = enableNfcOn;
window.enableGeoOn = enableGeoOn;
window.enableBleOn = enableBleOn;
window.enableShareOn = enableShareOn;
window.enableAllOn = enableAllOn;
window.enableAROn = enableAROn;
window.enableCameraOn = enableCameraOn;
window.enablePermissionsOn = enablePermissionsOn;
window.enableHardwareOn = enablePermissionsOn;

// Vibration
window.vibrate = vibrate;
window.stopVibration = stopVibration;

// Torch / flashlight
window.isTorchSupported = isTorchSupported;
window.setTorch = setTorch;
window.torchOn = torchOn;
window.torchOff = torchOff;
window.toggleTorch = toggleTorch;
window.stopTorch = stopTorch;
window.setFlashlight = setFlashlight;
window.flashlightOn = flashlightOn;
window.flashlightOff = flashlightOff;
window.toggleFlashlight = toggleFlashlight;
window.stopFlashlight = stopFlashlight;

// NFC
window.stopNfc = stopNfc;
window.setNfcTagAlias = setNfcTagAlias;
window.getNfcTagAlias = getNfcTagAlias;
window.isNfcTag = isNfcTag;

// GPS / geolocation
window.stopGeo = stopGeo;
window.setGeoOptions = setGeoOptions;
window.getGeoPosition = getGeoPosition;
window.geoDistance = geoDistance;
window.geoInPolygon = geoInPolygon;

// BLE
window.isBleSupported = isBleSupported;
window.bleSetup = bleSetup;
window.bleConnect = bleConnect;
window.bleDisconnect = bleDisconnect;
window.bleRead = bleRead;
window.bleWrite = bleWrite;

// Share (multi-user rooms) + screen wake lock
window.isShareSupported = isShareSupported;
window.shareSetup = shareSetup;
window.shareConnect = shareConnect;
window.shareDisconnect = shareDisconnect;
window.shareSet = shareSet;
window.shareSetMe = shareSetMe;
window.shareEmit = shareEmit;
window.shareOn = shareOn;
window.shareClear = shareClear;
window.shareGuest = shareGuest;
window.guestsWith = guestsWith;
window.shareStatusText = shareStatusText;
window.getShareJoinUrl = getShareJoinUrl;
window.keepScreenOn = keepScreenOn;

// Audio (mic metering + audio-context unlock)
window.getAudioContext = getAudioContext;
window.getMicLevel = getMicLevel;
window.getMicStream = getMicStream;

// Motion data + thresholds
window.setMoveThreshold = setMoveThreshold;
window.setShakeThreshold = setShakeThreshold;

// three.js-native motion + input helpers
window.getRotationQuaternion = getRotationQuaternion;
window.getRotationEuler = getRotationEuler;
window.applyDeviceRotation = applyDeviceRotation;
window.getTouchRaycaster = getTouchRaycaster;
window.screenToWorld = screenToWorld;

// Camera (the PhoneCamera engine and camera permission core land in a later commit)
window.createPhoneCamera = createPhoneCamera;

// WebXR (immersive-ar session helpers)
window.enableXRTap = enableXRTap;
window.enableXRButton = enableXRButton;
window.enableXROn = enableXROn;
window.isXRSupported = isXRSupported;
window.getXRHitPose = getXRHitPose;
window.endXR = endXR;

// Install the touch subsystem immediately (no permission needed, like p5).
_installTouchListeners();

if (typeof console !== 'undefined' && console.log) {
  console.log('three-phone ' + window.THREE_PHONE_VERSION + ' loaded');
}
