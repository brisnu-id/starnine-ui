package id.nu.ui

import androidx.compose.foundation.Canvas
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.size
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp

enum class NuLogoColor(val fill: Color) {
    Brand(Nu.Brand500),
    White(Color.White),
    Green(Nu.Brand500),
    Ink(Nu.Ink)
}

@Composable
fun NuLogo(
    modifier: Modifier = Modifier,
    color: NuLogoColor = NuLogoColor.Brand,
    wordmark: Boolean = true,
    size: Dp = 20.dp
) {
    Row(
        modifier.clearAndSetSemantics { contentDescription = "Design System 9" },
        horizontalArrangement = Arrangement.spacedBy(8.dp),
        verticalAlignment = Alignment.CenterVertically
    ) {
        // the boxes of assets/brand/mark.svg, on its 74 x 74 grid
        Canvas(Modifier.size(size)) {
            val unit = this.size.width / 74f
            fun box(x: Float, y: Float, width: Float, height: Float, fill: Color) = drawRoundRect(
                fill,
                topLeft = Offset(x * unit, y * unit),
                size = Size(width * unit, height * unit),
                cornerRadius = CornerRadius(3f * unit)
            )
            box(0f, 0f, 19f, 74f, color.fill)
            box(25f, 0f, 49f, 14f, if (color == NuLogoColor.Brand) Nu.Accent else color.fill)
            box(25f, 20f, 49f, 54f, color.fill)
        }
        if (wordmark) {
            Text(
                "Design System 9",
                color = if (color == NuLogoColor.White) Color.White else Nu.Ink,
                fontSize = 15.sp,
                fontWeight = FontWeight.SemiBold
            )
        }
    }
}
