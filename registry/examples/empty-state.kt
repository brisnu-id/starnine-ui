import androidx.compose.runtime.Composable
import id.nu.ui.NuButton
import id.nu.ui.NuEmptyState

@Composable
fun Example() {
    NuEmptyState(
        title = "Belum ada aduan",
        description = "Aduan yang kamu kirim muncul di sini.",
        actions = { NuButton("Buat aduan", onClick = {}) }
    )
}
