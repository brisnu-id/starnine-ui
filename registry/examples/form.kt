import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.selection.toggleable
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Checkbox
import androidx.compose.material3.CheckboxDefaults
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.unit.dp
import id.nu.ui.Nu
import id.nu.ui.NuButton
import id.nu.ui.NuButtonVariant
import id.nu.ui.NuField
import id.nu.ui.NuTextField

@Composable
fun Example() {
    var name by remember { mutableStateOf("") }
    var phone by remember { mutableStateOf("") }
    var agreed by remember { mutableStateOf(false) }

    Column(
        Modifier.verticalScroll(rememberScrollState()).padding(16.dp),
        verticalArrangement = Arrangement.spacedBy(16.dp)
    ) {
        NuField("Nama lengkap") { modifier ->
            NuTextField(name, { name = it }, modifier, placeholder = "Sesuai KTP")
        }
        NuField("Nomor WhatsApp") { modifier ->
            NuTextField(phone, { phone = it }, modifier, placeholder = "8125 1234 3242")
        }
        Row(
            Modifier.fillMaxWidth().toggleable(agreed, role = Role.Checkbox) { agreed = it },
            verticalAlignment = Alignment.CenterVertically
        ) {
            Checkbox(agreed, onCheckedChange = null, colors = CheckboxDefaults.colors(checkedColor = Nu.Primary))
            Text("Data yang saya isi benar", Modifier.padding(start = 10.dp))
        }
        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            NuButton("Daftar", onClick = {}, enabled = name.isNotEmpty() && agreed)
            NuButton(
                "Kosongkan",
                onClick = {
                    name = ""
                    phone = ""
                    agreed = false
                },
                variant = NuButtonVariant.Ghost
            )
        }
    }
}
