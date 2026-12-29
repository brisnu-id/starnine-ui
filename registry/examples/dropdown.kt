import androidx.compose.foundation.layout.Column
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import id.nu.ui.NuDropdown

@Composable
fun Example() {
    var current by remember { mutableStateOf("Panduan") }
    Column {
        NuDropdown("Sumber daya", listOf("Panduan", "Komponen", "Spasi", "Pedoman brand")) {
            current = it
        }
        Text(current)
    }
}
