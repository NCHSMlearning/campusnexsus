/* Campus Nexus class attendance face camera.
   Uses the lightweight TinyFaceDetector path for fast face-presence framing.
   This is face-presence framing only, NOT identity matching or liveness verification.
   Frames/descriptors are not uploaded or stored by this module. */
(function () {
  'use strict';
  const MODEL_URL = 'https://justadudewhohacks.github.io/face-api.js/models';
  const FACE_API_URL = 'https://cdn.jsdelivr.net/npm/face-api.js@0.22.2/dist/face-api.min.js';
  let stream = null, modal = null, detectorTimer = null, detectorBusy = false;
  let faceApiReady = null, ssdModelReady = false, rafId = null, lastFaceCount = 0, stableFaceFrames = 0, missedFrames = 0, detectionCanvas = null;

  function stopCamera() {
    if (detectorTimer) clearInterval(detectorTimer);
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
      // Start with the lightweight detector so camera guidance appears quickly.
      // SSD MobileNet is optional and loads in the background: a slow secondary
      // model must never leave the user stuck on "Preparing face detection".
      await Promise.race([
        faceapi.nets.tinyFaceDetector.loadFromUri(MODEL_URL),
        new Promise((_, reject) => setTimeout(() => reject(new Error('The face detector could not load. Check your connection and retry.')), 18000))
      ]);
      faceapi.nets.ssdMobilenetv1.loadFromUri(MODEL_URL)
        .then(() => { ssdModelReady = true; })
        .catch(err => console.warn('[Campus Nexus] Optional low-light fallback unavailable; primary detector remains active.', err));
      return true;
    })().catch(err => { faceApiReady = null; throw err; });
    return faceApiReady;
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
      modal.style.cssText = 'position:fixed;inset:0;z-index:999999;display:flex;align-items:center;justify-content:center;padding:14px;background:rgba(3,13,28,.88);backdrop-filter:blur(8px);font-family:Inter,Arial,sans-serif';
      modal.innerHTML = `
        <section style="width:min(620px,100%);max-height:94vh;overflow:auto;background:#fff;color:#10243a;border-radius:20px;padding:18px;box-shadow:0 24px 80px rgba(0,0,0,.4)">
          <div style="display:flex;align-items:center;gap:12px;margin-bottom:12px">
            <div style="width:42px;height:42px;border-radius:13px;background:#e8f3ff;color:#0877c9;display:grid;place-items:center;font-size:20px">◉</div>
            <div><div style="font-size:17px;font-weight:800">Face positioning check</div><div style="font-size:12px;color:#64748b">Only a fully positioned face inside the circle is accepted</div></div>
            <button type="button" id="cnFaceClose" aria-label="Close" style="margin-left:auto;border:0;background:#eef2f7;border-radius:9px;padding:8px 11px;font-size:18px">×</button>
          </div>
          <div id="cnFaceStage" style="position:relative;overflow:hidden;border-radius:15px;background:#07182a;aspect-ratio:4/3">
            <video id="cnFaceVideo" autoplay muted playsinline style="position:absolute;inset:0;width:100%;height:100%;object-fit:cover;transform:scaleX(-1)"></video>
            <canvas id="cnFaceOverlay" style="position:absolute;inset:0;width:100%;height:100%;pointer-events:none;transform:scaleX(-1)"></canvas>
            <div id="cnFaceGuide" aria-hidden="true" style="position:absolute;left:20%;top:10%;width:60%;height:auto;aspect-ratio:1/1;box-sizing:border-box;border:2px dashed rgba(255,255,255,.82);border-radius:50%;pointer-events:none;box-shadow:0 0 0 999px rgba(0,0,0,.12);transition:left .16s ease,top .16s ease,width .16s ease,height .16s ease,border-color .16s ease,box-shadow .16s ease"></div>
            <div id="cnFaceSuccessPrompt" role="status" aria-live="assertive" style="display:none;position:absolute;left:50%;top:50%;transform:translate(-50%,-50%);width:max-content;max-width:88%;padding:16px 20px;border-radius:16px;background:rgba(8,112,55,.96);color:#fff;text-align:center;box-shadow:0 12px 36px rgba(0,0,0,.28);z-index:5">
              <div style="font-size:30px;line-height:1.2;margin-bottom:5px">✓</div>
              <div style="font-size:16px;font-weight:800">Face confirmed and correctly positioned</div>
              <div style="font-size:12px;margin-top:4px;opacity:.95">Proceeding to attendance check-in…</div>
            </div>
          </div>
          <div id="cnFaceStatus" role="status" style="margin:13px 2px 5px;padding:11px 12px;border-radius:10px;background:#eef5fb;color:#24445f;font-size:13px;font-weight:650">Starting camera…</div>
          <div style="display:flex;justify-content:space-between;gap:10px;align-items:center;margin:8px 2px 14px">
            <span id="cnFaceCount" style="font-size:12px;color:#64748b">Waiting for face detection</span>
            <span id="cnFaceQuality" style="font-size:12px;color:#64748b">Position your face centrally</span>
          </div>
          <div style="display:flex;gap:10px;justify-content:flex-end;flex-wrap:wrap">
            <button type="button" id="cnFaceCancel" style="border:1px solid #d8e1eb;background:#fff;color:#334155;padding:11px 16px;border-radius:10px;font-weight:700">Cancel</button>
            <button type="button" id="cnFaceContinue" disabled style="border:0;background:#0877c9;color:#fff;padding:11px 16px;border-radius:10px;font-weight:800;opacity:.45">Face confirmed — Continue</button>
          </div>
          <p style="font-size:11px;color:#718096;margin:12px 2px 0">Face detection uses the same model family as exam camera checks. This confirms face presence and framing only; it does not identify you or verify liveness. No image is saved or uploaded.</p>
        </section>`;
      document.body.appendChild(modal);

      const video = modal.querySelector('#cnFaceVideo');
      const canvas = modal.querySelector('#cnFaceOverlay');
      const ctx = canvas.getContext('2d');
      const status = modal.querySelector('#cnFaceStatus');
      const count = modal.querySelector('#cnFaceCount');
      const quality = modal.querySelector('#cnFaceQuality');
      const proceed = modal.querySelector('#cnFaceContinue');
      const guide = modal.querySelector('#cnFaceGuide');
      const successPrompt = modal.querySelector('#cnFaceSuccessPrompt');

      modal.querySelector('#cnFaceClose').onclick = () => finish(false);
      modal.querySelector('#cnFaceCancel').onclick = () => finish(false);
      proceed.onclick = () => { if (!proceed.disabled) finish(true); };

      // getUserMedia is invoked synchronously within the Check In click flow.
      navigator.mediaDevices.getUserMedia({
        audio: false,
        video: { facingMode: { ideal: 'user' }, width: { ideal: 640 }, height: { ideal: 480 }, frameRate: { ideal: 24, max: 30 } }
      }).then(async cameraStream => {
        if (settled) { cameraStream.getTracks().forEach(t => t.stop()); return; }
        stream = cameraStream;
        video.srcObject = stream;
        await video.play();
        status.textContent = 'Preparing adaptive face detection for different lighting…';
        await ensureFaceModels();
        if (settled) return;
        status.textContent = 'Face detector ready. Position your face inside the circle.';
        count.textContent = 'Searching for a face…';
        const detect = async () => {
          if (settled || detectorBusy || !video.videoWidth || !video.videoHeight) return;
          detectorBusy = true;
          try {
            const videoWidth = video.videoWidth, videoHeight = video.videoHeight;
            const stage = modal.querySelector('#cnFaceStage');
            const stageWidth = stage.clientWidth, stageHeight = stage.clientHeight;
            if (canvas.width !== videoWidth || canvas.height !== videoHeight) {
              canvas.width = videoWidth; canvas.height = videoHeight;
            }
            if (!detectionCanvas) detectionCanvas = document.createElement('canvas');
            const detectWidth = Math.min(videoWidth, 640);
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
            const sampleStep = 16;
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
            if (ssdModelReady && missedFrames >= 3) {
              detections = await faceapi.detectAllFaces(
                detectionCanvas,
                new faceapi.SsdMobilenetv1Options({ minConfidence: 0.5, maxResults: 5 })
              );
            }
            detections = mergeOverlapping(detections);
            if (settled) return;

            ctx.clearRect(0, 0, videoWidth, videoHeight);
            // The video uses object-fit:cover and is mirrored in the preview.
            // Convert detector coordinates to the visible, mirrored stage coordinate space.
            const coverScale = Math.max(stageWidth / videoWidth, stageHeight / videoHeight);
            const renderedWidth = videoWidth * coverScale;
            const renderedHeight = videoHeight * coverScale;
            const cropX = (renderedWidth - stageWidth) / 2;
            const cropY = (renderedHeight - stageHeight) / 2;
            const guideRect = guide.getBoundingClientRect();
            const stageRect = stage.getBoundingClientRect();
            const circle = {
              cx: guideRect.left - stageRect.left + guideRect.width / 2,
              cy: guideRect.top - stageRect.top + guideRect.height / 2,
              r: Math.min(guideRect.width, guideRect.height) / 2
            };
            const candidates = detections.map(d => {
              const b = d.box;
              const x = b.x * (videoWidth / detectWidth);
              const y = b.y * (videoHeight / detectHeight);
              const w = b.width * (videoWidth / detectWidth);
              const h = b.height * (videoHeight / detectHeight);
              const left = stageWidth - ((x + w) * coverScale - cropX);
              const right = stageWidth - (x * coverScale - cropX);
              const top = y * coverScale - cropY;
              const bottom = (y + h) * coverScale - cropY;
              // A detector's rectangular box includes empty corner areas around a face.
              // Testing its four corners against a circle falsely rejects correctly placed
              // faces. Validate the oval face contour instead, with a small safety margin.
              const faceCx = (left + right) / 2;
              // Face detector boxes often include hairline, jaw padding and a little
              // neck/background. Approximate the visible facial oval within that box,
              // rather than treating the entire detector rectangle as facial tissue.
              // Shift the oval slightly upward to account for the neck padding below chin.
              const faceCy = top + (bottom - top) * 0.45;
              // Tighten the estimated facial oval to exclude detector padding around
              // hair, ears and lower neck; this screenshot's face is visibly within
              // the guide even though the detector's padded box extends farther.
              const faceRx = (right - left) * 0.39;
              const faceRy = (bottom - top) * 0.36;
              let fullyInside = true;
              for (let point = 0; point < 48; point++) {
                const angle = (Math.PI * 2 * point) / 48;
                const px = faceCx + Math.cos(angle) * faceRx;
                const py = faceCy + Math.sin(angle) * faceRy;
                if (Math.hypot(px - circle.cx, py - circle.cy) > circle.r * 0.98) {
                  fullyInside = false;
                  break;
                }
              }
              const visibleInGuide = Math.hypot(faceCx - circle.cx, faceCy - circle.cy) <= circle.r;
              return { detection:d, left, right, top, bottom, fullyInside, visibleInGuide,
                width:right-left, height:bottom-top };
            });
            // Strict acceptance: the complete oval face contour must fit inside
            // the circular guide. Partial overlaps and faces outside are never accepted.
            const acceptedFaces = candidates.filter(face => face.fullyInside);
            const partialFaces = candidates.filter(face => face.visibleInGuide && !face.fullyInside);
            lastFaceCount = acceptedFaces.length;
            count.textContent = acceptedFaces.length === 1
              ? '1 fully positioned face'
              : acceptedFaces.length + ' fully positioned faces';

            // Keep the guide fixed and perfectly circular. Never move it to follow a face.
            guide.style.left = '20%';
            guide.style.top = '10%';
            guide.style.width = '60%';
            guide.style.height = 'auto';
            guide.style.aspectRatio = '1 / 1';
            guide.style.borderRadius = '50%';

            if (acceptedFaces.length === 1 && candidates.filter(f => f.visibleInGuide).length === 1) {
              const face = acceptedFaces[0];
              const d = face.detection;
              const largeEnough = face.width >= stageWidth * 0.12 && face.height >= stageHeight * 0.16;
              const plausibleShape = face.height > 0 && face.width / face.height >= 0.50 && face.width / face.height <= 1.60;
              const clearEnough = d.score >= 0.16;
              const good = largeEnough && plausibleShape && clearEnough;
              guide.style.borderColor = good ? '#22c55e' : '#f59e0b';
              guide.style.borderStyle = good ? 'solid' : 'dashed';
              guide.style.boxShadow = good ? '0 0 0 999px rgba(34,197,94,.08)' : '0 0 0 999px rgba(0,0,0,.12)';
              quality.textContent = good ? 'Entire face is inside the circle' :
                (!largeEnough ? 'Move a little closer' :
                (!plausibleShape ? 'Face the camera directly' : 'Hold still and improve lighting'));
              stableFaceFrames = good ? stableFaceFrames + 1 : 0;
              if (stableFaceFrames >= 5) {
                status.textContent = '✓ Face confirmed and correctly positioned.';
                status.style.background = '#e9f9ef'; status.style.color = '#166534';
                proceed.disabled = true; proceed.style.opacity = '.75';
                proceed.textContent = 'Continuing…';
                successPrompt.style.display = 'block';
                if (!autoAdvanceScheduled) {
                  autoAdvanceScheduled = true;
                  setTimeout(() => { if (!settled) finish(true); }, 1100);
                }
              } else {
                status.textContent = good ? 'Face found. Hold still while positioning is confirmed…' : 'Adjust your position for a clear face view.';
                status.style.background = '#eef5fb'; status.style.color = '#24445f';
                proceed.disabled = true; proceed.style.opacity = '.45';
              }
            } else {
              // A single frame with no detection is normal in dim light, so step back
              // instead of restarting. A misplaced or second face restarts the count.
              stableFaceFrames = detections.length ? 0 : Math.max(0, stableFaceFrames - 1);
              guide.style.borderColor = 'rgba(255,255,255,.82)';
              guide.style.borderStyle = 'dashed';
              guide.style.boxShadow = '0 0 0 999px rgba(0,0,0,.12)';
              proceed.disabled = true; proceed.style.opacity = '.45';
              if (acceptedFaces.length > 1 || candidates.filter(f => f.visibleInGuide).length > 1) {
                quality.textContent = 'Only one face may be inside the circle';
                status.textContent = 'Multiple faces are inside the circular guide. Leave only one face in the circle.';
              } else if (partialFaces.length || candidates.some(f => f.visibleInGuide)) {
                const face = partialFaces[0];
                quality.textContent = face && face.height * 0.72 > circle.r * 1.9
                  ? 'Move back a little' : 'Move your whole face inside the circle';
                status.textContent = 'Face detected. Centre your face in the circle; keep your forehead, cheeks and chin inside the guide.';
              } else {
                quality.textContent = 'Position your face inside the circle';
                status.textContent = detections.length
                  ? 'Faces outside the circular guide are ignored. Move your face fully into the circle.'
                  : 'No face detected. Face a window or lamp so light falls on your face, and avoid bright light behind you.';
              }
              status.style.background = '#fff7e6'; status.style.color = '#92400e';
            }
          } catch (err) {
            console.warn('[Campus Nexus face attendance detection]', err);
            stableFaceFrames = 0;
            status.textContent = 'Face detection failed: ' + (err.message || 'Please retry.');
            status.style.background = '#fff1f2'; status.style.color = '#9f1239';
          } finally { detectorBusy = false; }
        };
        detectorTimer = setInterval(detect, 350);
        detect();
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
})();