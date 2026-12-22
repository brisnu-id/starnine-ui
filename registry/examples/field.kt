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
import id.nu.ui.NuField
import id.nu.ui.NuTextField

@Composable
fun Example() {
    var email by remember { mutableStateOf("") }
    var title by remember { mutableStateOf("") }
    val titleError = if (title.isEmpty()) "Judul wajib diisi." else null

    Column(Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(16.dp)) {
        NuField("Email", hint = "Gunakan email yang terdaftar.") { modifier ->
            NuTextField(email, { email = it }, modifier, placeholder = "nama@mail.nu.id")
        }
        NuField("Judul aduan", error = titleError) { modifier ->
            NuTextField(title, { title = it }, modifier, isError = titleError != null)
        }
    }
}
