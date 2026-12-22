import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import id.nu.ui.NuButton
import id.nu.ui.NuButtonVariant
import id.nu.ui.NuDialog

@Composable
fun Example() {
    var open by remember { mutableStateOf(false) }

    NuButton("Tutup aduan", onClick = { open = true }, variant = NuButtonVariant.Outline)
    NuDialog(
        open = open,
        onClose = { open = false },
        title = "Tutup aduan?",
        actions = {
            NuButton("Batal", onClick = { open = false }, variant = NuButtonVariant.Outline)
            NuButton("Tutup aduan", onClick = { open = false }, variant = NuButtonVariant.Danger)
        }
    ) {
        Text("Aduan yang ditutup tidak dikerjakan lagi.")
    }
}
