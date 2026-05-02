import React, { useState } from "react";
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  TextInput,
  KeyboardAvoidingView,
  Platform,
  Alert,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useRouter } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { colors, fonts, spacing } from "../src/theme";
import { useAppState } from "../src/useAppState";
import { vote, getDeviceId, Player } from "../src/api";

export default function Vote() {
  const router = useRouter();
  const { state, refresh } = useAppState();
  const [name, setName] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const submit = async (status: "available" | "standby") => {
    if (!name.trim()) {
      showAlert("Hold up!", "Please enter your name first.");
      return;
    }
    setSubmitting(true);
    try {
      const result = await vote(name.trim(), status, getDeviceId());
      showAlert(
        "Voted!",
        result.status === "squad"
          ? "You're in the SQUAD! See you Tuesday."
          : "You're on STANDBY. We'll bump you up if a spot opens."
      );
      setName("");
      refresh();
    } catch (e: any) {
      showAlert("Vote failed", e.message || "Something went wrong");
    } finally {
      setSubmitting(false);
    }
  };

  const showAlert = (title: string, msg: string) => {
    if (Platform.OS === "web") {
      window.alert(`${title}\n\n${msg}`);
    } else {
      Alert.alert(title, msg);
    }
  };

  const squad = state?.squad || [];
  const standby = state?.standby || [];
  const squadSize = state?.squad_size || 16;
  const isLocked = state?.locked || false;

  return (
    <SafeAreaView style={styles.root} edges={["top"]} testID="vote-screen">
      <KeyboardAvoidingView
        behavior={Platform.OS === "ios" ? "padding" : undefined}
        style={{ flex: 1 }}
      >
        <View style={styles.header}>
          <TouchableOpacity onPress={() => router.back()} testID="back-btn" style={styles.iconBtn}>
            <Ionicons name="chevron-back" size={24} color={colors.white} />
          </TouchableOpacity>
          <Text style={styles.headerTitle}>VOTE</Text>
          <View style={{ width: 36 }} />
        </View>

        <ScrollView
          contentContainerStyle={styles.scroll}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          {isLocked && (
            <View style={[styles.banner, { borderColor: colors.danger }]}>
              <Ionicons name="lock-closed" size={16} color={colors.danger} />
              <Text style={[styles.bannerText, { color: colors.danger }]}>
                Squad is LOCKED. No more votes.
              </Text>
            </View>
          )}
          {!state?.poll_open && !isLocked && (
            <View style={[styles.banner, { borderColor: colors.secondary }]}>
              <Ionicons name="time" size={16} color={colors.secondary} />
              <Text style={[styles.bannerText, { color: colors.secondary }]}>
                Poll opens Tuesday 9:30 PM IST
              </Text>
            </View>
          )}

          <View style={styles.card}>
            <Text style={styles.label}>YOUR NAME</Text>
            <TextInput
              style={styles.input}
              placeholder="e.g. Rahul"
              placeholderTextColor={colors.textSecondary}
              value={name}
              onChangeText={setName}
              autoCapitalize="words"
              maxLength={30}
              testID="name-input"
              editable={!isLocked && !!state?.poll_open}
            />

            <TouchableOpacity
              style={[
                styles.btnPrimary,
                (submitting || isLocked || !state?.poll_open || squad.length >= squadSize) &&
                  styles.btnDisabled,
              ]}
              disabled={submitting || isLocked || !state?.poll_open}
              onPress={() => submit("available")}
              testID="vote-available-btn"
              activeOpacity={0.85}
            >
              <Ionicons name="checkmark-circle" size={20} color={colors.background} />
              <Text style={styles.btnPrimaryText}>
                {squad.length >= squadSize ? "SQUAD FULL — JOIN STANDBY" : "AVAILABLE TO PLAY"}
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={[
                styles.btnOutline,
                (submitting || isLocked || !state?.poll_open) && styles.btnDisabled,
              ]}
              disabled={submitting || isLocked || !state?.poll_open}
              onPress={() => submit("standby")}
              testID="vote-standby-btn"
              activeOpacity={0.85}
            >
              <Ionicons name="people-outline" size={18} color={colors.primary} />
              <Text style={styles.btnOutlineText}>ADD TO STANDBY</Text>
            </TouchableOpacity>
          </View>

          <SectionHeader
            icon="shield-checkmark"
            title="SQUAD"
            count={`${squad.length}/${squadSize}`}
            color={colors.primary}
          />
          {squad.length === 0 && (
            <Text style={styles.empty}>No one has voted yet. Be the first!</Text>
          )}
          {squad.map((p, idx) => (
            <PlayerRow key={p.id} player={p} idx={idx + 1} accent={colors.primary} />
          ))}

          <View style={{ height: spacing.lg }} />

          <SectionHeader
            icon="time-outline"
            title="STANDBY"
            count={`${standby.length}`}
            color={colors.secondary}
          />
          {standby.length === 0 && <Text style={styles.empty}>No standby players yet.</Text>}
          {standby.map((p, idx) => (
            <PlayerRow key={p.id} player={p} idx={idx + 1} accent={colors.secondary} />
          ))}

          <View style={{ height: spacing.xxl }} />
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

function SectionHeader({
  icon,
  title,
  count,
  color,
}: {
  icon: any;
  title: string;
  count: string;
  color: string;
}) {
  return (
    <View style={styles.sectionHeader}>
      <View style={styles.sectionLeft}>
        <Ionicons name={icon} size={18} color={color} />
        <Text style={[styles.sectionTitle, { color }]}>{title}</Text>
      </View>
      <Text style={[styles.sectionCount, { color }]}>{count}</Text>
    </View>
  );
}

function PlayerRow({ player, idx, accent }: { player: Player; idx: number; accent: string }) {
  return (
    <View style={styles.playerRow} testID={`player-row-${player.id}`}>
      <View style={[styles.playerIdx, { borderColor: accent }]}>
        <Text style={[styles.playerIdxText, { color: accent }]}>{idx}</Text>
      </View>
      <View style={{ flex: 1 }}>
        <View style={styles.playerNameRow}>
          <Text style={styles.playerName}>{player.name}</Text>
          {player.promoted && (
            <View style={styles.promotedBadge}>
              <Ionicons name="arrow-up" size={10} color={colors.background} />
              <Text style={styles.promotedText}>PROMOTED</Text>
            </View>
          )}
        </View>
        <Text style={styles.playerTime}>{player.voted_at_display} IST</Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.background },
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
  },
  iconBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: colors.surface,
    alignItems: "center",
    justifyContent: "center",
  },
  headerTitle: {
    fontFamily: fonts.heading,
    fontSize: 24,
    color: colors.white,
    letterSpacing: 2,
  },
  scroll: { padding: spacing.lg, paddingBottom: spacing.xxl },
  banner: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderRadius: 12,
    padding: spacing.md,
    marginBottom: spacing.md,
  },
  bannerText: { fontFamily: fonts.bodySemiBold, fontSize: 13 },
  card: {
    backgroundColor: colors.surface,
    borderRadius: 24,
    padding: spacing.lg,
    borderWidth: 1,
    borderColor: colors.border,
    marginBottom: spacing.lg,
  },
  label: {
    fontFamily: fonts.bodySemiBold,
    fontSize: 11,
    letterSpacing: 2,
    color: colors.secondary,
    marginBottom: 8,
  },
  input: {
    backgroundColor: colors.surfaceLight,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 12,
    paddingHorizontal: 16,
    paddingVertical: 14,
    fontFamily: fonts.body,
    fontSize: 16,
    color: colors.white,
    marginBottom: spacing.md,
  },
  btnPrimary: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    backgroundColor: colors.primary,
    borderRadius: 999,
    paddingVertical: 16,
    marginBottom: spacing.sm,
  },
  btnPrimaryText: {
    fontFamily: fonts.bodyBold,
    fontSize: 14,
    color: colors.background,
    letterSpacing: 1,
  },
  btnOutline: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    borderWidth: 2,
    borderColor: colors.primary,
    borderRadius: 999,
    paddingVertical: 14,
  },
  btnOutlineText: {
    fontFamily: fonts.bodyBold,
    fontSize: 13,
    color: colors.primary,
    letterSpacing: 1,
  },
  btnDisabled: { opacity: 0.5 },
  sectionHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: spacing.sm,
  },
  sectionLeft: { flexDirection: "row", alignItems: "center", gap: 8 },
  sectionTitle: {
    fontFamily: fonts.heading,
    fontSize: 22,
    letterSpacing: 2,
  },
  sectionCount: {
    fontFamily: fonts.bodyBold,
    fontSize: 14,
  },
  empty: {
    fontFamily: fonts.italic,
    fontSize: 13,
    color: colors.textSecondary,
    textAlign: "center",
    paddingVertical: spacing.md,
  },
  playerRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    backgroundColor: colors.surface,
    borderRadius: 14,
    padding: spacing.md,
    marginBottom: 8,
    borderWidth: 1,
    borderColor: colors.border,
  },
  playerIdx: {
    width: 32,
    height: 32,
    borderRadius: 16,
    borderWidth: 1.5,
    alignItems: "center",
    justifyContent: "center",
  },
  playerIdxText: { fontFamily: fonts.bodyBold, fontSize: 13 },
  playerNameRow: { flexDirection: "row", alignItems: "center", gap: 8, flexWrap: "wrap" },
  playerName: { fontFamily: fonts.bodySemiBold, fontSize: 15, color: colors.white },
  promotedBadge: {
    flexDirection: "row",
    alignItems: "center",
    gap: 3,
    backgroundColor: colors.secondary,
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 6,
  },
  promotedText: {
    fontFamily: fonts.bodyBold,
    fontSize: 9,
    color: colors.background,
    letterSpacing: 1,
  },
  playerTime: {
    fontFamily: fonts.body,
    fontSize: 11,
    color: colors.textSecondary,
    marginTop: 2,
  },
});
