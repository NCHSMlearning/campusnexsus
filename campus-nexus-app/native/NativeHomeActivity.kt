package co.ke.campusnexus.app

import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.AccountCircle
import androidx.compose.material.icons.filled.Assignment
import androidx.compose.material.icons.filled.Book
import androidx.compose.material.icons.filled.CalendarMonth
import androidx.compose.material.icons.filled.ChevronRight
import androidx.compose.material.icons.filled.Home
import androidx.compose.material.icons.filled.Notifications
import androidx.compose.material.icons.filled.Settings
import androidx.compose.material.icons.filled.SupportAgent
import androidx.compose.material.icons.filled.Tune
import androidx.compose.material.icons.filled.Work
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.NavigationBar
import androidx.compose.material3.NavigationBarItem
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TopAppBar
import androidx.compose.material3.TopAppBarDefaults
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp

private val CnNavy = Color(0xFF071F3B)
private val CnBlue = Color(0xFF1688D4)
private val CnTeal = Color(0xFF11A69A)
private val CnGold = Color(0xFFF2BD4B)
private val CnCanvas = Color(0xFFF4F7FB)
private val CnInk = Color(0xFF142B43)
private val CnMuted = Color(0xFF718198)

private data class CnTab(val id: String, val label: String, val icon: ImageVector)
private val cnTabs = listOf(
    CnTab("home", "Home", Icons.Filled.Home),
    CnTab("learning", "Learning", Icons.Filled.Book),
    CnTab("exams", "Exams", Icons.Filled.Assignment),
    CnTab("services", "Services", Icons.Filled.Work),
    CnTab("more", "More", Icons.Filled.Tune)
)

/**
 * Native workspace entry point within the existing Campus Nexus Android package.
 *
 * Authentication is intentionally delegated to the existing MainActivity and the
 * separate authentication workstream. The auth handoff launches this Activity with:
 * campus_nexus_role, campus_nexus_user_name, campus_nexus_institution_name.
 */
class NativeHomeActivity : ComponentActivity() {
    private var liveProfile by mutableStateOf<CampusProfile?>(null)
    private var profileError by mutableStateOf<String?>(null)

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        window.statusBarColor = android.graphics.Color.rgb(7, 31, 59)
        window.navigationBarColor = android.graphics.Color.rgb(7, 31, 59)
        val role = intent.getStringExtra("campus_nexus_role") ?: "student"
        val user = intent.getStringExtra("campus_nexus_user_name") ?: "Welcome"
        val institution = intent.getStringExtra("campus_nexus_institution_name") ?: "Campus Nexus"
        val accessToken = intent.getStringExtra("campus_nexus_access_token")
        val userId = intent.getStringExtra("campus_nexus_user_id")
        if (!accessToken.isNullOrBlank() && !userId.isNullOrBlank()) {
            Thread {
                try {
                    val profile = CampusNexusData.loadProfile(userId, accessToken)
                    runOnUiThread { liveProfile = profile }
                } catch (error: Exception) {
                    runOnUiThread { profileError = error.message ?: "Unable to load your campus profile." }
                }
            }.start()
        } else {
            profileError = "Waiting for the secure sign-in handoff. Your sign-in process is managed separately."
        }
        setContent { NativeCampusWorkspace(role, user, institution, liveProfile, profileError) }
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun NativeCampusWorkspace(role: String, user: String, institution: String, profile: CampusProfile?, profileError: String?) {
    var selected by rememberSaveable { mutableStateOf("home") }
    val effectiveRole = profile?.role ?: role
    val roleLabel = when (effectiveRole.lowercase().replace("-", "").replace("_", "").replace(" ", "")) {
        "lecturer", "teacher", "staff" -> "Lecturer"
        "institutionadmin", "admin" -> "Institution Admin"
        "superadmin", "superadministrator" -> "Superadmin"
        else -> "Student"
    }

    MaterialTheme(
        colorScheme = androidx.compose.material3.lightColorScheme(
            primary = CnBlue, secondary = CnTeal, tertiary = CnGold,
            background = CnCanvas, surface = Color.White,
            onPrimary = Color.White, onBackground = CnInk, onSurface = CnInk
        )
    ) {
        Surface(Modifier.fillMaxSize(), color = CnCanvas) {
            Scaffold(
                contentWindowInsets = WindowInsets(0, 0, 0, 0),
                containerColor = CnCanvas,
                topBar = {
                    TopAppBar(
                        title = {
                            Row(verticalAlignment = Alignment.CenterVertically) {
                                Box(
                                    Modifier.size(38.dp).background(CnNavy, RoundedCornerShape(12.dp)),
                                    contentAlignment = Alignment.Center
                                ) {
                                    Text("CN", color = CnGold, fontSize = 15.sp, fontWeight = FontWeight.Black)
                                }
                                Spacer(Modifier.width(10.dp))
                                Column {
                                    Text("Campus Nexus", color = CnNavy, fontSize = 16.sp, fontWeight = FontWeight.ExtraBold)
                                    Text(institution, color = CnMuted, fontSize = 10.sp, maxLines = 1, overflow = TextOverflow.Ellipsis)
                                }
                            }
                        },
                        actions = {
                            Icon(Icons.Filled.Notifications, "Notifications", tint = CnNavy, modifier = Modifier.padding(horizontal = 17.dp).clickable { selected = "notifications" })
                        },
                        colors = TopAppBarDefaults.topAppBarColors(containerColor = Color.White)
                    )
                },
                bottomBar = {
                    NavigationBar(containerColor = Color.White) {
                        cnTabs.forEach { tab ->
                            NavigationBarItem(
                                selected = selected == tab.id,
                                onClick = { selected = tab.id },
                                icon = { Icon(tab.icon, contentDescription = tab.label) },
                                label = { Text(tab.label, fontSize = 10.sp) }
                            )
                        }
                    }
                }
            ) { inner ->
                when (selected) {
                    "home" -> NativeHome(profile?.fullName?.takeIf { it.isNotBlank() } ?: user, roleLabel, institution, profile, profileError, onOpen = { selected = it }, modifier = Modifier.padding(inner))
                    "learning" -> NativeModule("Learning", Icons.Filled.Book, roleLabel, "Your units, course materials, learning resources and academic activities.", Modifier.padding(inner))
                    "exams" -> NativeModule("Examinations", Icons.Filled.Assignment, roleLabel, "Your examination timetable, assessments, exam instructions and released results.", Modifier.padding(inner))
                    "services" -> NativeModule("Campus services", Icons.Filled.Work, roleLabel, "Access the services enabled by your institution.", Modifier.padding(inner))
                    "notifications" -> NativeModule("Notifications", Icons.Filled.Notifications, roleLabel, "Institutional updates and account notifications.", Modifier.padding(inner))
                    else -> NativeMore(roleLabel, institution, Modifier.padding(inner))
                }
            }
        }
    }
}

@Composable
private fun NativeHome(user: String, role: String, institution: String, profile: CampusProfile?, profileError: String?, onOpen: (String) -> Unit, modifier: Modifier = Modifier) {
    LazyColumn(
        modifier = modifier.fillMaxSize(),
        contentPadding = PaddingValues(horizontal = 18.dp, vertical = 18.dp),
        verticalArrangement = Arrangement.spacedBy(16.dp)
    ) {
        item {
            Text("Hello, $user", color = CnNavy, fontSize = 23.sp, fontWeight = FontWeight.ExtraBold)
            Spacer(Modifier.height(4.dp))
            Text("$role workspace · $institution", color = CnMuted, fontSize = 12.sp)
        }
        item {
            Card(shape = RoundedCornerShape(23.dp), colors = CardDefaults.cardColors(containerColor = CnNavy)) {
                Box(
                    Modifier.fillMaxWidth()
                        .background(Brush.linearGradient(listOf(CnNavy, Color(0xFF123B61), Color(0xFF0D6477))))
                        .padding(22.dp)
                ) {
                    Column {
                        Text(role.uppercase(), color = CnGold, fontSize = 10.sp, fontWeight = FontWeight.Bold, letterSpacing = 1.4.sp)
                        Spacer(Modifier.height(9.dp))
                        Text("Your campus.\nAll connected.", color = Color.White, fontSize = 26.sp, lineHeight = 31.sp, fontWeight = FontWeight.ExtraBold)
                        Spacer(Modifier.height(8.dp))
                        Text("A native Campus Nexus experience for learning, assessments and campus services.", color = Color(0xFFD4E3F0), fontSize = 12.sp, lineHeight = 18.sp)
                    }
                }
            }
        }
        item {
            Text("Your workspace", color = CnNavy, fontSize = 15.sp, fontWeight = FontWeight.Bold)
            Spacer(Modifier.height(9.dp))
            Card(shape = RoundedCornerShape(18.dp), colors = CardDefaults.cardColors(containerColor = Color.White)) {
                Column(Modifier.padding(16.dp)) {
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        Box(Modifier.size(38.dp).background(Color(0xFFE8F4FC), CircleShape), contentAlignment = Alignment.Center) {
                            Icon(Icons.Filled.AccountCircle, null, tint = CnBlue)
                        }
                        Spacer(Modifier.width(11.dp))
                        Column {
                            Text("My campus profile", color = CnInk, fontWeight = FontWeight.Bold, fontSize = 13.sp)
                            Text(profile?.role?.replaceFirstChar { it.uppercase() } ?: "Secure account handoff", color = CnMuted, fontSize = 11.sp)
                        }
                    }
                    Spacer(Modifier.height(13.dp))
                    if (profile != null) {
                        ProfileLine("Admission / Student ID", profile.admissionNumber ?: profile.studentId ?: "Not assigned")
                        ProfileLine("Programme", profile.program ?: "Not assigned")
                        ProfileLine("Current block", profile.block ?: "Not assigned")
                        ProfileLine("Academic status", profile.status ?: "Not available")
                    } else {
                        Text(profileError ?: "Loading your live profile from Campus Nexus…", color = CnMuted, fontSize = 11.sp, lineHeight = 17.sp)
                    }
                }
            }
        }
        item { Text("Quick access", color = CnNavy, fontSize = 15.sp, fontWeight = FontWeight.Bold) }
        item {
            Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                NativeQuickAction("Learning", "Units, resources and course materials", Icons.Filled.Book, CnBlue) { onOpen("learning") }
                NativeQuickAction("Examinations", "Timetables, assessments and results", Icons.Filled.Assignment, CnTeal) { onOpen("exams") }
                NativeQuickAction("Campus services", "Institution services and support", Icons.Filled.Work, Color(0xFF9166BD)) { onOpen("services") }
            }
        }
    }
}

@Composable
private fun NativeModule(title: String, icon: ImageVector, role: String, detail: String, modifier: Modifier = Modifier) {
    LazyColumn(
        modifier = modifier.fillMaxSize(),
        contentPadding = PaddingValues(18.dp),
        verticalArrangement = Arrangement.spacedBy(15.dp)
    ) {
        item {
            Text(title, color = CnNavy, fontSize = 24.sp, fontWeight = FontWeight.ExtraBold)
            Text("$role workspace", color = CnMuted, fontSize = 12.sp)
        }
        item {
            Card(shape = RoundedCornerShape(20.dp), colors = CardDefaults.cardColors(containerColor = Color.White)) {
                Column(Modifier.fillMaxWidth().padding(20.dp)) {
                    Box(Modifier.size(48.dp).background(Color(0xFFEAF4FB), RoundedCornerShape(15.dp)), contentAlignment = Alignment.Center) {
                        Icon(icon, null, tint = CnBlue, modifier = Modifier.size(25.dp))
                    }
                    Spacer(Modifier.height(14.dp))
                    Text(title, color = CnInk, fontWeight = FontWeight.Bold, fontSize = 17.sp)
                    Spacer(Modifier.height(6.dp))
                    Text(detail, color = CnMuted, fontSize = 12.sp, lineHeight = 18.sp)
                }
            }
        }
    }
}

@Composable
private fun NativeMore(role: String, institution: String, modifier: Modifier = Modifier) {
    val items = listOf(
        Triple("My profile", "Personal and academic profile", Icons.Filled.AccountCircle),
        Triple("Academic calendar", "Important campus dates", Icons.Filled.CalendarMonth),
        Triple("Notifications", "Campus updates and announcements", Icons.Filled.Notifications),
        Triple("Preferences", "App preferences", Icons.Filled.Settings),
        Triple("Help and support", "Get help using Campus Nexus", Icons.Filled.SupportAgent)
    )
    LazyColumn(modifier.fillMaxSize(), contentPadding = PaddingValues(18.dp), verticalArrangement = Arrangement.spacedBy(11.dp)) {
        item {
            Text("More", color = CnNavy, fontSize = 24.sp, fontWeight = FontWeight.ExtraBold)
            Text("$role · $institution", color = CnMuted, fontSize = 12.sp)
        }
        items(items.size) { index ->
            val entry = items[index]
            Card(shape = RoundedCornerShape(16.dp), colors = CardDefaults.cardColors(containerColor = Color.White)) {
                Row(Modifier.fillMaxWidth().clickable { }.padding(15.dp), verticalAlignment = Alignment.CenterVertically) {
                    Icon(entry.third, null, tint = CnBlue, modifier = Modifier.size(23.dp))
                    Spacer(Modifier.width(13.dp))
                    Column(Modifier.weight(1f)) {
                        Text(entry.first, color = CnInk, fontWeight = FontWeight.SemiBold, fontSize = 13.sp)
                        Text(entry.second, color = CnMuted, fontSize = 11.sp)
                    }
                    Icon(Icons.Filled.ChevronRight, null, tint = CnMuted)
                }
            }
        }
    }
}

@Composable
private fun NativeQuickAction(title: String, detail: String, icon: ImageVector, tint: Color, onClick: () -> Unit) {
    Card(
        modifier = Modifier.fillMaxWidth().clickable(onClick = onClick),
        shape = RoundedCornerShape(16.dp),
        colors = CardDefaults.cardColors(containerColor = Color.White)
    ) {
        Row(Modifier.fillMaxWidth().padding(15.dp), verticalAlignment = Alignment.CenterVertically) {
            Box(Modifier.size(42.dp).background(tint.copy(alpha = 0.11f), RoundedCornerShape(13.dp)), contentAlignment = Alignment.Center) {
                Icon(icon, null, tint = tint)
            }
            Spacer(Modifier.width(13.dp))
            Column(Modifier.weight(1f)) {
                Text(title, color = CnInk, fontWeight = FontWeight.Bold, fontSize = 13.sp)
                Text(detail, color = CnMuted, fontSize = 10.sp)
            }
            Icon(Icons.Filled.ChevronRight, null, tint = CnMuted)
        }
    }
}

@Composable
private fun ProfileLine(label: String, value: String) {
    Row(Modifier.fillMaxWidth().padding(vertical = 4.dp), horizontalArrangement = Arrangement.SpaceBetween) {
        Text(label, color = CnMuted, fontSize = 11.sp)
        Spacer(Modifier.width(12.dp))
        Text(value, color = CnInk, fontSize = 11.sp, fontWeight = FontWeight.SemiBold)
    }
}
