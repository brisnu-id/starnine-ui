import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.padding
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import id.nu.ui.NuBadge
import id.nu.ui.NuTone

@Composable
fun Example() {
    Column(Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
        NuBadge("Diterima")
        NuBadge("Ditinjau", tone = NuTone.Cyan)
        NuBadge("Diteruskan", tone = NuTone.Warning)
        NuBadge("Dikerjakan", tone = NuTone.Info)
        NuBadge("Selesai", tone = NuTone.Success)
        NuBadge("Ditutup", tone = NuTone.Danger)
        NuBadge("Baru", tone = NuTone.Accent)
    }
}
