import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.padding
import androidx.compose.material3.Slider
import androidx.compose.material3.SliderDefaults
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import id.nu.ui.Nu
import id.nu.ui.NuField

@Composable
fun Example() {
    var priority by remember { mutableStateOf(3f) }

    Column(Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
        NuField("Prioritas aduan", hint = "1 rendah, 5 mendesak.") { modifier ->
            Slider(
                priority,
                { priority = it },
                modifier,
                valueRange = 1f..5f,
                steps = 3,
                colors = SliderDefaults.colors(thumbColor = Nu.Primary, activeTrackColor = Nu.Primary)
            )
        }
    }
}
