import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.ui.text.input.KeyboardType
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
import id.nu.ui.NuButton
import id.nu.ui.NuField
import id.nu.ui.NuTextField

@Composable
fun Example() {
    var phone by remember { mutableStateOf("") }
    var query by remember { mutableStateOf("") }

    Column(Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(16.dp)) {
        NuField("Nomor WhatsApp") { modifier ->
            NuTextField(
                phone,
                { phone = it },
                modifier,
                placeholder = "8125 1234 3242",
                keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Phone)
            )
        }
        NuField("Cari anggota") { modifier ->
            NuTextField(query, { query = it }, modifier, placeholder = "Nama atau NIK")
        }
        NuButton("Cari", onClick = {})
    }
}
