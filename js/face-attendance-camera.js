/* Campus Nexus class attendance face camera.
   Uses the lightweight TinyFaceDetector path for fast face-presence framing.
   This is face-presence framing only, NOT identity matching or liveness verification.
   Frames/descriptors are not uploaded or stored by this module. */
(function () {
  'use strict';
  const MODEL_URL = 'https://justadudewhohacks.github.io/face-api.js/models';
  const FACE_API_URL = 'https://cdn.jsdelivr.net/npm/face-api.js@0.22.2/dist/face-api.min.js';
  let stream = null, modal = null, detectorTimer = null, detectorBusy = false;
  let faceApiReady = null, ssdModelReady = false, ssdRequested = false, rafId = null, stableFaceFrames = 0, missedFrames = 0, detectionCanvas = null;

  function stopCamera() {
    if (detectorTimer) clearTimeout(detectorTimer);
    detectorTimer = null;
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
      return faceapi.detectAllFaces(blank, new faceapi.TinyFaceDetectorOptions({ inputSize: 320 }));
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

  function openForCheckIn() {
    if (!navigator.mediaDevices?.getUserMedia) {
      alert('Camera access is unavailable. Use the secure HTTPS Campus Nexus site and allow camera permission.');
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

      modal = document.createElement('div');
      modal.id = 'cn-attendance-camera-modal';
      modal.style.cssText = 'position:fixed;inset:0;z-index:999999;display:flex;align-items:center;justify-content:center;padding:14px;background:rgba(15,10,20,.9);font-family:Inter,Arial,sans-serif';
      // Only the primary colour is safe behind white text: institutions choose
      // their own palettes and the other colours can be very light.
      modal.innerHTML = `
        <section role="dialog" aria-modal="true" aria-labelledby="cnFaceTitle" style="--cn-face-brand:var(--cn-institution-color-1,#7A113E);width:min(520px,100%);max-height:94vh;overflow:auto;background:#fff;color:#1f2937;border-radius:22px;box-shadow:0 24px 70px rgba(0,0,0,.45)">
          <div style="display:flex;align-items:center;gap:12px;padding:16px 18px;background:var(--cn-face-brand);color:#fff">
            <div style="flex:1;min-width:0">
              <div id="cnFaceTitle" style="font-size:19px;font-weight:700;line-height:1.25;color:#fff">Face check</div>
              <div style="font-size:14px;line-height:1.35;color:rgba(255,255,255,.88)">Look at the camera. The circle follows you.</div>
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
            <div id="cnFaceStatus" role="status" aria-live="polite" style="display:flex;align-items:center;justify-content:center;text-align:center;box-sizing:border-box;min-height:66px;margin:14px 0;padding:10px 14px;border-radius:14px;background:#f3f4f6;color:#374151;font-size:16px;line-height:1.4;font-weight:600">Starting camera…</div>
            <button type="button" id="cnFaceCancel" style="font-family:inherit;width:100%;min-height:48px;border:1px solid #d1d5db;background:#fff;color:#374151;border-radius:14px;font-size:16px;font-weight:600;cursor:pointer">Cancel</button>
            <p style="font-size:13px;line-height:1.45;text-align:center;color:#6b7280;margin:12px 0 0">Your picture is not saved or uploaded. This only checks that a face is present, not who you are.</p>
          </div>
        </section>`;
      document.body.appendChild(modal);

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

      // Load and prepare the detector while the browser starts the camera.
      const detectorReady = warmUp();
      detectorReady.catch(() => { /* reported below once the camera is open */ });

      // getUserMedia is invoked synchronously within the Check In click flow.
      navigator.mediaDevices.getUserMedia({
        audio: false,
        video: { facingMode: { ideal: 'user' }, width: { ideal: 640 }, height: { ideal: 480 }, frameRate: { ideal: 24, max: 30 } }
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
            if (!detectionCanvas) detectionCanvas = document.createElement('canvas');
            // The detector works at 224-416 pixels, so a larger copy only costs time.
            const detectWidth = Math.min(videoWidth, 416);
            const detectHeight = Math.round(videoHeight * detectWidth / videoWidth);
            if (detectionCanvas.width !== detectWidth || detectionCanvas.height !== detectHeight) {
              detectionCanvas.width = detectWidth; detectionCanvas.height = detectHeight;
            }
            const detectCtx = detectionCanvas.getContext('2d', { willReadFrequently: true });
            // Adaptive low-light compensation on the detection copy only.
            // The user's live preview remains natural and is never modified or stored.
            detectCtx.filter = 'none';
            detectCtx.drawImage(video, 0, 0, detectWidth, detectHeight);
            const frame = detectCtx.getImageData(0, 0, detectWidth, detectHeight);
            const pixels = frame.data;
            let luminanceTotal = 0;
            const sampleStep = 8;
            for (let p = 0; p < pixels.length; p += 4 * sampleStep) {
              luminanceTotal += 0.2126 * pixels[p] + 0.7152 * pixels[p + 1] + 0.0722 * pixels[p + 2];
            }
            const sampleCount = Math.ceil(pixels.length / (4 * sampleStep));
            const averageLuminance = luminanceTotal / Math.max(1, sampleCount);
            // Dark scenes receive stronger gamma lift; normally lit scenes receive
            // only a mild contrast adjustment to avoid washing out facial features.
            const gamma = averageLuminance < 45 ? 0.48 :
              averageLuminance < 70 ? 0.58 :
              averageLuminance < 95 ? 0.70 :
              averageLuminance < 125 ? 0.82 : 0.94;
            const gain = averageLuminance < 45 ? 1.34 :
              averageLuminance < 75 ? 1.22 :
              averageLuminance < 110 ? 1.12 : 1.04;
            const lut = new Uint8ClampedArray(256);
            for (let i = 0; i < 256; i++) {
              const normalized = i / 255;
              const lifted = Math.pow(normalized, gamma) * 255 * gain;
              lut[i] = Math.max(0, Math.min(255, (lifted - 128) * 1.10 + 128));
            }
            for (let p = 0; p < pixels.length; p += 4) {
              pixels[p] = lut[pixels[p]];
              pixels[p + 1] = lut[pixels[p + 1]];
              pixels[p + 2] = lut[pixels[p + 2]];
            }
            detectCtx.putImageData(frame, 0, 0);
            // 320 is the most reliable input size for a webcam-distance face in a dim,
            // grainy picture; larger sizes amplify the grain and miss the face. Try the
            // other sizes only when it finds nothing.
            let detections = [];
            for (const inputSize of [320, 224, 416]) {
              detections = await faceapi.detectAllFaces(
                detectionCanvas,
                new faceapi.TinyFaceDetectorOptions({ inputSize, scoreThreshold: 0.16 })
              );
              if (detections.length) break;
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
              problem = 'We can’t see your face. Turn towards a window or lamp.';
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
                  setTimeout(() => { if (!settled) finish(true); }, 600);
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
        const loop = async () => {
          await detect();
          if (!settled && !autoAdvanceScheduled) detectorTimer = setTimeout(loop, 70);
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
  window.CampusFaceAttendance.stopCamera = stopCamera;

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', preloadWhenAttendanceOpens, { once: true });
  else preloadWhenAttendanceOpens();
})();