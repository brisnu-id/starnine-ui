package id.nu.ui

import androidx.compose.animation.core.*
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.*
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.ui.Modifier
import androidx.compose.ui.MotionDurationScale
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Rect
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.drawscope.rotate
import androidx.compose.ui.graphics.drawscope.scale
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import kotlinx.coroutines.launch

@Composable
fun NuLoginButton(
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
    label: String = "Continue with NU.ID",
    variant: NuButtonVariant = NuButtonVariant.Outline,
    enabled: Boolean = true,
    loading: Boolean = false
) {
    val fill = if (variant == NuButtonVariant.Primary) Nu.Brand800 else variant.fill
    Button(
        onClick = onClick,
        modifier = modifier.heightIn(min = 44.dp),
        enabled = enabled && !loading,
        shape = RoundedCornerShape(4.dp),
        border = BorderStroke(1.dp, variant.line),
        colors = ButtonDefaults.buttonColors(containerColor = fill, contentColor = variant.text),
        contentPadding = PaddingValues(start = 6.dp, end = 16.dp, top = 6.dp, bottom = 6.dp)
    ) {
        NuIdentityMark(loading)
        Spacer(Modifier.width(10.dp))
        Text(label, fontSize = 15.sp)
    }
}

@Composable
private fun NuIdentityMark(loading: Boolean) {
    val progress by animateFloatAsState(
        if (loading) 1f else 0f,
        tween(500, easing = CubicBezierEasing(0.36f, 0.22f, 0.42f, 1f)),
        label = "NU.ID"
    )
    val angle = remember { Animatable(0f) }
    val wave = remember { Animatable(1f) }
    LaunchedEffect(loading) {
        if (coroutineContext[MotionDurationScale]?.scaleFactor == 0f) {
            angle.snapTo(0f)
            wave.snapTo(0f)
        } else if (loading) {
            launch {
                angle.animateTo(angle.value + 360f, infiniteRepeatable(tween(900, easing = LinearEasing)))
            }
            wave.snapTo(1f)
            wave.animateTo(
                -1f,
                infiniteRepeatable(tween(620, easing = EaseInOut), RepeatMode.Reverse, StartOffset(500))
            )
        } else if (angle.value != 0f) {
            val nextTurn = (angle.value / 360f).toInt() + 1
            angle.animateTo(nextTurn * 360f, tween(480, easing = LinearOutSlowInEasing))
            angle.snapTo(0f)
        }
    }

    val cap = remember { Path() }
    Canvas(Modifier.size(32.dp).background(Color.White, RoundedCornerShape(3.dp)).padding(7.dp)) {
        val radius = 21f + 0.5f * progress
        val corner = 8f + 13.5f * progress
        val edge = 26f - radius
        val tip = 21f + 5f * progress
        val stroke = Stroke(10f - progress)
        val ends = Rect(edge, tip - radius, 52 - edge, tip + radius)
        val extensionAngle = 45f * progress
        rotate(angle.value) {
            scale(size.width / 52f, pivot = Offset.Zero) {
                cap.apply {
                    reset()
                    if (progress > 0f) arcTo(ends, 180f - extensionAngle, extensionAngle, true)
                    else moveTo(edge, tip)
                    arcTo(Rect(edge, edge, edge + 2 * corner, edge + 2 * corner), 180f, 90f, false)
                    arcTo(Rect(52 - edge - 2 * corner, edge, 52 - edge, edge + 2 * corner), 270f, 90f, false)
                    lineTo(52 - edge, tip)
                    arcTo(ends, 0f, extensionAngle, false)
                }
                drawPath(cap, Color(0xFFB211DE), style = stroke)

                val offset = 36f * wave.value * progress
                drawArc(Nu.Brand500, offset, 180f - 2 * offset, false, Offset(edge, edge),
                    Size(2 * radius, 2 * radius), style = stroke)
            }
        }
    }
}
