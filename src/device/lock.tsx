import { authenticateAsync, getEnrolledLevelAsync, SecurityLevel } from 'expo-local-authentication';
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { AppState, StyleSheet, View } from 'react-native';

import { colors, space } from '@/components/theme';
import { Button, Icon, T } from '@/components/ui';
import { useData } from '@/db/provider';
import { getSetting } from '@/services/settings';

const GRACE_MS = 60_000;

export async function unlock(): Promise<boolean> {
  return (await authenticateAsync({ promptMessage: 'Unlock PesoWhere' })).success;
}

/** True when the phone has a fingerprint, face, PIN or pattern set up. */
export const canLock = async () => (await getEnrolledLevelAsync()) !== SecurityLevel.NONE;

export function LockGate({ children }: { children: ReactNode }) {
  const enabled = useData((db) => getSetting(db, 'lock_enabled')) === 'yes';
  const [locked, setLocked] = useState(enabled);
  const leftAt = useRef<number | null>(null);
  const asking = useRef(false);

  const ask = useCallback(async () => {
    if (asking.current) return;
    asking.current = true;
    try {
      // If the phone's own lock was removed there is nothing to check against.
      if (!(await canLock()) || (await unlock())) setLocked(false);
    } finally {
      asking.current = false;
    }
  }, []);

  useEffect(() => {
    if (enabled && locked) void ask();
  }, [enabled, locked, ask]);

  useEffect(() => {
    if (!enabled) return;
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'background') leftAt.current = Date.now();
      if (state === 'active') {
        if (leftAt.current !== null && Date.now() - leftAt.current > GRACE_MS) setLocked(true);
        leftAt.current = null;
      }
    });
    return () => subscription.remove();
  }, [enabled]);

  return (
    <View style={{ flex: 1 }}>
      {children}
      {enabled && locked && (
        <View style={styles.cover}>
          <Icon name="lock" size={40} color={colors.gold} />
          <T variant="title">PesoWhere is locked</T>
          <Button label="Unlock" icon="fingerprint" onPress={ask} />
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  cover: { ...StyleSheet.absoluteFill, backgroundColor: colors.ink, alignItems: 'center', justifyContent: 'center', gap: space.xl },
});
