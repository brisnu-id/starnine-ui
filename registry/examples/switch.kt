import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.selection.toggleable
import androidx.compose.material3.Switch
import androidx.compose.material3.SwitchDefaults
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

@Composable
fun Example() {
    var email by remember { mutableStateOf(true) }
    var profile by remember { mutableStateOf(false) }

    Column(Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
        Row(
            Modifier.fillMaxWidth().toggleable(email, role = Role.Switch) { email = it },
            horizontalArrangement = Arrangement.SpaceBetween,
            verticalAlignment = Alignment.CenterVertically
        ) {
            Text("Notifikasi email")
            Switch(email, onCheckedChange = null, colors = SwitchDefaults.colors(checkedTrackColor = Nu.Primary))
        }
        Row(
            Modifier.fillMaxWidth().toggleable(profile, role = Role.Switch) { profile = it },
            horizontalArrangement = Arrangement.SpaceBetween,
            verticalAlignment = Alignment.CenterVertically
        ) {
            Text("Tampilkan profil ke publik")
            Switch(profile, onCheckedChange = null, colors = SwitchDefaults.colors(checkedTrackColor = Nu.Primary))
        }
    }
}
