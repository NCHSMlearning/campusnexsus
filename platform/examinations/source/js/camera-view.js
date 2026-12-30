/* Show the whole camera picture on the live screens, larger, and full screen when tapped.
   Shared by the administrator and lecturer examination pages. */
(function () {
  'use strict';
  const PICTURES = '#liveFeedGrid img, #liveFeedGrid video, #lecturerCameraFeedGrid img, #lecturerCameraFeedGrid video';

  const style = document.createElement('style');
  style.textContent = `
    #livefeed .card-body { aspect-ratio:4/3; min-height:0 !important; }
    #liveFeedGrid img, #liveFeedGrid video {
      width:100% !important; height:100% !important; max-height:none !important;
      object-fit:contain !important; background:#0f172a; cursor:zoom-in; }
    #lecturerCameraFeedGrid img, #lecturerCameraFeedGrid video {
      width:100% !important; height:auto !important; aspect-ratio:4/3;
      object-fit:contain !important; cursor:zoom-in; }
    #cameraFeed, #cameraLiveVideo { object-fit:contain !important; }
    ${PICTURES.split(', ').map(s => s + ':fullscreen').join(', ')} {
      aspect-ratio:auto; object-fit:contain !important; background:#000; cursor:zoom-out; }
    @media (min-width:900px) {
      #livefeed #liveFeedGrid, #lecturerCameraFeedGrid {
        grid-template-columns:repeat(auto-fill,minmax(440px,1fr)) !important; }
    }`;
  document.head.appendChild(style);

  document.addEventListener('click', event => {
    const picture = event.target.closest?.(PICTURES);
    if (!picture) return;
    if (document.fullscreenElement) { document.exitFullscreen(); return; }
    if (picture.requestFullscreen) picture.requestFullscreen().catch(() => {});
    else picture.webkitEnterFullscreen?.(); // iPhone video
  });
})();
