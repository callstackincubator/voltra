package voltra.glance.renderers

import android.content.Context
import android.content.Intent
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Canvas
import android.graphics.drawable.BitmapDrawable
import android.graphics.drawable.Icon
import android.net.Uri
import androidx.compose.runtime.Composable
import androidx.core.content.ContextCompat
import androidx.glance.GlanceModifier
import androidx.glance.ImageProvider
import androidx.glance.LocalContext
import androidx.glance.action.Action
import androidx.glance.appwidget.action.actionStartActivity
import androidx.glance.layout.ContentScale
import voltra.glance.LocalVoltraRenderContext
import voltra.glance.components.*
import voltra.images.VoltraImageManager
import voltra.models.VoltraElement
import voltra.models.VoltraNode
import voltra.payload.ComponentTypeID
import voltra.styling.CompositeStyle

fun getOnClickAction(
    context: Context,
    props: Map<String, Any?>?,
    widgetId: String,
    componentId: String,
): Action {
    val deepLinkUrl = props?.get("deepLinkUrl") as? String

    if (deepLinkUrl != null && deepLinkUrl.isNotEmpty()) {
        val intent = Intent(Intent.ACTION_VIEW, Uri.parse(deepLinkUrl))
        intent.setPackage(context.packageName)
        intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        return actionStartActivity(intent)
    }

    // Fallback: Start main activity
    val launchIntent = context.packageManager.getLaunchIntentForPackage(context.packageName)
    if (launchIntent != null) {
        // Add extras so the app knows what was clicked
        launchIntent.putExtra("widgetId", widgetId)
        launchIntent.putExtra("componentId", componentId)
        launchIntent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        return actionStartActivity(launchIntent)
    }

    return actionStartActivity(Intent())
}

fun parseContentScale(value: String?): ContentScale =
    when (value) {
        "crop", "cover" -> ContentScale.Crop
        "fit", "contain" -> ContentScale.Fit
        "fill-bounds", "stretch" -> ContentScale.FillBounds
        else -> ContentScale.Fit
    }

/**
 * The Glance image for an image source. [transformBitmap], when given, is applied to the decoded
 * bitmap; a drawable resource is then drawn into a bitmap first instead of being passed by id.
 */
@Composable
fun extractImageProvider(
    sourceProp: Any?,
    transformBitmap: ((Bitmap) -> Bitmap)? = null,
): ImageProvider? {
    if (sourceProp == null) return null

    val context = LocalContext.current
    val source = parseEncodedImageSource(sourceProp) ?: return null

    val assetName = source.assetName
    val base64 = source.base64

    if (assetName != null) {
        // Try as drawable resource first
        val resId = context.resources.getIdentifier(assetName, "drawable", context.packageName)
        if (resId != 0) {
            if (transformBitmap != null) {
                drawableToBitmap(
                    context,
                    resId,
                )?.let { return ImageProvider(Icon.createWithBitmap(transformBitmap(it))) }
            }
            return ImageProvider(resId)
        }

        // Try as preloaded asset
        val imageManager = VoltraImageManager(context)
        val uriString = imageManager.getUriForKey(assetName)
        if (uriString != null) {
            try {
                val uri = Uri.parse(uriString)
                context.contentResolver.openInputStream(uri)?.use { stream ->
                    val bitmap = BitmapFactory.decodeStream(stream)
                    return ImageProvider(Icon.createWithBitmap(transformBitmap?.invoke(bitmap) ?: bitmap))
                }
            } catch (e: Exception) {
                android.util.Log.e("RenderCommon", "Failed to decode preloaded image: $assetName", e)
            }
        }
    }

    if (base64 != null) {
        try {
            val decodedString = android.util.Base64.decode(base64, android.util.Base64.DEFAULT)
            val bitmap = BitmapFactory.decodeByteArray(decodedString, 0, decodedString.size)
            if (bitmap != null) {
                return ImageProvider(Icon.createWithBitmap(transformBitmap?.invoke(bitmap) ?: bitmap))
            }
        } catch (e: Exception) {
            android.util.Log.e("RenderCommon", "Failed to decode base64 image", e)
        }
    }

    return null
}

/** A drawable resource drawn at its intrinsic size, or null when it has none (e.g. a plain color). */
private fun drawableToBitmap(
    context: Context,
    resId: Int,
): Bitmap? {
    val drawable = ContextCompat.getDrawable(context, resId) ?: return null
    if (drawable is BitmapDrawable && drawable.bitmap != null) return drawable.bitmap
    val width = drawable.intrinsicWidth
    val height = drawable.intrinsicHeight
    if (width <= 0 || height <= 0) return null
    val bitmap = Bitmap.createBitmap(width, height, Bitmap.Config.ARGB_8888)
    drawable.setBounds(0, 0, width, height)
    drawable.draw(Canvas(bitmap))
    return bitmap
}

/**
 * Main dispatcher for rendering any VoltraNode.
 * Handles Element, Array, Ref, Text, and null cases.
 * Children rendering is delegated to RenderNode - each component doesn't need to care about node types.
 */
@Composable
fun RenderNode(node: VoltraNode?) {
    val context = LocalVoltraRenderContext.current

    when (node) {
        is VoltraNode.Element -> {
            RenderElement(node.element)
        }

        is VoltraNode.Array -> {
            node.elements.forEach { RenderNode(it) }
        }

        is VoltraNode.Ref -> {
            val resolved = context.sharedElements?.getOrNull(node.ref)
            RenderNode(resolved)
        }

        is VoltraNode.Text -> {
            androidx.glance.text.Text(node.text)
        }

        null -> { /* Empty */ }
    }
}

/**
 * Router that dispatches to specific component renderers based on element type.
 */
@Composable
private fun RenderElement(element: VoltraElement) {
    when (element.t) {
        ComponentTypeID.TEXT -> RenderText(element)
        ComponentTypeID.COLUMN -> RenderColumn(element)
        ComponentTypeID.ROW -> RenderRow(element)
        ComponentTypeID.BOX -> RenderBox(element)
        ComponentTypeID.SPACER -> RenderSpacer(element)
        ComponentTypeID.IMAGE -> RenderImage(element)
        ComponentTypeID.BUTTON -> RenderButton(element)
        ComponentTypeID.LINEAR_PROGRESS_INDICATOR -> RenderLinearProgress(element)
        ComponentTypeID.CIRCULAR_PROGRESS_INDICATOR -> RenderCircularProgress(element)
        ComponentTypeID.SWITCH -> RenderSwitch(element)
        ComponentTypeID.RADIO_BUTTON -> RenderRadioButton(element)
        ComponentTypeID.CHECK_BOX -> RenderCheckBox(element)
        ComponentTypeID.FILLED_BUTTON -> RenderFilledButton(element)
        ComponentTypeID.OUTLINE_BUTTON -> RenderOutlineButton(element)
        ComponentTypeID.CIRCLE_ICON_BUTTON -> RenderCircleIconButton(element)
        ComponentTypeID.SQUARE_ICON_BUTTON -> RenderSquareIconButton(element)
        ComponentTypeID.TITLE_BAR -> RenderTitleBar(element)
        ComponentTypeID.SCAFFOLD -> RenderScaffold(element)
        ComponentTypeID.LAZY_COLUMN -> VoltraLazyColumn(element)
        ComponentTypeID.LAZY_VERTICAL_GRID -> VoltraLazyVerticalGrid(element)
        ComponentTypeID.CHART -> RenderChart(element)
        ComponentTypeID.ARC_PROGRESS_INDICATOR -> RenderArcProgressIndicator(element)
        ComponentTypeID.TIMER -> RenderTimer(element)
    }
}

/**
 * Used when an element with a pre-computed modifier needs to be rendered.
 * This is used when we need to apply weight separately from other styles (in scopes).
 */
@Composable
fun RenderElementWithModifier(
    element: VoltraElement,
    modifier: GlanceModifier,
    compositeStyle: CompositeStyle?,
) {
    when (element.t) {
        ComponentTypeID.TEXT -> RenderText(element, modifier, compositeStyle)
        ComponentTypeID.COLUMN -> RenderColumn(element, modifier)
        ComponentTypeID.ROW -> RenderRow(element, modifier)
        ComponentTypeID.BOX -> RenderBox(element, modifier)
        ComponentTypeID.SPACER -> RenderSpacer(element, modifier)
        ComponentTypeID.IMAGE -> RenderImage(element, modifier)
        ComponentTypeID.BUTTON -> RenderButton(element, modifier)
        ComponentTypeID.LINEAR_PROGRESS_INDICATOR -> RenderLinearProgress(element, modifier)
        ComponentTypeID.CIRCULAR_PROGRESS_INDICATOR -> RenderCircularProgress(element, modifier)
        ComponentTypeID.SWITCH -> RenderSwitch(element, modifier)
        ComponentTypeID.RADIO_BUTTON -> RenderRadioButton(element, modifier)
        ComponentTypeID.CHECK_BOX -> RenderCheckBox(element, modifier)
        ComponentTypeID.FILLED_BUTTON -> RenderFilledButton(element, modifier)
        ComponentTypeID.OUTLINE_BUTTON -> RenderOutlineButton(element, modifier)
        ComponentTypeID.CIRCLE_ICON_BUTTON -> RenderCircleIconButton(element, modifier)
        ComponentTypeID.SQUARE_ICON_BUTTON -> RenderSquareIconButton(element, modifier)
        ComponentTypeID.TITLE_BAR -> RenderTitleBar(element, modifier)
        ComponentTypeID.SCAFFOLD -> RenderScaffold(element, modifier)
        ComponentTypeID.LAZY_COLUMN -> VoltraLazyColumn(element, modifier)
        ComponentTypeID.LAZY_VERTICAL_GRID -> VoltraLazyVerticalGrid(element, modifier)
        ComponentTypeID.CHART -> RenderChart(element, modifier)
        ComponentTypeID.ARC_PROGRESS_INDICATOR -> RenderArcProgressIndicator(element, modifier)
        ComponentTypeID.TIMER -> RenderTimer(element, modifier)
    }
}
