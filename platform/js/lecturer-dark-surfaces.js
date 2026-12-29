// Dark theme for the lecturer portal's panels. Much of the portal sets white
// backgrounds inline or builds them on the fly, so light surfaces are found on
// screen and marked. The styles apply only while the dark theme is on.
(function () {
    const root = document.documentElement;
    const SKIP = 'script,style,svg,svg *,img,video,canvas,iframe,option,.leaflet-container,.leaflet-container *,#cnDuTheme,#sidebar,#sidebar *,[data-keep-light],[data-keep-light] *';
    const PANEL = 'rgb(17, 28, 46)';

    const style = document.createElement('style');
    style.textContent = `@media screen {
        html[data-cn-dashboard-theme="dark"] body [data-cn-surface]:not(#_):not(#_):not(#_) { background: var(--cn-bg) !important; border-color: #2a3a50 !important; }
        html[data-cn-dashboard-theme="dark"] body [data-cn-ink]:not(#_):not(#_):not(#_) { color: var(--cn-ink) !important; -webkit-text-fill-color: var(--cn-ink) !important; }
    }
    [data-cn-still] { transition: none !important; }`;
    document.head.appendChild(style);

    const rgba = value => {
        const n = (String(value).match(/[\d.]+/g) || [0, 0, 0, 0]).map(Number);
        if (String(value).startsWith('color(')) return [n[0] * 255, n[1] * 255, n[2] * 255, n[3] ?? 1];
        return [n[0], n[1], n[2], n[3] ?? 1];
    };
    const luminance = c => {
        const f = v => (v /= 255) <= .03928 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4;
        return .2126 * f(c[0]) + .7152 * f(c[1]) + .0722 * f(c[2]);
    };
    const contrast = (a, b) => {
        const x = luminance(a), y = luminance(b);
        return (Math.max(x, y) + .05) / (Math.min(x, y) + .05);
    };
    const hueSat = c => {
        const r = c[0] / 255, g = c[1] / 255, b = c[2] / 255;
        const max = Math.max(r, g, b), min = Math.min(r, g, b), d = max - min;
        if (d < .02) return [215, 0];
        const h = max === r ? ((g - b) / d + 6) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
        return [Math.round(h * 60), max - min];
    };

    // The colour of a light background, or null when it is not light.
    function lightColour(cs) {
        const isLight = c => c[3] > .5 && luminance(c) > .55;
        if (cs.backgroundImage.includes('gradient')) {
            const stops = (cs.backgroundImage.match(/(rgba?|color)\([^)]*\)/g) || []).map(rgba).filter(c => c[3] > .5);
            if (stops.length) return stops.every(isLight) ? stops[0] : null;
        }
        const c = rgba(cs.backgroundColor);
        return isLight(c) ? c : null;
    }

    function darkFor(c) {
        const [hue, chroma] = hueSat(c);
        // White and near-greys become the panel colour; tints keep their hue.
        if (chroma < .045) return luminance(c) > .93 ? PANEL : 'rgb(23, 36, 56)';
        return `hsl(${hue} 45% 18%)`;
    }

    // Nearest painted background behind an element.
    function backdrop(el) {
        for (; el; el = el.parentElement) {
            const cs = getComputedStyle(el);
            if (cs.backgroundImage.includes('gradient')) {
                const stop = (cs.backgroundImage.match(/(rgba?|color)\([^)]*\)/g) || []).map(rgba).find(c => c[3] > .5);
                if (stop) return stop;
            }
            if (cs.backgroundImage.includes('url(')) return null;
            const c = rgba(cs.backgroundColor);
            if (c[3] > .5) return c;
        }
        return [11, 18, 32, 1];
    }

    function clear(el) {
        if (el.hasAttribute('data-cn-surface')) { el.removeAttribute('data-cn-surface'); el.style.removeProperty('--cn-bg'); }
        if (el.hasAttribute('data-cn-ink')) { el.removeAttribute('data-cn-ink'); el.style.removeProperty('--cn-ink'); }
    }

    function paint(el) {
        if (el.matches(SKIP)) return;
        const cs = getComputedStyle(el);
        const light = lightColour(cs);
        if (light) {
            el.style.setProperty('--cn-bg', darkFor(light));
            el.setAttribute('data-cn-surface', '');
        }
        const hasText = /^(INPUT|SELECT|TEXTAREA)$/.test(el.tagName)
            || (el.tagName === 'I' && el.className)
            || [...el.childNodes].some(n => n.nodeType === 3 && n.textContent.trim());
        if (!hasText) return;
        const behind = backdrop(el);
        if (!behind || luminance(behind) > .25) return;
        const ink = rgba(getComputedStyle(el).color);
        if (contrast(ink, behind) >= 4) return;
        const [hue, chroma] = hueSat(ink);
        el.style.setProperty('--cn-ink', chroma < .2 ? (luminance(ink) > .2 ? '#aebdd2' : '#e5edf8') : `hsl(${hue} 85% 78%)`);
        el.setAttribute('data-cn-ink', '');
    }

    let observer = null, timer = 0;
    const queue = new Set();

    function flush() {
        timer = 0;
        if (!observer) return;
        // A queued child of a queued parent is covered by the parent's pass.
        const roots = [...queue].filter(el => el.isConnected && ![...queue].some(o => o !== el && o.contains(el)));
        queue.clear();
        // Parents first, so children are judged against the darkened parent.
        const elements = new Set();
        roots.forEach(el => { elements.add(el); el.querySelectorAll('*').forEach(child => elements.add(child)); });
        elements.forEach(el => el.setAttribute('data-cn-still', ''));
        elements.forEach(clear);
        elements.forEach(paint);
        elements.forEach(el => el.removeAttribute('data-cn-still'));
        // Drop the records of our own edits so they do not queue another pass.
        observer.takeRecords();
    }

    function add(el) {
        queue.add(el);
        if (!timer) timer = setTimeout(flush, 120);
    }

    function start() {
        if (observer) return;
        observer = new MutationObserver(records => records.forEach(r => {
            if (r.type === 'attributes') add(r.target);
            // Text filled into an existing element re-judges that element.
            else r.addedNodes.forEach(n => {
                if (n.nodeType === 1) add(n);
                // Ticking clocks rewrite text that already has its colour.
                else if (!r.target.hasAttribute('data-cn-ink')) add(r.target);
            });
        }));
        observer.observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ['class', 'style'] });
        add(document.body);
    }

    function sync() {
        if (root.getAttribute('data-cn-dashboard-theme') === 'dark') return start();
        observer?.disconnect();
        observer = null;
        queue.clear();
    }

    // A new width can switch in different styles (window resize, phone rotation).
    let width = innerWidth, resizing = 0;
    addEventListener('resize', () => {
        clearTimeout(resizing);
        resizing = setTimeout(() => {
            if (innerWidth === width) return;
            width = innerWidth;
            if (observer) add(document.body);
        }, 300);
    });

    const boot = () => {
        new MutationObserver(sync).observe(root, { attributes: true, attributeFilter: ['data-cn-dashboard-theme'] });
        sync();
    };
    if (document.body) boot(); else document.addEventListener('DOMContentLoaded', boot);
})();
