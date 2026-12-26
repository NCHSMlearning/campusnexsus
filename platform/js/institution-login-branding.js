/* Campus Nexus — institution-aware login branding */
(function () {
  "use strict";
  const params = new URLSearchParams(window.location.search);
  let code = (params.get("school_code") || params.get("institution_code") || "").trim();
  if (!code) {
    try {
      code = (sessionStorage.getItem("campus_nexus_school_code") ||
        localStorage.getItem("campus_nexus_school_code") || "").trim();
    } catch (_) {}
  }
  if (!code) {
    const codeField = document.querySelector('[name="school_code"],[name="institution_code"],#schoolCode');
    code = String((codeField && codeField.value) || document.body.dataset.schoolCode ||
      document.documentElement.dataset.schoolCode || "").trim();
  }
  const host = window.location.hostname;

  const SUPABASE_URL = "https://irahplkvocaakjxuisto.supabase.co";
  const SUPABASE_PUBLISHABLE_KEY = "sb_publishable_5Cg5FFudf03UnmOXGNGMHQ_uK9S-uQX";
  const SUPABASE_ANON_KEY = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImlyYWhwbGt2b2NhYWtqeHVpc3RvIiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODc4ODY5ODQsImV4cCI6MjEwMzQ2Mjk4NH0.BFOwdRVDz4r1oYgUjm8zQbthqblGRq4c3WQWQaOhu7g";

  function applyBranding(institution) {
    if (!institution || !institution.institution_id) {
      console.warn("[Campus Nexus] No active institution resolved for school code.");
      return;
    }

    const name = institution.institution_name || "Your Institution";
    const schoolCode = String(institution.school_code || code).trim();
    const identity = schoolCode ? name + " (" + schoolCode + ")" : name;
    const source=institution.brand_colors&&typeof institution.brand_colors==="object"?institution.brand_colors:[];
    const named=!Array.isArray(source)?source:{};
    const values=Array.isArray(source)?source:[named.primary,named.secondary,named.accent1||named.accent||named.gold||named.tertiary,named.accent2,named.accent3,named.accent4];
    const normalizeColor=(value,fallback)=>{if(typeof value!=="string")return fallback;if(/^#[0-9a-f]{3}$/i.test(value))return "#"+value.slice(1).split("").map(ch=>ch+ch).join("");return /^#[0-9a-f]{6}$/i.test(value)?value:fallback;};
    const defaults=["#082f49","#0f766e","#d4a017","#2563eb","#7c3aed","#db2777"];
    const colors=defaults.map((fallback,index)=>normalizeColor(index===0?(institution.primary_color||values[index]):index===1?(institution.secondary_color||values[index]):values[index],fallback));
    const [primary,secondary,gold,accent2,accent3,accent4]=colors;

    colors.forEach((color,index)=>document.documentElement.style.setProperty("--cn-institution-color-"+(index+1),color));
    document.documentElement.style.setProperty("--nchsm-navy",primary);document.documentElement.style.setProperty("--nchsm-teal",secondary);document.documentElement.style.setProperty("--nchsm-gold",gold);
    document.documentElement.style.setProperty("--institution-primary",primary);document.documentElement.style.setProperty("--institution-secondary",secondary);document.documentElement.style.setProperty("--institution-gold",gold);
    document.documentElement.style.setProperty("--cn-brand-primary",primary);document.documentElement.style.setProperty("--cn-brand-secondary",secondary);document.documentElement.style.setProperty("--cn-brand-accent",gold);
    document.documentElement.style.setProperty("--cn-brand-accent-2",accent2);document.documentElement.style.setProperty("--cn-brand-accent-3",accent3);document.documentElement.style.setProperty("--cn-brand-accent-4",accent4);
    document.documentElement.dataset.institutionLogin = "true";
    document.documentElement.dataset.institutionName = name;
    document.documentElement.dataset.institutionId = institution.institution_id;
    document.documentElement.dataset.schoolCode = institution.school_code || code;

    // Keep the Campus Nexus brand icon until a verified institution has its
    // own logo; then use that institution crest in the browser tab and app icon.
    const suppliedLogo = String(institution.logo_url || "").trim();
    const faviconUrl = /^https:\/\//i.test(suppliedLogo)
      ? suppliedLogo
      : "/images/logo-icon.png?v=12";
    [
      { rel: "icon", type: faviconUrl.includes("logo-icon.png") ? "image/png" : "" },
      { rel: "shortcut icon", type: faviconUrl.includes("logo-icon.png") ? "image/png" : "" },
      { rel: "apple-touch-icon", type: "" }
    ].forEach(function (definition) {
      let link = document.querySelector('link[rel="' + definition.rel + '"]');
      if (!link) {
        link = document.createElement("link");
        link.rel = definition.rel;
        document.head.appendChild(link);
      }
      link.href = faviconUrl;
      if (definition.type) link.type = definition.type;
      else link.removeAttribute("type");
    });

    let theme = document.getElementById("cn-institution-login-theme");
    if (!theme) {
      theme = document.createElement("style");
      theme.id = "cn-institution-login-theme";
      document.head.appendChild(theme);
    }
    theme.textContent = `
      :root{
        --cn-institution-primary:${primary};--cn-institution-secondary:${secondary};--cn-institution-gold:${gold};
        --cn-institution-color-1:${primary};--cn-institution-color-2:${secondary};--cn-institution-color-3:${gold};
        --cn-institution-color-4:${accent2};--cn-institution-color-5:${accent3};--cn-institution-color-6:${accent4};
        --cn-brand-primary:${primary};--cn-brand-secondary:${secondary};--cn-brand-accent:${gold};
        --cn-brand-accent-2:${accent2};--cn-brand-accent-3:${accent3};--cn-brand-accent-4:${accent4};
        --nchsm-navy:${primary};--nchsm-teal:${secondary};--nchsm-gold:${gold};
        --nchsm-blue:${secondary};--nchsm-blue2:${accent2};--nchsm-green:${secondary};
      }
      .container:has(.login-card) .left-panel{
        background-color:${primary}!important;
        background-image:
          linear-gradient(90deg,
            color-mix(in srgb,${primary} 96%,#25051b) 0%,
            color-mix(in srgb,${primary} 86%,transparent) 34%,
            color-mix(in srgb,${primary} 55%,transparent) 58%,
            color-mix(in srgb,${secondary} 22%,transparent) 100%),
          linear-gradient(0deg,rgba(24,4,25,.62),rgba(24,4,25,.04) 62%)!important;
        background-size:cover!important;background-position:center center!important;background-repeat:no-repeat!important;
      }
      .container:has(.login-card) .left-panel:before{background:radial-gradient(ellipse at 78% 12%,rgba(255,255,255,.17),transparent 34%),radial-gradient(ellipse at 8% 90%,rgba(3,20,38,.28),transparent 48%)!important}
      .container:has(.login-card) .left-panel:after{background:linear-gradient(110deg,rgba(3,19,35,.12),rgba(3,19,35,.02) 55%,rgba(3,19,35,.16))!important}
      .container:has(.login-card) .college-name .gold,
      .container:has(.login-card) .gold{color:${gold}!important}
      .container:has(.login-card) .left-panel .welcome-section h2:after{background:${gold}!important;box-shadow:0 0 18px ${gold}55!important}
      .container:has(.login-card) .logo-wrapper .logo{border-color:rgba(255,255,255,.58)!important}
      .container:has(.login-card) .welcome-icon{border-color:${secondary}45!important}
      .container:has(.login-card) .welcome-icon{color:${secondary}!important;background:${secondary}14!important}
      .container:has(.login-card) .welcome-title{color:${primary}!important}
      .container:has(.login-card) .welcome-subtitle{color:${primary}99!important}
      .container:has(.login-card) .form-label,
      .container:has(.login-card) .last-login-info svg,
      .container:has(.login-card) .input-icon{color:${secondary}!important}
      .container:has(.login-card) .last-login-info{border-color:${secondary}35!important;background:${secondary}0d!important}
      .container:has(.login-card) .form-input:focus,
      .container:has(.login-card) input:focus,
      .container:has(.login-card) select:focus,
      .container:has(.login-card) textarea:focus{border-color:${primary}!important;box-shadow:0 0 0 3px color-mix(in srgb,${primary} 18%,transparent)!important}
      .container:has(.login-card) .forgot-link,
      .container:has(.login-card) .signup-link{color:${secondary}!important}
      .container:has(.login-card) .login-button,
      .container:has(.login-card) .submit,
      .container:has(.login-card) #enable2FABtn{
        background:linear-gradient(115deg,${secondary},${primary})!important;
        border-color:${gold}55!important;box-shadow:0 12px 28px ${primary}35!important;
      }
      .container:has(.login-card) .login-button:hover{box-shadow:0 15px 32px ${primary}55!important}
      .container:has(.login-card) .top-controls{display:flex!important;flex-wrap:nowrap!important;align-items:center!important;justify-content:space-between!important;gap:10px!important;width:100%!important}
      .container:has(.login-card) .top-controls .left-group{display:flex!important;flex-wrap:nowrap!important;align-items:center!important;gap:8px!important;min-width:0!important}
      .container:has(.login-card) .top-controls .right-group{display:flex!important;flex:0 0 auto!important}
      .container:has(.login-card) .top-controls a,
      .container:has(.login-card) .top-controls button{
        display:inline-flex!important;align-items:center!important;justify-content:center!important;white-space:nowrap!important;
        min-height:38px!important;padding:8px 11px!important;border-radius:11px!important;font-size:10px!important;
      }
      .container:has(.login-card) .top-controls .blog-btn{
        color:${primary}!important;background:color-mix(in srgb,${primary} 9%,#fff)!important;
        border:1px solid color-mix(in srgb,${primary} 22%,#dbe5ed)!important;box-shadow:none!important;
      }
      .container:has(.login-card) .top-controls a:hover,
      .container:has(.login-card) .top-controls button:hover{border-color:${gold}!important}
      .container:has(.login-card) .footer{border-top-color:${secondary}25!important}
      .container:has(.login-card) .footer-link:hover{color:${secondary}!important}
      /* Mobile institution identity sits on a light header surface: use readable dark text. */
      @media(max-width:900px){
        .container:has(.login-card) .logo-wrapper .college-name,
        .container:has(.login-card) .mobile-header .college-name{color:${primary}!important;text-shadow:none!important}
        .container:has(.login-card) .logo-wrapper .cn-login-school-code,
        .container:has(.login-card) .mobile-header .cn-login-school-code{color:${primary}!important;opacity:1!important;text-shadow:none!important}
        .container:has(.login-card) .logo-wrapper .cn-powered-by,
        .container:has(.login-card) .mobile-header .college-tagline{color:${secondary}!important;opacity:1!important;text-shadow:none!important}
      }
      @media(max-width:560px){
        .container:has(.login-card) .top-controls{gap:6px!important}
        .container:has(.login-card) .top-controls .left-group{gap:6px!important}
        .container:has(.login-card) .top-controls a,
        .container:has(.login-card) .top-controls button{padding:7px 8px!important;font-size:9px!important}
      }
    `;

    const initials = name.split(/\s+/).filter(Boolean).slice(0, 2).map(part => part[0]).join("").toUpperCase();
    const logoImages = document.querySelectorAll(
      ".logo-wrapper .logo img, .mobile-header .logo img, .welcome-icon.logo-welcome img, .nchsm-loading-logo img"
    );
    logoImages.forEach(function (img) {
      if (institution.logo_url && /^https:\/\//i.test(institution.logo_url)) {
        img.src = institution.logo_url;
        img.alt = name + " logo";
        img.hidden = false;
      } else {
        const holder = img.parentElement;
        if (!holder) return;
        const monogram = document.createElement("span");
        monogram.textContent = initials || "IN";
        monogram.setAttribute("aria-label", name + " initials");
        monogram.style.cssText = "display:grid;place-items:center;width:100%;height:100%;border-radius:inherit;background:"+primary+";color:#fff;font-weight:800;font-size:clamp(17px,3vw,25px);letter-spacing:.04em;";
        holder.replaceChildren(monogram);
        holder.style.background = "#fff";
        holder.style.overflow = "hidden";
      }
    });

    document.querySelectorAll(".logo-wrapper .college-name, .mobile-header .college-name").forEach(function (heading) {
      heading.textContent = name;
      heading.style.color = window.matchMedia("(max-width: 900px)").matches ? primary : "#fff";
      heading.style.maxWidth = "min(100%, 520px)";
      heading.style.overflowWrap = "anywhere";
      let codeLabel = heading.parentElement && heading.parentElement.querySelector(".cn-login-school-code");
      if (!codeLabel) {
        codeLabel = document.createElement("small");
        codeLabel.className = "cn-login-school-code";
        heading.insertAdjacentElement("afterend", codeLabel);
      }
      codeLabel.textContent = schoolCode ? "School Code: " + schoolCode : "";
      codeLabel.style.cssText = "display:block;margin-top:5px;color:"+(window.matchMedia("(max-width: 900px)").matches?primary:"#fff")+";font-size:11px;font-weight:700;letter-spacing:.08em;opacity:1";
    });
    document.querySelectorAll(".mobile-header .college-tagline").forEach(function (tagline) {
      tagline.textContent = "Powered by Campus Nexus";
    });

    const motto = document.querySelector(".logo-wrapper .motto");
    if (motto) {
      const address = [institution.physical_address, institution.postal_address].filter(Boolean).join(" · ");
      motto.textContent = address || "Institution learning portal";
      let powered = document.querySelector(".logo-wrapper .cn-powered-by");
      if (!powered) {
        powered = document.createElement("small");
        powered.className = "cn-powered-by";
        motto.insertAdjacentElement("afterend", powered);
      }
      powered.textContent = "Powered by Campus Nexus";
      powered.style.cssText = "display:block;margin-top:7px;font-size:10px;font-weight:600;letter-spacing:.08em;color:"+(window.matchMedia("(max-width: 900px)").matches?secondary:"rgba(255,255,255,.82)");
    }

    const welcome = document.querySelector(".welcome-section h2");
    if (welcome) welcome.textContent = "Your Future in Healthcare Starts Here.";

    const tagline = document.querySelector(".welcome-section .tagline");
    if (tagline) tagline.textContent = "Learn, collaborate, grow and prepare to make a difference in healthcare.";
    const loginSubtitle = document.querySelector(".welcome-subtitle");
    if (loginSubtitle) loginSubtitle.textContent = "Sign in to access " + identity;
    const loadingText = document.getElementById("nchsmLoadingText");
    if (loadingText) loadingText.textContent = "Securely verifying your " + identity + " account. Please wait.";
    const loadingTitle = document.querySelector(".nchsm-loading-title");
    if (loadingTitle) loadingTitle.innerHTML = "Signing you <span>in…</span>";

    const pageTitle = identity + " | Secure Sign In";
    document.title = pageTitle;

    const footerBrand = document.querySelector(".footer .copyright");
    if (footerBrand) footerBrand.textContent = "© " + new Date().getFullYear() + " " + name;

    const brandLabel = document.querySelector(".login-card h1, .login-card h2, .login-panel h1, .login-panel h2");
    if (brandLabel && /campus nexus/i.test(brandLabel.textContent)) {
      brandLabel.textContent = "Welcome Back";
    }

    console.info("[Campus Nexus] Institution branding applied:", identity);
  }

  async function loadBranding() {
    try {
      // Reuse the institution record verified by the mandatory school-code gate.
      let verified = null;
      try {
        const raw = sessionStorage.getItem("campus_nexus_institution_context");
        verified = raw ? JSON.parse(raw) : null;
      } catch (_) {}
      if (!verified?.institution_id || !verified?.school_code ||
          String(verified.school_code).trim().toLowerCase() !== String(code).trim().toLowerCase()) {
        throw new Error("The verified institution context is unavailable. Return to the school-code step and verify again.");
      }
      applyBranding(verified);
    } catch (error) {
      console.error("[Campus Nexus] Institution branding could not be loaded:", error);
      document.documentElement.dataset.institutionBrandingError = "true";
    }
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", loadBranding, { once: true });
  } else {
    loadBranding();
  }
})();