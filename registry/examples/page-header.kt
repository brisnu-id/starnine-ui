import androidx.compose.foundation.layout.padding
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import id.nu.ui.NuButton
import id.nu.ui.NuPageHeader

@Composable
fun Example() {
    NuPageHeader(
        title = "Aduan saya",
        modifier = Modifier.padding(16.dp),
        eyebrow = "Helpdesk",
        description = "Semua aduan yang pernah kamu kirim.",
        actions = { NuButton("Buat aduan", onClick = {}) }
    )
}
