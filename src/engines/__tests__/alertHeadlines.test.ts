import { getAlerts, PlantedBucket } from '../alertsEngine';
import { isWateringAdvice } from '../taskEngine';
import { CROP_META, cropLabel } from '../../cropMeta';
import { CropKey } from '../scheduleEngine';

// Urgent alerts become Home tasks, shown with only a crop photo beside
// them. A title like "Harvest before the head starts to yellow" left
// people guessing which plant it meant, so every one has to name its crop.
describe('urgent alert headlines name their crop', () => {
  const crops = Object.keys(CROP_META) as CropKey[];
  const buckets: PlantedBucket[] = ['w2', 'w4', 'w8'];
  const hot = { forecastMaxTempF: 85 } as any;

  for (const crop of crops) {
    it(crop, () => {
      for (const bucket of buckets) {
        for (const a of getAlerts([crop], { [crop]: bucket }, hot)) {
          if (a.severity !== 'soon' || isWateringAdvice(a)) continue;
          const name = cropLabel(crop).toLowerCase();
          const stem = name.replace(/(es|s)$/, '');
          expect(a.headline.toLowerCase()).toContain(stem);
        }
      }
    });
  }
});
