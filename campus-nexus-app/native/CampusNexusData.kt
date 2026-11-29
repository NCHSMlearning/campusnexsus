package co.ke.campusnexus.app

import android.net.Uri
import org.json.JSONArray
import java.net.HttpURLConnection
import java.net.URL

data class CampusProfile(
    val fullName: String?,
    val role: String?,
    val status: String?,
    val institutionId: String?,
    val admissionNumber: String?,
    val studentId: String?,
    val program: String?,
    val block: String?
)

/**
 * Read-only native data access. It uses the active user's short-lived Supabase
 * access token handed over by the separate authentication flow. No credentials
 * are persisted here and no sign-in/session behaviour is implemented.
 */
object CampusNexusData {
    private const val SUPABASE_URL = "https://irahplkvocaakjxuisto.supabase.co"
    private const val SUPABASE_ANON_KEY = "sb_publishable_5Cg5FFudf03UnmOXGNGMHQ_uK9S-uQX"

    fun loadProfile(userId: String, accessToken: String): CampusProfile {
        require(userId.isNotBlank() && accessToken.isNotBlank()) { "Secure account context is incomplete." }
        val select = "user_id,full_name,role,status,institution_id,admission_number,student_id,program,program_type,current_block,block"
        val endpoint = "$SUPABASE_URL/rest/v1/consolidated_user_profiles_table" +
            "?select=$select&user_id=eq.${Uri.encode(userId)}&limit=1"
        val connection = (URL(endpoint).openConnection() as HttpURLConnection).apply {
            requestMethod = "GET"
            connectTimeout = 12000
            readTimeout = 18000
            setRequestProperty("apikey", SUPABASE_ANON_KEY)
            setRequestProperty("Authorization", "Bearer $accessToken")
            setRequestProperty("Accept", "application/json")
            setRequestProperty("Cache-Control", "no-store")
        }
        try {
            val status = connection.responseCode
            val body = (if (status in 200..299) connection.inputStream else connection.errorStream)
                ?.bufferedReader()?.use { it.readText() }.orEmpty()
            if (status !in 200..299) {
                throw IllegalStateException("Campus profile request failed (HTTP $status).")
            }
            val rows = JSONArray(body)
            if (rows.length() == 0) throw IllegalStateException("No Campus Nexus profile is linked to this account.")
            val row = rows.getJSONObject(0)
            return CampusProfile(
                fullName = row.optString("full_name").takeUnless { it == "null" || it.isBlank() },
                role = row.optString("role").takeUnless { it == "null" || it.isBlank() },
                status = row.optString("status").takeUnless { it == "null" || it.isBlank() },
                institutionId = row.optString("institution_id").takeUnless { it == "null" || it.isBlank() },
                admissionNumber = row.optString("admission_number").takeUnless { it == "null" || it.isBlank() },
                studentId = row.optString("student_id").takeUnless { it == "null" || it.isBlank() },
                program = (row.optString("program").takeUnless { it == "null" || it.isBlank() }
                    ?: row.optString("program_type").takeUnless { it == "null" || it.isBlank() }),
                block = (row.optString("block").takeUnless { it == "null" || it.isBlank() }
                    ?: row.optString("current_block").takeUnless { it == "null" || it.isBlank() })
            )
        } finally {
            connection.disconnect()
        }
    }
}
