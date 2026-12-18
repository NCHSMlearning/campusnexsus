/* Campus Nexus class attendance face camera.
   Uses the lightweight TinyFaceDetector path for fast face-presence framing.
   This is face-presence framing only, NOT identity matching or liveness verification.
   Frames/descriptors are not uploaded or stored by this module. */
(function () {
  'use strict';
  const MODEL_URL = 'https://justadudewhohacks.github.io/face-api.js/models';
  const FACE_API_URL = 'https://cdn.jsdelivr.net/npm/face-api.js@0.22.2/dist/face-api.min.js';
  let stream = null, modal = null, detectorTimer = null, detectorBusy = false;
  let faceApiReady = null, rafId = null, lastFaceCount = 0, stableFaceFrames = 0, detectionCanvas = null;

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
      // Attendance only needs face presence and framing; landmarks add an unnecessary model download.
      await Promise.race([
        faceapi.nets.tinyFaceDetector.loadFromUri(MODEL_URL),
        new Promise((_, reject) => setTimeout(() => reject(new Error('Face model download timed out. Check your connection and retry.')), 15000))
      ]);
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
            <div><div style="font-size:17px;font-weight:800">Face positioning check</div><div style="font-size:12px;color:#64748b">Keep your face inside the frame</div></div>
            <button type="button" id="cnFaceClose" aria-label="Close" style="margin-left:auto;border:0;background:#eef2f7;border-radius:9px;padding:8px 11px;font-size:18px">×</button>
          </div>
          <div id="cnFaceStage" style="position:relative;overflow:hidden;border-radius:15px;background:#07182a;aspect-ratio:4/3">
            <video id="cnFaceVideo" autoplay muted playsinline style="position:absolute;inset:0;width:100%;height:100%;object-fit:cover;transform:scaleX(-1)"></video>
            <canvas id="cnFaceOverlay" style="position:absolute;inset:0;width:100%;height:100%;pointer-events:none;transform:scaleX(-1)"></canvas>
            <div id="cnFaceGuide" aria-hidden="true" style="position:absolute;left:20%;top:50%;width:60%;height:auto;aspect-ratio:1/1;transform:translateY(-50%);box-sizing:border-box;border:2px dashed rgba(255,255,255,.82);border-radius:50%;pointer-events:none;box-shadow:0 0 0 999px rgba(0,0,0,.12);transition:left .16s ease,top .16s ease,width .16s ease,height .16s ease,border-color .16s ease,box-shadow .16s ease"></div>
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
            <button type="button" id="cnFaceContinue" disabled style="border:0;background:#0877c9;color:#fff;padding:11px 16px;border-radius:10px;font-weight:800;opacity:.45">Face detected — Continue</button>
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
        status.textContent = 'Loading fast face detector…';
        await ensureFaceModels();
        if (settled) return;
        status.textContent = 'Look directly at the camera. Keep one face in the oval.';
        const detect = async () => {
          if (settled || detectorBusy || !video.videoWidth || !video.videoHeight) return;
          detectorBusy = true;
          try {
            const width = video.videoWidth, height = video.videoHeight;
            if (canvas.width !== width || canvas.height !== height) { canvas.width = width; canvas.height = height; }
            // Lightly enhance a downscaled copy for more reliable low-light detection.
            if (!detectionCanvas) detectionCanvas = document.createElement('canvas');
            const detectWidth = Math.min(width, 640);
            const detectHeight = Math.round(height * detectWidth / width);
            if (detectionCanvas.width !== detectWidth || detectionCanvas.height !== detectHeight) {
              detectionCanvas.width = detectWidth; detectionCanvas.height = detectHeight;
            }
            const detectCtx = detectionCanvas.getContext('2d');
            detectCtx.filter = 'brightness(1.22) contrast(1.10)';
            detectCtx.drawImage(video, 0, 0, detectWidth, detectHeight);
            detectCtx.filter = 'none';
            const detections = await faceapi.detectAllFaces(
              detectionCanvas,
              new faceapi.TinyFaceDetectorOptions({ inputSize: 416, scoreThreshold: 0.35 })
            );
            ctx.clearRect(0, 0, width, height);
            const scaleX = width / detectWidth, scaleY = height / detectHeight;
            // Only consider faces whose centre is already inside the visible guide.
            // The preview is mirrored, so evaluate candidate centres in mirrored coordinates.
            const guideBounds = { left: guide.offsetLeft, top: guide.offsetTop,
              width: guide.offsetWidth, height: guide.offsetHeight };
            const guideCx = guideBounds.left + guideBounds.width / 2;
            const guideCy = guideBounds.top + guideBounds.height / 2;
            const guideRadius = Math.min(guideBounds.width, guideBounds.height) / 2;
            const facesInsideGuide = detections.map(d => {
              const b = d.box;
              const bx = b.x * scaleX, by = b.y * scaleY;
              const bw = b.width * scaleX, bh = b.height * scaleY;
              const centerX = bx + bw / 2, centerY = by + bh / 2;
              const mirroredX = width - centerX;
              const centerInsideGuide = Math.hypot(mirroredX - guideCx, centerY - guideCy) <= guideRadius * 0.88;
              return { detection: d, bx, by, bw, bh, centerX, centerY, mirroredX, centerInsideGuide };
            }).filter(face => face.centerInsideGuide);
            lastFaceCount = facesInsideGuide.length;
            count.textContent = facesInsideGuide.length === 1
              ? '1 face inside guide'
              : facesInsideGuide.length + ' faces inside guide';
            if (facesInsideGuide.length === 1) {
              const candidate = facesInsideGuide[0];
              const d = candidate.detection;
              const box = d.box;
              const bx = candidate.bx, by = candidate.by, bw = candidate.bw, bh = candidate.bh;
              const centerX = candidate.centerX, centerY = candidate.centerY;
              const centerX = bx + bw / 2, centerY = by + bh / 2;
              // Grow the guide around the detected face, with a little breathing room.
              // The preview is mirrored, so mirror the guide's horizontal position too.
              // Use a true pixel-sized circle (not independent width/height scaling),
              // with enough clearance for the full face. The live preview is mirrored.
              const faceDiagonal = Math.hypot(bw, bh);
              const minDimension = Math.min(width, height);
              // Size the circular guide from the full detected face diagonal so
              // forehead, cheeks and chin have room inside the same true circle.
              const diameter = Math.min(
                minDimension * 0.96,
                Math.max(faceDiagonal * 1.38, minDimension * 0.40)
              );
              const guideW = diameter, guideH = diameter;
              const mirroredCenterX = candidate.mirroredX;
              const guideLeft = Math.max(0, Math.min(width - diameter, mirroredCenterX - diameter / 2));
              const guideTop = Math.max(0, Math.min(height - diameter, centerY - diameter / 2));
              guide.style.left = (guideLeft / width * 100) + '%';
              guide.style.top = (guideTop / height * 100) + '%';
              guide.style.width = (guideW / width * 100) + '%';
              guide.style.height = (guideH / height * 100) + '%';
              guide.style.borderRadius = '50%';
              guide.style.aspectRatio = '1 / 1';
              const centered = candidate.centerInsideGuide;
              const largeEnough = bw > width * .17 && bh > height * .20;
              const plausibleShape = bh > 0 && bw > 0 && (bw / bh) >= 0.50 && (bw / bh) <= 1.60;
              const insideFrame = bx >= 0 && by >= 0 && (bx + bw) <= width && (by + bh) <= height;
              // Check the furthest face-box corner against a true circle.
              const circleCx = guideLeft + guideW / 2, circleCy = guideTop + guideH / 2;
              const circleRadius = diameter / 2;
              const corners = [[bx,by],[bx+bw,by],[bx,by+bh],[bx+bw,by+bh]];
              const furthestCorner = Math.max(...corners.map(([x,y]) =>
                Math.hypot(x-circleCx, y-circleCy)
              ));
              const fullyInsideCircle = furthestCorner <= circleRadius * 0.90;
              const good = centered && largeEnough && plausibleShape && insideFrame &&
                fullyInsideCircle && d.score >= 0.35;
              guide.style.borderColor = good ? '#22c55e' : '#f59e0b';
              guide.style.borderStyle = good ? 'solid' : 'dashed';
              guide.style.boxShadow = good ? '0 0 0 999px rgba(34,197,94,.08)' : '0 0 0 999px rgba(0,0,0,.12)';
              // Keep the oval as the single positioning guide; no extra rectangle.
              quality.textContent = good ? 'Face is well placed inside the circle' :
                (!plausibleShape ? 'Face not clear — face the camera directly' :
                (!largeEnough ? 'Move a little closer' :
                (!centered ? 'Move your face towards the centre' :
                (!fullyInsideCircle ? 'Fit your whole face inside the circle' : 'Hold still'))));
              stableFaceFrames = good ? stableFaceFrames + 1 : 0;
              if (stableFaceFrames >= 5) {
                status.textContent = '✓ Face confirmed and correctly positioned.';
                status.style.background = '#e9f9ef'; status.style.color = '#166534';
                proceed.disabled = true; proceed.style.opacity = '.75';
                proceed.textContent = 'Continuing…';
                successPrompt.style.display = 'block';
                // Show a clear success prompt before automatically advancing.
                if (!autoAdvanceScheduled) {
                  autoAdvanceScheduled = true;
                  setTimeout(() => { if (!settled) finish(true); }, 1100);
                }
              } else {
                status.textContent = good ? 'Hold still for a moment…' : 'Adjust your position for a clear face view.';
                proceed.disabled = true; proceed.style.opacity = '.45';
              }
            } else {
              stableFaceFrames = 0;
              guide.style.left = '25%'; guide.style.top = '10%';
              guide.style.width = '60%'; guide.style.height = 'auto';
              guide.style.borderRadius = '50%';
              guide.style.borderColor = 'rgba(255,255,255,.82)';
              guide.style.borderStyle = 'dashed';
              guide.style.boxShadow = '0 0 0 999px rgba(0,0,0,.12)';
              proceed.disabled = true; proceed.style.opacity = '.45';
              quality.textContent = facesInsideGuide.length > 1 ? 'Only one face should be inside the circle' : 'Place your face inside the circle';
              status.textContent = facesInsideGuide.length > 1 ? 'More than one face is inside the guide. Only one face can be checked at a time.' : (detections.length ? 'A face is visible, but it is outside the circle. Move your face into the guide.' : 'No face detected inside the circle. Move into the guide and improve the lighting.');
              status.style.background = '#fff7e6'; status.style.color = '#92400e';
            }
          } catch (err) {
            console.warn('[Campus Nexus face attendance detection]', err);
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