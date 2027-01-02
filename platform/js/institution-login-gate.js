// Deployment trigger: login page and login-script updates must publish with this gate.
/* Mandatory school-code gate for Campus Nexus shared login. */
(function () {
  "use strict";
  // Prevent duplicate gate instances and duplicate institution-code RPCs
  // when the login shell or native app injects this script more than once.
  if (window.__campusNexusInstitutionLoginGateLoaded) return;
  window.__campusNexusInstitutionLoginGateLoaded = true;
  const SUPABASE_URL = "https://irahplkvocaakjxuisto.supabase.co";
  const KEY = "sb_publishable_5Cg5FFudf03UnmOXGNGMHQ_uK9S-uQX";
  const $ = id => document.getElementById(id);
  let selected = null, busy = false, autoContinueAfterVerify = false, autoContinueProduct = "academic";

  function mount() {
    if ($("cnSchoolGate")) return;
    const css = document.createElement("style");
    css.id = "cnSchoolGateStyles";
    css.textContent = `
      #cnSchoolGate{position:fixed;inset:0;z-index:2147483000;display:grid;place-items:center;overflow:auto;padding:max(24px,env(safe-area-inset-top)) 20px max(24px,env(safe-area-inset-bottom));background:radial-gradient(ellipse at 8% 8%,rgba(39,104,220,.28),transparent 32%),radial-gradient(ellipse at 94% 90%,rgba(245,197,43,.14),transparent 32%),linear-gradient(145deg,#071B50 0%,#073B9A 58%,#06163e 100%);font-family:Inter,system-ui,sans-serif}
      #cnSchoolGate:before{content:"";position:absolute;inset:0;pointer-events:none;background:linear-gradient(130deg,transparent 0 12%,rgba(0,216,220,.13) 12.2%,transparent 12.8% 100%),radial-gradient(ellipse at 50% 100%,rgba(0,216,220,.13),transparent 55%)}
      #cnSchoolGate:after{content:"";position:absolute;left:-8%;right:-8%;bottom:-7%;height:28%;z-index:0;pointer-events:none;background:linear-gradient(0deg,rgba(0,20,42,.38),transparent),url("/images/campus-nexus-original-logo.webp?v=1") center 52%/min(42vw,340px) auto no-repeat;opacity:.07;filter:blur(1px)}
      #cnSchoolGate *{box-sizing:border-box}
      #cnSchoolGate .shell{position:relative;z-index:1;width:min(100%,900px);display:flex;flex-direction:column;align-items:center}
      #cnSchoolGate .brand{display:flex;align-items:center;justify-content:center;gap:16px;margin:0 0 28px;color:#fff;text-shadow:0 2px 18px rgba(0,0,0,.18)}
      #cnSchoolGate .brand img{width:86px;height:86px;object-fit:contain;filter:drop-shadow(0 5px 12px #0003)}
      #cnSchoolGate .brand-name{font-size:clamp(30px,4vw,46px);font-weight:850;letter-spacing:-1.7px;line-height:1}
      #cnSchoolGate .brand-name span{color:#F5C52B}
      #cnSchoolGate .brand small{display:block;margin-top:9px;font-size:11px;letter-spacing:3.5px;font-weight:750;text-transform:uppercase;color:#d4e9ef}
      #cnSchoolGate .layout{width:100%;display:grid;grid-template-columns:minmax(0,1fr);gap:18px;align-items:center}
      #cnSchoolGate .card{width:100%;max-width:760px;margin:0 auto;padding:clamp(30px,5vw,58px);border:1px solid rgba(255,255,255,.92);border-radius:36px;background:linear-gradient(145deg,#fff 0%,#fbfaf6 100%);box-shadow:0 28px 80px rgba(0,20,45,.25),inset 0 1px 0 #fff;text-align:center}
      #cnSchoolGate h1{margin:0 0 12px;color:#20312f;font-size:clamp(30px,4.2vw,44px);font-weight:850;letter-spacing:-1.5px;line-height:1.12}
      #cnSchoolGate h1 span{color:#073B9A}
      #cnSchoolGate .intro{max-width:500px;margin:0 auto 34px;color:#65736d;font-size:clamp(15px,2vw,20px);line-height:1.5}
      #cnSchoolGate label{display:block;width:100%;margin:0 0 10px;text-align:left;color:#263b37;font-size:15px;font-weight:800}
      #cnSchoolGate .entry{display:flex;align-items:center;gap:16px;width:100%;height:76px;padding:0 23px;border:2px solid #073B9A;border-radius:20px;background:#fff;box-shadow:0 0 0 4px rgba(11,154,167,.07)}
      #cnSchoolGate .entry:focus-within{border-color:#F5C52B;box-shadow:0 0 0 5px rgba(245,197,43,.16)}
      #cnSchoolGate .entry .building{font-size:27px;color:#073B9A}
      #cnSchoolGate .entry input{width:100%;height:100%;min-width:0;border:0;outline:0;background:transparent;color:#20312f;font:700 24px Inter,system-ui,sans-serif;letter-spacing:.16em}
      #cnSchoolGate .entry input::placeholder{color:#9aaaba;letter-spacing:0;font-size:16px;font-weight:500}
      #cnSchoolGate button{width:100%;min-height:68px;margin-top:24px;border:0;border-radius:20px;background:linear-gradient(110deg,#073B9A 0%,#0b4fc4 100%);color:#fff;font:800 21px Inter,system-ui,sans-serif;cursor:pointer;box-shadow:0 12px 28px rgba(7,59,154,.28);transition:transform .2s,filter .2s}
      #cnSchoolGate button:hover{transform:translateY(-2px);filter:brightness(1.05)}
      #cnSchoolGate button:disabled{opacity:.72;cursor:wait;transform:none}
      #cnSchoolGate .status{min-height:20px;margin:14px 0 0;color:#65736d;font-size:13px;line-height:1.5}
      #cnSchoolGate .status.error{color:#b42318}
      #cnSchoolGate .school{display:none;align-items:center;gap:12px;margin-top:18px;padding:13px;border:1px solid #dce7ef;border-radius:14px;text-align:left;background:#f8fbfd}
      #cnSchoolGate .school.show{display:flex}
      #cnSchoolGate .school img,#cnSchoolGate .school .monogram{width:48px;height:48px;flex:0 0 48px;border-radius:10px;object-fit:contain;background:#fff;padding:4px}
      #cnSchoolGate .school strong{display:block;color:#20312f;font-size:13px;line-height:1.35}
      #cnSchoolGate .school small{display:block;margin-top:4px;color:#64748b;font-size:10px}
      #cnSchoolGate .portal-options{display:none;margin-top:24px;text-align:left}
      #cnSchoolGate .portal-options.show{display:block}
      #cnSchoolGate .portal-heading{margin:0;color:#20312f;font-size:18px;font-weight:850;letter-spacing:-.4px}
      #cnSchoolGate .portal-subheading{margin:5px 0 14px;color:#64748b;font-size:12px}
      #cnSchoolGate .portal-grid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:12px}
      #cnSchoolGate .portal-choice{min-width:0;padding:17px;border:1px solid #dce6ef;border-radius:17px;background:#fff;box-shadow:0 8px 22px rgba(15,35,65,.06)}
      #cnSchoolGate .portal-choice-icon{display:grid;place-items:center;width:38px;height:38px;border-radius:12px;background:#edf2fb;color:#073B9A;font-size:23px;font-weight:800}
      #cnSchoolGate .portal-choice h3{margin:12px 0 6px;color:#20312f;font-size:15px;font-weight:850}
      #cnSchoolGate .portal-choice p{min-height:52px;margin:0;color:#64748b;font-size:11px;line-height:1.6}
      #cnSchoolGate .portal-action{min-height:44px;margin-top:14px;padding:9px 12px;border-radius:11px;background:linear-gradient(135deg,var(--cn-gate-primary,#073B9A),var(--cn-gate-secondary,#071B50));font-size:11px;font-weight:800;box-shadow:none}
      #cnSchoolGate .portal-action:disabled{opacity:.65}
      #cnSchoolGate .loader{display:none;align-items:center;justify-content:center;flex-direction:column;gap:9px;margin:18px auto 0;padding:17px 14px;width:100%;max-width:360px;border:1px solid #d9e8ee;border-radius:18px;background:linear-gradient(145deg,#f7fcff,#eef8fa);color:#263b37;text-align:center}
      #cnSchoolGate .loader.busy,#cnSchoolGate .loader.verified{display:flex}
      #cnSchoolGate .loader .spinner{width:48px;height:48px;border:5px solid #d9e2f2;border-top-color:#F5C52B;border-right-color:#073B9A;border-radius:50%;animation:cnGateSpin .8s linear infinite;box-shadow:0 0 0 5px rgba(7,139,153,.07)}
      #cnSchoolGate .loader .loader-mark{display:none;place-items:center;width:48px;height:48px;border-radius:50%;background:#e2f5ec;color:#12805c;font-size:28px;font-weight:900}
      #cnSchoolGate .loader strong{font-size:15px;font-weight:850}
      #cnSchoolGate .loader>span:last-child{font-size:12px;color:#607487}
      #cnSchoolGate .loader.verified .spinner{display:none}
      #cnSchoolGate .loader.verified .loader-mark{display:grid;color:#12805c}
      @keyframes cnGateSpin{to{transform:rotate(360deg)}}
      #cnSchoolGate .powered{margin:25px 0 0;color:#fff;font-size:15px;text-align:center;text-shadow:0 2px 12px #001b2d}
      #cnSchoolGate .powered strong{font-weight:850}
      #cnSchoolGate .trust{display:flex;align-items:center;justify-content:center;gap:10px;margin-top:20px;color:#fff;font-size:14px;font-weight:600;text-shadow:0 2px 12px #001b2d}
      #cnSchoolGate .trust-mark{display:grid;place-items:center;width:30px;height:30px;border:2px solid rgba(255,255,255,.85);border-radius:50%;font-size:16px}
      #cnSchoolGate .help-heading{display:flex;align-items:center;justify-content:space-between;gap:12px;margin:28px 2px 12px;text-align:left}
      #cnSchoolGate .help-heading span{color:#071B50;font-size:11px;font-weight:850;letter-spacing:1.5px}
      #cnSchoolGate .help-heading small{color:#718096;font-size:11px}
      #cnSchoolGate .help{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:12px;margin-top:0}
      #cnSchoolGate button.help-item{position:relative;width:100%;min-width:0;min-height:138px;margin:0;padding:16px 12px 14px;display:flex;flex-direction:column;align-items:flex-start;justify-content:flex-start;gap:7px;border:1px solid #e0e7f1;border-radius:19px;background:linear-gradient(145deg,#fff,#f8faff);color:#071B50;box-shadow:0 8px 22px rgba(7,27,80,.045);font:700 13px Inter,system-ui,sans-serif;text-align:left;cursor:pointer;transition:transform .2s,border-color .2s,box-shadow .2s,background .2s}
      #cnSchoolGate button.help-item:hover,#cnSchoolGate button.help-item:focus-visible{transform:translateY(-3px);border-color:#9eb5dc;background:#fff;box-shadow:0 15px 28px rgba(7,27,80,.11);outline:none}
      #cnSchoolGate .help-item .help-icon{display:grid;place-items:center;width:38px;height:38px;margin-bottom:4px;border:1px solid #dce6f7;border-radius:12px;background:linear-gradient(145deg,#edf3ff,#fff);color:#073B9A;font-size:23px;font-weight:800}
      #cnSchoolGate .help-item strong{color:#071B50;font-size:13px;font-weight:850;line-height:1.3}
      #cnSchoolGate .help-item small{color:#718096;font-size:10px;font-weight:550;line-height:1.4}
      #cnSchoolGate .help-item i{position:absolute;right:13px;top:23px;color:#c49a19;font-size:17px;font-style:normal}
      #cnGateHelpDialog .dialog-card{border-radius:25px;border-color:#dfe7f2;background:linear-gradient(145deg,#fff,#f8faff)}
      #cnGateHelpDialog h2{color:#071B50}
      #cnGateHelpDialog .dialog-actions a{transition:transform .18s,filter .18s}
      #cnGateHelpDialog .dialog-actions a:hover{transform:translateY(-1px);filter:brightness(1.05)}
      #cnGateHelpDialog .dialog-close:focus-visible{outline:3px solid rgba(7,59,154,.22);outline-offset:2px}
      @media(max-width:700px){
        #cnSchoolGate .help-heading{align-items:flex-start;flex-direction:column;gap:4px;margin-top:22px}
        #cnSchoolGate .help{grid-template-columns:1fr;gap:9px}
        #cnSchoolGate button.help-item{min-height:72px;padding:11px 44px 11px 12px;display:grid;grid-template-columns:42px minmax(0,1fr);grid-template-rows:auto auto;column-gap:11px;row-gap:3px;align-items:center}
        #cnSchoolGate .help-item .help-icon{grid-row:1/3;width:40px;height:40px;margin:0}
        #cnSchoolGate .help-item strong{align-self:end;font-size:12px}
        #cnSchoolGate .help-item small{align-self:start;font-size:10px}
        #cnSchoolGate .help-item i{right:15px;top:26px}
      }
      #cnSchoolGate .help-item{display:flex;align-items:center;justify-content:center;gap:9px;min-height:66px;padding:10px;border:1px solid #cbddea;border-radius:16px;background:#fbfdff;color:#173b56;font-size:13px;font-weight:700}
      #cnSchoolGate .help-item span{color:#078b99;font-size:22px}
      #cnSchoolGate .loader{display:none}
      @media(max-width:700px){
        #cnSchoolGate{padding:max(24px,calc(env(safe-area-inset-top) + 18px)) 14px max(24px,env(safe-area-inset-bottom));align-content:center}
        #cnSchoolGate:after{height:23%;background-size:72vw auto;opacity:.06}
        #cnSchoolGate .shell{width:100%;max-width:480px}
        #cnSchoolGate .brand{width:100%;justify-content:center;gap:12px;margin:0 0 27px}
        #cnSchoolGate .brand img{width:66px;height:66px}
        #cnSchoolGate .brand-name{font-size:clamp(28px,7vw,36px);letter-spacing:-1.1px}
        #cnSchoolGate .brand small{font-size:8px;letter-spacing:2.3px;margin-top:7px}
        #cnSchoolGate .card{padding:30px 21px 28px;border-radius:30px}
        #cnSchoolGate h1{font-size:clamp(27px,7.1vw,34px);letter-spacing:-1px}
        #cnSchoolGate .intro{margin:0 auto 26px;font-size:15px}
        #cnSchoolGate label{font-size:14px;margin-bottom:10px}
        #cnSchoolGate .entry{height:64px;padding:0 17px;border-radius:16px}
        #cnSchoolGate .entry .building{font-size:24px}
        #cnSchoolGate .entry input{font-size:21px}
        #cnSchoolGate button{min-height:60px;margin-top:20px;border-radius:16px;font-size:18px}
        #cnSchoolGate .help{gap:8px;margin-top:25px}
        #cnSchoolGate .help-item{flex-direction:column;gap:5px;min-height:82px;padding:9px 5px;text-align:center;font-size:11px}
        #cnSchoolGate .help-item span{font-size:21px}
        #cnSchoolGate .trust{margin-top:19px;font-size:12px}
        #cnSchoolGate .powered{margin-top:12px;font-size:12px}
        #cnSchoolGate .school{border-radius:15px;background:#f8fafc}
        #cnSchoolGate .portal-grid{grid-template-columns:1fr}
        #cnSchoolGate .portal-choice p{min-height:0}
      }
      @media(max-height:740px) and (max-width:700px){
        #cnSchoolGate{align-content:start}
        #cnSchoolGate .brand{margin-bottom:18px}
        #cnSchoolGate .brand img{width:52px;height:52px}
        #cnSchoolGate .card{padding:23px 18px}
        #cnSchoolGate .intro{margin-bottom:18px}
        #cnSchoolGate .help{margin-top:18px}
        #cnSchoolGate .trust{margin-top:14px}
      }
      /* Premium Campus Nexus finish: disciplined navy, royal blue and gold. */
      #cnSchoolGate:before{background:radial-gradient(ellipse at 18% 8%,rgba(255,255,255,.07),transparent 34%),radial-gradient(ellipse at 85% 82%,rgba(245,197,43,.10),transparent 38%),linear-gradient(125deg,transparent 0 48%,rgba(255,255,255,.035) 48.2%,transparent 48.7%)}
      #cnSchoolGate .brand{gap:17px;margin-bottom:30px}
      #cnSchoolGate .brand img{width:88px;height:88px;filter:drop-shadow(0 10px 22px rgba(0,0,0,.24))}
      #cnSchoolGate .brand-name{font-size:clamp(32px,4.5vw,48px);letter-spacing:-1.9px}
      #cnSchoolGate .brand-name span{color:#F5C52B}
      #cnSchoolGate .brand small{color:#dce6f7;letter-spacing:3px}
      #cnSchoolGate .card{border:1px solid rgba(255,255,255,.82);border-radius:32px;background:linear-gradient(145deg,#fff 0%,#f8faff 100%);box-shadow:0 32px 90px rgba(0,10,38,.34),0 8px 24px rgba(5,25,70,.12),inset 0 1px 0 #fff}
      #cnSchoolGate h1{color:#071B50;letter-spacing:-1.7px}
      #cnSchoolGate h1 span{color:#073B9A}
      #cnSchoolGate .intro{color:#5d6b80}
      #cnSchoolGate label{color:#142b55;letter-spacing:.01em}
      #cnSchoolGate .entry{border:1.5px solid #c8d4e8;border-radius:16px;box-shadow:0 5px 18px rgba(7,27,80,.045);transition:border-color .2s,box-shadow .2s}
      #cnSchoolGate .entry:focus-within{border-color:#073B9A;box-shadow:0 0 0 4px rgba(7,59,154,.10),0 8px 22px rgba(7,27,80,.07)}
      #cnSchoolGate .entry .building{color:#073B9A}
      #cnSchoolGate .entry input{color:#071B50;letter-spacing:.12em}
      #cnSchoolGate button:not(.portal-action){background:linear-gradient(110deg,#073B9A 0%,#164db0 100%);border:1px solid rgba(255,255,255,.16);box-shadow:0 12px 26px rgba(7,59,154,.24),inset 0 1px 0 rgba(255,255,255,.16)}
      #cnSchoolGate button:not(.portal-action):hover{filter:brightness(1.08);box-shadow:0 16px 30px rgba(7,59,154,.30)}
      #cnSchoolGate .loader{border-color:#e0e6f0;background:linear-gradient(145deg,#fff,#f3f6fc);box-shadow:0 8px 24px rgba(7,27,80,.07)}
      #cnSchoolGate .loader .spinner{border-color:#dce4f1;border-top-color:#F5C52B;border-right-color:#073B9A;box-shadow:0 0 0 5px rgba(7,59,154,.06)}
      #cnSchoolGate .school{border-color:#dce4f1;background:#f7f9fd}
      #cnSchoolGate .portal-choice{border-color:#e0e6f0;box-shadow:0 8px 24px rgba(7,27,80,.055)}
      #cnSchoolGate .portal-choice-icon{background:#edf2fb;color:#073B9A}
      #cnSchoolGate .portal-action{background:linear-gradient(135deg,var(--cn-gate-primary,#073B9A),var(--cn-gate-secondary,#071B50))}
      #cnSchoolGate .brand.is-school .brand-name{font-size:clamp(20px,3vw,30px);letter-spacing:-.5px;line-height:1.2;max-width:460px}
      #cnSchoolGate .help-item{border-color:#dce4f1;background:#fff;color:#142b55;transition:transform .18s,border-color .18s,box-shadow .18s}
      #cnSchoolGate .help-item span{color:#073B9A}
      #cnSchoolGate .loader.busy,#cnSchoolGate .loader.verified{display:flex}
      #cnSchoolGate button.help-item{width:100%;min-height:82px;margin:0;padding:14px 10px;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:8px;border:1px solid #dce4f1;border-radius:16px;background:#fff;color:#142b55;box-shadow:0 5px 16px rgba(7,27,80,.035);font:700 13px Inter,system-ui,sans-serif;line-height:1.3;text-align:center;cursor:pointer}
      #cnSchoolGate button.help-item:hover,#cnSchoolGate button.help-item:focus-visible{transform:translateY(-2px);border-color:#073B9A;box-shadow:0 10px 22px rgba(7,27,80,.10);outline:none}
      #cnSchoolGate .help-item strong{font-weight:750}
      #cnGateHelpDialog{position:fixed;inset:0;z-index:2147483001;display:none;place-items:center;padding:20px;background:rgba(3,13,38,.62);backdrop-filter:blur(7px)}
      #cnGateHelpDialog.open{display:grid}
      #cnGateHelpDialog .dialog-card{position:relative;width:min(100%,440px);padding:25px;border:1px solid #e2e8f0;border-radius:24px;background:#fff;box-shadow:0 28px 80px rgba(0,0,0,.28);color:#071B50}
      #cnGateHelpDialog h2{margin:0 34px 10px 0;font-size:22px;letter-spacing:-.5px}
      #cnGateHelpDialog p{margin:0;color:#5d6b80;font-size:14px;line-height:1.65}
      #cnGateHelpDialog .dialog-actions{display:grid;gap:10px;margin-top:20px}
      #cnGateHelpDialog a{display:flex;align-items:center;justify-content:center;min-height:46px;padding:11px 14px;border-radius:12px;background:#073B9A;color:#fff;font-size:13px;font-weight:750;text-decoration:none}
      #cnGateHelpDialog a.secondary{border:1px solid #dce4f1;background:#f5f7fb;color:#142b55}
      #cnGateHelpDialog .dialog-close{position:absolute;right:0;top:-5px;width:36px;min-height:36px;margin:0;border:1px solid #e2e8f0;border-radius:50%;background:#f5f7fb;color:#071B50;font-size:20px;box-shadow:none}
      @media(max-width:700px){#cnSchoolGate button.help-item{min-height:82px;padding:9px 5px;border-radius:14px;font-size:11px}}
      #cnSchoolGate .trust-mark{border-color:#F5C52B;color:#F5C52B}
      #cnSchoolGate .powered strong{color:#F5C52B}
      @media(max-width:700px){
        #cnSchoolGate .brand{margin-bottom:22px}
        #cnSchoolGate .brand img{width:64px;height:64px}
        #cnSchoolGate .card{padding:27px 20px 25px;border-radius:26px}
        #cnSchoolGate h1{letter-spacing:-1.1px}
        #cnSchoolGate .entry{height:62px}
        #cnSchoolGate .help-item{border-radius:14px}
      }
      /* Final responsive overrides for the help cards. */
      #cnSchoolGate .help-heading{display:flex;align-items:center;justify-content:space-between;gap:12px;margin:28px 2px 12px;text-align:left}
      #cnSchoolGate .help-heading span{color:#071B50;font-size:11px;font-weight:850;letter-spacing:1.5px}
      #cnSchoolGate .help-heading small{color:#718096;font-size:11px}
      #cnSchoolGate button.help-item{position:relative;width:100%;min-width:0;min-height:138px;margin:0;padding:16px 12px 14px;display:flex;flex-direction:column;align-items:flex-start;justify-content:flex-start;gap:7px;border:1px solid #e0e7f1;border-radius:19px;background:linear-gradient(145deg,#fff,#f8faff);color:#071B50;box-shadow:0 8px 22px rgba(7,27,80,.045);font:700 13px Inter,system-ui,sans-serif;text-align:left;cursor:pointer;transition:transform .2s,border-color .2s,box-shadow .2s,background .2s}
      #cnSchoolGate button.help-item:hover,#cnSchoolGate button.help-item:focus-visible{transform:translateY(-3px);border-color:#9eb5dc;background:#fff;box-shadow:0 15px 28px rgba(7,27,80,.11);outline:none}
      #cnSchoolGate .help-item .help-icon{display:grid;place-items:center;width:38px;height:38px;margin-bottom:4px;border:1px solid #dce6f7;border-radius:12px;background:linear-gradient(145deg,#edf3ff,#fff);color:#073B9A;font-size:23px;font-weight:800}
      #cnSchoolGate .help-item strong{color:#071B50;font-size:13px;font-weight:850;line-height:1.3}
      #cnSchoolGate .help-item small{color:#718096;font-size:10px;font-weight:550;line-height:1.4}
      #cnSchoolGate .help-item i{position:absolute;right:13px;top:23px;color:#c49a19;font-size:17px;font-style:normal}
      @media(max-width:700px){
        #cnSchoolGate .help-heading{align-items:flex-start;flex-direction:column;gap:4px;margin-top:22px}
        #cnSchoolGate .help{grid-template-columns:1fr;gap:9px}
        #cnSchoolGate button.help-item{min-height:72px;padding:11px 44px 11px 12px;display:grid;grid-template-columns:42px minmax(0,1fr);grid-template-rows:auto auto;column-gap:11px;row-gap:3px;align-items:center}
        #cnSchoolGate .help-item .help-icon{grid-row:1/3;width:40px;height:40px;margin:0}
        #cnSchoolGate .help-item strong{align-self:end;font-size:12px}
        #cnSchoolGate .help-item small{align-self:start;font-size:10px}
        #cnSchoolGate .help-item i{right:15px;top:26px}
      }
      @media(prefers-reduced-motion:reduce){#cnSchoolGate *{transition:none!important;animation:none!important}}
    `;
    document.head.append(css);
    const gate = document.createElement("section");
    gate.id = "cnSchoolGate";
    gate.setAttribute("role","dialog");gate.setAttribute("aria-modal","true");gate.setAttribute("aria-labelledby","cnGateTitle");
    gate.innerHTML = '<div class="shell"><div class="brand"><img src="/images/campus-nexus-original-logo.webp?v=1" alt="Campus Nexus"><div><div class="brand-name">Campus <span>Nexus</span></div><small>Academic Management Platform</small></div></div><div class="layout"><div class="card"><h1 id="cnGateTitle">Your campus. <span>One secure login.</span></h1><p class="intro">Enter your institution code to access your school portal.</p><form id="cnGateForm" novalidate><label for="cnGateCode">Institution Code</label><div class="entry"><span class="building" aria-hidden="true">▥</span><input id="cnGateCode" name="school_code" type="text" inputmode="numeric" autocomplete="off" maxlength="3" pattern="[0-9]{3}" placeholder="Enter institution code" aria-describedby="cnGateStatus" required></div><button id="cnGateVerify" type="submit">Continue <span aria-hidden="true">→</span></button></form><div class="school" id="cnGateSchool"><div id="cnGateLogo"></div><div><strong id="cnGateName"></strong><small id="cnGateCodeLabel"></small></div></div><p class="status" id="cnGateStatus" role="status" aria-live="polite"></p><div class="loader" id="cnGateLoader" aria-live="polite"><span class="spinner" aria-hidden="true"></span><span class="loader-mark" id="cnGateLoaderMark" aria-hidden="true">✓</span><strong id="cnGateLoaderTitle">Verifying institution…</strong><span id="cnGateLoaderText">Please wait while we securely check your school code.</span></div><div class="portal-options" id="cnGatePortalPicker"><h2 class="portal-heading">Where would you like to go?</h2><p class="portal-subheading">Choose the service you want to access.</p><div class="portal-grid"><article class="portal-choice"><div class="portal-choice-icon">▤</div><h3>Learning Management System</h3><p>Access your courses, learning materials, assignments, lecturer tools and academic services.</p><button type="button" class="portal-action" data-portal="academic">Open LMS <span aria-hidden="true">→</span></button></article><article class="portal-choice"><div class="portal-choice-icon">✓</div><h3>Examinations</h3><p>Access secure online examinations, assessments and examination services.</p><button type="button" class="portal-action" data-portal="exams">Open Examinations <span aria-hidden="true">→</span></button></article><article class="portal-choice"><div class="portal-choice-icon">✎</div><h3>Admissions</h3><p>Apply to join this institution and submit your admission documents.</p><button type="button" class="portal-action" data-portal="admissions">Apply for Admission <span aria-hidden="true">→</span></button></article></div></div><div class="help-heading"><span>NEED A HAND?</span><small>We are here to help you get connected.</small></div><div class="help" aria-label="Help options"><button type="button" class="help-item" data-help="find"><span class="help-icon" aria-hidden="true">⌕</span><strong>Find My Institution</strong><small>Need your school code?</small><i aria-hidden="true">→</i></button><button type="button" class="help-item" data-help="support"><span class="help-icon" aria-hidden="true">?</span><strong>Help &amp; Support</strong><small>Get technical assistance</small><i aria-hidden="true">→</i></button><button type="button" class="help-item" data-help="admin"><span class="help-icon" aria-hidden="true">♙</span><strong>Contact Admin</strong><small>Reach your institution</small><i aria-hidden="true">→</i></button></div></div></div><div class="trust"><span class="trust-mark" aria-hidden="true">✓</span>Secure&nbsp; • &nbsp;Verified&nbsp; • &nbsp;Institutional Access</div><div class="powered">Powered by <strong>Campus Nexus</strong></div></div>';
    document.body.append(gate);
    const helpDialog=document.createElement("div");
    helpDialog.id="cnGateHelpDialog";
    helpDialog.setAttribute("role","dialog");helpDialog.setAttribute("aria-modal","true");helpDialog.setAttribute("aria-labelledby","cnGateHelpTitle");helpDialog.setAttribute("aria-hidden","true");
    helpDialog.innerHTML='<div class="dialog-card"><button type="button" class="dialog-close" id="cnGateHelpClose" aria-label="Close help dialog">×</button><h2 id="cnGateHelpTitle"></h2><p id="cnGateHelpBody"></p><div class="dialog-actions" id="cnGateHelpActions"></div></div>';
    document.body.append(helpDialog);
    $("cnGateHelpClose").addEventListener("click",closeHelp);
    helpDialog.addEventListener("click",event=>{if(event.target===helpDialog)closeHelp();});
    document.body.style.overflow="hidden";
    $("cnGateCode").addEventListener("input",()=>{
      $("cnGateCode").value=$("cnGateCode").value.replace(/\D/g,"").slice(0,3);
      selected=null;
      delete document.documentElement.dataset.institutionLogin;
      delete document.documentElement.dataset.institutionId;
      delete document.documentElement.dataset.institutionName;
      setFavicon();
      resetBranding();
      $("cnGateSchool").classList.remove("show");
      $("cnGatePortalPicker").classList.remove("show");
      $("cnGateLoader").classList.remove("verified","busy");
      $("cnGateLoaderMark").textContent="🎓";
      $("cnGateLoaderTitle").textContent="Your campus, one secure portal";
      $("cnGateLoaderText").textContent="Ready when you are";
      $("cnGateVerify").disabled=false;
      $("cnGateVerify").textContent="Continue →";
      say("");
    });
    $("cnGateForm").addEventListener("submit",verify);
    gate.querySelectorAll("[data-portal]").forEach(button=>button.addEventListener("click",()=>continueLogin(button.dataset.portal)));
    gate.querySelectorAll("[data-help]").forEach(button=>button.addEventListener("click",()=>openHelp(button.dataset.help)));
  }
  function resetBranding(){
    const gate=$("cnSchoolGate");
    if(!gate)return;
    gate.style.background="";
    ["--cn-gate-primary","--cn-gate-secondary","--nchsm-navy","--institution-primary","--institution-secondary",
      ...[1,2,3,4,5,6].map(n=>"--cn-institution-color-"+n)].forEach(key=>{
      document.documentElement.style.removeProperty(key);
      gate.style.removeProperty(key);
    });
    const brand=gate.querySelector(".brand");
    brand.classList.remove("is-school");
    brand.querySelector(".brand-name").innerHTML="Campus <span>Nexus</span>";
    const img=brand.querySelector("img");
    img.onerror=null;img.src="/images/campus-nexus-original-logo.webp?v=1";img.alt="Campus Nexus";
  }
  function showSchoolBrand(name,logoUrl){
    const brand=$("cnSchoolGate").querySelector(".brand");
    brand.classList.add("is-school");
    brand.querySelector(".brand-name").textContent=name;
    if(logoUrl&&/^https:\/\//i.test(logoUrl)){
      const img=brand.querySelector("img");
      img.onerror=()=>{img.onerror=null;img.src="/images/campus-nexus-original-logo.webp?v=1";};
      img.src=logoUrl;img.alt=name+" logo";
    }
  }
  function say(message,error){const el=$("cnGateStatus");el.textContent=message||"";el.classList.toggle("error",!!error);}
  function closeHelp(){
    const dialog=$("cnGateHelpDialog");
    if(!dialog)return;
    dialog.classList.remove("open");
    dialog.setAttribute("aria-hidden","true");
    if(dialog._opener?.isConnected)dialog._opener.focus();
  }
  function openHelp(kind){
    const dialog=$("cnGateHelpDialog");
    if(!dialog)return;
    const title=$("cnGateHelpTitle"),body=$("cnGateHelpBody"),actions=$("cnGateHelpActions");
    const email="info.campusnexus@gmail.com",phone="+254790969743";
    const institutionName=selected?.institution_name||selected?.name||"your institution";
    const institutionEmail=selected?.contact_email||selected?.admin_email||selected?.support_email||"";
    const institutionPhone=selected?.contact_phone||selected?.admin_phone||selected?.support_phone||"";
    if(kind==="find"){
      title.textContent="Find your institution";
      body.textContent="Your institution code is normally provided by your admissions office, student registry or ICT administrator. If you do not have it, contact Campus Nexus support and tell us your institution's name. Never share your password or verification codes.";
      actions.innerHTML='<a href="mailto:'+email+'?subject=Help%20me%20find%20my%20institution%20code">Request institution-code help</a><a class="secondary" href="tel:'+phone+'">Call Campus Nexus support</a>';
    }else if(kind==="support"){
      title.textContent="Campus Nexus support";
      body.textContent="For login problems, technical errors or help accessing your portal, contact our support team. Include your institution name, portal and a short description of the issue. Do not send passwords or one-time codes.";
      actions.innerHTML='<a href="/support.html">Open Help &amp; Support centre</a><a class="secondary" href="mailto:'+email+'?subject=Campus%20Nexus%20Support%20Request">Email support</a><a class="secondary" href="tel:'+phone+'">Call '+phone+'</a>';
    }else{
      title.textContent="Contact your institution";
      body.textContent=selected?"You have selected "+institutionName+". Contact your institution's administration for student records, admissions or account approval.":"Enter your institution code first so we can identify your institution. For help finding the correct contact, Campus Nexus support can guide you.";
      actions.innerHTML="";
      if(selected&&institutionEmail&&/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(institutionEmail))actions.innerHTML+='<a href="mailto:'+encodeURIComponent(institutionEmail)+'?subject='+encodeURIComponent("Campus Nexus portal assistance")+'">Email institution administrator</a>';
      if(selected&&institutionPhone&&/^[+0-9 ()-]{7,24}$/.test(institutionPhone))actions.innerHTML+='<a class="secondary" href="tel:'+institutionPhone.replace(/[^+0-9]/g,"")+'">Call institution administrator</a>';
      if(!actions.innerHTML)actions.innerHTML='<a href="mailto:'+email+'?subject='+encodeURIComponent("Help contacting my institution")+'">Ask Campus Nexus for contact assistance</a><a class="secondary" href="tel:'+phone+'">Call Campus Nexus support</a>';
    }
    dialog._opener=document.activeElement;
    dialog.classList.add("open");dialog.setAttribute("aria-hidden","false");
    $("cnGateHelpClose").focus();
  }
  function setFavicon(logoUrl){
    const fallback="/images/logo-icon.png?v=12";
    const supplied=String(logoUrl||"").trim();
    const iconUrl=/^https:\/\//i.test(supplied)?supplied:fallback;
    const definitions=[
      {rel:"icon",type:iconUrl===fallback?"image/png":""},
      {rel:"shortcut icon",type:iconUrl===fallback?"image/png":""},
      {rel:"apple-touch-icon",type:""}
    ];
    definitions.forEach(definition=>{
      let link=document.querySelector('link[rel="'+definition.rel+'"]');
      if(!link){link=document.createElement("link");link.rel=definition.rel;document.head.appendChild(link);}
      link.href=iconUrl;
      if(definition.type)link.type=definition.type;else link.removeAttribute("type");
    });
  }
  async function verify(event){
    event?.preventDefault();if(busy)return;
    const code=$("cnGateCode").value.trim();
    if(!/^\d{3}$/.test(code)){say("Enter the 3-digit school code provided by your institution.",true);$("cnGateCode").focus();return;}
    busy=true;const button=$("cnGateVerify");button.disabled=true;button.textContent="Verifying…";$("cnGateLoader").classList.add("busy");$("cnGateLoaderTitle").textContent="Verifying institution…";$("cnGateLoaderText").textContent="Please wait while we securely check your school code.";say("");
    try{
      if(!window.supabase?.createClient)throw new Error("Secure school lookup is unavailable. Refresh and try again.");
      const client=window.cnSchoolGateClient||(window.cnSchoolGateClient=window.supabase.createClient(SUPABASE_URL,KEY,{auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false,storageKey:"cn-school-code-gate"}}));
      // Resolve institution through the deployed Edge Function. The previous
      // database RPC path was intermittently failing for institution login.
      // Keep a bounded timeout and require a positive server response.
      let verificationTimer;
      let verificationResult;
      try {
        verificationResult = await Promise.race([
          client.functions.invoke("resolve-institution",{body:{school_code:code}}),
          new Promise((_,reject)=>{verificationTimer=setTimeout(()=>reject(new Error("Institution verification is taking too long. Check your connection and try again.")),15000);})
        ]);
      } finally {
        if(verificationTimer)clearTimeout(verificationTimer);
      }
      const {data,error}=verificationResult;
      if(error)throw new Error("Institution verification is temporarily unavailable. Please try again.");
      const found=data?.institution||null;
      if(!data?.success||!found?.institution_id||!found?.school_code)throw new Error(data?.error||"That school code was not recognised or the institution is inactive. Check the code with your school.");
      selected=found;const name=String(found.institution_name||"Your Institution");
      document.documentElement.dataset.institutionLogin="true";
      document.documentElement.dataset.institutionId=String(found.institution_id);
      document.documentElement.dataset.institutionName=name;
      setFavicon(found.logo_url);
      $("cnGateName").textContent=name;$("cnGateCodeLabel").textContent="School code: "+found.school_code;
      const logo=$("cnGateLogo");
      if(!logo) throw new Error("The institution confirmation panel could not be loaded. Refresh the page and try again.");
      logo.replaceChildren();
      if(found.logo_url&&/^https:\/\//i.test(found.logo_url)){
        const img=document.createElement("img");img.src=found.logo_url;img.alt=name+" logo";logo.append(img);
      } else {
        const initials=name.split(/\s+/).filter(Boolean).slice(0,2).map(x=>x[0]).join("").toUpperCase()||"IN";
        const mark=document.createElement("span");mark.className="monogram";mark.textContent=initials;
        mark.style.cssText="display:grid;place-items:center;background:#073B9A;color:#fff;font-weight:800";
        logo.append(mark);
      }
      const colorsSource=found.brand_colors&&typeof found.brand_colors==="object"?found.brand_colors:[];
      const namedColors=Array.isArray(colorsSource)?{}:colorsSource;
      const colorValues=Array.isArray(colorsSource)?colorsSource:[namedColors.primary,namedColors.secondary,namedColors.accent1||namedColors.accent||namedColors.gold,namedColors.accent2,namedColors.accent3,namedColors.accent4];
      const defaults=["#073B9A","#071B50","#F5C52B","#2563EB","#D9A91A","#FFFFFF"];
      const validColor=(value,fallback)=>typeof value==="string"&&/^#[0-9a-f]{3}([0-9a-f]{3})?$/i.test(value)?value.replace(/^#(.)(.)(.)$/,"#$1$1$2$2$3$3"):fallback;
      const colors=defaults.map((fallback,index)=>validColor(index===0?(found.primary_color||colorValues[index]):index===1?(found.secondary_color||colorValues[index]):colorValues[index],fallback));
      const [primary,secondary]=colors;
      colors.forEach((color,index)=>document.documentElement.style.setProperty("--cn-institution-color-"+(index+1),color));
      document.documentElement.style.setProperty("--cn-gate-primary",primary);
      document.documentElement.style.setProperty("--cn-gate-secondary",secondary);
      document.documentElement.style.setProperty("--nchsm-navy",primary);
      document.documentElement.style.setProperty("--institution-primary",primary);
      document.documentElement.style.setProperty("--institution-secondary",secondary);
      $("cnSchoolGate").style.background="linear-gradient(135deg,"+primary+"ed,"+secondary+"e8)";
      $("cnSchoolGate").style.setProperty("--cn-gate-primary",primary);
      $("cnSchoolGate").style.setProperty("--cn-gate-secondary",secondary);
      showSchoolBrand(name,found.logo_url);
      $("cnGateSchool").classList.add("show");$("cnGatePortalPicker").classList.add("show");button.textContent="Verified";$("cnGateLoader").classList.remove("busy");$("cnGateLoader").classList.add("verified");$("cnGateLoaderMark").textContent="✓";$("cnGateLoaderTitle").textContent="Institution verified";$("cnGateLoaderText").textContent="Choose your portal to continue.";say("");
    }catch(error){selected=null;delete document.documentElement.dataset.institutionLogin;delete document.documentElement.dataset.institutionId;delete document.documentElement.dataset.institutionName;setFavicon();resetBranding();$("cnGateSchool").classList.remove("show");$("cnGatePortalPicker").classList.remove("show");button.textContent="Continue →";$("cnGateLoader").classList.remove("busy","verified");$("cnGateLoaderMark").textContent="🎓";$("cnGateLoaderTitle").textContent="Ready when you are";$("cnGateLoaderText").textContent="Check the code and try again.";say(error?.message||"School code verification failed.",true);}
    finally{busy=false;button.disabled=false;if(autoContinueAfterVerify&&selected){autoContinueAfterVerify=false;continueLogin(autoContinueProduct);}}
  }
  async function continueLogin(product){
    if(!selected){say("Enter a valid school code first.",true);return;}
    if(!["academic","exams","admissions"].includes(product)){say("Choose LMS, Examinations or Admissions.",true);return;}
    const code=String(selected.school_code||$("cnGateCode").value).trim();
    const buttons=[...$("cnGatePortalPicker").querySelectorAll("[data-portal]")];
    buttons.forEach(button=>{button.disabled=true;if(button.dataset.portal===product)button.textContent="Checking access…";});
    try{
      if(product!=="admissions"){
      const client=window.cnSchoolGateClient;
      const productKey=product==="exams"?"exams":"lms";
      const {data:portalAccess,error:portalAccessError}=await client.rpc("check_institution_portal_login",{p_school_code:code,p_product:productKey});
      if(portalAccessError)throw new Error("Portal availability could not be verified. Please try again.");
      if(!portalAccess?.enabled)throw new Error(portalAccess?.message||(product==="exams"?"Examination login is not enabled for this institution.":"LMS access is not enabled for this institution."));
      }
    }catch(error){
      say(error?.message||"Portal access could not be verified.",true);
      buttons.forEach(button=>{button.disabled=false;button.innerHTML=button.dataset.portal==="academic"?"Open LMS <span aria-hidden=\"true\">→</span>":button.dataset.portal==="exams"?"Open Examinations <span aria-hidden=\"true\">→</span>":"Apply for Admission <span aria-hidden=\"true\">→</span>";});
      return;
    }
    try{
      sessionStorage.setItem("campus_nexus_school_code",code);
      // Reuse the institution record already verified by the school-code gate.
      // This prevents login and branding from issuing duplicate institution lookups.
      sessionStorage.setItem("campus_nexus_institution_context",JSON.stringify({
        ...selected,
        institution_id:selected.institution_id,
        institution_name:selected.institution_name,
        school_code:code
      }));
    }catch(_){}
    try{sessionStorage.removeItem("campus_nexus_login_portal");}catch(_){}
    if(product==="admissions"){
      const admissionsUrl=new URL("/admissions",window.location.origin);
      admissionsUrl.searchParams.set("school_code",code);
      window.location.assign(admissionsUrl.toString());
      return;
    }
    if(product==="exams"){
      const examUrl=new URL("/examlogin",window.location.origin);
      examUrl.searchParams.set("school_code",code);
      const incoming=new URLSearchParams(window.location.search);
      ["exam_id","activation_key","source"].forEach(key=>{
        const value=incoming.get(key);
        if(value)examUrl.searchParams.set(key,value);
      });
      const redirect=incoming.get("redirect");
      if(redirect&&redirect.startsWith("/")&&!redirect.startsWith("//"))examUrl.searchParams.set("redirect",redirect);
      window.location.replace(examUrl.toString());
      return;
    }
    // The Academic Portal is one shared login. The user's role is resolved
    // after authentication, then the existing login controller routes the user.
    const gate=$("cnSchoolGate");
    if(gate)gate.remove();
    const helpDialog=$("cnGateHelpDialog");
    if(helpDialog)helpDialog.remove();
    const gateStyles=$("cnSchoolGateStyles");
    if(gateStyles)gateStyles.remove();
    document.body.style.overflow="";
    const loginForm=$("loginForm");
    const loginCard=loginForm?.closest(".login-card");
    const mainContent=loginForm?.closest(".main-content");
    [loginForm,loginCard,mainContent].filter(Boolean).forEach(el=>{
      el.hidden=false;
      el.removeAttribute("aria-hidden");
      el.style.removeProperty("display");
      el.style.removeProperty("visibility");
      el.style.removeProperty("opacity");
    });
    // Leave the login identifier empty and wait for an explicit user tap.
    const branding=document.createElement("script");
    branding.src="/platform/js/institution-login-branding.js?v=20261226-light-header-v4";
    branding.async=true;
    document.head.appendChild(branding);
    dispatchEvent(new CustomEvent("campusnexus:school-selected",{detail:{institutionId:selected.institution_id,schoolCode:code}}));
  }
  function init(){
    mount();
    document.addEventListener("submit",event=>{if(event.target?.id==="loginForm"&&!selected){event.preventDefault();event.stopImmediatePropagation();say("Enter your school code to continue.",true);}},true);
    // Every fresh page load, including a browser refresh, starts at institution
    // verification. Never restore or trust a previously selected school code.
    ["campus_nexus_school_code","campus_nexus_institution_context","campus_nexus_login_portal","pending_login_data"].forEach(key=>{
      try{sessionStorage.removeItem(key);localStorage.removeItem(key);}catch(_){}
    });
    const identifier=document.getElementById("email");
    const password=document.getElementById("password");
    if(identifier)identifier.value="";
    if(password)password.value="";
    const gateCode=$("cnGateCode");
    if(gateCode)gateCode.value="";

    // Always show the institution-code gate first, including native Android launches.
    // A code passed by a trusted app link may be prefilled, but must never skip this screen.
    // The user explicitly confirms the institution by pressing Continue.
  }
  if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",init,{once:true});else init();
})();
