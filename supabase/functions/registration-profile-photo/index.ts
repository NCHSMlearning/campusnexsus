import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Content-Type": "application/json",
};

const allowedDocuments = new Set(["kcse", "id", "lecturer_id", "kra_pin", "university_cert", "cv"]);
const allowedImages = new Set(["image/jpeg", "image/png", "image/webp"]);
const allowedDocumentsMime = new Set([
  "application/pdf", "image/jpeg", "image/png", "image/webp",
  "application/msword",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
]);

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return new Response(JSON.stringify({ success: false, error: "Method not allowed" }), { status: 405, headers: cors });

  try {
    const url = Deno.env.get("SUPABASE_URL");
    const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    if (!url || !serviceKey) throw new Error("Registration upload service is not configured.");

    const { user_id, token, file_type, file_name, content_type, data_url, finalize = false } = await req.json();
    if (typeof user_id !== "string" || !/^[0-9a-f-]{36}$/i.test(user_id)) throw new Error("Invalid registration reference.");
    if (typeof token !== "string" || token.length !== 64) throw new Error("Missing or invalid one-time upload authorization.");
    const isPhoto = file_type === "profile_photo";
    if (!isPhoto && !allowedDocuments.has(file_type)) throw new Error("Unsupported registration document type.");
    if (isPhoto ? !allowedImages.has(content_type) : !allowedDocumentsMime.has(content_type)) throw new Error("Unsupported file format.");
    if (typeof data_url !== "string") throw new Error("Missing file data.");
    const prefix = `data:${content_type};base64,`;
    if (!data_url.startsWith(prefix)) throw new Error("Invalid file encoding.");
    const raw = atob(data_url.slice(prefix.length));
    const maxBytes = isPhoto ? 2 * 1024 * 1024 : 5 * 1024 * 1024;
    if (!raw.length || raw.length > maxBytes) throw new Error(isPhoto ? "Photo exceeds 2 MB." : "Document exceeds 5 MB.");

    const admin = createClient(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });
    const { data: authData, error: authError } = await admin.auth.admin.getUserById(user_id);
    if (authError || !authData?.user) throw new Error("Registration account could not be verified.");
    const meta = authData.user.user_metadata ?? {};
    if (meta.registration_source !== "campus_nexus_school_registration" ||
        meta.registration_photo_token !== token || !meta.school_code) {
      throw new Error("Upload authorization failed. Please contact your institution if your account was already created.");
    }

    const { data: profile, error: profileError } = await admin
      .from("consolidated_user_profiles_table")
      .select("user_id,institution_id,role")
      .eq("user_id", user_id)
      .maybeSingle();
    if (profileError) throw profileError;
    if (!profile?.institution_id || profile.role !== meta.role) throw new Error("Institutional profile is not ready or does not match this registration.");

    const extension = (String(file_name || "").split(".").pop() || "").toLowerCase().replace(/[^a-z0-9]/g, "");
    const safeExt = isPhoto
      ? (content_type === "image/png" ? "png" : content_type === "image/webp" ? "webp" : "jpg")
      : (extension || (content_type === "application/pdf" ? "pdf" : "bin"));
    const path = isPhoto
      ? `profiles/${user_id}/photo.${safeExt}`
      : `documents/${user_id}/${file_type}.${safeExt}`;
    const bytes = Uint8Array.from(raw, (c) => c.charCodeAt(0));
    const { error: uploadError } = await admin.storage.from("user-documents").upload(path, bytes, {
      upsert: true, contentType: content_type, cacheControl: "31536000",
    });
    if (uploadError) throw uploadError;

    if (isPhoto) {
      const { data: saved, error: updateError } = await admin
        .from("consolidated_user_profiles_table")
        .update({ profile_photo_url: path, passport_url: path, updated_at: new Date().toISOString() })
        .eq("user_id", user_id).eq("institution_id", profile.institution_id)
        .select("user_id").maybeSingle();
      if (updateError) throw updateError;
      if (!saved) throw new Error("Photo uploaded but could not be linked to the institutional profile.");
    } else {
      const { data: existing, error: lookupError } = await admin
        .from("user_documents").select("id")
        .eq("user_id", user_id).eq("document_type", file_type)
        .order("created_at", { ascending: false }).limit(1).maybeSingle();
      if (lookupError) throw lookupError;
      const documentRow = {
        user_id, institution_id: profile.institution_id, document_type: file_type,
        file_path: path, file_name: String(file_name || file_type).slice(0, 255),
        upload_date: new Date().toISOString(), status: "pending",
        // Both columns are required by the table and have no default.
        file_url: path, uploaded_at: new Date().toISOString(),
      };
      const write = existing?.id
        ? await admin.from("user_documents").update(documentRow).eq("id", existing.id)
        : await admin.from("user_documents").insert(documentRow);
      if (write.error) throw write.error;

      const profileField: Record<string, string> = {
        kcse: "doc_kcse", id: "doc_id", lecturer_id: "doc_lecturer_id",
        kra_pin: "doc_kra_pin", university_cert: "doc_university_cert", cv: "doc_cv",
      };
      const field = profileField[file_type];
      const { error: profileUpdateError } = await admin.from("consolidated_user_profiles_table")
        .update({ [field]: "uploaded", updated_at: new Date().toISOString() })
        .eq("user_id", user_id).eq("institution_id", profile.institution_id);
      if (profileUpdateError) throw profileUpdateError;
    }

    // Read the grades in the background so they are ready when an admin opens the application.
    if (file_type === "kcse" && profile.role === "student") {
      EdgeRuntime.waitUntil(fetch(`${url}/functions/v1/extract-admission-results`, {
        method: "POST",
        headers: { Authorization: `Bearer ${serviceKey}`, "Content-Type": "application/json" },
        body: JSON.stringify({ user_id, force: true }),
      }).catch((error) => console.error("[registration-profile-photo] result reading", error)));
    }

    if (finalize) {
      const { error: tokenError } = await admin.auth.admin.updateUserById(user_id, {
        user_metadata: { ...meta, registration_photo_token: null },
      });
      if (tokenError) throw tokenError;
    }

    return new Response(JSON.stringify({ success: true, path, finalized: Boolean(finalize) }), { status: 200, headers: cors });
  } catch (error) {
    console.error("[registration-profile-photo]", error);
    return new Response(JSON.stringify({ success: false, error: error instanceof Error ? error.message : "Registration file upload failed." }), {
      status: 400, headers: cors,
    });
  }
});