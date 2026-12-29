import androidx.compose.foundation.layout.Row
import androidx.compose.runtime.Composable
import androidx.compose.ui.unit.dp
import id.nu.ui.NuAvatar
import id.nu.ui.NuAvatarStatus

@Composable
fun Example() {
    Row {
        NuAvatar("Raka Putra", size = 48.dp, status = NuAvatarStatus.Online)
        NuAvatar("Ayu Lestari", status = NuAvatarStatus.Away, square = true)
        NuAvatar()
    }
}
