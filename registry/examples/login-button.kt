import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.runtime.Composable
import androidx.compose.ui.unit.dp
import id.nu.ui.NuButtonVariant
import id.nu.ui.NuLoginButton

@Composable
fun Example(login: () -> Unit) {
    Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
        NuLoginButton(onClick = login)
        NuLoginButton(onClick = login, variant = NuButtonVariant.Primary)
        NuLoginButton(onClick = login, variant = NuButtonVariant.Accent)
        NuLoginButton(onClick = login, variant = NuButtonVariant.Ghost)
    }
}
