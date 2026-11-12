// confirmPlanting.ts
// Before saving a planting that won't fit the season (zucchini in
// November), give a heads-up with the better date. Never blocks: "Plant it
// anyway" saves it as asked; "Plan it for spring" keeps it as not planted.

import { Alert } from 'react-native';
import { CropKey } from '../engines/scheduleEngine';
import { GardenProfile } from '../types';
import { plantingWarning } from '../engines/seasonFit';

export function confirmPlanting(
  profile: GardenProfile,
  crop: CropKey,
  plantedOn: Date,
  onPlant: () => void,
  onPlanForSpring: () => void
): void {
  const warning = plantingWarning(profile, crop, plantedOn);
  if (!warning) {
    onPlant();
    return;
  }
  Alert.alert(warning.title, warning.body, [
    { text: 'Plan it for spring', onPress: onPlanForSpring },
    { text: 'Plant it anyway', style: 'cancel', onPress: onPlant },
  ]);
}
