/* Campus Nexus class attendance face camera.
   Uses the lightweight TinyFaceDetector path for fast face-presence framing.
   This is face-presence framing only, NOT identity matching or liveness verification.
   Nothing is uploaded here. When asked to, one small picture of the confirmed
   check is kept in memory for the attendance module to save. */
(function () {
  'use strict';
  const MODEL_URL = 'https://justadudewhohacks.github.io/face-api.js/models';
  const FACE_API_URL = 'https://cdn.jsdelivr.net/npm/face-api.js@0.22.2/dist/face-api.min.js';
  let stream = null, modal = null, detectorTimer = null, frameTimer = null, detectorBusy = false;
  let lastPicture = null;
  let faceApiReady = null, ssdModelReady = false, ssdRequested = false, rafId = null, stableFaceFrames = 0, missedFrames = 0, detectionCanvas = null;

  function stopCamera() {
    if (detectorTimer) clearTimeout(detectorTimer);
    detectorTimer = null;
    if (frameTimer) clearTimeout(frameTimer);
    frameTimer = null;
    if (rafId) cancelAnimationFrame(rafId);
    rafId = null;
    if (stream) stream.getTracks().forEach(t => t.stop());
    stream = null;
    detectorBusy = false;
  }

  function cleanup() {
    stopCamera();
    if (modal) modal.remove();
    modal = null;
  }

  // Keep one box per face: the strongest box wins over any box that mostly
  // overlaps it, including a small box nested inside a large one.
  function mergeOverlapping(detections) {
    const kept = [];
    [...detections].sort((a, b) => b.score - a.score).forEach(candidate => {
      const c = candidate.box;
      const duplicate = kept.some(({ box: k }) => {
        const ix = Math.max(0, Math.min(c.x + c.width, k.x + k.width) - Math.max(c.x, k.x));
        const iy = Math.max(0, Math.min(c.y + c.height, k.y + k.height) - Math.max(c.y, k.y));
        return ix * iy > 0.6 * Math.min(c.width * c.height, k.width * k.height);
      });
      if (!duplicate) kept.push(candidate);
    });
    return kept;
  }

  function loadScript(src) {
    return new Promise((resolve, reject) => {
      const found = [...document.scripts].find(s => s.src === src);
      if (found) {
        if (window.faceapi) return resolve();
        found.addEventListener('load', resolve, { once: true });
        found.addEventListener('error', reject, { once: true });
        return;
      }
      const script = document.createElement('script');
      script.src = src; script.async = true;
      script.onload = resolve;
      script.onerror = () => reject(new Error('Could not load face detection library'));
      document.head.appendChild(script);
    });
  }

  async function ensureFaceModels() {
    if (faceApiReady) return faceApiReady;
    faceApiReady = (async () => {
      await loadScript(FACE_API_URL);
      if (!window.faceapi) throw new Error('Face detection library did not initialize');
      await Promise.race([
        faceapi.nets.tinyFaceDetector.loadFromUri(MODEL_URL),
        new Promise((_, reject) => setTimeout(() => reject(new Error('The face detector could not load. Check your connection and retry.')), 18000))
      ]);
      return true;
    })().catch(err => { faceApiReady = null; throw err; });
    return faceApiReady;
  }

  // The backup model is a 5 MB download, so fetch it only for a student the main
  // detector is struggling to see.
  function requestBackupModel() {
    if (ssdRequested) return;
    ssdRequested = true;
    faceapi.nets.ssdMobilenetv1.loadFromUri(MODEL_URL)
      .then(() => { ssdModelReady = true; })
      .catch(err => {
        ssdRequested = false;
        console.warn('[Campus Nexus] Optional low-light fallback unavailable; primary detector remains active.', err);
      });
  }

  // The first detection is slow because the browser prepares the model. Do it
  // while the camera is starting rather than while the student is waiting.
  let warmedUp = null;
  function warmUp() {
    if (!warmedUp) warmedUp = ensureFaceModels().then(() => {
      const blank = document.createElement('canvas');
      blank.width = 320; blank.height = 240;
      blank.getContext('2d').fillRect(0, 0, 320, 240);
      return faceapi.detectAllFaces(blank, new faceapi.TinyFaceDetectorOptions({ inputSize: 224 }));
    }).catch(err => { warmedUp = null; throw err; });
    return warmedUp;
  }

  // Download the detector when the student opens the Attendance page.
  function preloadWhenAttendanceOpens() {
    const page = document.getElementById('attendance');
    if (!page || !('IntersectionObserver' in window)) return;
    const observer = new IntersectionObserver(entries => {
      if (!entries.some(entry => entry.isIntersecting)) return;
      observer.disconnect();
      ensureFaceModels().catch(() => { /* retried when the camera opens */ });
    });
    observer.observe(page);
  }

  // Makes a dim, grainy camera picture readable for the detector. Successive
  // frames are blended, which removes the grain, and the brightness is then
  // stretched around the face rather than the whole room, so a dark face against
  // a bright window works too. This copy stays in memory and is never stored.
  function createLightFilter() {
    const source = document.createElement('canvas');
    const ctx = source.getContext('2d', { willReadFrequently: true });
    let blended = null, previousGrid = null, level = 128;
    const luminance = (data, i) => 0.2126 * data[i] + 0.7152 * data[i + 1] + 0.0722 * data[i + 2];

    const filter = {
      width: 0, height: 0, frames: 0,

      addFrame(video) {
        // The detector works at 224-416 pixels, so a larger copy only costs time.
        const width = Math.min(video.videoWidth, 320);
        const height = Math.round(video.videoHeight * width / video.videoWidth);
        if (width !== filter.width || height !== filter.height) {
          source.width = filter.width = width; source.height = filter.height = height;
          blended = null; previousGrid = null; filter.frames = 0;
        }
        ctx.drawImage(video, 0, 0, width, height);
        const data = ctx.getImageData(0, 0, width, height).data;

        // Coarse brightness grid: tells real movement apart from camera grain.
        const cols = 16, rows = 12, grid = new Float32Array(cols * rows), hits = new Uint16Array(cols * rows);
        for (let y = 0; y < height; y += 3) {
          for (let x = 0; x < width; x += 3) {
            const cell = (y * rows / height | 0) * cols + (x * cols / width | 0);
            grid[cell] += luminance(data, (y * width + x) * 4); hits[cell]++;
          }
        }
        let total = 0, change = 0;
        for (let c = 0; c < grid.length; c++) {
          grid[c] /= hits[c] || 1; total += grid[c];
          if (previousGrid) change += Math.abs(grid[c] - previousGrid[c]);
        }
        previousGrid = grid;
        const average = total / grid.length;
        const moving = change / Math.max(total, 1) > 0.12;

        if (!blended) { blended = Float32Array.from(data); }
        else {
          const weight = moving ? 0.6 : average < 45 ? 0.16 : average < 90 ? 0.28 : 0.45;
          for (let i = 0; i < data.length; i++) blended[i] += (data[i] - blended[i]) * weight;
        }
        filter.frames++;
      },

      // Draws the corrected picture and returns how bright the face area really is.
      render(canvas, face, misses) {
        const { width, height } = filter;
        // Look around the last known face, else the centre. While nothing is found,
        // try the whole picture every other time in case the face is off-centre.
        const wide = !face && misses % 2 === 1;
        const cx = (face ? face.x : 0.5) * width, cy = (face ? face.y : 0.5) * height;
        const radius = wide ? width : Math.max(face ? face.r : 0, 0.3) * width;
        const values = [];
        for (let y = 0; y < height; y += 3) {
          for (let x = 0; x < width; x += 3) {
            if (Math.hypot(x - cx, y - cy) < radius) values.push(luminance(blended, (y * width + x) * 4));
          }
        }
        values.sort((a, b) => a - b);
        const at = q => values[Math.min(values.length - 1, values.length * q | 0)] || 0;
        const low = at(0.01), range = Math.max(28, at(0.99) - low);
        let mean = 0, raw = 0;
        values.forEach(v => { raw += v; mean += Math.min(1, Math.max(0, (v - low) / range)); });
        mean /= values.length || 1; raw /= values.length || 1;
        const gamma = Math.max(0.72, Math.min(1.35, Math.log(0.48) / Math.log(Math.max(0.05, Math.min(0.95, raw / 255)))));
        level += (raw - level) * (filter.frames < 4 ? 1 : 0.3);

        if (canvas.width !== width || canvas.height !== height) { canvas.width = width; canvas.height = height; }
        const output = new ImageData(width, height), out = output.data;
        const smooth = level < 70 ? 1 : 0;
        const lut = new Uint8ClampedArray(1024);
        for (let i = 0; i < 1024; i++) lut[i] = Math.pow(Math.min(1, Math.max(0, (i / 4 - low) / range)), gamma) * 255;
        for (let y = 0; y < height; y++) {
          for (let x = 0; x < width; x++) {
            const p = (y * width + x) * 4;
            const inside = smooth && y > 0 && x > 0 && y < height - 1 && x < width - 1;
            for (let c = 0; c < 3; c++) {
              let v = blended[p + c];
              if (inside) {
                const q = p + c, up = q - width * 4, down = q + width * 4;
                v = (blended[up - 4] + blended[up] + blended[up + 4] + blended[q - 4] + v + blended[q + 4] +
                  blended[down - 4] + blended[down] + blended[down + 4]) / 9;
              }
              out[p + c] = lut[Math.min(1023, v * 4 | 0)];
            }
            out[p + 3] = 255;
          }
        }
        canvas.getContext('2d', { willReadFrequently: true }).putImageData(output, 0, 0);
        return level;
      }
    };
    return filter;
  }

  // One 320px-wide JPEG of the frame that passed the check.
  function takePicture(video, correctedCanvas) {
    return new Promise(resolve => {
      if (!video?.videoWidth) return resolve(null);
      const canvas = document.createElement('canvas');
      canvas.width = 320;
      canvas.height = Math.round(320 * video.videoHeight / video.videoWidth);
      canvas.getContext('2d').drawImage(correctedCanvas?.width ? correctedCanvas : video, 0, 0, canvas.width, canvas.height);
      canvas.toBlob(resolve, 'image/jpeg', 0.8);
    });
  }

  // Hands the picture over once, so it is never reused for a later check-in.
  function takeLastPicture() {
    const picture = lastPicture;
    lastPicture = null;
    return picture;
  }

  function openForCheckIn({ savePicture = false } = {}) {
    lastPicture = null;
    if (!navigator.mediaDevices?.getUserMedia) {
      if (typeof window.showToast === 'function') window.showToast('Camera access is unavailable. Open Campus Nexus over HTTPS and allow camera permission.', 'error');
      else console.warn('[Campus Nexus] Camera access is unavailable. Use HTTPS and allow camera permission.');
      return Promise.resolve(false);
    }

    return new Promise(resolve => {
      let settled = false;
      stableFaceFrames = 0;
      missedFrames = 0;
      let autoAdvanceScheduled = false;
      const finish = value => {
        if (settled) return;
        settled = true;
        cleanup();
        resolve(value);
      };

      const darkTheme = document.body.classList.contains('dark-mode') ||
        document.documentElement.getAttribute('data-theme') === 'dark' || document.body.getAttribute('data-theme') === 'dark';

      modal = document.createElement('div');
      modal.id = 'cn-attendance-camera-modal';
      modal.style.cssText = 'position:fixed;inset:0;z-index:999999;display:flex;align-items:center;justify-content:center;padding:14px;background:rgba(15,10,20,.9);transition:background .3s;font-family:Inter,Arial,sans-serif';
      // Only the primary colour is safe behind white text: institutions choose
      // their own palettes and the other colours can be very light.
      modal.innerHTML = `
        <section role="dialog" aria-modal="true" aria-labelledby="cnFaceTitle" style="--cn-face-brand:var(--cn-institution-color-1,#7A113E);width:min(520px,100%);max-height:94vh;overflow:auto;background:var(--cnf-card);color:var(--cnf-ink);border-radius:22px;box-shadow:0 24px 70px rgba(0,0,0,.45)">
          <div style="display:flex;align-items:center;gap:12px;padding:16px 18px;background:var(--cn-face-brand);color:#fff">
            <div style="flex:1;min-width:0">
              <div id="cnFaceTitle" style="font-size:19px;font-weight:700;line-height:1.25;color:#fff">Face check</div>
              <div id="cnFaceHint" style="font-size:14px;line-height:1.35;color:rgba(255,255,255,.88)">Look at the camera. The circle follows you.</div>
            </div>
            <button type="button" id="cnFaceClose" aria-label="Close" style="flex:none;width:44px;height:44px;border:0;border-radius:50%;background:rgba(255,255,255,.18);color:#fff;font-size:24px;line-height:1;padding:0;cursor:pointer">×</button>
          </div>
          <div style="padding:16px 18px 18px">
            <div id="cnFaceStage" style="position:relative;overflow:hidden;border-radius:18px;background:#1b1420;aspect-ratio:4/3">
              <video id="cnFaceVideo" autoplay muted playsinline style="position:absolute;inset:0;width:100%;height:100%;object-fit:cover;transform:scaleX(-1)"></video>
              <div id="cnFaceGuide" aria-hidden="true" style="position:absolute;left:20%;top:10%;width:60%;height:auto;aspect-ratio:1/1;box-sizing:border-box;border:4px solid rgba(255,255,255,.85);border-radius:50%;pointer-events:none;box-shadow:0 0 0 999px rgba(0,0,0,.28);transition:left .22s ease-out,top .22s ease-out,width .22s ease-out,border-color .16s ease;will-change:left,top,width"></div>
              <div id="cnFaceSuccessPrompt" style="display:none;position:absolute;left:0;right:0;bottom:14px;text-align:center;z-index:5">
                <span style="display:inline-block;padding:9px 18px;border-radius:999px;background:#15803d;color:#fff;font-size:16px;font-weight:700">✓ Face confirmed</span>
              </div>
            </div>
            <div id="cnFaceStatus" role="status" aria-live="polite" style="display:flex;align-items:center;justify-content:center;text-align:center;box-sizing:border-box;min-height:66px;margin:14px 0;padding:10px 14px;border-radius:14px;background:var(--cnf-soft);color:var(--cnf-text);font-size:16px;line-height:1.4;font-weight:600">Starting camera…</div>
            <button type="button" id="cnFaceCancel" style="font-family:inherit;width:100%;min-height:48px;border:1px solid var(--cnf-line);background:var(--cnf-card);color:var(--cnf-text);border-radius:14px;font-size:16px;font-weight:600;cursor:pointer">Cancel</button>
            <p style="font-size:13px;line-height:1.45;text-align:center;color:var(--cnf-muted);margin:12px 0 0">${savePicture ? 'A picture from this check is saved with your attendance. Your lecturer and school administrators can see it.' : 'Your picture is not saved or uploaded.'} This only checks that a face is present, not who you are.</p>
          </div>
        </section>`;
      document.body.appendChild(modal);

      // Dark theme colours, except while the screen is being used as a light.
      const paintCard = dark => {
        const card = modal.querySelector('section');
        const colours = dark
          ? { card: '#14243a', ink: '#e8eef7', text: '#e8eef7', soft: '#1d3150', line: '#355674', muted: '#a9bdd4' }
          : { card: '#fff', ink: '#1f2937', text: '#374151', soft: '#f3f4f6', line: '#d1d5db', muted: '#6b7280' };
        Object.entries(colours).forEach(([name, value]) => card.style.setProperty('--cnf-' + name, value));
      };
      paintCard(darkTheme);
      const backdrop = modal.style.background;
      const cardShadow = modal.querySelector('section').style.boxShadow;
      const defaultHint = modal.querySelector('#cnFaceHint').textContent;

      const video = modal.querySelector('#cnFaceVideo');
      const stage = modal.querySelector('#cnFaceStage');
      const status = modal.querySelector('#cnFaceStatus');
      const guide = modal.querySelector('#cnFaceGuide');
      const successPrompt = modal.querySelector('#cnFaceSuccessPrompt');

      modal.querySelector('#cnFaceClose').onclick = () => finish(false);
      modal.querySelector('#cnFaceCancel').onclick = () => finish(false);

      // Smoothed circle position, so detector jitter does not shake the guide.
      let follow = null;
      let goodSince = 0;
      const placeGuide = target => {
        if (!target) {
          follow = null;
          guide.style.left = '20%'; guide.style.top = '10%'; guide.style.width = '60%';
          return;
        }
        const moved = follow && Math.hypot(target.cx - follow.cx, target.cy - follow.cy);
        if (!follow) follow = { ...target };
        else if (moved > follow.r * 0.03 || Math.abs(target.r - follow.r) > follow.r * 0.05) {
          const ease = moved > follow.r * 0.5 ? 0.85 : 0.5;
          follow.cx += (target.cx - follow.cx) * ease;
          follow.cy += (target.cy - follow.cy) * ease;
          follow.r += (target.r - follow.r) * ease;
        }
        guide.style.left = (follow.cx - follow.r).toFixed(1) + 'px';
        guide.style.top = (follow.cy - follow.r).toFixed(1) + 'px';
        guide.style.width = (follow.r * 2).toFixed(1) + 'px';
      };
      const showStatus = (text, background, color) => {
        if (status.textContent !== text) status.textContent = text;
        status.style.background = background; status.style.color = color;
      };

      const lightFilter = createLightFilter();
      let screenLightOn = false, darkChecks = 0, brightChecks = 0, lightSwitchedOff = 0, previewBoost = 1, lastExposureComp = null, lastExposureAt = 0;
      // In dim conditions, brighten the preview and screen; exposure compensation
      // above also responds in either direction when the camera supports it.
      const helpInLowLight = faceLight => {
        const boost = faceLight < 75 ? Math.max(1, Math.min(2.2, 105 / Math.max(faceLight, 1))) : faceLight > 175 ? 0.86 : 1;
        if (Math.abs(boost - previewBoost) > 0.1) {
          previewBoost = boost;
          video.style.filter = Math.abs(boost - 1) > 0.05 ? `brightness(${boost.toFixed(2)})` : '';
        }
        darkChecks = faceLight < 60 ? darkChecks + 1 : 0;
        // Adapt the camera sensor itself in both directions where the device supports it.
        // Debouncing avoids repeatedly restarting exposure while detection is running.
        const track = stream && stream.getVideoTracks()[0];
        if (track && track.getCapabilities && track.applyConstraints && performance.now() - lastExposureAt > 900) {
          const caps = track.getCapabilities();
          const exposure = caps.exposureCompensation;
          if (exposure && Number.isFinite(exposure.min) && Number.isFinite(exposure.max)) {
            const desired = Math.max(exposure.min, Math.min(exposure.max, (112 - faceLight) / 48));
            const step = Number(exposure.step) > 0 ? exposure.step : 0.25;
            const rounded = Math.round(desired / step) * step;
            if (lastExposureComp === null || Math.abs(rounded - lastExposureComp) >= step) {
              lastExposureAt = performance.now(); lastExposureComp = rounded;
              track.applyConstraints({ advanced: [{ exposureCompensation: rounded }] }).catch(err => console.debug('[Campus Nexus] Adaptive exposure unavailable.', err));
            }
          }
        }
        // Switch the screen light off once the room is clearly bright again. The
        // light itself brightens the face, so if it is needed a second time it
        // stays on instead of flashing on and off.
        brightChecks = screenLightOn && faceLight > 125 ? brightChecks + 1 : 0;
        if (brightChecks >= 8 && lightSwitchedOff < 1) {
          screenLightOn = false; lightSwitchedOff += 1; brightChecks = 0; darkChecks = 0;
          modal.style.background = backdrop;
          modal.querySelector('section').style.boxShadow = cardShadow;
          modal.querySelector('#cnFaceHint').textContent = defaultHint;
          paintCard(darkTheme);
          track?.applyConstraints?.({ frameRate: { ideal: 24, max: 30 } }).catch(err => console.debug('[Campus Nexus] Frame-rate adjustment unavailable.', err));
          return;
        }
        if (screenLightOn || darkChecks < 3) return;
        screenLightOn = true;
        paintCard(false);
        modal.style.background = '#fff';
        modal.querySelector('section').style.boxShadow = '0 0 0 1px #e5e7eb';
        modal.querySelector('#cnFaceHint').textContent = 'Dark room: screen light is on. Turn your screen brightness up.';
        if (!track || !track.applyConstraints) return;
        track.applyConstraints({ frameRate: { ideal: 15, max: 20 } }).catch(err => console.debug('[Campus Nexus] Low-light frame-rate adjustment unavailable.', err));
      };

      // Load and prepare the detector while the browser starts the camera.
      const detectorReady = warmUp();
      detectorReady.catch(() => { /* reported below once the camera is open */ });

      // getUserMedia is invoked synchronously within the Check In click flow.
      navigator.mediaDevices.getUserMedia({
        audio: false,
        video: { facingMode: { ideal: 'user' }, width: { ideal: 480 }, height: { ideal: 360 }, frameRate: { ideal: 24, max: 30 } }
      }).then(async cameraStream => {
        if (settled) { cameraStream.getTracks().forEach(t => t.stop()); return; }
        stream = cameraStream;
        video.srcObject = stream;
        await video.play();
        status.textContent = 'Getting the face check ready…';
        await detectorReady;
        if (settled) return;
        status.textContent = 'Looking for your face…';
        const detect = async () => {
          if (settled || autoAdvanceScheduled || detectorBusy || !video.videoWidth || !video.videoHeight) return;
          detectorBusy = true;
          try {
            const videoWidth = video.videoWidth, videoHeight = video.videoHeight;
            const stageWidth = stage.clientWidth, stageHeight = stage.clientHeight;
            if (!lightFilter.frames) return;
            const detectWidth = lightFilter.width, detectHeight = lightFilter.height;
            if (!detectionCanvas) detectionCanvas = document.createElement('canvas');
            const faceLight = lightFilter.render(detectionCanvas, follow && {
              x: (stageWidth - follow.cx) / stageWidth, y: follow.cy / stageHeight, r: follow.r / stageWidth
            }, missedFrames);
            helpInLowLight(faceLight);
            // 320 is the most reliable input size for a webcam-distance face in a dim,
            // grainy picture; larger sizes amplify the grain and miss the face. Try the
            // other sizes only when it finds nothing.
            let detections = [];
            // One fast pass is enough in normal conditions. Escalate only after
            // misses, rather than running three expensive inferences on every frame.
            detections = await faceapi.detectAllFaces(
              detectionCanvas,
              new faceapi.TinyFaceDetectorOptions({ inputSize: 224, scoreThreshold: 0.16 })
            );
            if (!detections.length && missedFrames >= 2) {
              detections = await faceapi.detectAllFaces(
                detectionCanvas,
                new faceapi.TinyFaceDetectorOptions({ inputSize: 320, scoreThreshold: 0.14 })
              );
            }
            missedFrames = detections.length ? 0 : missedFrames + 1;
            // The slower SSD model is a last resort. Its weak results can be large
            // boxes around the head and shoulders, so only confident ones are used.
            if (missedFrames >= 8) requestBackupModel();
            if (ssdModelReady && missedFrames >= 8 && missedFrames % 4 === 0) {
              detections = await faceapi.detectAllFaces(
                detectionCanvas,
                new faceapi.SsdMobilenetv1Options({ minConfidence: 0.5, maxResults: 5 })
              );
            }
            detections = mergeOverlapping(detections);
            if (settled) return;

            // The video uses object-fit:cover and is mirrored in the preview.
            // Convert detector coordinates to the visible, mirrored stage coordinate space.
            const coverScale = Math.max(stageWidth / videoWidth, stageHeight / videoHeight);
            const cropX = (videoWidth * coverScale - stageWidth) / 2;
            const cropY = (videoHeight * coverScale - stageHeight) / 2;
            const toStage = videoWidth / detectWidth * coverScale;
            const faces = detections.map(d => {
              const width = d.box.width * toStage, height = d.box.height * toStage;
              const left = stageWidth - (d.box.x * toStage - cropX) - width;
              const top = d.box.y * toStage - cropY;
              return { score: d.score, width, height, cx: left + width / 2, cy: top + height * 0.45 };
            }).filter(f => f.cx > 0 && f.cx < stageWidth && f.cy > 0 && f.cy < stageHeight);

            // The student checking in is the nearest, so the largest, face. People
            // sitting or walking behind look clearly smaller and are ignored; a second
            // face of similar size means two people are at the camera. Very weak boxes
            // are usually background, so they count only when nothing better exists.
            const clearFaces = faces.filter(f => f.score >= 0.25);
            const people = (clearFaces.length ? clearFaces : faces.slice(0, 1))
              .sort((a, b) => b.width * b.height - a.width * a.height);
            const face = people[0];
            const severalFaces = people.length > 1 && people[1].width >= face.width * 0.6;
            let problem = '';
            if (!face) {
              problem = screenLightOn
                ? 'We can’t see your face yet. Hold the screen closer to your face.'
                : 'We can’t see your face. Look straight at the camera.';
            } else if (severalFaces) {
              problem = 'Two people are close to the camera. Only one can check in.';
            } else {
              // The detector's box starts near the eyebrows, so leave room above it for
              // the forehead, and a small margin at the sides.
              const rx = face.width * 0.52, forehead = face.height * 0.6, chin = face.height * 0.45;
              const cutOff = face.cx - rx < 0 || face.cx + rx > stageWidth ||
                face.cy - forehead < 0 || face.cy + chin > stageHeight;
              const ratio = face.width / face.height;
              if (cutOff && face.height > stageHeight * 0.8) {
                problem = 'Too close. Move back a little.';
              } else if (cutOff) {
                problem = 'Move your whole face into the picture.';
              } else if (face.width < stageWidth * 0.12 || face.height < stageHeight * 0.16) {
                problem = 'Move a little closer.';
              } else if (ratio < 0.5 || ratio > 1.6) {
                problem = 'Look straight at the camera.';
              }
            }
            const good = !problem;

            if (face && !severalFaces) {
              placeGuide({ cx: face.cx, cy: face.cy, r: Math.min(stageHeight * 0.49, Math.max(face.width, face.height) * 0.68) });
            } else if (severalFaces || missedFrames >= 4) {
              placeGuide(null);
            }
            guide.style.borderColor = good ? '#22c55e' : face ? '#f59e0b' : 'rgba(255,255,255,.82)';

            if (good) {
              if (!stableFaceFrames) goodSince = performance.now();
              stableFaceFrames += 1;
              if (stableFaceFrames >= 3 && performance.now() - goodSince >= 600) {
                showStatus('Continuing to check-in…', '#e9f9ef', '#166534');
                successPrompt.style.display = 'block';
                if (!autoAdvanceScheduled) {
                  autoAdvanceScheduled = true;
                  setTimeout(async () => {
                    if (settled) return;
                    if (savePicture) lastPicture = await takePicture(video, detectionCanvas);
                    finish(true);
                  }, 600);
                }
              } else {
                showStatus('Hold still…', '#e9f9ef', '#166534');
              }
            } else {
              // A single frame with no detection is normal in dim light, so step back
              // instead of restarting. A misplaced or second face restarts the count.
              stableFaceFrames = face ? 0 : Math.max(0, stableFaceFrames - 1);
              if (face || missedFrames >= 2) showStatus(problem, '#fff7e6', '#92400e');
            }
          } catch (err) {
            console.warn('[Campus Nexus face attendance detection]', err);
            stableFaceFrames = 0;
            status.textContent = 'Face detection failed: ' + (err.message || 'Please retry.');
            status.style.background = '#fff1f2'; status.style.color = '#9f1239';
          } finally { detectorBusy = false; }
        };
        // Start the next check as soon as the last one ends, with a short gap so the
        // preview and circle stay smooth on slower phones.
        const collect = () => {
          if (settled || autoAdvanceScheduled) return;
          if (video.videoWidth && video.videoHeight) lightFilter.addFrame(video);
          frameTimer = setTimeout(collect, 90);
        };
        collect();
        const loop = async () => {
          await detect();
          if (!settled && !autoAdvanceScheduled) detectorTimer = setTimeout(loop, 85);
        };
        loop();
      }).catch(error => {
        console.error('[Campus Nexus attendance camera]', error);
        status.textContent = error.name === 'NotAllowedError'
          ? 'Camera permission denied. Allow camera access in the browser address-bar settings.'
          : error.name === 'NotFoundError' ? 'No camera was found on this device.' : 'Could not start camera: ' + (error.message || error.name);
        status.style.background = '#fff1f2'; status.style.color = '#9f1239';
      });
    });
  }

  window.CampusFaceAttendance = window.CampusFaceAttendance || {};
  window.CampusFaceAttendance.openForCheckIn = openForCheckIn;
  window.CampusFaceAttendance.takeLastPicture = takeLastPicture;
  window.CampusFaceAttendance.stopCamera = stopCamera;

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', preloadWhenAttendanceOpens, { once: true });
  else preloadWhenAttendanceOpens();
})();