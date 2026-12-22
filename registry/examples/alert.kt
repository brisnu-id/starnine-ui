import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.padding
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import id.nu.ui.NuAlert
import id.nu.ui.NuTone

@Composable
fun Example() {
    Column(Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
        NuAlert("Perubahan profil sudah disimpan.", tone = NuTone.Success, title = "Tersimpan")
        NuAlert("Tim support membalas di hari kerja.")
        NuAlert("Lampirkan tangkapan layar bila ada.", tone = NuTone.Warning, title = "Belum lengkap")
        NuAlert("Periksa koneksi lalu coba lagi.", tone = NuTone.Danger, title = "Gagal mengirim")
    }
}
