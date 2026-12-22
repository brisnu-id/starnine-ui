import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.padding
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import id.nu.ui.NuCombobox
import id.nu.ui.NuField
import id.nu.ui.NuOption

private val regions = listOf(
    NuOption("aceh", "PWNU Aceh", "Sumatera"),
    NuOption("lampung", "PWNU Lampung", "Sumatera"),
    NuOption("jawa-barat", "PWNU Jawa Barat", "Jawa"),
    NuOption("jawa-timur", "PWNU Jawa Timur", "Jawa"),
    NuOption("bali", "PWNU Bali", "Bali dan Nusa Tenggara")
)

@Composable
fun Example() {
    var region by remember { mutableStateOf("jawa-timur") }

    Column(Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(16.dp)) {
        NuField("Wilayah", hint = "Buka, lalu ketik untuk mencari.") { modifier ->
            NuCombobox(regions, region, { region = it }, modifier)
        }
    }
}
