import { memo, useMemo, useState } from 'react'
import { ScrollView, StyleSheet, Text, View } from 'react-native'
import { WebView, type WebViewMessageEvent } from 'react-native-webview'
import {
  clampNativeChatMarkupHeight,
  NATIVE_CHAT_MARKUP_MAX_HEIGHT_PX,
  NATIVE_CHAT_MARKUP_SIZE_MESSAGE,
  type NativeChatMarkupKind
} from '../../../../src/shared/native-chat-markup-preview-policy'
import { radii, spacing, typography } from '../../theme/mobile-theme'
import { themedStyleSheet, useThemedStyles } from '../../theme/themed-styles'
import { useMobileColorScheme } from '../../theme/use-mobile-color-scheme'
import { MobileDiagramHeader } from '../MobileDiagramHeader'
import { buildMobileMarkupPreviewDocument } from './mobile-markup-preview-document'
import { mobileNativeChatHeightMemory } from '../../session/mobile-native-chat-size-memory'

export type MobileMarkupPreviewProps = { source: string; kind: NativeChatMarkupKind }

const INITIAL_HEIGHT_PX = 160

function previewHeight(event: WebViewMessageEvent): number | null {
  try {
    const data: unknown = JSON.parse(event.nativeEvent.data)
    if (
      typeof data === 'object' &&
      data !== null &&
      'type' in data &&
      data.type === NATIVE_CHAT_MARKUP_SIZE_MESSAGE &&
      'height' in data &&
      typeof data.height === 'number' &&
      Number.isFinite(data.height)
    ) {
      return clampNativeChatMarkupHeight(data.height)
    }
  } catch {
    // Not ours; the page cannot run script, but the bridge is reachable in principle.
  }
  return null
}

/** A reply's ```html / ```svg / ```widget fence, drawn statically: the page's only
 *  script is the hash-pinned sanitizer, and it never navigates or loads anything. */
export const MobileMarkupPreview = memo(function MobileMarkupPreview({
  source,
  kind
}: MobileMarkupPreviewProps) {
  const styles = useThemedStyles(stylesSheet)
  const scheme = useMobileColorScheme()
  const memoryKey = `${kind}:${source}`
  // Starts at its last height, so a remount while scrolling doesn't resize the row.
  const [height, setHeight] = useState(
    () => mobileNativeChatHeightMemory.get(memoryKey) ?? INITIAL_HEIGHT_PX
  )
  const [showSource, setShowSource] = useState(false)
  const html = useMemo(
    () => buildMobileMarkupPreviewDocument(source, kind, scheme),
    [source, kind, scheme]
  )

  return (
    <View style={styles.frame}>
      <MobileDiagramHeader
        label={kind}
        source={source}
        showSource={showSource}
        onToggleSource={() => setShowSource(!showSource)}
      />
      {showSource ? (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.source}>
          <Text selectable style={styles.sourceText}>
            {source}
          </Text>
        </ScrollView>
      ) : (
        // A drag starting on a static preview scrolls the chat; only one at its height cap scrolls itself.
        <View pointerEvents={height >= NATIVE_CHAT_MARKUP_MAX_HEIGHT_PX ? 'auto' : 'none'}>
          <WebView
            style={[styles.webview, { height }]}
            originWhitelist={['about:blank']}
            source={{ html }}
            scrollEnabled={height >= NATIVE_CHAT_MARKUP_MAX_HEIGHT_PX}
            nestedScrollEnabled
            onShouldStartLoadWithRequest={(request) =>
              request.url === 'about:blank' || request.url.startsWith('data:')
            }
            setSupportMultipleWindows={false}
            javaScriptCanOpenWindowsAutomatically={false}
            allowFileAccess={false}
            allowFileAccessFromFileURLs={false}
            allowUniversalAccessFromFileURLs={false}
            mixedContentMode="never"
            incognito
            cacheEnabled={false}
            allowsLinkPreview={false}
            mediaPlaybackRequiresUserAction
            onMessage={(event) => {
              const next = previewHeight(event)
              if (next !== null) {
                mobileNativeChatHeightMemory.set(memoryKey, next)
                setHeight(next)
              }
            }}
          />
        </View>
      )}
    </View>
  )
})

const stylesSheet = themedStyleSheet((colors) => ({
  frame: {
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.borderSubtle,
    borderRadius: radii.surface,
    marginBottom: spacing.sm,
    overflow: 'hidden',
    backgroundColor: colors.bgRaised
  },
  source: { padding: spacing.sm, maxHeight: NATIVE_CHAT_MARKUP_MAX_HEIGHT_PX },
  sourceText: { color: colors.textPrimary, fontSize: 12, fontFamily: typography.monoFamily },
  webview: { backgroundColor: colors.bgRaised }
}))
