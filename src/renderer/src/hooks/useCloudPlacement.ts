import { useEffect, useState } from 'react';
import { cloudFeatureAllowed, type CloudDisabledFeature } from '@shared/cloudPolicy';
import type { BusinessPlacement } from '@shared/cloudPlacement';

/** Current office placement for cloud policy gates. */
export function useCloudPlacement(): BusinessPlacement {
  const [placement, setPlacement] = useState<BusinessPlacement>('local');
  useEffect(() => {
    let alive = true;
    void window.cth.cloudPlacement?.()
      .then((r) => { if (alive && r?.placement === 'cloud') setPlacement('cloud'); })
      .catch(() => undefined);
    return () => { alive = false; };
  }, []);
  return placement;
}

export function useCloudFeature(feature: CloudDisabledFeature): boolean {
  const placement = useCloudPlacement();
  return cloudFeatureAllowed(placement, feature);
}
