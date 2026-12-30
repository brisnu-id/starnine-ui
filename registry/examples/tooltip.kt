import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import id.nu.ui.NuTooltip

@Composable
fun Example() {
    NuTooltip("Hanya anggota tim yang dapat melihat dokumen ini.") { Text("Akses") }
}
