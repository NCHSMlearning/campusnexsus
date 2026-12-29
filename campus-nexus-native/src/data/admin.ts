/** Rules for the institution form and account management. */
export const MODULES = [
  'student_management', 'lecturer_portal', 'administrator_portal', 'academic_management', 'examinations', 'admin_exams', 'proctoring',
  'transcripts_certificates', 'admissions', 'attendance', 'learning_management', 'finance', 'human_resources', 'library',
  'analytics_reports', 'timetable', 'clinical_placements', 'research_management', 'quality_assurance', 'communication',
  'document_management', 'inventory', 'transport_management', 'hostel_management', 'student_welfare', 'alumni', 'events', 'helpdesk',
  'asset_management', 'career_services', 'marks_entry', 'marks_approval', 'mark_entry_control', 'published_marks',
];
/** What a new college starts with. */
export const STARTER_MODULES = ['student_management', 'lecturer_portal', 'administrator_portal', 'academic_management', 'examinations',
  'attendance', 'learning_management', 'finance', 'timetable', 'communication', 'marks_entry', 'marks_approval', 'published_marks'];
export const BILLING = ['monthly', 'quarterly', 'annually', 'custom'];
export const SUBSCRIPTION = ['trial', 'active', 'past_due', 'cancelled', 'expired'];
export const INSTITUTION_STATUS = ['active', 'pending', 'suspended'];
export const ROLES = ['student', 'lecturer', 'institution_admin', 'finance_officer', 'director', 'applicant'];
export const WAITING = ['pending', 'pending_application', 'submitted', 'awaiting_approval'];
export const words = (v: string) => v.replace(/_/g, ' ').replace(/^\w/, x => x.toUpperCase());

type Row = Record<string, any>;
export type Form = {
  id: string; name: string; shortCode: string; slug: string; schoolCode: string; type: string; county: string; registrationNumber: string;
  physicalAddress: string; postalAddress: string; email: string; phone: string; website: string; primary: string; secondary: string;
  status: string; adminEmail: string; modules: string[]; plan: string; amount: string; cycle: string; subscription: string;
  /** The saved record, so that fields this form does not show are sent back unchanged. */
  saved: Row; savedSubscription: Row;
};

const text = (v: unknown) => String(v ?? '');
export function formFrom(row: Row | null, modules: string[], sub: Row | null): Form {
  const r = row ?? {};
  return {
    id: text(r.id), name: text(r.name), shortCode: text(r.short_code), slug: text(r.slug), schoolCode: text(r.school_code),
    type: text(r.institution_type) || 'college', county: text(r.county), registrationNumber: text(r.registration_number),
    physicalAddress: text(r.physical_address), postalAddress: text(r.postal_address), email: text(r.contact_email),
    phone: text(r.contact_phone), website: text(r.website_url), primary: text(r.primary_color) || '#082f49',
    secondary: text(r.secondary_color) || '#0f766e', status: text(r.status) || 'pending', adminEmail: '',
    modules: row ? modules : STARTER_MODULES, plan: text(sub?.plan_name) || 'Starter', amount: text(sub?.amount ?? 0),
    cycle: text(sub?.billing_cycle) || 'monthly', subscription: text(sub?.status) || 'active', saved: r, savedSubscription: sub ?? {},
  };
}

export const slugFrom = (name: string) => name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');

export function formProblem(f: Form): string | null {
  if (!f.name.trim()) return 'Enter the institution name.';
  if (!/^[A-Z0-9-]{2,12}$/.test(f.shortCode.trim().toUpperCase())) return 'The short name needs 2 to 12 letters, numbers or dashes.';
  if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test((f.slug.trim() || slugFrom(f.name)).toLowerCase())) return 'The web address name can use letters, numbers and dashes.';
  const code = f.schoolCode.trim();
  if (code && !(/^\d{3}$/.test(code) && Number(code) >= 101)) return 'The school code is a number from 101 to 999.';
  if (f.website.trim() && !/^https?:\/\/\S+$/i.test(f.website.trim())) return 'The website must start with http:// or https://';
  if (![f.primary, f.secondary].every(v => /^#[0-9a-f]{6}$/i.test(v.trim()))) return 'Colours look like #0f766e.';
  if (f.email.trim() && !/^\S+@\S+\.\S+$/.test(f.email.trim())) return 'Check the contact email.';
  if (f.adminEmail.trim() && !/^\S+@\S+\.\S+$/.test(f.adminEmail.trim())) return 'Check the administrator email.';
  if (!f.plan.trim()) return 'Enter the subscription plan.';
  if (!/^\d+(\.\d+)?$/.test(f.amount.trim())) return 'Enter the subscription amount.';
  return null;
}

/** The arguments for platform_save_institution. It replaces every field, so everything is sent. */
export function savePayload(f: Form) {
  const r = f.saved;
  const brand: string[] = Array.isArray(r.brand_colors) ? [...r.brand_colors] : [];
  if (f.primary !== (r.primary_color ?? '') || f.secondary !== (r.secondary_color ?? '')) { brand[0] = f.primary.trim(); brand[1] = f.secondary.trim(); }
  const day = (v: unknown) => text(v).slice(0, 10);
  const payload: Row = {
    name: f.name.trim(), short_code: f.shortCode.trim().toUpperCase(), slug: (f.slug.trim() || slugFrom(f.name)).toLowerCase(),
    institution_type: f.type.trim(), country: text(r.country) || 'Kenya', county: f.county.trim(), registration_number: f.registrationNumber.trim(),
    physical_address: f.physicalAddress.trim(), postal_address: f.postalAddress.trim(), contact_email: f.email.trim(), contact_phone: f.phone.trim(),
    website_url: f.website.trim(), logo_url: text(r.logo_url), portal_domain: text(r.portal_domain), primary_color: f.primary.trim(),
    secondary_color: f.secondary.trim(), brand_colors: brand, portal_mode: text(r.portal_mode) || 'campus_nexus',
    custom_login_url: text(r.custom_login_url), administrator_portal_url: text(r.administrator_portal_url), status: f.status,
    subscription_status: f.subscription, subscription_starts_at: day(f.savedSubscription.starts_at), subscription_ends_at: day(f.savedSubscription.ends_at),
  };
  if (r.exam_card_signatories) payload.exam_card_signatories = r.exam_card_signatories;
  if (f.id) payload.id = f.id;
  return { p_payload: payload, p_modules: f.modules, p_plan_name: f.plan.trim(), p_amount: Number(f.amount), p_billing_cycle: f.cycle,
    p_admin_email: f.adminEmail.trim().toLowerCase() || null };
}
