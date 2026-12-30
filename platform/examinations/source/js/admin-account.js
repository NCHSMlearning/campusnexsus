// Profile and Security tabs of the examination admin portal, for the signed-in account. The lecturer portal shares the Security part.
(function () {
    'use strict';
    const $ = id => document.getElementById(id);
    const db = () => window.sb || window.examSupabase;
    const say = (id, text, failed) => { const el = $(id); el.textContent = text; el.style.color = failed ? '#b91c1c' : '#047857'; };

    let loading = false;
    async function loadProfile() {
        if (loading || !db() || !$('accountName')) return;
        loading = true;
        try {
            const { data: auth, error: authError } = await db().auth.getUser();
            if (authError || !auth?.user) throw authError || new Error('Sign in again.');
            const { data } = await db().from('consolidated_user_profiles_table')
                .select('full_name,email,phone,role').eq('user_id', auth.user.id).maybeSingle();
            $('accountName').textContent = data?.full_name || 'Not recorded';
            $('accountEmail').textContent = data?.email || auth.user.email || 'Not recorded';
            $('accountPhone').textContent = data?.phone || 'Not recorded';
            $('accountRole').textContent = String(data?.role || 'Not recorded').replace(/_/g, ' ').replace(/\b\w/g, c => c.toUpperCase());
        } catch (error) {
            ['accountName', 'accountEmail', 'accountPhone', 'accountRole'].forEach(id => { $(id).textContent = 'Could not load'; });
            console.error('[Admin Account] Profile failed to load:', error);
        } finally {
            loading = false;
        }
    }

    async function changePassword(event) {
        event.preventDefault();
        const current = $('accountCurrentPassword').value;
        const next = $('accountNewPassword').value;
        if (next !== $('accountConfirmPassword').value) return say('accountPasswordStatus', 'The new passwords do not match.', true);
        if (next === current) return say('accountPasswordStatus', 'Choose a password different from the current one.', true);
        const button = event.target.querySelector('button[type="submit"]');
        button.disabled = true;
        try {
            const { data: auth } = await db().auth.getUser();
            if (!auth?.user?.email) throw new Error('Sign in again.');
            // Check the current password on a throwaway client, so this page's own sign-in is left alone.
            const probe = window.supabase.createClient(db().supabaseUrl, db().supabaseKey,
                { auth: { persistSession: false, autoRefreshToken: false, storageKey: 'cn-password-check' } });
            const { error: wrong } = await probe.auth.signInWithPassword({ email: auth.user.email, password: current });
            if (wrong) throw new Error('The current password is not correct.');
            await probe.auth.signOut({ scope: 'local' });
            const { error } = await db().auth.updateUser({ password: next });
            if (error) throw error;
            event.target.reset();
            say('accountPasswordStatus', 'Password updated.');
        } catch (error) {
            say('accountPasswordStatus', 'Password not changed: ' + error.message, true);
        } finally {
            button.disabled = false;
        }
    }

    async function signOutOthers() {
        if (!confirm('Sign out this account on every other device and browser?')) return;
        const { error } = await db().auth.signOut({ scope: 'others' });
        say('accountDevicesStatus', error ? 'Not signed out: ' + error.message : 'Other devices have been signed out.', !!error);
    }

    function start() {
        $('accountPasswordForm')?.addEventListener('submit', changePassword);
        $('accountSignOutOthers')?.addEventListener('click', signOutOthers);
        const profile = $('profile');
        if (profile) new MutationObserver(() => { if (profile.offsetParent) loadProfile(); })
            .observe(profile, { attributes: true, attributeFilter: ['style', 'class'] });
    }
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start, { once: true });
    else start();
})();
