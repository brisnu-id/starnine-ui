package id.nu.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp

@Composable
fun NuAlert(
    message: String,
    modifier: Modifier = Modifier,
    tone: NuTone = NuTone.Info,
    title: String? = null
) {
    val shape = RoundedCornerShape(Nu.RadiusCard)
    Column(
        modifier
            .fillMaxWidth()
            .background(tone.background, shape)
            .border(1.dp, tone.line, shape)
            .padding(horizontal = 16.dp, vertical = 12.dp)
            .semantics(mergeDescendants = true) {
                liveRegion = if (tone == NuTone.Danger) LiveRegionMode.Assertive else LiveRegionMode.Polite
            }
    ) {
        if (title != null) Text(title, color = tone.text, fontSize = 14.sp, fontWeight = FontWeight.SemiBold)
        Text(message, color = tone.text, fontSize = 14.sp)
    }
}
