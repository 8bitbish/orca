import { Text, View } from 'react-native'
import { useThemedStyles } from '../../theme/themed-styles'
import { stylesSheet } from '../markdown/mobile-markdown-styles'
import type { MobileMarkupPreviewProps } from './MobileMarkupPreview'

/** Web sibling: the page has no second content process to sandbox in, so it stays code. */
export function MobileMarkupPreview({ source, kind }: MobileMarkupPreviewProps): React.JSX.Element {
  const styles = useThemedStyles(stylesSheet)
  return (
    <View style={styles.codeBlock}>
      <Text style={styles.codeLanguage}>{kind}</Text>
      <Text selectable style={styles.codeText}>
        {source}
      </Text>
    </View>
  )
}
