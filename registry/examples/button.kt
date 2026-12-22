import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.padding
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import id.nu.ui.NuButton
import id.nu.ui.NuButtonVariant

@Composable
fun Example() {
    Column(Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
        NuButton("Simpan", onClick = {})
        NuButton("Daftar", onClick = {}, variant = NuButtonVariant.Accent)
        NuButton("Batal", onClick = {}, variant = NuButtonVariant.Outline)
        NuButton("Lewati", onClick = {}, variant = NuButtonVariant.Ghost)
        NuButton("Hapus", onClick = {}, variant = NuButtonVariant.Danger)
        NuButton("Mengirim", onClick = {}, loading = true)
        NuButton("Nonaktif", onClick = {}, enabled = false)
    }
}
