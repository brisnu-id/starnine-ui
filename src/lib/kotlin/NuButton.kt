package id.nu.ui

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp

enum class NuButtonVariant(val fill: Color, val line: Color, val text: Color) {
    Primary(Nu.Primary, Color.Transparent, Color.White),
    Accent(Nu.Accent, Color.Transparent, Color.White),
    Outline(Nu.Canvas, Nu.LineStrong, Nu.Ink),
    Ghost(Color.Transparent, Color.Transparent, Nu.InkSoft),
    Danger(Nu.Danger, Color.Transparent, Color.White)
}

@Composable
fun NuButton(
    text: String,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
    variant: NuButtonVariant = NuButtonVariant.Primary,
    enabled: Boolean = true,
    loading: Boolean = false
) {
    Button(
        onClick = onClick,
        // dims the whole button when disabled, as the CSS does
        modifier = modifier.heightIn(min = 44.dp).alpha(if (enabled && !loading) 1f else 0.6f),
        enabled = enabled && !loading,
        shape = RoundedCornerShape(Nu.RadiusControl),
        border = BorderStroke(1.dp, variant.line),
        colors = ButtonDefaults.buttonColors(
            containerColor = variant.fill,
            contentColor = variant.text,
            disabledContainerColor = variant.fill,
            disabledContentColor = variant.text
        ),
        contentPadding = PaddingValues(horizontal = 20.dp, vertical = 11.dp)
    ) {
        if (loading) {
            CircularProgressIndicator(Modifier.size(14.dp), color = variant.text, strokeWidth = 2.dp)
            Spacer(Modifier.width(8.dp))
        }
        Text(text, fontSize = 14.sp, fontWeight = FontWeight.Medium)
    }
}
