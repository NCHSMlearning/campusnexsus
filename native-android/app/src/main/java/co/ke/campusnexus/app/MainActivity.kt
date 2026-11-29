package co.ke.campusnexus.app

import android.content.Intent
import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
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
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.AccountCircle
import androidx.compose.material.icons.filled.Assignment
import androidx.compose.material.icons.filled.Book
import androidx.compose.material.icons.filled.CalendarMonth
import androidx.compose.material.icons.filled.ChevronRight
import androidx.compose.material.icons.filled.Dashboard
import androidx.compose.material.icons.filled.HelpOutline
import androidx.compose.material.icons.filled.Home
import androidx.compose.material.icons.filled.Notifications
import androidx.compose.material.icons.filled.School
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
import androidx.compose.material3.NavigationRail
import androidx.compose.material3.NavigationRailItem
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TopAppBar
import androidx.compose.material3.TopAppBarDefaults
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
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
import androidx.navigation.NavGraph.Companion.findStartDestination
import androidx.navigation.compose.NavHost
import androidx.navigation.compose.composable
import androidx.navigation.compose.currentBackStackEntryAsState
import androidx.navigation.compose.rememberNavController

private val Navy = Color(0xFF071F3B)
private val NavyLight = Color(0xFF123B61)
private val Blue = Color(0xFF1688D4)
private val Teal = Color(0xFF11A69A)
private val Gold = Color(0xFFF2BD4B)
private val Canvas = Color(0xFFF4F7FB)
private val Ink = Color(0xFF142B43)
private val Muted = Color(0xFF718198)

private enum class CampusRole(val title: String, val greeting: String) {
    STUDENT("Student", "Your learning, organised."),
    LECTURER("Lecturer", "Your teaching workspace."),
    INSTITUTION_ADMIN("Institution Admin", "Your institution at a glance."),
    SUPERADMIN("Superadmin", "Your Campus Nexus overview.");

    companion object {
        fun from(value: String?): CampusRole = when (value?.lowercase()?.replace("-", "")?.replace("_", "")?.replace(" ", "")) {
            "lecturer", "teacher", "staff" -> LECTURER
            "institutionadmin", "admin" -> INSTITUTION_ADMIN
            "superadmin", "superadministrator" -> SUPERADMIN
            else -> STUDENT
        }
    }
}

/**
 * Handoff contract for the separate authentication workstream.
 * This app intentionally does not implement or alter sign-in, PIN, biometrics,
 * password handling, or session persistence.
 */
private data class LaunchContext(
    val role: CampusRole,
    val displayName: String,
    val institutionName: String
) {
    companion object {
        fun from(intent: Intent?): LaunchContext = LaunchContext(
            role = CampusRole.from(intent?.getStringExtra("campus_nexus_role")),
            displayName = intent?.getStringExtra("campus_nexus_user_name")
                ?.takeIf { it.isNotBlank() } ?: "Welcome",
            institutionName = intent?.getStringExtra("campus_nexus_institution_name")
                ?.takeIf { it.isNotBlank() } ?: "Campus Nexus"
        )
    }
}

private data class Destination(
    val route: String,
    val label: String,
    val icon: ImageVector
)

private val destinations = listOf(
    Destination("home", "Home", Icons.Filled.Home),
    Destination("learning", "Learning", Icons.Filled.Book),
    Destination("exams", "Exams", Icons.Filled.Assignment),
    Destination("services", "Services", Icons.Filled.Work),
    Destination("more", "More", Icons.Filled.Tune)
)

class MainActivity : ComponentActivity() {
    private var launchContext by mutableStateOf(LaunchContext.from(null))

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        launchContext = LaunchContext.from(intent)
        window.statusBarColor = android.graphics.Color.rgb(7, 31, 59)
        window.navigationBarColor = android.graphics.Color.rgb(7, 31, 59)
        setContent { CampusNexusApp(launchContext) }
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        setIntent(intent)
        launchContext = LaunchContext.from(intent)
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun CampusNexusApp(context: LaunchContext) {
    val navController = rememberNavController()
    val backStack by navController.currentBackStackEntryAsState()
    val currentRoute = backStack?.destination?.route ?: "home"

    MaterialTheme(
        colorScheme = androidx.compose.material3.lightColorScheme(
            primary = Blue,
            secondary = Teal,
            tertiary = Gold,
            background = Canvas,
            surface = Color.White,
            onPrimary = Color.White,
            onBackground = Ink,
            onSurface = Ink
        )
    ) {
        Surface(modifier = Modifier.fillMaxSize(), color = Canvas) {
            BoxWithConstraints(Modifier.fillMaxSize()) {
                val wide = maxWidth >= 720.dp
                Scaffold(
                    contentWindowInsets = WindowInsets(0),
                    containerColor = Canvas,
                    topBar = {
                        TopAppBar(
                            title = {
                                Row(verticalAlignment = Alignment.CenterVertically) {
                                    Box(
                                        modifier = Modifier
                                            .size(38.dp)
                                            .background(Navy, RoundedCornerShape(12.dp)),
                                        contentAlignment = Alignment.Center
                                    ) {
                                        Icon(Icons.Filled.School, null, tint = Gold, modifier = Modifier.size(22.dp))
                                    }
                                    Spacer(Modifier.width(11.dp))
                                    Column(verticalArrangement = Arrangement.Center) {
                                        Text("Campus Nexus", fontWeight = FontWeight.ExtraBold, fontSize = 17.sp, color = Navy)
                                        Text(context.institutionName, fontSize = 10.sp, color = Muted, maxLines = 1, overflow = TextOverflow.Ellipsis)
                                    }
                                }
                            },
                            actions = {
                                Icon(
                                    Icons.Filled.Notifications,
                                    contentDescription = "Notifications",
                                    tint = Navy,
                                    modifier = Modifier.padding(horizontal = 18.dp).size(22.dp)
                                )
                            },
                            colors = TopAppBarDefaults.topAppBarColors(containerColor = Color.White)
                        )
                    },
                    bottomBar = {
                        if (!wide) {
                            NavigationBar(containerColor = Color.White) {
                                destinations.forEach { destination ->
                                    NavigationBarItem(
                                        selected = currentRoute == destination.route,
                                        onClick = {
                                            navController.navigate(destination.route) {
                                                popUpTo(navController.graph.findStartDestination().id) { saveState = true }
                                                launchSingleTop = true
                                                restoreState = true
                                            }
                                        },
                                        icon = { Icon(destination.icon, contentDescription = destination.label) },
                                        label = { Text(destination.label, fontSize = 10.sp) }
                                    )
                                }
                            }
                        }
                    }
                ) { padding ->
                    Row(
                        modifier = Modifier.fillMaxSize().padding(padding)
                    ) {
                        if (wide) {
                            NavigationRail(containerColor = Color.White) {
                                destinations.forEach { destination ->
                                    NavigationRailItem(
                                        selected = currentRoute == destination.route,
                                        onClick = {
                                            navController.navigate(destination.route) {
                                                popUpTo(navController.graph.findStartDestination().id) { saveState = true }
                                                launchSingleTop = true
                                                restoreState = true
                                            }
                                        },
                                        icon = { Icon(destination.icon, contentDescription = destination.label) },
                                        label = { Text(destination.label, fontSize = 10.sp) }
                                    )
                                }
                            }
                        }
                        NavHost(
                            navController = navController,
                            startDestination = "home",
                            modifier = Modifier.weight(1f).fillMaxSize()
                        ) {
                            composable("home") {
                                HomeScreen(context) { route -> navController.navigate(route) }
                            }
                            composable("learning") { ModuleScreen(context, "Learning", Icons.Filled.Book, "Learning resources, registered units, course materials and your learning activities.") }
                            composable("exams") { ModuleScreen(context, "Examinations", Icons.Filled.Assignment, "Exam timetable, assessments, examination instructions and released results.") }
                            composable("services") { ModuleScreen(context, "Campus services", Icons.Filled.Work, "Access the services made available by your institution.") }
                            composable("more") { MoreScreen(context) }
                        }
                    }
                }
            }
        }
    }
}

@Composable
private fun HomeScreen(context: LaunchContext, onNavigate: (String) -> Unit) {
    LazyColumn(
        modifier = Modifier.fillMaxSize(),
        contentPadding = PaddingValues(start = 18.dp, end = 18.dp, top = 18.dp, bottom = 28.dp),
        verticalArrangement = Arrangement.spacedBy(16.dp)
    ) {
        item {
            Column {
                Text("Hello, ${context.displayName}", color = Navy, fontSize = 23.sp, fontWeight = FontWeight.ExtraBold)
                Spacer(Modifier.height(4.dp))
                Text(context.role.greeting, color = Muted, fontSize = 13.sp)
            }
        }
        item {
            Card(
                modifier = Modifier.fillMaxWidth(),
                shape = RoundedCornerShape(24.dp),
                colors = CardDefaults.cardColors(containerColor = Navy)
            ) {
                Box(
                    modifier = Modifier
                        .fillMaxWidth()
                        .background(Brush.linearGradient(listOf(Navy, NavyLight, Color(0xFF0D6477))))
                        .padding(22.dp)
                ) {
                    Column {
                        Text(context.role.title.uppercase(), color = Gold, fontSize = 10.sp, fontWeight = FontWeight.Bold, letterSpacing = 1.5.sp)
                        Spacer(Modifier.height(9.dp))
                        Text("Your campus.
All connected.", color = Color.White, fontSize = 25.sp, lineHeight = 31.sp, fontWeight = FontWeight.ExtraBold)
                        Spacer(Modifier.height(9.dp))
                        Text("One place for learning, assessments and campus services.", color = Color(0xFFD4E3F0), fontSize = 12.sp, lineHeight = 18.sp)
                    }
                }
            }
        }
        item {
            SectionTitle("Your workspace", "Live information")
            Card(
                modifier = Modifier.fillMaxWidth(),
                shape = RoundedCornerShape(18.dp),
                colors = CardDefaults.cardColors(containerColor = Color.White)
            ) {
                Column(Modifier.padding(16.dp)) {
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        Box(Modifier.size(38.dp).background(Color(0xFFE8F4FC), CircleShape), contentAlignment = Alignment.Center) {
                            Icon(Icons.Filled.Dashboard, null, tint = Blue)
                        }
                        Spacer(Modifier.width(11.dp))
                        Column {
                            Text("Campus data connection", fontWeight = FontWeight.Bold, color = Ink, fontSize = 13.sp)
                            Text("Ready for your secure account handoff", color = Muted, fontSize = 11.sp)
                        }
                    }
                    Spacer(Modifier.height(12.dp))
                    Text(
                        "Your live academic records will appear here when the separate sign-in and session integration is connected. No sample figures are being presented as real data.",
                        color = Muted,
                        fontSize = 11.sp,
                        lineHeight = 17.sp
                    )
                }
            }
        }
        item { SectionTitle("Quick access", "Go straight to a module") }
        item {
            Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                QuickAction("Learning", "Units, resources and course materials", Icons.Filled.Book, Blue) { onNavigate("learning") }
                QuickAction("Examinations", "Timetables, assessments and results", Icons.Filled.Assignment, Teal) { onNavigate("exams") }
                QuickAction("Campus services", "Your institution's digital services", Icons.Filled.Work, Color(0xFF9A6BCB)) { onNavigate("services") }
            }
        }
        item {
            Row(verticalAlignment = Alignment.CenterVertically) {
                Icon(Icons.Filled.CalendarMonth, null, tint = Muted, modifier = Modifier.size(17.dp))
                Spacer(Modifier.width(8.dp))
                Text("Campus Nexus · Native Android workspace", color = Muted, fontSize = 10.sp)
            }
        }
    }
}

@Composable
private fun ModuleScreen(context: LaunchContext, title: String, icon: ImageVector, description: String) {
    LazyColumn(
        modifier = Modifier.fillMaxSize(),
        contentPadding = PaddingValues(18.dp),
        verticalArrangement = Arrangement.spacedBy(16.dp)
    ) {
        item {
            Text(title, color = Navy, fontSize = 24.sp, fontWeight = FontWeight.ExtraBold)
            Spacer(Modifier.height(5.dp))
            Text("${context.role.title} workspace · ${context.institutionName}", color = Muted, fontSize = 12.sp)
        }
        item {
            Card(
                modifier = Modifier.fillMaxWidth(),
                shape = RoundedCornerShape(20.dp),
                colors = CardDefaults.cardColors(containerColor = Color.White)
            ) {
                Column(Modifier.padding(20.dp), horizontalAlignment = Alignment.Start) {
                    Box(Modifier.size(48.dp).background(Color(0xFFEAF4FB), RoundedCornerShape(15.dp)), contentAlignment = Alignment.Center) {
                        Icon(icon, null, tint = Blue, modifier = Modifier.size(25.dp))
                    }
                    Spacer(Modifier.height(14.dp))
                    Text(title, color = Ink, fontWeight = FontWeight.Bold, fontSize = 17.sp)
                    Spacer(Modifier.height(6.dp))
                    Text(description, color = Muted, fontSize = 12.sp, lineHeight = 18.sp)
                    Spacer(Modifier.height(18.dp))
                    Text("Waiting for your live campus data connection.", color = Teal, fontWeight = FontWeight.SemiBold, fontSize = 11.sp)
                }
            }
        }
    }
}

@Composable
private fun MoreScreen(context: LaunchContext) {
    val entries = listOf(
        Triple("My profile", "Personal and academic profile", Icons.Filled.AccountCircle),
        Triple("Academic calendar", "Important campus dates", Icons.Filled.CalendarMonth),
        Triple("Notifications", "Campus updates and announcements", Icons.Filled.Notifications),
        Triple("Preferences", "App appearance and preferences", Icons.Filled.Settings),
        Triple("Help and support", "Get help using Campus Nexus", Icons.Filled.SupportAgent),
        Triple("About Campus Nexus", "Native Android application", Icons.Filled.HelpOutline)
    )
    LazyColumn(
        modifier = Modifier.fillMaxSize(),
        contentPadding = PaddingValues(18.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp)
    ) {
        item {
            Text("More", color = Navy, fontSize = 24.sp, fontWeight = FontWeight.ExtraBold)
            Spacer(Modifier.height(4.dp))
            Text("${context.role.title} · ${context.institutionName}", color = Muted, fontSize = 12.sp)
        }
        items(entries) { entry ->
            Card(
                modifier = Modifier.fillMaxWidth(),
                shape = RoundedCornerShape(16.dp),
                colors = CardDefaults.cardColors(containerColor = Color.White)
            ) {
                Row(
                    modifier = Modifier.fillMaxWidth().clickable { }.padding(15.dp),
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    Icon(entry.third, null, tint = Blue, modifier = Modifier.size(23.dp))
                    Spacer(Modifier.width(13.dp))
                    Column(Modifier.weight(1f)) {
                        Text(entry.first, color = Ink, fontWeight = FontWeight.SemiBold, fontSize = 13.sp)
                        Text(entry.second, color = Muted, fontSize = 11.sp)
                    }
                    Icon(Icons.Filled.ChevronRight, null, tint = Muted)
                }
            }
        }
        item {
            Text("Campus Nexus Native · Preview build", color = Muted, fontSize = 10.sp, modifier = Modifier.padding(top = 8.dp))
        }
    }
}

@Composable
private fun SectionTitle(title: String, subtitle: String) {
    Row(verticalAlignment = Alignment.Bottom, horizontalArrangement = Arrangement.SpaceBetween, modifier = Modifier.fillMaxWidth()) {
        Text(title, color = Navy, fontWeight = FontWeight.Bold, fontSize = 15.sp)
        Text(subtitle, color = Muted, fontSize = 10.sp)
    }
}

@Composable
private fun QuickAction(title: String, detail: String, icon: ImageVector, tint: Color, onClick: () -> Unit) {
    Card(
        modifier = Modifier.fillMaxWidth().clickable(onClick = onClick),
        shape = RoundedCornerShape(16.dp),
        colors = CardDefaults.cardColors(containerColor = Color.White)
    ) {
        Row(
            modifier = Modifier.fillMaxWidth().padding(15.dp),
            verticalAlignment = Alignment.CenterVertically
        ) {
            Box(Modifier.size(42.dp).background(tint.copy(alpha = 0.11f), RoundedCornerShape(13.dp)), contentAlignment = Alignment.Center) {
                Icon(icon, null, tint = tint)
            }
            Spacer(Modifier.width(13.dp))
            Column(Modifier.weight(1f)) {
                Text(title, color = Ink, fontWeight = FontWeight.Bold, fontSize = 13.sp)
                Text(detail, color = Muted, fontSize = 10.sp)
            }
            Icon(Icons.Filled.ChevronRight, null, tint = Muted)
        }
    }
}
