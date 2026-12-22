import androidx.compose.foundation.layout.padding
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import id.nu.ui.NuButton
import id.nu.ui.NuButtonVariant
import id.nu.ui.NuCard

@Composable
fun Example() {
    NuCard(
        modifier = Modifier.padding(16.dp),
        title = "Aduan saya",
        actions = { NuButton("Buat aduan", onClick = {}, variant = NuButtonVariant.Outline) }
    ) {
        Text("Tidak bisa masuk ke Persuratan. Sedang ditinjau tim support.")
    }
}
