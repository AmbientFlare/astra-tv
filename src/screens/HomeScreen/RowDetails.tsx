import React from 'react';
import {Image, StyleSheet, Text, View} from 'react-native';
import {colors} from '../../theme';
import type {RowDetailsItem} from './rowDetailsItem';

/** The block under the focused row: logo or title, facts, badges, synopsis. */
export const RowDetails = React.memo(function RowDetailsView({
  details,
  testID,
}: {
  details: RowDetailsItem;
  testID?: string;
}) {
  return (
    <View style={styles.block} testID={testID} importantForAccessibility="no">
      {details.logoUrl ? (
        <Image
          source={{uri: details.logoUrl}}
          style={styles.logo}
          resizeMode="contain"
          accessibilityIgnoresInvertColors
        />
      ) : (
        <Text style={styles.title} numberOfLines={1}>
          {details.title}
        </Text>
      )}
      <View style={styles.factsLine}>
        {details.facts ? (
          <Text style={styles.facts} numberOfLines={1}>
            {details.facts}
          </Text>
        ) : null}
        {details.badges.map((badge) => (
          <View key={badge} style={styles.badge}>
            <Text style={styles.badgeText}>{badge}</Text>
          </View>
        ))}
      </View>
      {details.synopsis ? (
        <Text style={styles.synopsis} numberOfLines={2}>
          {details.synopsis}
        </Text>
      ) : null}
    </View>
  );
});

const styles = StyleSheet.create({
  block: {paddingTop: 10, paddingLeft: 5, maxWidth: 720},
  logo: {height: 36, width: 180, alignSelf: 'flex-start'},
  title: {color: colors.text.primary, fontSize: 20, fontWeight: '700'},
  factsLine: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 4,
    flexWrap: 'nowrap',
  },
  facts: {color: colors.text.secondary, fontSize: 14, marginRight: 8},
  badge: {
    borderRadius: 4,
    borderWidth: 1,
    borderColor: colors.border.hairline,
    paddingHorizontal: 5,
    marginRight: 5,
  },
  badgeText: {color: colors.text.body, fontSize: 12, fontWeight: '700'},
  synopsis: {
    color: colors.text.body,
    fontSize: 14,
    lineHeight: 19,
    marginTop: 4,
  },
});
