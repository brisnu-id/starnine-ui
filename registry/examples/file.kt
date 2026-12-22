import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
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
import id.nu.ui.NuButtonVariant
import id.nu.ui.NuField

@Composable
fun Example() {
    var file by remember { mutableStateOf<String?>(null) }
    val picker = rememberLauncherForActivityResult(ActivityResultContracts.OpenDocument()) { uri ->
        file = uri?.lastPathSegment
    }

    Column(Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
        NuField("Surat pengantar", hint = file ?: "PDF, paling besar 2 MB.") { modifier ->
            NuButton(
                "Pilih berkas",
                onClick = { picker.launch(arrayOf("application/pdf")) },
                modifier = modifier,
                variant = NuButtonVariant.Outline
            )
        }
    }
}
