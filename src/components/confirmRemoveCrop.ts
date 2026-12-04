// confirmRemoveCrop.ts
// Taking a crop off My Garden always asks first. Used by My Garden's Edit
// panel and the crop's own page.

import { Alert } from 'react-native';

export function confirmRemoveCrop(cropName: string, onRemove: () => void): void {
  Alert.alert(
    `Remove ${cropName}?`,
    "It'll come off My Garden and stop generating tasks. Its photos and harvest history are kept.",
    [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Remove', style: 'destructive', onPress: onRemove },
    ]
  );
}
