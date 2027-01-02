/* ID card look + fixes for the Campus Nexus school gate. Load AFTER the gate script. */
(function () {
  "use strict";
  function apply() {
    const $ = id => document.getElementById(id);
    const gate = $("cnSchoolGate");
    if (!gate || $("cnIdCardStyles")) return;
    const G = "#cnSchoolGate#cnSchoolGate";
    const css = document.createElement("style");
    css.id = "cnIdCardStyles";
    css.textContent = `
${G}{background:radial-gradient(circle at 50% 30%,#0d47b5,transparent 65%),#061640;font-family:'Bricolage Grotesque',system-ui,sans-serif}
${G}:before,${G}:after,${G} .trust,${G} .powered,${G} .help-heading{display:none}
${G} .shell{max-width:400px;margin:auto;transform-origin:50% -98px;animation:cnSwing 1.6s ease-out}
@keyframes cnSwing{0%{transform:rotate(7deg)}30%{transform:rotate(-4deg)}55%{transform:rotate(2deg)}80%{transform:rotate(-1deg)}}
${G} .shell:before{content:"";width:30px;height:74px;flex:none;margin-top:-24px;background:repeating-linear-gradient(135deg,#f5c52b 0 8px,#e0ac10 8px 16px)}
${G} .shell:after{content:"";position:absolute;top:50px;width:52px;height:24px;border:5px solid #c9d3e6;border-radius:8px}
${G} .brand{width:100%;margin:0;padding:28px 22px 18px;justify-content:flex-start;gap:12px;background:#061640;border-radius:26px 26px 0 0;border-bottom:6px solid #f5c52b;text-shadow:none}
${G} .brand img{width:54px;height:54px;background:#fff;border-radius:14px;padding:4px}
${G} .brand-name{font-size:23px;letter-spacing:0;line-height:1.1}
${G} .brand small{font-size:13px;letter-spacing:0;text-transform:none;margin-top:3px}
${G} .card{padding:22px;border-radius:0 0 26px 26px}
${G} h1{font-size:34px;line-height:1.05}
${G} .intro{margin-bottom:0}
${G} label,${G} .entry .building,${G} .school,${G} .loader,${G} #cnGateVerify,${G} .card:has(.status.error) .loader{display:none}
${G} .card:has(.status.error) #cnGateVerify{display:block;min-height:50px;margin-top:8px}
${G} .entry{position:relative;height:auto;margin:20px 0 0;padding:0;border:0;box-shadow:none;background:none;justify-content:center;gap:12px}
${G} .entry span.cell{width:74px;height:86px;border-radius:16px;background:#eef2fb;border:2px solid #cfd9ee;color:#061640;font-size:44px;font-weight:800;line-height:82px}
${G} .entry span.on{border-color:#0a46b8;background:#fff}
${G} .entry:focus-within span.next{border-color:#f5c52b;box-shadow:0 0 0 4px #f5c52b55}
${G} .entry input{position:absolute;inset:0;width:100%;opacity:0;font-size:16px}
${G} .portal-heading{text-align:center;font-size:34px}
${G} .portal-heading:before{content:"School verified";display:table;margin:0 auto 10px;border:3px solid #0d7a52;color:#0d7a52;border-radius:10px;padding:2px 14px;font-size:16px;transform:rotate(-5deg)}
${G} .portal-subheading,${G} .portal-choice-icon,${G} .portal-choice h3,${G} .portal-choice p{display:none}
${G} .portal-grid{grid-template-columns:1fr;gap:10px}
${G} .portal-choice{padding:0;border:0;box-shadow:none;background:none}
${G} .portal-action{margin:0;padding:12px 16px;text-align:left;border-radius:14px;font-size:17px;background:var(--cn-gate-primary,#0a46b8)}
${G} .portal-action:after{display:block;font-size:13px;font-weight:400;opacity:.85}
${G} [data-portal=academic]:after{content:"Courses, materials and assignments"}
${G} [data-portal=exams]:after{content:"Online exams and assessments"}
${G} [data-portal=admissions]:after{content:"Apply and send your documents"}
${G} #cnGateChange{display:none;min-height:40px;margin-top:12px;background:none;border:0;box-shadow:none;color:#0a46b8;font-size:14px;text-decoration:underline}
${G} .verified-card #cnGateForm,${G} .verified-card .intro,${G} .verified-card #cnGateTitle{display:none}
${G} .verified-card #cnGateChange{display:block}
${G} .help{display:flex;flex-wrap:wrap;justify-content:center;gap:8px;margin-top:22px}
${G} button.help-item{width:auto;min-height:0;display:block;padding:9px 14px;border-radius:99px;background:#ffffff1a;border:1px solid #ffffff40;color:#fff}
${G} .help-item strong{color:#fff;font-size:14px}
${G} .help-item .help-icon,${G} .help-item small,${G} .help-item i{display:none}
@media(prefers-reduced-motion:reduce){${G} .shell{animation:none}}`;
    document.head.append(css);

    const font = document.createElement("link");
    font.rel = "stylesheet";
    font.href = "https://fonts.googleapis.com/css2?family=Bricolage+Grotesque:opsz,wght@12..96,400;12..96,700;12..96,800&display=swap";
    document.head.append(font);
    const help = gate.querySelector(".help"), shell = gate.querySelector(".shell");
    shell.append(help);
    const name = gate.querySelector(".brand-name"), sub = gate.querySelector(".brand small"), mark = gate.querySelector(".brand img");
    const first = [name.innerHTML, mark.getAttribute("src")];
    sub.textContent = "Your campus. One secure login.";
    $("cnGateTitle").textContent = "Where do you study?";
    gate.querySelector(".intro").textContent = "Type your 3-digit institution code.";
    gate.querySelector(".portal-heading").textContent = "Where to?";
    const card = gate.querySelector(".card");
    const input = $("cnGateCode"), picker = $("cnGatePortalPicker"), loader = $("cnGateLoader");
    const change = document.createElement("button");
    change.type = "button"; change.id = "cnGateChange"; change.textContent = "Change school";
    card.append(change);
    const entry = gate.querySelector(".entry");
    const cells = [0, 1, 2].map(() => { const c = document.createElement("span"); c.className = "cell"; entry.insertBefore(c, $("cnGateCode")); return c; });
    const draw = () => {
      const v = $("cnGateCode").value;
      cells.forEach((c, i) => { c.textContent = v[i] || ""; c.className = "cell" + (v[i] ? " on" : "") + (i === Math.min(v.length, 2) ? " next" : ""); });
    };
    $("cnGateCode").addEventListener("input", () => {
      draw();
      if ($("cnGateCode").value.length === 3) $("cnGateForm").requestSubmit();
    });
    $("cnGateCode").setAttribute("aria-label", "Institution code");
    draw();
    change.addEventListener("click", () => {
      input.value = ""; input.dispatchEvent(new Event("input")); input.focus();
    });

    // Fix 2: clear the previous school's colours when the code changes.
    const vars = ["--cn-gate-primary","--cn-gate-secondary","--nchsm-navy","--institution-primary","--institution-secondary",
      ...[1,2,3,4,5,6].map(n => "--cn-institution-color-" + n)];
    input.addEventListener("input", () => {
      gate.style.background = "";
      vars.forEach(v => { document.documentElement.style.removeProperty(v); gate.style.removeProperty(v); });
    });

    // Fix 1: lock the code while it is being checked.
    new MutationObserver(() => { const busy = loader.classList.contains("busy");
      input.readOnly = busy;
      if (busy) $("cnGateStatus").textContent = "Checking your school…"; })
      .observe(loader, { attributes: true, attributeFilter: ["class"] });

    // Show the school's name on the card. Fix 4: expand short colours like #abc.
    const long = c => c.trim().replace(/^#(.)(.)(.)$/, "#$1$1$2$2$3$3");
    new MutationObserver(() => {
      const ok = picker.classList.contains("show");
      card.classList.toggle("verified-card", ok);
      sub.textContent = ok ? $("cnGateCodeLabel").textContent : "Your campus. One secure login.";
      if (!ok) { name.innerHTML = first[0]; mark.src = first[1]; return; }
      name.textContent = $("cnGateName").textContent;
      const school = $("cnGateLogo").querySelector("img");
      if (school) mark.src = school.src;
      const p = long(gate.style.getPropertyValue("--cn-gate-primary"));
      const s = long(gate.style.getPropertyValue("--cn-gate-secondary"));
      gate.style.background = "linear-gradient(135deg," + p + "ed," + s + "e8)";
    }).observe(picker, { attributes: true, attributeFilter: ["class"] });

    // Fix 5: Escape closes help, and Tab stays inside it.
    document.addEventListener("keydown", e => {
      const d = $("cnGateHelpDialog");
      if (!d || !d.classList.contains("open")) return;
      if (e.key === "Escape") $("cnGateHelpClose").click();
      if (e.key !== "Tab") return;
      const items = [...d.querySelectorAll("button, a[href]")];
      const i = items.indexOf(document.activeElement);
      e.preventDefault();
      items[(i + (e.shiftKey ? -1 : 1) + items.length) % items.length].focus();
    });
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", apply, { once: true });
  else apply();
})();
