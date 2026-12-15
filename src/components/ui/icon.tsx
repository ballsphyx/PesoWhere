import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import type { ComponentProps } from 'react';
import { View } from 'react-native';

import { colors, noteColor } from '../theme';

export type IconName = ComponentProps<typeof MaterialCommunityIcons>['name'];

export const Icon = ({ name, size = 22, color = colors.text }: { name: IconName; size?: number; color?: string }) => (
  <MaterialCommunityIcons name={name} size={size} color={color} />
);

/** Icon keys stored with categories. */
export const categoryIcons: Record<string, IconName> = {
  food: 'silverware-fork-knife',
  groceries: 'basket',
  transport: 'jeepney',
  bills: 'lightning-bolt',
  home: 'home',
  phone: 'wifi',
  health: 'heart-pulse',
  shopping: 'shopping',
  fun: 'gamepad-variant',
  family: 'account-group',
  fees: 'percent',
  other: 'dots-horizontal',
  salary: 'briefcase',
  work: 'laptop',
  gift: 'gift',
  school: 'school',
  pet: 'paw',
  travel: 'airplane',
  coffee: 'coffee',
  car: 'car',
};

export const accountIcons: Record<string, IconName> = {
  cash: 'cash',
  bank: 'bank',
  ewallet: 'cellphone',
  savings: 'piggy-bank',
  credit_card: 'credit-card',
  payable: 'arrow-top-right',
  receivable: 'arrow-bottom-left',
};

export function Badge({ icon, color, size = 40 }: { icon: IconName; color: string; size?: number }) {
  return (
    <View style={{ width: size, height: size, borderRadius: size / 2, alignItems: 'center', justifyContent: 'center', backgroundColor: `${color}26` }}>
      <Icon name={icon} size={size * 0.52} color={color} />
    </View>
  );
}

export const CategoryBadge = ({ icon, color, size }: { icon?: string | null; color?: string | null; size?: number }) => (
  <Badge icon={categoryIcons[icon ?? ''] ?? 'dots-horizontal'} color={noteColor(color)} size={size} />
);
