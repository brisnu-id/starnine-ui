import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import id.nu.ui.Nu
import id.nu.ui.NuLogo
import id.nu.ui.NuLogoColor

@Composable
fun Example() {
    Column(Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(16.dp)) {
        NuLogo()
        NuLogo(color = NuLogoColor.Green)
        NuLogo(color = NuLogoColor.Ink)
        NuLogo(
            modifier = Modifier.background(Nu.Brand500, RoundedCornerShape(Nu.RadiusCard)).padding(12.dp),
            color = NuLogoColor.White
        )
        NuLogo(wordmark = false, size = 40.dp)
    }
}
