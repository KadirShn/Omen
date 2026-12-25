import React, { useState } from "react";
import { StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { formatScore, MoodBucket } from "../utils/insights";

const PLOT_HEIGHT = 132;
const MAX_LABELS = 7;

const describe = ({ average, count }: MoodBucket) =>
  average !== null ? `${formatScore(average)}/10 · ${count} rüya` : count > 0 ? "puanlanmamış rüya" : "kayıt yok";

/** Remount with a new `key` when the buckets change, so the selection resets. */
export function MoodChart({ buckets }: { buckets: MoodBucket[] }) {
  const [selected, setSelected] = useState(() => {
    const latest = buckets.findLastIndex((bucket) => bucket.average !== null);
    return latest === -1 ? buckets.length - 1 : latest;
  });
  const labelStep = Math.ceil(buckets.length / MAX_LABELS);

  return (
    <View>
      <Text style={styles.readout}>
        <Text style={styles.readoutRange}>{buckets[selected].range}</Text>  {describe(buckets[selected])}
      </Text>
      <View style={styles.row}>
        <View style={styles.axis}>
          {[10, 5, 0].map((tick) => <Text key={tick} style={styles.tick}>{tick}</Text>)}
        </View>
        <View style={styles.plot}>
          {[0, 0.5, 1].map((position) => (
            <View key={position} style={[styles.gridline, { top: position * PLOT_HEIGHT }]} />
          ))}
          {buckets.map((bucket, index) => (
            <TouchableOpacity
              key={bucket.range}
              accessibilityRole="button"
              accessibilityLabel={`${bucket.range}: ${describe(bucket)}`}
              accessibilityState={{ selected: index === selected }}
              activeOpacity={0.7}
              style={styles.slot}
              onPress={() => setSelected(index)}
            >
              <View style={styles.track}>
                {bucket.average !== null && (
                  <View
                    style={[
                      styles.column,
                      { height: Math.max(3, (bucket.average / 10) * PLOT_HEIGHT) },
                      index === selected && styles.columnSelected,
                    ]}
                  />
                )}
              </View>
              <View style={styles.labelBox}>
                {index % labelStep === 0 && <Text numberOfLines={1} style={styles.label}>{bucket.label}</Text>}
              </View>
            </TouchableOpacity>
          ))}
        </View>
      </View>
      <Text style={styles.caption}>0 zorlayıcı · 5 nötr · 10 çok olumlu</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  readout: { color: "rgba(232,220,248,.75)", fontSize: 13, marginBottom: 16 },
  readoutRange: { color: "#fff", fontWeight: "800" },
  row: { flexDirection: "row", gap: 8 },
  axis: { width: 18, height: PLOT_HEIGHT + 14, marginTop: -7, justifyContent: "space-between" },
  tick: { height: 14, lineHeight: 14, color: "rgba(232,220,248,.62)", fontSize: 11, textAlign: "right" },
  plot: { flex: 1, flexDirection: "row" },
  gridline: { position: "absolute", left: 0, right: 0, height: 1, backgroundColor: "rgba(232,220,248,.12)" },
  slot: { flex: 1, alignItems: "center" },
  track: { height: PLOT_HEIGHT, width: "100%", alignItems: "center", justifyContent: "flex-end" },
  column: { width: "62%", maxWidth: 24, borderTopLeftRadius: 4, borderTopRightRadius: 4, backgroundColor: "#7a4db0" },
  columnSelected: { backgroundColor: "#a970f0" },
  labelBox: { height: 20, width: 48, alignItems: "center", justifyContent: "flex-end" },
  label: { color: "rgba(232,220,248,.62)", fontSize: 11 },
  caption: { color: "rgba(232,220,248,.62)", fontSize: 11, textAlign: "center", marginTop: 10 },
});
