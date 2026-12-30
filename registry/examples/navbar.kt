import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import id.nu.ui.NuNavbar

@Composable
fun Example() {
    var current by remember { mutableStateOf("Beranda") }
    NuNavbar("Starnine UI", listOf("Beranda", "Komponen", "Spasi"), current) { current = it }
}
