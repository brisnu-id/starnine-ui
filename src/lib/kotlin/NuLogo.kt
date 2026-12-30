package id.nu.ui

import androidx.compose.foundation.Canvas
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.size
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.drawscope.scale
import androidx.compose.ui.graphics.vector.PathParser
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp

enum class NuLogoColor(val fill: Color) {
    Brand(Color.Black),
    White(Color.White),
    Green(Nu.Brand500),
    Ink(Nu.Ink)
}

// Four pieces frame the nine-point star in assets/brand/mark.svg.
private val logoMark = PathParser().parsePathString(
    "M41.5 18.5C46.5 6.9 57.4 0 67.8 2.4L99.2 9.9C101.7 10.5 102.6 13 101.1 15.2L81.2 45.5C79.6 47.9 76.8 47.9 75.1 45.5L62.5 29.1C60 25.8 55.4 27.7 56 31.9L59.1 54.7C59.5 57.7 57.7 59.9 55.1 59.6L30 56.6C27.6 56.4 26.4 54 27.5 51.5Z" +
        "M104.6 16.4C105.1 13.5 107.7 11.8 110.3 12.5L150.6 22.1C165.1 25.5 172.4 40.9 166 56.7L150.7 93C149.3 96.4 146.2 97.7 143.2 96.1L109 78.4C106.2 76.8 106.1 73 108.8 70.8L132.8 51.2C136.4 48.4 133.9 42.8 129.4 44.3L101.5 53.5C98.3 54.4 95.9 52.3 96.6 49Z" +
        "M101 98C98.3 95 100.4 91.1 104 91.8L142.2 99.4C145.5 100 146.8 103.2 145.4 106.6L123.3 158.2C117.3 172.7 100.7 178.3 87.7 170.9L49 146.3C46.4 144.6 46.1 141.4 48.1 138.8L66.4 112.7C68.6 109.6 72.1 110.1 73.1 113.6L79.9 139.9C81.1 144.5 86.9 143.5 87.4 138.7L90.2 111.1C90.5 107.5 93.7 106.1 96.7 108.5L116.2 124.4C120.3 127.5 125.3 122.5 121.9 118.7Z" +
        "M23.6 61.8C24.6 59.5 26.5 58.7 28.5 60.3L47.4 75.9C49.6 77.7 49.6 81 47.5 82.7L29.3 96.8C25.8 99.6 27.6 104.3 31.5 103.6L52 99.5C55 98.9 57.2 101.7 55.9 104.9L43.7 136.9C42.5 139.8 40.2 140.5 37.9 139L16.4 125.5C7.5 119.9 4.3 106.3 9.6 94.1Z"
).toPath()

@Composable
fun NuLogo(
    modifier: Modifier = Modifier,
    color: NuLogoColor = NuLogoColor.Brand,
    wordmark: Boolean = true,
    size: Dp = 20.dp
) {
    Row(
        modifier.clearAndSetSemantics { contentDescription = "Starnine UI" },
        horizontalArrangement = Arrangement.spacedBy(8.dp),
        verticalAlignment = Alignment.CenterVertically
    ) {
        Canvas(Modifier.size(size)) {
            val unit = this.size.width / 176f
            scale(unit, unit, pivot = Offset.Zero) {
                drawPath(logoMark, color.fill)
            }
        }
        if (wordmark) {
            Text(
                "Starnine UI",
                color = if (color == NuLogoColor.White) Color.White else Nu.Ink,
                fontSize = 15.sp,
                fontWeight = FontWeight.SemiBold
            )
        }
    }
}
