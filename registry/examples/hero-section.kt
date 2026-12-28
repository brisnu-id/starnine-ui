import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.Image
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.painter.Painter
import id.nu.ui.NuButton
import id.nu.ui.NuHeroLayout
import id.nu.ui.NuHeroSection

@Composable
fun Example(photo: Painter) {
    var expanded by remember { mutableStateOf(false) }
    NuHeroSection(
        title = "Pagi di kaki gunung",
        eyebrow = "Wisata desa",
        description = "Susuri pematang sawah saat matahari terbit, lalu nikmati sarapan bersama warga desa.",
        layout = NuHeroLayout.Split,
        media = { Image(photo, "Saung di tengah sawah dengan latar gunung", Modifier.fillMaxWidth()) },
        actions = {
            Column {
                NuButton(if (expanded) "Tutup rute" else "Lihat rute", onClick = { expanded = !expanded })
                if (expanded) Text("06.00 Balai desa · 06.30 Terasering · 08.00 Saung sarapan")
            }
        }
    )
}
