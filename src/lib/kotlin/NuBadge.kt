package id.nu.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp

@Composable
fun NuBadge(text: String, modifier: Modifier = Modifier, tone: NuTone = NuTone.Neutral) {
    Text(
        text.uppercase(),
        modifier
            .background(tone.background, CircleShape)
            .border(1.dp, tone.line, CircleShape)
            .padding(horizontal = 12.dp, vertical = 4.dp),
        color = tone.text,
        fontSize = 11.sp,
        fontFamily = FontFamily.Monospace,
        letterSpacing = 1.3.sp,
        maxLines = 1
    )
}
