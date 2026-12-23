/* Campus Nexus — authenticated institution branding.
 * Student Portal consumes the institution record verified by student-auth-boot.js.
 * Never select a tenant from an untrusted URL or stale browser storage.
 */
(function () {
  "use strict";
  let applied = false;
  let attempts = 0;

  function client() {
    const path = String(location.pathname || "").toLowerCase();
    const studentPortal = path.indexOf("/platform/student") === 0;
    const lecturerPortal = path.indexOf("/platform/lecturer") === 0;
    const portalFirst = studentPortal
      ? [window.db && window.db.supabase, window.app && window.app.supabase]
      : lecturerPortal
        ? [window.lecturerDB && window.lecturerDB.supabase, window.lecturerDatabase && window.lecturerDatabase.supabase]
        : [];
    const candidates = [
      ...portalFirst,
      window.examSupabase,
      window.lecturerDB && window.lecturerDB.supabase,
      window.lecturerDatabase && window.lecturerDatabase.supabase,
      window.db && window.db.supabase,
      window.sb,
      window.supabaseClient,
      window.app && window.app.supabase
    ];
    return candidates.find(value =>
      value && typeof value.from === "function" &&
      value.auth && typeof value.auth.getUser === "function"
    ) || null;
  }

  function validColor(value, fallback) {
    const color = String(value || "").trim();
    if (/^#[0-9a-f]{3}$/i.test(color)) {
      return "#" + color.slice(1).split("").map(ch => ch + ch).join("");
    }
    return /^#[0-9a-f]{6}$/i.test(color) ? color : fallback;
  }

  function palette(institution) {
    const defaults = ["#082f49", "#0f766e", "#d4a017", "#2563eb", "#7c3aed", "#db2777"];
    const source = institution.brand_colors;
    const named = source && !Array.isArray(source) && typeof source === "object" ? source : {};
    const values = Array.isArray(source) ? source : [
      named.primary, named.secondary,
      named.accent1 || named.accent || named.gold || named.tertiary,
      named.accent2, named.accent3, named.accent4
    ];
    /* Match the Platform Super Admin institution-login branding precedence:
       primary_color and secondary_color are the authoritative first two colours;
       the remaining four colours come from the saved six-colour brand palette. */
    return defaults.map((fallback, index) => {
      const configured = index === 0
        ? (institution.primary_color || values[index])
        : index === 1
          ? (institution.secondary_color || values[index])
          : values[index];
      return validColor(configured, fallback);
    });
  }

  function initials(name) {
    return String(name || "Institution").trim().split(/\s+/).filter(Boolean)
      .slice(0, 2).map(part => part.charAt(0)).join("").toUpperCase() || "IN";
  }

  function fallbackLogo(name, primary, secondary) {
    const svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 128 128">' +
      '<rect width="128" height="128" rx="24" fill="' + primary + '"/>' +
      '<circle cx="64" cy="64" r="53" fill="none" stroke="' + secondary + '" stroke-width="5"/>' +
      '<text x="64" y="76" text-anchor="middle" font-family="Arial" font-size="43" font-weight="700" fill="#fff">' +
      initials(name) + '</text></svg>';
    return "data:image/svg+xml;charset=UTF-8," + encodeURIComponent(svg);
  }

  function setText(selector, value) {
    document.querySelectorAll(selector).forEach(element => {
      if (element !== document.documentElement && element !== document.body) {
        element.textContent = value;
      }
    });
  }

  function apply(institution) {
    if (!institution || !institution.id) return false;
    const path = String(location.pathname || "").toLowerCase();
    if (/superadmin/.test(path)) return false;

    const name = String(institution.name || "Your Institution").trim();
    const code = String(institution.school_code || institution.short_code || "").trim();
    const identity = code ? name + " (" + code + ")" : name;
    const pageKind = /lecturerexams/.test(path) ? "Lecturer Examination Workspace" :
      /adminexams|examinations\/source\/adminexams|admin\.html|examinations\/index/.test(path) ? "Examination Command Centre" :
      /institution-admin/.test(path) ? "Institution Administration" :
      /\/platform\/lecturer(?:\.html)?\/?$/.test(path) ? "Lecturer Portal" :
      /studentexam|student-exams/.test(path) ? "Student Examination Centre" :
      /exam\.html/.test(path) ? "Online Examination" : "Student Portal";
    const title = identity + " · " + pageKind;
    const colors = palette(institution);
    const primary = colors[0];
    const secondary = colors[1];
    const accent = colors[2];
    /* Navigation colour is a per-institution display preference shared by all
       authenticated dashboards on this browser. Official brand colours remain
       sourced from the verified institution record. */
    const menuPreferenceKey = "cn:institution-menu-colour:" + String(institution.id);
    const menuChoiceColours = {
      navy: "#092b45", primary: colors[0], secondary: colors[1],
      accent1: colors[2], accent2: colors[3], accent3: colors[4], accent4: colors[5]
    };
    let menuChoice = "navy";
    try {
      const storedChoice = window.localStorage.getItem(menuPreferenceKey);
      if (storedChoice && Object.prototype.hasOwnProperty.call(menuChoiceColours, storedChoice)) {
        menuChoice = storedChoice;
      }
    } catch (error) {
      console.warn("[Campus Nexus] Menu colour preference storage unavailable:", error && error.message || error);
    }
    const menuColour = menuChoiceColours[menuChoice];
    const logoUrl = String(institution.logo_url || "").trim();
    const logo = /^(https:\/\/|\/)/i.test(logoUrl) ? logoUrl :
      fallbackLogo(name, primary, secondary);

    const root = document.documentElement;
    root.dataset.institutionPortal = "true";
    root.dataset.institutionId = String(institution.id);
    root.dataset.institutionName = name;
    root.dataset.institutionCode = code;
    root.dataset.schoolCode = code;

    const variables = [
      ["--cn-institution-primary", primary],
      ["--cn-institution-secondary", secondary],
      ["--cn-institution-gold", accent],
      ["--cn-sidebar-menu-colour", menuColour],
      ["--nchsm-navy", primary],
      ["--nchsm-teal", secondary],
      ["--nchsm-gold", accent],
      ["--institution-primary", primary],
      ["--institution-secondary", secondary],
      ["--institution-gold", accent],
      ["--cn-brand-primary", primary],
      ["--cn-brand-secondary", secondary],
      ["--cn-brand-accent", accent]
    ];
    variables.forEach(([key, value]) => root.style.setProperty(key, value));
    colors.forEach((value, index) => root.style.setProperty("--cn-institution-color-" + (index + 1), value));

    /* Student learning and research surfaces use the verified institution palette.
       Keep this in the shared branding layer so dynamically rendered tabs/cards
       receive the same colours as the rest of the portal. */
    if (path.indexOf("/platform/student") === 0) {
      let learningBrandStyle = document.getElementById("cn-student-learning-brand-overrides");
      if (!learningBrandStyle) {
        learningBrandStyle = document.createElement("style");
        learningBrandStyle.id = "cn-student-learning-brand-overrides";
        document.head.appendChild(learningBrandStyle);
      }
      learningBrandStyle.textContent = `
        html[data-institution-portal="true"] #hub-online-learning {
          --ol-brand-primary: var(--cn-institution-color-1);
          --ol-brand-secondary: var(--cn-institution-color-2);
          --ol-brand-accent-1: var(--cn-institution-color-3);
          --ol-brand-accent-2: var(--cn-institution-color-4);
          --ol-brand-accent-3: var(--cn-institution-color-5);
          --ol-brand-accent-4: var(--cn-institution-color-6);
          --ol-brand-soft: color-mix(in srgb,var(--ol-brand-primary) 7%,white);
          --ol-brand-border: color-mix(in srgb,var(--ol-brand-primary) 20%,#dbe4ee);
        }
        html[data-institution-portal="true"] #hub-online-learning .ol-research-head,
        html[data-institution-portal="true"] #hub-online-learning .ol-hero,
        html[data-institution-portal="true"] #hub-online-learning .online-learning-hero {
          background:linear-gradient(112deg,var(--ol-brand-primary),var(--ol-brand-secondary))!important;
          border-color:var(--ol-brand-accent-1)!important;
        }
        html[data-institution-portal="true"] #hub-online-learning .ol-research-head h3,
        html[data-institution-portal="true"] #hub-online-learning .ol-research-head i,
        html[data-institution-portal="true"] #hub-online-learning .ol-hero h2,
        html[data-institution-portal="true"] #hub-online-learning .online-learning-hero h2 {
          color:var(--ol-brand-accent-1)!important;
        }
        html[data-institution-portal="true"] #hub-online-learning .ol-tab.active,
        html[data-institution-portal="true"] #hub-online-learning [data-ol-tab].active,
        html[data-institution-portal="true"] #hub-online-learning .ol-research-primary,
        html[data-institution-portal="true"] #hub-online-learning .ol-btn-primary,
        html[data-institution-portal="true"] #hub-online-learning button.primary {
          background:var(--ol-brand-primary)!important;
          border-color:var(--ol-brand-primary)!important;
          color:#fff!important;
        }
        html[data-institution-portal="true"] #hub-online-learning .ol-research-secondary,
        html[data-institution-portal="true"] #hub-online-learning .ol-btn-secondary {
          background:color-mix(in srgb,var(--ol-brand-secondary) 12%,white)!important;
          border-color:color-mix(in srgb,var(--ol-brand-secondary) 28%,white)!important;
          color:var(--ol-brand-secondary)!important;
        }
        html[data-institution-portal="true"] #hub-online-learning .ol-research-card,
        html[data-institution-portal="true"] #hub-online-learning .ol-research-stat,
        html[data-institution-portal="true"] #hub-online-learning .ol-panel,
        html[data-institution-portal="true"] #hub-online-learning .ol-card {
          border-color:var(--ol-brand-border)!important;
        }
        html[data-institution-portal="true"] #hub-online-learning .ol-research-stat:nth-child(6n+1) strong,
        html[data-institution-portal="true"] #hub-online-learning .ol-stat:nth-child(6n+1) i {color:var(--ol-brand-primary)!important}
        html[data-institution-portal="true"] #hub-online-learning .ol-research-stat:nth-child(6n+2) strong,
        html[data-institution-portal="true"] #hub-online-learning .ol-stat:nth-child(6n+2) i {color:var(--ol-brand-secondary)!important}
        html[data-institution-portal="true"] #hub-online-learning .ol-research-stat:nth-child(6n+3) strong,
        html[data-institution-portal="true"] #hub-online-learning .ol-stat:nth-child(6n+3) i {color:var(--ol-brand-accent-1)!important}
        html[data-institution-portal="true"] #hub-online-learning .ol-research-stat:nth-child(6n+4) strong,
        html[data-institution-portal="true"] #hub-online-learning .ol-stat:nth-child(6n+4) i {color:var(--ol-brand-accent-2)!important}
        html[data-institution-portal="true"] #hub-online-learning .ol-research-stat:nth-child(6n+5) strong,
        html[data-institution-portal="true"] #hub-online-learning .ol-stat:nth-child(6n+5) i {color:var(--ol-brand-accent-3)!important}
        html[data-institution-portal="true"] #hub-online-learning .ol-research-stat:nth-child(6n) strong,
        html[data-institution-portal="true"] #hub-online-learning .ol-stat:nth-child(6n) i {color:var(--ol-brand-accent-4)!important}
        html[data-institution-portal="true"] #hub-online-learning input:focus,
        html[data-institution-portal="true"] #hub-online-learning select:focus,
        html[data-institution-portal="true"] #hub-online-learning textarea:focus {
          border-color:var(--ol-brand-primary)!important;
          box-shadow:0 0 0 3px color-mix(in srgb,var(--ol-brand-primary) 13%,transparent)!important;
          outline:0!important;
        }
        html[data-institution-portal="true"] body.dark-mode #hub-online-learning .ol-research-card,
        html[data-institution-portal="true"] body.dark-mode #hub-online-learning .ol-research-stat,
        html[data-institution-portal="true"] body.dark-mode #hub-online-learning .ol-research-toolbar,
        html[data-institution-portal="true"] body.dark-mode #hub-online-learning .ol-research-toolbar input,
        html[data-institution-portal="true"] body.dark-mode #hub-online-learning .ol-research-toolbar select {
          background:#172536!important;
          color:#e7eef7!important;
          border-color:color-mix(in srgb,var(--ol-brand-primary) 35%,#334155)!important;
        }
        html[data-institution-portal="true"] body.dark-mode #hub-online-learning .ol-research-card h4,
        html[data-institution-portal="true"] body.dark-mode #hub-online-learning .ol-research-stat strong {
          color:#f1f5f9!important;
        }

        /* Research Centre uses a distinct hero/card system; bind its actual
           selectors to the tenant palette rather than its former navy/blue defaults. */
        html[data-institution-portal="true"] #hub-online-learning .ol-research-hero {
          background:linear-gradient(118deg,var(--cn-institution-color-1),var(--cn-institution-color-2))!important;
          border:1px solid var(--cn-institution-color-3)!important;
          box-shadow:0 18px 38px color-mix(in srgb,var(--cn-institution-color-1) 18%,transparent)!important;
        }
        html[data-institution-portal="true"] #hub-online-learning .ol-research-hero h2,
        html[data-institution-portal="true"] #hub-online-learning .ol-research-hero p {
          color:#fff!important;
        }
        html[data-institution-portal="true"] #hub-online-learning .ol-research-kicker {
          border-color:color-mix(in srgb,var(--cn-institution-color-3) 65%,white)!important;
          color:var(--cn-institution-color-3)!important;
          background:color-mix(in srgb,var(--cn-institution-color-1) 35%,transparent)!important;
        }
        html[data-institution-portal="true"] #hub-online-learning .ol-research-kicker i,
        html[data-institution-portal="true"] #hub-online-learning .ol-research-hero-art i {
          color:var(--cn-institution-color-3)!important;
        }
        html[data-institution-portal="true"] #hub-online-learning .ol-research-hero-art {
          border-color:color-mix(in srgb,var(--cn-institution-color-3) 45%,transparent)!important;
          background:color-mix(in srgb,var(--cn-institution-color-1) 30%,transparent)!important;
        }
        html[data-institution-portal="true"] #hub-online-learning .ol-research-hero .ol-research-primary {
          background:var(--cn-institution-color-3)!important;
          color:var(--cn-institution-color-1)!important;
          border:1px solid var(--cn-institution-color-3)!important;
        }
        html[data-institution-portal="true"] #hub-online-learning .ol-research-hero [data-research-refresh] {
          background:color-mix(in srgb,var(--cn-institution-color-2) 65%,transparent)!important;
          border-color:color-mix(in srgb,var(--cn-institution-color-3) 35%,white)!important;
          color:#fff!important;
        }
        html[data-institution-portal="true"] #hub-online-learning .ol-research-stat:before {
          background:var(--cn-institution-color-1)!important;
        }
        html[data-institution-portal="true"] #hub-online-learning .ol-research-stat:nth-child(6n+2):before {background:var(--cn-institution-color-2)!important}
        html[data-institution-portal="true"] #hub-online-learning .ol-research-stat:nth-child(6n+3):before {background:var(--cn-institution-color-3)!important}
        html[data-institution-portal="true"] #hub-online-learning .ol-research-stat:nth-child(6n+4):before {background:var(--cn-institution-color-4)!important}
        html[data-institution-portal="true"] #hub-online-learning .ol-research-stat:nth-child(6n+5):before {background:var(--cn-institution-color-5)!important}
        html[data-institution-portal="true"] #hub-online-learning .ol-research-stat:nth-child(6n):before {background:var(--cn-institution-color-6)!important}
        html[data-institution-portal="true"] #hub-online-learning .ol-research-stat:after {
          background:color-mix(in srgb,var(--cn-institution-color-2) 8%,transparent)!important;
        }
        html[data-institution-portal="true"] #hub-online-learning .ol-research-section-head h3 i,
        html[data-institution-portal="true"] #hub-online-learning .ol-research-card-top>i {
          color:var(--cn-institution-color-2)!important;
        }
        html[data-institution-portal="true"] #hub-online-learning .ol-research-subtab.active {
          color:var(--cn-institution-color-1)!important;
          border-bottom-color:var(--cn-institution-color-1)!important;
        }
        html[data-institution-portal="true"] #hub-online-learning .ol-research-primary {
          background:var(--cn-institution-color-1)!important;
          border-color:var(--cn-institution-color-1)!important;
          color:#fff!important;
        }
        html[data-institution-portal="true"] #hub-online-learning .ol-research-secondary {
          background:color-mix(in srgb,var(--cn-institution-color-2) 11%,white)!important;
          border-color:color-mix(in srgb,var(--cn-institution-color-2) 25%,white)!important;
          color:var(--cn-institution-color-2)!important;
        }
        html[data-institution-portal="true"] #hub-online-learning .ol-research-field input:focus,
        html[data-institution-portal="true"] #hub-online-learning .ol-research-field select:focus,
        html[data-institution-portal="true"] #hub-online-learning .ol-research-field textarea:focus,
        html[data-institution-portal="true"] #hub-online-learning #ol-research-search:focus,
        html[data-institution-portal="true"] #hub-online-learning #ol-research-status:focus {
          border-color:var(--cn-institution-color-1)!important;
          box-shadow:0 0 0 3px color-mix(in srgb,var(--cn-institution-color-1) 13%,transparent)!important;
        }
        html[data-institution-portal="true"] body.dark-mode #hub-online-learning .ol-research-hero {
          background:linear-gradient(118deg,color-mix(in srgb,var(--cn-institution-color-1) 78%,#071321),color-mix(in srgb,var(--cn-institution-color-2) 78%,#071321))!important;
        }
      `;
    }
    [
      ["--nchsm-blue", primary],
      ["--nchsm-blue-2", secondary],
      ["--nchsm-gold", accent],
      ["--nchsm-text", "#172b43"],
      ["--nchsm-muted", "#64748b"],
      ["--nchsm-border", "color-mix(in srgb," + primary + " 16%,#dbe4ee)"],
      ["--nchsm-bg", "color-mix(in srgb," + primary + " 3%,white)"]
    ].forEach(([key, value]) => root.style.setProperty(key, value));

    document.title = title;
    document.querySelectorAll('meta[name="application-name"],meta[name="apple-mobile-web-app-title"]')
      .forEach(meta => { meta.content = title; });

    setText(".nchsm-header-title", name);
    setText(".nchsm-header-subtitle", pageKind + " • School Code: " + (code || "—"));
    if (document.querySelector(".sidebar-header .brand-text h2")) {
      setText(".sidebar-header .brand-text h2", name);
      const sidebarLabel = document.querySelector(".sidebar-header .brand-text>small");
      if (sidebarLabel) sidebarLabel.textContent = pageKind;
    }
    setText("#iaTenantName", name);
    setText("#iaSchoolCode", code ? "School code " + code : "Institution workspace");
    if (/lecturerexams/.test(path)) {
      setText(".command-brand-copy p", "Assessments • Results • Student monitoring");
    }
    setText("#institution-name", name);
    setText("#institution-portal-label", /\/platform\/lecturer(?:\.html)?\/?$/.test(path) ? "LECTURER PORTAL" : "STUDENT PORTAL");
    if (/\/platform\/lecturer(?:\.html)?\/?$/.test(path)) {
      setText(".nrd-kicker", name.toUpperCase() + " • LECTURER PORTAL");
    }
    setText("[data-institution-name]", name);
    setText("[data-institution-code]", code);
    /* Student footer identity follows the authenticated institution, never a baked-in NCHSM label. */
    setText("#cn-footer-institution", name);
    setText("#cn-footer-year", String(new Date().getFullYear()));
    setText("[data-cn-footer-institution]", name);
    setText("[data-cn-footer-tagline]", "Committed to excellence in education and professional development");

    const logoHosts = document.querySelectorAll(
      ".nchsm-header-logo,[data-institution-logo],#institutionLogo,.sidebar-header .brand-crest,#iaLogo,#iaSettingsBrandLogo"
    );
    logoHosts.forEach(host => {
      let image = host.matches("img") ? host : host.querySelector("img[data-cn-institution-logo]");
      if (!image) {
        host.replaceChildren();
        image = document.createElement("img");
        image.dataset.cnInstitutionLogo = "true";
        image.alt = name + " logo";
        image.style.cssText = "display:block;width:100%;height:100%;max-width:100%;max-height:100%;object-fit:contain;border-radius:inherit";
        host.appendChild(image);
      }
      image.src = logo;
      image.alt = name + " logo";
      image.removeAttribute("srcset");
      image.style.objectFit = "contain";
      host.setAttribute("aria-label", name + " logo");
    });

    /* The Next Exam artwork was previously a baked-in Campus Nexus graphic.
       Use the authenticated institution's crest there as well. */
    /* The institution crest is already visible in the portal header.
       Keep the exam card artwork neutral so a crest with a white image
       background does not appear as a large pasted-on square. */
    document.querySelectorAll("#dashboard .next-exam-illustration img").forEach(image => {
      image.removeAttribute("src");
      image.alt = "";
      image.setAttribute("aria-hidden", "true");
    });
    const logoTargets = new Set(document.querySelectorAll(
      ".nchsm-header-logo img,[data-institution-logo] img,#institutionLogo img,.sidebar-header .brand-crest img"
    ));
    /* Keep the institution crest in the sidebar only. The top command bar
       uses its own workspace icon to avoid repeating the same school logo. */
    logoTargets.forEach(image => {
      image.src = logo;
      image.alt = name + " logo";
      image.removeAttribute("srcset");
      image.style.objectFit = "contain";
    });

    document.querySelectorAll('link[rel~="icon"],link[rel="apple-touch-icon"]')
      .forEach(icon => { icon.href = logo; });
    document.querySelectorAll('meta[name="msapplication-TileImage"]').forEach(meta => { meta.content = logo; });
    document.querySelectorAll('meta[name="application-name"],meta[name="apple-mobile-web-app-title"]').forEach(meta => { meta.content = name; });

    const style = document.getElementById("cn-authenticated-institution-theme") ||
      document.createElement("style");
    style.id = "cn-authenticated-institution-theme";
    style.textContent =
      ":root{--cn-institution-primary:" + primary + ";--cn-institution-secondary:" + secondary +
      ";--cn-institution-gold:" + accent + ";--primary:" + primary + ";--secondary:" + secondary + "}" +
      "#sidebar,.sidebar,#iaApp #iaSidebar{background:linear-gradient(180deg," + primary + " 0%," + primary + " 70%," + secondary + " 130%)!important}" +
      "#iaApp #iaSidebar .ia-nav-item.active,#iaApp #iaSidebar .ia-nav-item:hover{background:" + accent + "!important;color:" + primary + "!important}" +
      "#iaApp #iaSidebar .ia-nav-item.active i,#iaApp #iaSidebar .ia-nav-item:hover i{color:" + primary + "!important}" +
      "#iaApp #iaSidebar .ia-institution-logo{display:flex!important;align-items:center!important;justify-content:center!important;background:#fff!important;border-color:" + accent + "!important;overflow:hidden!important}" +
      "#iaApp #iaSidebar .ia-institution-logo img{display:block!important;width:100%!important;height:100%!important;object-fit:contain!important}" +
      ".nchsm-header-title{color:" + primary + "!important}" +
      ".dashboard-hero,.welcome-banner,.welcome-card,.hero{background-image:linear-gradient(120deg," +
      primary + " 0%," + secondary + " 100%)!important;border-color:" + accent + "!important}" +
      ".btn-primary,.primary-button,.primary-btn{background:" + primary + "!important;border-color:" + primary + "!important}" +
      ".sidebar-header{box-sizing:border-box!important;min-height:82px!important;height:auto!important;padding:9px 12px!important;overflow:hidden!important}" +
      ".sidebar-header .sidebar-brand{display:flex!important;align-items:center!important;gap:10px!important;min-width:0!important;width:100%!important;overflow:hidden!important}" +
      ".sidebar-header .brand-crest{display:flex!important;flex:0 0 64px!important;width:64px!important;height:64px!important;min-width:64px!important;align-items:center!important;justify-content:center!important;padding:4px!important;box-sizing:border-box!important;border:1px solid " + accent + "!important;border-radius:12px!important;background:#fff!important;overflow:hidden!important}" +
      ".sidebar-header .brand-crest img{display:block!important;width:100%!important;height:100%!important;max-width:100%!important;max-height:100%!important;object-fit:contain!important}" +
      ".sidebar-header .brand-text{display:flex!important;flex:1 1 auto!important;flex-direction:column!important;min-width:0!important;max-width:100%!important;overflow:hidden!important}" +
      ".sidebar-header .brand-text h2{display:-webkit-box!important;max-width:100%!important;margin:0!important;overflow:hidden!important;font-size:clamp(12px,1vw,16px)!important;line-height:1.2!important;white-space:normal!important;overflow-wrap:anywhere!important;-webkit-box-orient:vertical!important;-webkit-line-clamp:2!important}" +
      ".sidebar-header .brand-text small{display:block!important;max-width:100%!important;overflow:hidden!important;font-size:9px!important;line-height:1.25!important;text-overflow:ellipsis!important;white-space:nowrap!important}" +
      ".command-topbar,.top-header.command-topbar{background:linear-gradient(110deg," + primary + "," + secondary + ")!important}" +
      ".command-brand .command-cap,.command-brand .command-brand-icon{display:flex!important;align-items:center!important;justify-content:center!important;flex:0 0 54px!important;width:54px!important;height:54px!important;padding:5px!important;box-sizing:border-box!important;border:1px solid " + accent + "!important;border-radius:12px!important;background:#fff!important;overflow:hidden!important}" +
      ".command-brand .command-cap img,.command-brand .command-brand-icon img{display:block!important;width:100%!important;height:100%!important;object-fit:contain!important}" +
      ".sidebar-menu a.active,.sidebar-menu a.active:hover,.sidebar-menu .active>a{background:" + accent + "!important;color:" + primary + "!important}" +
      ".sidebar-menu a.active i,.sidebar-menu .active>a i{color:" + primary + "!important}" +
      ".btn-primary,.primary-button,.primary-btn,.button-primary{background:" + primary + "!important;border-color:" + primary + "!important}" +
      ".command-welcome,.welcome-card,.command-welcome-card{border-color:" + accent + "!important}" +
      ".command-welcome .welcome-symbol,.command-welcome .welcome-icon{background:" + colors[2] + "!important;color:" + primary + "!important}" +
      ".command-brand-copy h1,.command-brand-copy p{color:#fff!important}" +
      (/\/platform\/lecturer(?:\.html)?\/?$/.test(path) ?
        "#sidebar{background:linear-gradient(180deg,"+primary+" 0%,"+primary+" 72%,"+secondary+" 125%)!important}"+
        "#dashboard-content .nrd-hero{background:linear-gradient(112deg,"+primary+" 0%,"+secondary+" 100%)!important;border:1px solid "+accent+"!important}"+
        "#dashboard-content .nrd-hero-overlay{background:linear-gradient(112deg,"+primary+" 0%,"+secondary+" 100%)!important;opacity:1!important}"+
        "#dashboard-content .nrd-kicker{color:"+accent+"!important}"+
        "#dashboard-content .nrd-meta span{border-color:color-mix(in srgb,"+accent+" 45%,white)!important}"+
        "#dashboard-content .nrd-metric-icon{background:color-mix(in srgb,"+secondary+" 12%,white)!important;color:"+secondary+"!important}"+
        "#dashboard-content .nrd-next-class{background:linear-gradient(115deg,"+primary+","+secondary+")!important}" : "");
      ".command-brand-copy p{opacity:.9!important}" +
      ( /lecturerexams/.test(path) ?
        ".lecturer-dashboard-hero{background:linear-gradient(110deg," + primary + "," + secondary + ")!important;border-color:" + accent + "!important}" +
        ".lecturer-dashboard-hero h2,.lecturer-dashboard-hero p{color:#fff!important}" +
        ".lecturer-hero-tag{border-color:" + accent + "!important;color:" + primary + "!important}" +
        ".lecturer-hero-icon{background:" + accent + "!important;color:" + primary + "!important}" : "");
    /* Apply the institution palette to the complete workspace, not only its navigation. */
    if (path.endsWith('student') || path.endsWith('student.html') || path.includes('/student/')) {
      style.textContent +=
        "#dashboard .nchsm-hero{background:linear-gradient(112deg,"+primary+" 0%,"+secondary+" 100%)!important;border:1px solid "+accent+"!important}"+
        "#dashboard .nchsm-hero-image{display:none!important}"+
        "#dashboard .nchsm-hero-overlay{background:linear-gradient(112deg,"+primary+" 0%,"+secondary+" 100%)!important;opacity:1!important}"+
        "#dashboard .nchsm-hero-tagline{color:"+colors[2]+"!important}"+
        "#dashboard .nchsm-hero-right{display:none!important}"+
        "#dashboard .nchsm-metric-icon{background:color-mix(in srgb,"+secondary+" 12%,white)!important;color:"+secondary+"!important}"+
        "#dashboard .metric-total .nchsm-metric-icon{background:color-mix(in srgb,"+accent+" 18%,white)!important;color:"+primary+"!important}"+
        "#dashboard .nchsm-metric.metric-total{border-color:"+accent+"!important}"+
        "#dashboard .nchsm-announcement{border-color:"+accent+"!important}"+
        "#dashboard .nchsm-announcement>i{color:"+accent+"!important}"+
        "#dashboard .nchsm-announcement strong{color:"+primary+"!important}"+
        "#dashboard .nchsm-card-head{border-color:color-mix(in srgb,"+primary+" 14%,white)!important}"+
        "#dashboard .nchsm-view-btn{color:"+primary+"!important}";
      setText(".nchsm-hero-tagline", name + " • Student Portal");
      setText(".nchsm-hero-message", name + " • Shaping Future Healthcare Professionals");
      setText(".nchsm-hero-script", "Knowledge • Skills • Competence");
    }

    style.textContent +=
      ":root{--cn-primary:"+primary+";--cn-secondary:"+secondary+";--cn-accent:"+accent+
      ";--cn-accent-1:"+colors[3]+";--cn-accent-2:"+colors[4]+";--cn-accent-3:"+colors[5]+
      ";--cn-page-bg:#f4f7fb;--cn-surface:#fff;--cn-text:#172b43;--cn-muted:#64748b;"+
      "--cn-border:color-mix(in srgb,"+primary+" 16%,#dbe4ee)}"+
      ":root{--cn-institution-color-1:"+colors[0]+";--cn-institution-color-2:"+colors[1]+
      ";--cn-institution-color-3:"+colors[2]+";--cn-institution-color-4:"+colors[3]+
      ";--cn-institution-color-5:"+colors[4]+";--cn-institution-color-6:"+colors[5]+
      ";--cn-page-bg:color-mix(in srgb,"+primary+" 3%,white);--cn-surface:#fff;--cn-text:#172b43;--cn-muted:#64748b}"+
      "body{color:var(--cn-text)}"+
      ".ia-sidebar,#iaApp #iaSidebar,.exam-sidebar,.sidebar,#sidebar{background:linear-gradient(180deg,"+menuColour+" 0%,"+menuColour+" 65%,color-mix(in srgb,"+menuColour+" 82%,"+secondary+") 115%)!important}"+
      ".ia-nav-item.active,.ia-nav-item:hover,.exam-nav a.active,.sidebar-menu a.active,.sidebar-menu .active>a{background:"+accent+"!important;color:"+primary+"!important}"+
      ".ia-nav-item.active i,.ia-nav-item:hover i,.exam-nav a.active i,.sidebar-menu a.active i{color:"+primary+"!important}"+
      ".ia-logo,.ia-institution-logo,.ia-profile-logo{border-color:"+accent+"!important;background:#fff!important;color:"+primary+"!important}"+
      ".ia-topbar,.command-topbar,.top-header{background:linear-gradient(110deg,"+primary+","+secondary+")!important;color:#fff!important}"+
      ".ia-content,.main-content,.dashboard-content,.page-content,.workspace-content{background:var(--cn-page-bg)!important;color:var(--cn-text)}"+
      ".ia-welcome,.ia-page-heading,.dashboard-welcome,.dashboard-hero,.welcome-banner,.welcome-card,.hero,.lecturer-dashboard-hero{background:linear-gradient(110deg,"+primary+","+secondary+")!important;border-color:"+accent+"!important;color:#fff!important}"+
      ".ia-welcome h1,.ia-page-heading h1,.dashboard-welcome h1,.dashboard-hero h1,.welcome-banner h1,.lecturer-dashboard-hero h2{color:#fff!important}"+
      ".ia-eyebrow,.ia-stat-card strong,.ia-panel-head h2,.ia-welcome h1,.ia-page-heading h1,.page-title h1,.section-title,.dashboard-title{--cn-heading-color:"+primary+"}"+
      ".ia-stat-card,.ia-panel,.ia-content-card,.stat-card,.metric-card,.dashboard-card,.content-card,.section-card,.panel,.card,.module-card,.quick-action-card,.widget-card{border-color:var(--cn-border)!important}"+
      ".ia-stat-icon,.stat-icon,.metric-icon,.card-icon,.section-icon{border-color:color-mix(in srgb,"+secondary+" 25%,white)!important}"+
      ".ia-primary-btn,.ia-primary-button,.btn-primary,.primary-button,.primary-btn,.button-primary,.submit-button,.action-primary{background:"+primary+"!important;border-color:"+primary+"!important;color:#fff!important}"+
      ".ia-secondary-btn,.btn-secondary,.secondary-button,.button-secondary,.outline-button{border-color:"+secondary+"!important;color:"+secondary+"!important}"+
      ".ia-text-btn,.ia-eyebrow,.section-eyebrow,.dashboard-eyebrow,.header-kicker{color:"+secondary+"}"+
      ".ia-table-panel th,thead th,.data-table thead th,.table thead th{background:color-mix(in srgb,"+primary+" 9%,white)!important;color:"+primary+"!important}"+
      "input:focus,select:focus,textarea:focus,.form-control:focus{border-color:"+secondary+"!important;box-shadow:0 0 0 3px color-mix(in srgb,"+secondary+" 18%,transparent)!important}"+
      "input[type=checkbox],input[type=radio],progress{accent-color:"+secondary+"}"+
      ".progress-bar,.progress-fill,.completion-fill{background:"+secondary+"!important}"+
      ".tab.active,.nav-tabs .active,.filter-chip.active,.segmented-control .active{color:"+primary+"!important;border-color:"+secondary+"!important}"+
      ".ia-logo img,.ia-profile-logo img{display:block;width:100%;height:100%;object-fit:contain}"+
      "body{color:var(--cn-text)}"+
      "main, .main-content, .content-wrapper, .dashboard-content, .page-content, .workspace-content{color:var(--cn-text)}"+
      "h1,h2,h3,h4,.page-title,.section-title,.dashboard-title,.card-title,.panel-title{color:"+primary+"}"+
      "p,.description,.subtitle,.helper-text,.text-muted,.muted{color:var(--cn-muted)}"+
      ".stat-card,.metric-card,.dashboard-card,.content-card,.section-card,.panel,.card,.module-card,.quick-action-card,.widget-card,.table-container,.chart-container{border-color:var(--cn-border)}"+
      ".stat-card,.metric-card,.dashboard-card,.content-card,.section-card,.panel,.card,.module-card,.quick-action-card,.widget-card{background-color:#fff}"+
      ".stat-card .icon,.metric-card .icon,.stat-icon,.metric-icon,.card-icon,.section-icon{background:color-mix(in srgb,"+secondary+" 12%,white);color:"+secondary+"}"+
      ".stat-card .value,.metric-card .value,.stat-value,.metric-value,.kpi-value{color:"+primary+"}"+
      ".section-heading,.section-header,.panel-heading,.card-header{border-color:var(--cn-border)}"+
      ".section-heading .icon,.section-header .icon,.panel-heading .icon{color:"+secondary+"}"+
      "a:not(.sidebar-menu a):not(.ia-nav-item){color:"+secondary+"}"+
      "button:not(.sidebar-menu button):not(.ia-nav-item),.btn,.button{accent-color:"+secondary+"}"+
      ".btn-primary,.primary-button,.primary-btn,.button-primary,.submit-button,.action-primary{background:"+primary+"!important;border-color:"+primary+"!important;color:#fff!important}"+
      ".btn-secondary,.secondary-button,.button-secondary,.outline-button{border-color:"+secondary+"!important;color:"+secondary+"!important}"+
      ".badge,.status-badge,.chip,.tag{border-color:color-mix(in srgb,"+accent+" 42%,white)}"+
      "thead th,.data-table thead th,.table thead th{background:color-mix(in srgb,"+primary+" 8%,white);color:"+primary+";border-color:var(--cn-border)}"+
      "table td,table th,.table td,.table th{border-color:var(--cn-border)}"+
      "input:focus,select:focus,textarea:focus,.form-control:focus{border-color:"+secondary+"!important;box-shadow:0 0 0 3px color-mix(in srgb,"+secondary+" 18%,transparent)!important;outline:none}"+
      "input[type=checkbox],input[type=radio],progress{accent-color:"+secondary+"}"+
      ".progress-bar,.progress-fill,.completion-fill{background:"+secondary+"}"+
      ".tab.active,.nav-tabs .active,.filter-chip.active,.segmented-control .active{color:"+primary+";border-color:"+secondary+";background:color-mix(in srgb,"+secondary+" 10%,white)}"+
      ".empty-state .icon,.empty-state i{color:"+secondary+"}"+
      "@media(prefers-reduced-motion:no-preference){.btn,.button,.card,.module-card{transition:border-color .18s ease,box-shadow .18s ease,background-color .18s ease}}";

    /* High-specificity tenant branding for Lecturer top bar and My Exams banner.
       These rules intentionally override legacy inline-style/CSS theme remnants. */
    style.textContent +=
      "body .main-content>.top-header.command-topbar{background:linear-gradient(110deg,"+primary+" 0%,"+secondary+" 100%)!important;border:1px solid color-mix(in srgb,"+accent+" 35%,transparent)!important;color:#fff!important;box-shadow:0 8px 24px color-mix(in srgb,"+primary+" 18%,transparent)!important}"+
      "body .main-content>.top-header.command-topbar .command-cap{background:"+accent+"!important;color:"+primary+"!important;border:1px solid color-mix(in srgb,"+accent+" 70%,white)!important}"+
      "body .main-content>.top-header.command-topbar .command-brand-copy h1,body .main-content>.top-header.command-topbar .command-brand-copy p{color:#fff!important}"+
      "body #myExams>.lecturer-exams-section-banner,body #myExams>div:first-child{background:linear-gradient(110deg,"+primary+" 0%,"+secondary+" 100%)!important;border:1px solid color-mix(in srgb,"+accent+" 35%,transparent)!important;box-shadow:0 10px 26px color-mix(in srgb,"+primary+" 16%,transparent)!important}"+
      "body #myExams>.lecturer-exams-section-banner h2,body #myExams>div:first-child h2,body #myExams>.lecturer-exams-section-banner p,body #myExams>div:first-child p{color:#fff!important}"+
      "body #myExams>.lecturer-exams-section-banner h2 i,body #myExams>div:first-child h2 i{color:"+accent+"!important}"+
      "body #myExams .exam-filter-field input:focus,body #myExams .exam-filter-field select:focus{border-color:"+secondary+"!important;box-shadow:0 0 0 3px color-mix(in srgb,"+secondary+" 16%,transparent)!important}";


    /* AI Marking Centre: bind every visual state to the authenticated tenant palette. */
    style.textContent +=
      "#aiMarkingCentre{--ai-brand-primary:"+primary+";--ai-brand-secondary:"+secondary+";--ai-brand-accent:"+accent+";--ai-brand-soft:color-mix(in srgb,"+primary+" 7%,white);--ai-brand-border:color-mix(in srgb,"+primary+" 18%,white)}"+
      "#aiMarkingCentre .ai-hero{background:radial-gradient(circle at 86% 18%,color-mix(in srgb,"+accent+" 42%,transparent),transparent 30%),linear-gradient(118deg,"+primary+" 0%,"+secondary+" 100%)!important;border:1px solid color-mix(in srgb,"+accent+" 48%,transparent)!important}"+
      "#aiMarkingCentre .ai-mark{background:"+accent+"!important;color:"+primary+"!important;border-color:color-mix(in srgb,"+accent+" 65%,white)!important}"+
      "#aiMarkingCentre .ai-command-strip,#aiMarkingCentre .ai-filter-bar{background:linear-gradient(110deg,#fff,color-mix(in srgb,"+primary+" 5%,white))!important;border-color:var(--ai-brand-border)!important}"+
      "#aiMarkingCentre .ai-command-copy span,#aiMarkingCentre .ai-type,#aiMarkingCentre .ai-kpi span i{color:"+secondary+"!important}"+
      "#aiMarkingCentre .ai-kpi span i{background:color-mix(in srgb,"+secondary+" 12%,white)!important}"+
      "#aiMarkingCentre .ai-kpi strong,#aiMarkingCentre .ai-toolbar h3,#aiMarkingCentre .ai-command-copy strong{color:"+primary+"!important}"+
      "#aiMarkingCentre .ai-kpi,#aiMarkingCentre .ai-candidate,#aiMarkingCentre .ai-review-card,#aiMarkingCentre .ai-student-batch,#aiMarkingCentre .ai-review-student{border-color:var(--ai-brand-border)!important}"+
      "#aiMarkingCentre .ai-primary,#aiMarkingCentre .ai-approve{background:linear-gradient(105deg,"+primary+","+secondary+")!important;border-color:"+primary+"!important;color:#fff!important}"+
      "#aiMarkingCentre .ai-primary:hover,#aiMarkingCentre .ai-approve:hover{filter:brightness(1.06)}"+
      "#aiMarkingCentre .ai-state,#aiMarkingCentre .ai-max,#aiMarkingCentre .ai-score,#aiMarkingCentre .ai-batch-state{background:color-mix(in srgb,"+secondary+" 11%,white)!important;color:"+primary+"!important}"+
      "#aiMarkingCentre .ai-filter-bar select:focus,#aiMarkingCentre .ai-filter-bar input:focus,#aiMarkingCentre .ai-edit-grid input:focus,#aiMarkingCentre .ai-edit-grid textarea:focus{border-color:"+secondary+"!important;box-shadow:0 0 0 3px color-mix(in srgb,"+secondary+" 18%,transparent)!important}"+
      "#aiMarkingCentre .ai-batch-progress span,#aiMarkingCentre .ai-student-batch .ai-batch-progress span{background:linear-gradient(90deg,"+primary+","+secondary+")!important}"+
      "#aiMarkingCentre .ai-policy{border-color:color-mix(in srgb,"+secondary+" 30%,white)!important;background:color-mix(in srgb,"+secondary+" 7%,white)!important;color:"+primary+"!important}"+
      "#aiMarkingCentre .ai-empty i{color:"+secondary+"!important}"+
      "#aiMarkingCentre .ai-student-avatar{background:linear-gradient(135deg,"+primary+","+secondary+")!important}"+
      "#aiMarkingCentre .ai-student-finalise{background:color-mix(in srgb,"+primary+" 7%,white)!important;border:1px solid var(--ai-brand-border)!important}"+
      "#aiMarkingCentre .ai-final-status{background:color-mix(in srgb,"+secondary+" 8%,white)!important;color:"+primary+"!important}"+
      "#aiMarkingCentre .ai-toolbar{border-color:var(--ai-brand-border)!important}";


    /* Final tenant-specific overrides: the student dashboard contains several
       legacy CSS blocks with !important declarations, so scope these rules to
       the authenticated tenant root and the dashboard components. */
    if (/student(?:\.html)?$/.test(path) || /\/student(?:\/|$)/.test(path)) {
      style.textContent +=
        'html[data-institution-portal="true"] body #dashboard .nchsm-hero,'+
        'html[data-institution-portal="true"] body #dashboard .nchsm-hero[style]{background:linear-gradient(112deg,'+primary+' 0%,'+secondary+' 100%)!important;background-image:linear-gradient(112deg,'+primary+' 0%,'+secondary+' 100%)!important;border:1px solid '+accent+'!important}'+
        'html[data-institution-portal="true"] body #dashboard .nchsm-hero-image{display:none!important}'+
        'html[data-institution-portal="true"] body #dashboard .nchsm-hero-overlay{background:linear-gradient(112deg,'+primary+' 0%,'+secondary+' 100%)!important;opacity:1!important}'+
        'html[data-institution-portal="true"] body #dashboard .nchsm-hero-tagline{color:'+colors[2]+'!important}'+
        'html[data-institution-portal="true"] body #dashboard .nchsm-hero-right{display:none!important}'+
        'html[data-institution-portal="true"] body #dashboard .nchsm-metric{border-color:color-mix(in srgb,'+primary+' 18%,#dbe4ee)!important}'+
        'html[data-institution-portal="true"] body #dashboard .nchsm-metric-icon{background:color-mix(in srgb,'+secondary+' 14%,white)!important;color:'+secondary+'!important}'+
        'html[data-institution-portal="true"] body #dashboard .metric-total .nchsm-metric-icon{background:color-mix(in srgb,'+accent+' 20%,white)!important;color:'+primary+'!important}'+
        'html[data-institution-portal="true"] body #dashboard .nchsm-announcement{border:1px solid '+accent+'!important;background:color-mix(in srgb,'+accent+' 9%,white)!important}'+
        'html[data-institution-portal="true"] body #dashboard .nchsm-announcement>i{color:'+secondary+'!important}'+
        'html[data-institution-portal="true"] body #dashboard .nchsm-announcement strong{color:'+primary+'!important}'+
        'html[data-institution-portal="true"] body #dashboard .next-exam-card:before,html[data-institution-portal="true"] body #dashboard .next-exam-card:after{opacity:.16!important}'+
        'html[data-institution-portal="true"] body #dashboard .nchsm-action.action-green{background:'+colors[0]+'!important}'+
        'html[data-institution-portal="true"] body #dashboard .nchsm-action.action-blue{background:'+colors[1]+'!important}'+
        'html[data-institution-portal="true"] body #dashboard .nchsm-action.action-report{background:'+colors[2]+'!important;color:'+primary+'!important}'+
        'html[data-institution-portal="true"] body #dashboard .nchsm-action.action-orange{background:'+colors[3]+'!important}'+
        'html[data-institution-portal="true"] body #dashboard .nchsm-action.action-purple{background:'+colors[4]+'!important}'+
        'html[data-institution-portal="true"] body #dashboard .nchsm-action.action-teal{background:'+colors[5]+'!important}'+
        'html[data-institution-portal="true"] body #sidebar .nav-premium a.active,html[data-institution-portal="true"] body #sidebar .nav-premium a:hover{background:linear-gradient(110deg,'+primary+','+secondary+')!important;color:#fff!important}'+
        'html[data-institution-portal="true"] body #sidebar .nav-premium a.active .nav-icon-wrapper{background:color-mix(in srgb,'+accent+' 24%,white)!important;color:'+primary+'!important}'+
        'html[data-institution-portal="true"] body #dashboard .nchsm-view-btn{color:'+primary+'!important}'+
        'html[data-institution-portal="true"] body #dashboard .next-exam-illustration{right:18px!important;bottom:8px!important;width:118px!important;height:96px!important;display:flex!important;align-items:center!important;justify-content:center!important;background:rgba(255,255,255,.10)!important;border:1px solid rgba(255,255,255,.20)!important;border-radius:24px!important}'+
        'html[data-institution-portal="true"] body #dashboard .next-exam-illustration img{display:none!important}'+
        'html[data-institution-portal="true"] body #dashboard .next-exam-illustration:after{content:"\\f19d"!important;font-family:"Font Awesome 6 Free"!important;font-weight:900!important;font-size:68px!important;line-height:1!important;color:rgba(255,255,255,.78)!important;text-shadow:0 8px 22px rgba(0,0,0,.12)!important}'+
        'html[data-institution-portal="true"] body #dashboard .nchsm-action{color:#fff!important}'+
        'html[data-institution-portal="true"] body #dashboard .nchsm-action i,html[data-institution-portal="true"] body #dashboard .nchsm-action span{color:#fff!important}'+
        'html[data-institution-portal="true"] body #sidebar .nav-premium a.active .nav-icon-wrapper{background:rgba(255,255,255,.18)!important;color:#fff!important;border:1px solid rgba(255,255,255,.30)!important}';
    }

    if (!style.parentNode) (document.head || document.documentElement).appendChild(style);

    document.querySelectorAll(".nchsm-pwa-install,[data-pwa-install],#installBtn,#installButton")
      .forEach(button => {
        if (/install/i.test(button.textContent || "")) {
          const icon = button.querySelector("i");
          const label = "Install " + name + " Portal";
          if (icon) button.replaceChildren(icon, document.createTextNode(" " + label));
          else button.textContent = label;
          button.setAttribute("aria-label", label);
        }
      });

    applied = true;
    window.CURRENT_INSTITUTION = institution;
    if (typeof window.__cnSubscribeInstitutionBranding === "function") {
      window.__cnSubscribeInstitutionBranding(String(institution.id));
    }
    window.CURRENT_INSTITUTION_ID = String(institution.id);
    window.CURRENT_INSTITUTION_CODE = code;
    window.CURRENT_SCHOOL_CODE = code;
    window.currentInstitutionCode = code;
    window.currentSchoolCode = code;
    document.dispatchEvent(new CustomEvent("campusnexus:institution-branding-applied", {
      detail: { institutionId: institution.id, name: name, schoolCode: code, logoUrl: institution.logo_url || null }
    }));
    console.info("[Campus Nexus] Institution branding applied:", title);
    return true;
  }

  async function resolve(forceRefresh) {
    /* Student Portal branding must use the tenant context already verified by
       student-auth-boot.js. That bootstrap resolves the signed-in user's own
       profile, verifies its institution row and publishes the result only
       after the tenant is known. Do not race it with a second auth-client
       lookup: an early/alternate client can otherwise paint another tenant's
       branding before the authenticated student context is ready. */
    const path = String(location.pathname || "").toLowerCase();
    const isStudentPortal = path === '/platform/student' || path === '/platform/student/' || path === '/platform/student.html' || path.startsWith('/platform/student/');
    if (isStudentPortal) {
      if (typeof window.waitForStudentPortalContext !== "function") {
        throw new Error("Verified student institution context is not available yet.");
      }
      const profile = await Promise.race([
        window.waitForStudentPortalContext(),
        new Promise((_, reject) => window.setTimeout(
          () => reject(new Error("Timed out waiting for verified student institution context.")),
          20000
        ))
      ]);
      const institution = profile && profile.institution;
      const profileInstitutionId = String(profile && profile.institution_id || "").trim();
      if (!institution || !institution.id || String(institution.id) !== profileInstitutionId) {
        throw new Error("Student institution context failed its tenant identity check.");
      }
      apply(institution);
      return;
    }

    /* Other portals resolve branding from the authenticated user's server-side
       profile and the current institutions row. */
    let supabase = client();
    /* Lecturer pages initialise their dedicated database client after the
       deferred branding script. Wait for that authenticated client rather
       than silently leaving the NCHSM defaults on screen. */
    if (!supabase && window.lecturerDB && typeof window.lecturerDB.initialize === "function") {
      try { await window.lecturerDB.initialize(); } catch (error) {
        console.warn("[Campus Nexus] Lecturer client initialization for branding failed:", error && error.message || error);
      }
      supabase = client();
    }
    if (!supabase) throw new Error("Authenticated portal database client is not ready.");
    const auth = await supabase.auth.getUser();
    const user = auth && auth.data && auth.data.user;
    if (auth.error || !user) return;

    /* Resolve the institution exactly like Admin Exams and the other authenticated
       portals: the signed-in user's server-side profile is the tenant authority.
       Do not select a tenant from sessionStorage, localStorage, or URL values. */

    const profileResult = await supabase.from("consolidated_user_profiles_table")
      .select("institution_id,role").eq("user_id", user.id).maybeSingle();
    if (profileResult.error) throw profileResult.error;
    const profile = profileResult.data;
    if (!profile || !profile.institution_id) return;
    if (["superadmin", "super_admin", "platform_super_admin"].includes(String(profile.role || "").toLowerCase())) return;

    const institutionResult = await supabase.from("institutions")
      .select("id,name,short_code,school_code,logo_url,primary_color,secondary_color,brand_colors,exam_card_signatories,physical_address,postal_address,status")
      .eq("id", profile.institution_id).maybeSingle();
    if (institutionResult.error) throw institutionResult.error;
    if (!institutionResult.data || String(institutionResult.data.status || "").toLowerCase() === "suspended") return;
    apply(institutionResult.data);
    if (String(location.pathname || "").toLowerCase().includes("/platform/lecturer")) {
      document.documentElement.dataset.cnLecturerReady = "true";
      document.dispatchEvent(new CustomEvent("campusnexus:lecturer-branding-ready", {
        detail: { institutionId: String(institutionResult.data.id) }
      }));
    }
  }

  async function boot() {
    if (attempts++ >= 50 && !applied) return;
    try {
      await resolve();
    } catch (error) {
      console.warn("[Campus Nexus] Could not apply institution branding:", error && error.message || error);
    }
    if (!applied && attempts < 50) window.setTimeout(boot, 700);
  }

  let refreshInFlight = false;
  let brandingChannel = null;
  let subscribedInstitutionId = null;
  window.__cnSubscribeInstitutionBranding = function (institutionId) {
    const supabase = client();
    if (!supabase || typeof supabase.channel !== "function" ||
        subscribedInstitutionId === institutionId) return;
    if (brandingChannel && typeof supabase.removeChannel === "function") {
      try { supabase.removeChannel(brandingChannel); } catch (_) {}
    }
    subscribedInstitutionId = institutionId;
    try {
      brandingChannel = supabase.channel("cn-institution-branding-" + institutionId)
        .on("postgres_changes", {
          event: "UPDATE", schema: "public", table: "institutions",
          filter: "id=eq." + institutionId
        }, function () { refreshBranding(); })
        .subscribe();
    } catch (error) {
      console.warn("[Campus Nexus] Realtime branding subscription unavailable:", error && error.message || error);
    }
  };
  async function refreshBranding() {
    if (refreshInFlight) return;
    refreshInFlight = true;
    try { await resolve(true); }
    catch (error) { console.warn("[Campus Nexus] Institution branding refresh failed:", error && error.message || error); }
    finally { refreshInFlight = false; }
  }
  document.addEventListener("campusnexus:institution-updated", refreshBranding);
  document.addEventListener("campusnexus:institution-branding-changed", refreshBranding);
  window.addEventListener("focus", refreshBranding);
  window.addEventListener("pageshow", refreshBranding);
  window.addEventListener("storage", event => {
    if (!event.key || /institution|brand|school/i.test(event.key)) refreshBranding();
  });
  // Realtime and focus/pageshow events handle normal updates; keep a 5-minute fallback instead of polling every 30 seconds.
  window.setInterval(refreshBranding, 300000);

  // student-auth-boot dispatches appReady on document, so listen there.
  document.addEventListener("appReady", boot);
  window.addEventListener("appReady", boot);
  window.addEventListener("load", boot);
  window.addEventListener("pageshow", boot);
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", boot, { once: true });
  } else {
    boot();
  }
})();