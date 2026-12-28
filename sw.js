// CampusNexus service worker — network-first navigation and versioned assets.
const CACHE_NAME = 'campusnexus-v91';
const PRECACHE_URLS = [
  '/',
  '/index.html',
  '/privacy.html',
  '/terms.html',
  '/images/logo-icon.png',
  '/images/campus-nexus-original-logo.webp',
  '/manifest.json',
  '/js/campus-nexus-pwa-install.js'
];

self.addEventListener('install', event => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then(cache => cache.addAll(PRECACHE_URLS))
      .catch(error => console.warn('CampusNexus precache skipped:', error))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(key => key !== CACHE_NAME && key.startsWith('campusnexus-')).map(key => caches.delete(key))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', event => {
  const request = event.request;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin || request.method !== 'GET') return;

  // PWA installation controls and manifest must always reflect the deployed release.
  if (url.pathname === '/js/campus-nexus-pwa-install.js' || url.pathname === '/manifest.json') {
    event.respondWith(fetch(new Request(request, { cache: 'no-store' })));
    return;
  }

  // All student examination entry points and their tightly coupled assets are
  // network-only. This prevents a previously cached portal, login, exam page,
  // stylesheet or runtime from launching an outdated examination experience.
  const isStudentExamRequest =
    url.pathname === '/secure-exam-browser' ||
    url.pathname === '/secure-exam-browser/' ||
    url.pathname === '/secure-exam-browser.html' ||
    url.pathname === '/studentexam' ||
    url.pathname === '/studentexam/' ||
    url.pathname === '/studentexam.html' ||
    url.pathname.startsWith('/studentexam/') ||
    url.pathname === '/examlogin' ||
    url.pathname === '/examlogin/' ||
    url.pathname === '/examlogin.html' ||
    url.pathname === '/exam' ||
    url.pathname === '/exam/' ||
    url.pathname === '/exam.html' ||
    url.pathname === '/exam.js' ||
    url.pathname === '/js/exam-supabase.js' ||
    url.pathname === '/js/student-exams.js' ||
    url.pathname === '/css/student-exams.css' ||
    // The exam start gate must always compare the page against the live build.
    // Never allow an old cached manifest or checker script to decide eligibility.
    url.pathname === '/site-version.json' ||
    url.pathname === '/js/global-version-check.js' ||
    url.pathname === '/version.json' ||
    url.pathname === '/student-exam-version.json';
  if (isStudentExamRequest) {
    event.respondWith(fetch(new Request(request, { cache: 'no-store' })));
    return;
  }

  // Authentication and idle-timeout controllers must always be fetched fresh.
  if (url.pathname === '/js/campus-nexus-inactivity-timeout.js' ||
      url.pathname === '/js/campus-nexus-code-guard.js') {
    event.respondWith(fetch(new Request(request, { cache: 'no-store' })));
    return;
  }

  // Super Admin is a live, authenticated management workspace. Always fetch
  // its HTML and management scripts from the network so old cached script URLs
  // cannot reintroduce fixed JavaScript errors or stale modal implementations.
  const isSuperAdminRequest =
    url.pathname === '/platform/superadmin.html' ||
    url.pathname === '/platform/superadmin' ||
    url.pathname === '/platform/superadmin/' ||
    url.pathname.startsWith('/platform/superadmin/') ||
    url.pathname === '/platform/js/superadmin-attendance.js' ||
    url.pathname === '/platform/js/campus-nexus-institutions.js';
  if (isSuperAdminRequest) return;

  // Admin Exams must always receive the current HTML and scripts from the
  // origin. Never serve a stale cached dashboard bundle or cached login route.
  // This route is an authenticated, data-sensitive workspace rather than an
  // offline app surface.
  const isLecturerExamsRequest =
    url.pathname === '/platform/lecturerexams.html' ||
    url.pathname === '/platform/lecturerexams' ||
    url.pathname.startsWith('/platform/lecturerexams/');
  if (isLecturerExamsRequest) return;

  // Lecturer exam builder and its shared protection scripts are tightly
  // coupled to lecturerexams.html. Never serve an older cached copy: stale
  // bundles can still request removed exam_grades columns and break marking.
  const isLecturerExamAsset =
    url.pathname === '/exam.js' ||
    url.pathname === '/js/exam-supabase.js' ||
    url.pathname === '/platform/js/lecturer-exam-builder-v11.js' ||
    url.pathname === '/platform/js/lecturer-exam-builder-v12.js' ||
    url.pathname === '/platform/js/lecturer-exam-builder-v13.js' ||
    url.pathname === '/js/campus-nexus-code-guard.js' ||
    url.pathname === '/code-protection.js' ||
    url.pathname === '/js/exam-coordinator.js' ||
    url.pathname === '/platform/js/cnseb-live-viewer.js';
  if (isLecturerExamAsset) return;

  const isInstitutionAdminRequest =
    url.pathname === '/platform/institution-admin.html' ||
    url.pathname === '/platform/institution-admin' ||
    url.pathname === '/platform/institution-admin/' ||
    url.pathname.startsWith('/platform/institution-admin/');
  // The authenticated Institution Admin dashboard and its academic dropdown
  // dependencies must never be served from an older script cache. A stale
  // institution-admin.js can leave dependent selectors permanently loading.
  const isInstitutionAdminCoreAsset =
    url.pathname === '/platform/js/institution-admin.js' ||
    url.pathname === '/platform/js/institution-admin-reports.js' ||
    url.pathname === '/platform/js/academic-structure.js' ||
    url.pathname === '/platform/js/institution-admin-programs.js' ||
    url.pathname === '/platform/js/institution-admin-announcements.js';
  // Lecturer portal is an authenticated, tenant-sensitive workspace.
  // Always fetch the page and its core modules fresh after a deployment.
  const isLecturerPortalRequest =
    url.pathname === '/platform/lecturer.html' ||
    url.pathname === '/platform/lecturer' ||
    url.pathname === '/platform/lecturer/' ||
    url.pathname === '/platform/js/lecturer-dashboard.js' ||
    url.pathname === '/platform/js/lecturer-database.js' ||
    url.pathname === '/platform/js/lecturer-main.js' ||
    url.pathname === '/platform/js/lecturer-timetable.js' ||
    // All lecturer feature modules are authenticated, tenant-sensitive live
    // code. Keep them network-only so session/attendance fixes cannot be
    // hidden behind an older cached script URL.
    url.pathname.startsWith('/platform/js/lecturer-');
  if (isLecturerPortalRequest) {
    event.respondWith(fetch(new Request(request, { cache: 'no-store' })));
    return;
  }

  if (isInstitutionAdminRequest || isInstitutionAdminCoreAsset) {
    event.respondWith(fetch(new Request(request, { cache: 'no-store' })));
    return;
  }

  const isInstitutionUserManagementAsset =
    url.pathname === '/platform/js/institution-admin-users.js';
  if (isInstitutionUserManagementAsset) return;

  const isAdminExamsRequest =
    url.pathname === '/exams' ||
    url.pathname === '/exams.html' ||
    url.pathname === '/admin-exams' ||
    url.pathname === '/adminexams' ||
    url.pathname === '/adminexams/' ||
    url.pathname.startsWith('/adminexams/') ||
    url.pathname.startsWith('/platform/examinations/');
  if (isAdminExamsRequest) return;

  // Student portal, login and database scripts must never be served from a
  // stale cache. These pages authenticate users and depend on tightly-coupled
  // HTML/JS versions, so always let the browser fetch the current deployment.
  // Profile and other student feature scripts must also be network-first.
  // They are not all named student-*.js, so explicitly bypass the asset cache.
  const isStudentFeatureAsset =
    url.pathname === '/js/profile.js' ||
    url.pathname === '/js/exam-card.js' ||
    url.pathname === '/js/dashboard.js' ||
    url.pathname === '/js/exams.js' ||
    url.pathname === '/js/unit-registration.js' ||
    url.pathname === '/js/lecture-card.js' ||
    url.pathname === '/js/enrollment.js' ||
    url.pathname === '/js/timetable-manager.js' ||
    url.pathname === '/js/finance-clearance.js' ||
    url.pathname === '/js/reviews-newsletter.js' ||
    url.pathname === '/js/student-clinical-placements.js' ||
    url.pathname === '/js/courses.js' ||
    url.pathname === '/js/resources.js' ||
    url.pathname === '/js/calendar.js' ||
    url.pathname === '/js/messages.js' ||
    url.pathname === '/js/attendance.js' ||
    url.pathname === '/js/face-attendance-camera.js' ||
    url.pathname === '/js/nurseiq.js' ||
    url.pathname === '/js/online-learning.js' ||
    url.pathname === '/js/student-finance.js' ||
    url.pathname === '/js/academic-reports.js' ||
    url.pathname === '/js/student-exams.js' ||
    url.pathname === '/css/student-portal-mobile-layout.css' ||
    url.pathname === '/css/student-portal-theme-contrast.css' ||
    url.pathname === '/platform/js/institution-portal-branding.js' ||
    url.pathname === '/platform/js/student-clinical-portfolio.js' ||
    url.pathname === '/platform/js/student-dashboard-enhancements.js';
  if (isStudentFeatureAsset) return;

  const isStudentOrLoginRequest =
    url.pathname === '/platform/student.html' ||
    url.pathname === '/platform/student' ||
    url.pathname.startsWith('/platform/js/student-') ||
    url.pathname === '/js/database.js' ||
    url.pathname === '/config.js' ||
    url.pathname === '/platform/login.html' ||
    url.pathname.startsWith('/platform/login/') ||
    url.pathname === '/login' ||
    url.pathname === '/login/' ||
    url.pathname.startsWith('/login/');
  if (isStudentOrLoginRequest) return;

  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request)
        .then(response => {
          if (response && response.ok) {
            const copy = response.clone();
            event.waitUntil(caches.open(CACHE_NAME).then(cache => cache.put(request, copy)).catch(error => console.warn('CampusNexus navigation cache write skipped:', error)));
          }
          return response;
        })
        .catch(async () => (await caches.match(request)) || (await caches.match('/index.html')) || new Response('Offline — please reconnect to the internet.', {status: 503}))
    );
    return;
  }

  if (['style', 'script', 'image', 'font'].includes(request.destination)) {
    event.respondWith(
      caches.match(request).then(cached => cached || fetch(request).then(response => {
        if (response && response.ok) {
          const copy = response.clone();
          event.waitUntil(caches.open(CACHE_NAME).then(cache => cache.put(request, copy)).catch(error => console.warn('CampusNexus asset cache write skipped:', error)));
        }
        return response;
      }))
    );
  }
});
