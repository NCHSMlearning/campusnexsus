// Class location picker for Manage Sessions: saved venues, map click, device
// location or a pasted Google Maps link, plus the check-in distance.
window.LecturerVenuePicker = (function () {
    const RADII = [30, 50, 100, 150, 200, 300, 500];
    const OSM = 'https://nominatim.openstreetmap.org';
    // Keyed by field id: the page can rebuild the field after a picker attaches.
    const pickers = {};

    // Coordinates from "lat, lng" text or a full Google Maps link.
    function parseCoords(text) {
        const s = String(text || '');
        const m = s.match(/!3d(-?\d+\.\d+)!4d(-?\d+\.\d+)/)
            || s.match(/@(-?\d+\.\d+),(-?\d+\.\d+)/)
            || s.match(/(-?\d{1,2}\.\d+)\s*(?:,|%2C|\s)\s*\+?(-?\d{1,3}\.\d+)/i);
        if (!m) return null;
        const lat = Number(m[1]), lng = Number(m[2]);
        return Math.abs(lat) <= 90 && Math.abs(lng) <= 180 ? { lat, lng } : null;
    }

    // input: the location name field. saved: [{name, lat, lng, radius}].
    function attach(input, saved, current) {
        if (!input) return null;
        const id = input.id;
        const field = () => document.getElementById(id) || input;
        pickers[id]?.destroy();
        // A rebuilt form carries a dead copy of the old box.
        document.querySelectorAll(`[data-vp-for="${id}"]`).forEach(old => old.remove());

        let point = current && current.lat && current.lng ? { lat: Number(current.lat), lng: Number(current.lng) } : null;
        let touched = false, map = null, marker = null, circle = null, autoName = '';

        const box = document.createElement('div');
        box.dataset.vpFor = id;
        box.style.cssText = 'margin:8px 0 15px;padding:12px;border:1px solid #e2e8f0;border-radius:10px;background:#f8fafc;color:#334155;font-size:14.5px;';
        const control = 'padding:9px 12px;border:1px solid #cbd5e1;border-radius:8px;background:#fff;color:#0f172a;font-size:14.5px;max-width:100%;';
        box.innerHTML = `
            <div style="display:flex;flex-wrap:wrap;gap:8px;align-items:center;">
                <select data-vp="saved" style="${control}" aria-label="Saved class locations"></select>
                <button type="button" data-vp="open" style="${control}cursor:pointer;">🗺️ Pick on map</button>
                <button type="button" data-vp="here" style="${control}cursor:pointer;">📍 Use my location</button>
                <label style="display:flex;gap:6px;align-items:center;">Check-in distance
                    <select data-vp="radius" style="${control}"></select>
                </label>
            </div>
            <div data-vp="panel" style="display:none;margin-top:10px;">
                <div style="display:flex;gap:8px;margin-bottom:8px;">
                    <input data-vp="query" style="${control}flex:1;min-width:0;" placeholder="Search a place, or paste a Google Maps link or coordinates">
                    <button type="button" data-vp="search" style="${control}cursor:pointer;">Search</button>
                </div>
                <div data-vp="map" style="height:280px;border-radius:8px;overflow:hidden;position:relative;z-index:0;"></div>
                <div style="color:#64748b;margin-top:6px;">Click the map on your classroom. Drag the marker to adjust.</div>
            </div>
            <div data-vp="status" role="status" style="margin-top:8px;"></div>`;
        const el = name => box.querySelector(`[data-vp="${name}"]`);
        (input.closest('.form-row') || input).after(box);

        const savedSelect = el('saved');
        savedSelect.add(new Option(saved.length ? 'Choose a saved location…' : 'No saved locations yet', ''));
        saved.forEach((v, i) => savedSelect.add(new Option(`${v.name} (${v.radius}m)`, i)));
        savedSelect.disabled = !saved.length;

        const radiusSelect = el('radius');
        const setRadius = value => {
            const r = Number(value) || 100;
            if (![...radiusSelect.options].some(o => Number(o.value) === r)) radiusSelect.add(new Option(`${r} m`, r));
            radiusSelect.value = r;
        };
        RADII.forEach(r => radiusSelect.add(new Option(`${r} m`, r)));
        setRadius(current?.radius);

        const status = (text, ok) => {
            el('status').textContent = text;
            el('status').style.color = ok ? '#065f46' : '#92400e';
        };
        const show = () => point
            ? status(`📍 ${point.lat.toFixed(5)}, ${point.lng.toFixed(5)}. Students must be within ${radiusSelect.value} m.`, true)
            : status('⚠ No coordinates yet. Choose a saved location or pick one on the map, or students cannot check in.', false);

        function draw(center) {
            if (!map) return;
            if (!point) return;
            const at = [point.lat, point.lng];
            if (!marker) {
                marker = L.marker(at, { draggable: true }).addTo(map);
                marker.on('dragend', () => choose(marker.getLatLng(), { name: true }));
                circle = L.circle(at, { radius: Number(radiusSelect.value) }).addTo(map);
            }
            marker.setLatLng(at);
            circle.setLatLng(at).setRadius(Number(radiusSelect.value));
            if (center) map.setView(at, 17);
        }

        // Name the location from the map unless the lecturer typed their own.
        async function nameFromMap() {
            if (field().value.trim() && field().value !== autoName) return;
            const asked = point;
            try {
                const res = await fetch(`${OSM}/reverse?format=jsonv2&zoom=18&lat=${asked.lat}&lon=${asked.lng}`);
                const data = await res.json();
                if (asked !== point || !data.display_name) return;
                autoName = data.display_name.split(',').slice(0, 3).join(',').trim();
                field().value = autoName;
            } catch (e) { console.warn('Address lookup failed:', e.message); }
        }

        function choose(p, options = {}) {
            point = { lat: Number(p.lat), lng: Number(p.lng) };
            touched = true;
            if (!options.saved) savedSelect.value = '';
            draw(options.center);
            show();
            if (options.name) nameFromMap();
        }

        function openMap() {
            el('panel').style.display = 'block';
            if (!window.L) return status('The map could not load. Use "Use my location" or a saved location.', false);
            if (!map) {
                map = L.map(el('map')).setView(point ? [point.lat, point.lng] : [-0.6, 35.3], point ? 17 : 7);
                L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, attribution: '© OpenStreetMap' }).addTo(map);
                map.on('click', e => choose(e.latlng, { name: true }));
                draw(false);
            }
            setTimeout(() => map.invalidateSize(), 100);
        }

        async function search() {
            const query = el('query').value.trim();
            if (!query) return;
            const direct = parseCoords(query);
            if (direct) return choose(direct, { center: true, name: true });
            if (/^https?:\/\//i.test(query)) return status('That short link has no coordinates. Open it, then copy the full address-bar link.', false);
            status('Searching…', true);
            try {
                const res = await fetch(`${OSM}/search?format=jsonv2&limit=1&countrycodes=ke&q=${encodeURIComponent(query)}`);
                const [hit] = await res.json();
                if (!hit) return status('Place not found. Try a nearby town, then click the exact spot.', false);
                choose({ lat: hit.lat, lng: hit.lon }, { center: true });
            } catch (e) { status('Search failed. Click the spot on the map instead.', false); }
        }

        el('open').addEventListener('click', openMap);
        el('search').addEventListener('click', search);
        el('query').addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); search(); } });
        // Precise fix first; indoors or on a laptop that can time out, so retry
        // with the network position.
        function locate(precise) {
            navigator.geolocation.getCurrentPosition(
                pos => {
                    openMap();
                    choose({ lat: pos.coords.latitude, lng: pos.coords.longitude }, { center: true, name: true });
                    if (pos.coords.accuracy > 100) status(`📍 ${point.lat.toFixed(5)}, ${point.lng.toFixed(5)}, but only accurate to about ${Math.round(pos.coords.accuracy)} m. Drag the marker onto your classroom.`, false);
                },
                error => {
                    if (error.code === 1) return status('Location is blocked for this site. Allow it from the icon beside the web address, then press the button again.', false);
                    if (precise) return locate(false);
                    status('Your device could not find its position. Turn on Location in its settings, or pick the spot on the map.', false);
                },
                { enableHighAccuracy: precise, timeout: precise ? 12000 : 20000, maximumAge: precise ? 0 : 60000 });
        }
        el('here').addEventListener('click', () => {
            if (!navigator.geolocation) return status('This device cannot share its location.', false);
            status('Finding your location…', true);
            locate(true);
        });
        savedSelect.addEventListener('change', () => {
            const v = saved[savedSelect.value];
            if (!v) return;
            field().value = autoName = v.name;
            setRadius(v.radius);
            choose(v, { center: true, saved: true });
        });
        radiusSelect.addEventListener('change', () => { touched = true; draw(false); show(); });

        // Typing a saved location's exact name selects it.
        const onType = event => {
            if (event.target.id !== id) return;
            const i = saved.findIndex(v => v.name.toLowerCase() === event.target.value.trim().toLowerCase());
            if (i < 0) return;
            savedSelect.value = i;
            setRadius(saved[i].radius);
            choose(saved[i], { center: true, saved: true });
        };
        document.addEventListener('change', onType);
        show();

        const picker = {
            touched: () => touched,
            value: () => point ? { lat: point.lat, lng: point.lng, radius: Number(radiusSelect.value) } : null,
            destroy() {
                document.removeEventListener('change', onType);
                map?.remove();
                box.remove();
                delete pickers[id];
            }
        };
        pickers[id] = picker;
        return picker;
    }

    return { attach, parseCoords, get: id => pickers[id] };
})();
