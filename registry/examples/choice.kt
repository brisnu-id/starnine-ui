import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.selection.selectable
import androidx.compose.foundation.selection.toggleable
import androidx.compose.material3.Checkbox
import androidx.compose.material3.CheckboxDefaults
import androidx.compose.material3.RadioButton
import androidx.compose.material3.RadioButtonDefaults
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
    var copy by remember { mutableStateOf(true) }
    var session by remember { mutableStateOf("Pagi") }

    Column(Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
        Row(
            Modifier.fillMaxWidth().heightIn(min = 48.dp).toggleable(copy, role = Role.Checkbox) { copy = it },
            verticalAlignment = Alignment.CenterVertically
        ) {
            Checkbox(copy, onCheckedChange = null, colors = CheckboxDefaults.colors(checkedColor = Nu.Primary))
            Text("Kirim salinan ke email saya", Modifier.padding(start = 10.dp))
        }
        listOf("Pagi", "Siang").forEach { option ->
            Row(
                Modifier.fillMaxWidth().heightIn(min = 48.dp).selectable(session == option, role = Role.RadioButton) { session = option },
                verticalAlignment = Alignment.CenterVertically
            ) {
                RadioButton(session == option, onClick = null, colors = RadioButtonDefaults.colors(selectedColor = Nu.Primary))
                Text(option, Modifier.padding(start = 10.dp))
            }
        }
    }
}
