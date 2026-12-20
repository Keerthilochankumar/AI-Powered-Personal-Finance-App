import React from 'react';
import { Text, View, type ViewStyle } from 'react-native';
import type { DataSource } from '@nemo/shared';

export interface DataBadgeProps {
  source: DataSource;
  compact?: boolean;
  dotOnly?: boolean;
  label?: string;
  style?: ViewStyle;
}

const BADGE_STYLES: Record<
  DataSource,
  {
    bg: string;
    border: string;
    text: string;
    dot: string;
    defaultLabel: string;
  }
> = {
  actual: {
    bg: '#D9FAF2',
    border: 'rgba(0, 201, 183, 0.35)',
    text: '#00786C',
    dot: '#00C9B7',
    defaultLabel: 'ACTUAL',
  },
  estimated: {
    bg: '#FFF9E6',
    border: 'rgba(217, 164, 0, 0.32)',
    text: '#6A5200',
    dot: '#D9A400',
    defaultLabel: 'ESTIMATE',
  },
};

export function DataBadge({
  source,
  compact = false,
  dotOnly = false,
  label,
  style,
}: DataBadgeProps) {
  const palette = BADGE_STYLES[source];

  if (dotOnly) {
    return (
      <View
        accessibilityLabel={source === 'actual' ? 'Actual data' : 'Estimated data'}
        style={[
          {
            width: 8,
            height: 8,
            borderRadius: 9999,
            backgroundColor: palette.dot,
            borderWidth: 1,
            borderColor: palette.border,
          },
          style,
        ]}
      />
    );
  }

  return (
    <View
      accessibilityLabel={source === 'actual' ? 'Actual data' : 'Estimated data'}
      style={[
        {
          flexDirection: 'row',
          alignItems: 'center',
          gap: compact ? 3 : 4,
          backgroundColor: palette.bg,
          borderColor: palette.border,
          borderWidth: 1,
          borderRadius: 9999,
          paddingHorizontal: compact ? 6 : 8,
          paddingVertical: compact ? 2 : 3,
          alignSelf: 'flex-start',
        },
        style,
      ]}
    >
      <View
        style={{
          width: compact ? 4 : 5,
          height: compact ? 4 : 5,
          borderRadius: 9999,
          backgroundColor: palette.dot,
        }}
      />
      <Text
        style={{
          color: palette.text,
          fontSize: compact ? 9 : 10,
          lineHeight: compact ? 12 : 13,
          fontFamily: 'Nunito_700Bold',
          fontWeight: '700',
          letterSpacing: 0.6,
          textTransform: 'uppercase',
        }}
      >
        {label ?? palette.defaultLabel}
      </Text>
    </View>
  );
}

export default DataBadge;
