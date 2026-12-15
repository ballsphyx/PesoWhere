import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import type { ComponentProps } from 'react';
import { View } from 'react-native';

import { colors, noteColor } from '../theme';

export type IconName = ComponentProps<typeof MaterialCommunityIcons>['name'];

export const Icon = ({ name, size = 22, color = colors.text }: { name: IconName; size?: number; color?: string }) => (
  <MaterialCommunityIcons name={name} size={size} color={color} />
);

type CategoryIcon = { key: string; label: string; name: IconName };

/** Choices for a category. Keys are stored in the database, so never rename or remove one. */
export const categoryIconGroups: { title: string; icons: CategoryIcon[] }[] = [
  {
    title: 'Food',
    icons: [
      { key: 'food', label: 'Meal', name: 'silverware-fork-knife' },
      { key: 'groceries', label: 'Groceries', name: 'basket' },
      { key: 'coffee', label: 'Coffee', name: 'coffee' },
      { key: 'rice', label: 'Rice', name: 'rice' },
      { key: 'burger', label: 'Fast food', name: 'hamburger' },
      { key: 'cake', label: 'Cake', name: 'cake-variant' },
      { key: 'drinks', label: 'Drinks', name: 'beer' },
    ],
  },
  {
    title: 'Transport',
    icons: [
      { key: 'transport', label: 'Jeepney', name: 'jeepney' },
      { key: 'bus', label: 'Bus', name: 'bus' },
      { key: 'train', label: 'Train', name: 'train' },
      { key: 'taxi', label: 'Taxi', name: 'taxi' },
      { key: 'motorbike', label: 'Motorbike', name: 'motorbike' },
      { key: 'car', label: 'Car', name: 'car' },
      { key: 'fuel', label: 'Fuel', name: 'gas-station' },
      { key: 'travel', label: 'Airplane', name: 'airplane' },
    ],
  },
  {
    title: 'Home',
    icons: [
      { key: 'home', label: 'House', name: 'home' },
      { key: 'bills', label: 'Electricity', name: 'lightning-bolt' },
      { key: 'water', label: 'Water', name: 'water' },
      { key: 'gas', label: 'Gas', name: 'fire' },
      { key: 'phone', label: 'Wi-Fi', name: 'wifi' },
      { key: 'mobile', label: 'Mobile phone', name: 'cellphone' },
      { key: 'furniture', label: 'Furniture', name: 'sofa' },
      { key: 'repairs', label: 'Repairs', name: 'tools' },
      { key: 'cleaning', label: 'Cleaning', name: 'broom' },
    ],
  },
  {
    title: 'Personal',
    icons: [
      { key: 'fun', label: 'Games', name: 'gamepad-variant' },
      { key: 'movies', label: 'Movies', name: 'movie-open' },
      { key: 'music', label: 'Music', name: 'music' },
      { key: 'tv', label: 'TV', name: 'television' },
      { key: 'sports', label: 'Sports', name: 'soccer' },
      { key: 'gym', label: 'Gym', name: 'dumbbell' },
      { key: 'health', label: 'Health', name: 'heart-pulse' },
      { key: 'medicine', label: 'Medicine', name: 'pill' },
      { key: 'shopping', label: 'Shopping', name: 'shopping' },
      { key: 'clothes', label: 'Clothes', name: 'tshirt-crew' },
      { key: 'haircut', label: 'Haircut', name: 'content-cut' },
      { key: 'books', label: 'Books', name: 'book-open-variant' },
      { key: 'school', label: 'School', name: 'school' },
    ],
  },
  {
    title: 'Family and giving',
    icons: [
      { key: 'family', label: 'Family', name: 'account-group' },
      { key: 'baby', label: 'Baby', name: 'baby-carriage' },
      { key: 'pet', label: 'Pet', name: 'paw' },
      { key: 'gift', label: 'Gift', name: 'gift' },
      { key: 'charity', label: 'Charity', name: 'hand-heart' },
      { key: 'church', label: 'Church', name: 'church' },
      { key: 'party', label: 'Party', name: 'party-popper' },
    ],
  },
  {
    title: 'Money and other',
    icons: [
      { key: 'salary', label: 'Briefcase', name: 'briefcase' },
      { key: 'work', label: 'Laptop', name: 'laptop' },
      { key: 'store', label: 'Store', name: 'store' },
      { key: 'growth', label: 'Growth', name: 'chart-line' },
      { key: 'fees', label: 'Percent', name: 'percent' },
      { key: 'insurance', label: 'Insurance', name: 'shield-check' },
      { key: 'receipt', label: 'Receipt', name: 'receipt-text' },
      { key: 'other', label: 'Other', name: 'dots-horizontal' },
    ],
  },
];

export const categoryIcons: Record<string, IconName> = Object.fromEntries(
  categoryIconGroups.flatMap(({ icons }) => icons.map(({ key, name }) => [key, name])),
);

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
