/* Campus Nexus class-attendance camera check — camera preview only for pilot testing.
   No photo/video is uploaded or retained. This does not yet perform identity matching. */
(function () {
  'use strict';
  let activeStream = null;
  let modal = null;

  function stopCamera() {
    if (activeStream) activeStream.getTracks().forEach(track => track.stop());
    activeStream = null;
  }

  function closeModal(result) {
    stopCamera();
    if (modal) modal.remove();
    modal = null;
    return result;
  }

  async function openForCheckIn() {
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      if (window.Swal) {
        const r = await Swal.fire({
          icon: 'warning',
          title: 'Camera unavailable',
          text: 'Open Campus Nexus using HTTPS in a supported browser and allow camera access. You can still use the normal attendance fallback.',
          showCancelButton: true,
          confirmButtonText: 'Continue without camera',
          cancelButtonText: 'Cancel check-in'
        });
        return !!r.isConfirmed;
      }
      alert('Camera is unavailable. Use HTTPS and allow camera access.');
      return false;
    }

    return new Promise(async resolve => {
      const finish = value => resolve(closeModal(value));
      modal = document.createElement('div');
      modal.id = 'cn-attendance-camera-modal';
      modal.style.cssText = 'position:fixed;inset:0;z-index:999999;display:flex;align-items:center;justify-content:center;padding:16px;background:rgba(3,13,28,.82);backdrop-filter:blur(8px);font-family:Inter,Arial,sans-serif';
      modal.innerHTML = `
        <section style="width:min(520px,100%);background:#fff;color:#10243a;border-radius:20px;padding:20px;box-shadow:0 24px 80px rgba(0,0,0,.35)">
          <div style="display:flex;align-items:center;gap:12px;margin-bottom:12px">
            <div style="width:42px;height:42px;border-radius:13px;background:#e8f3ff;color:#0877c9;display:grid;place-items:center;font-size:20px">📷</div>
            <div><div style="font-size:17px;font-weight:800">Class attendance camera test</div><div style="font-size:12px;color:#64748b">Camera preview before GPS check-in</div></div>
          </div>
          <video id="cnAttendanceCameraVideo" autoplay muted playsinline style="display:block;width:100%;aspect-ratio:4/3;object-fit:cover;background:#07182a;border-radius:14px"></video>
          <p id="cnAttendanceCameraStatus" style="font-size:13px;line-height:1.5;color:#526276;margin:12px 2px">Requesting camera permission…</p>
          <div style="display:flex;gap:10px;justify-content:flex-end;flex-wrap:wrap">
            <button type="button" id="cnAttendanceCameraCancel" style="border:1px solid #d8e1eb;background:#fff;color:#334155;padding:11px 16px;border-radius:10px;font-weight:700">Cancel</button>
            <button type="button" id="cnAttendanceCameraContinue" disabled style="border:0;background:#0877c9;color:#fff;padding:11px 16px;border-radius:10px;font-weight:800;opacity:.5">Camera works — Continue to GPS</button>
          </div>
          <p style="font-size:11px;color:#718096;margin:12px 2px 0">Test mode: this preview is not saved or uploaded. Face matching and biometric enrollment are not enabled yet.</p>
        </section>`;
      document.body.appendChild(modal);
      const video = modal.querySelector('#cnAttendanceCameraVideo');
      const status = modal.querySelector('#cnAttendanceCameraStatus');
      const go = modal.querySelector('#cnAttendanceCameraContinue');
      modal.querySelector('#cnAttendanceCameraCancel').addEventListener('click', () => finish(false));
      go.addEventListener('click', () => finish(true));

      try {
        activeStream = await navigator.mediaDevices.getUserMedia({
          audio: false,
          video: { facingMode: 'user', width: { ideal: 1280 }, height: { ideal: 720 } }
        });
        video.srcObject = activeStream;
        await video.play();
        status.textContent = 'Camera is active. Check that your face is visible, then continue to GPS check-in.';
        go.disabled = false;
        go.style.opacity = '1';
      } catch (error) {
        console.error('[Campus Nexus attendance camera]', error);
        status.textContent = error.name === 'NotAllowedError'
          ? 'Camera permission was denied. Allow camera access in your browser settings and try again.'
          : 'Could not start the camera: ' + (error.message || error.name);
        go.textContent = 'Continue without camera';
        go.disabled = false;
        go.style.opacity = '1';
        go.addEventListener('click', () => finish(true), { once: true });
      }
    });
  }

  window.CampusFaceAttendance = window.CampusFaceAttendance || {};
  window.CampusFaceAttendance.openForCheckIn = openForCheckIn;
  window.CampusFaceAttendance.stopCamera = stopCamera;
})();