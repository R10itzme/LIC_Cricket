import React, { useEffect, useState } from "react";
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  ImageBackground,
  Linking,
  Platform,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useRouter } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { colors, fonts, spacing } from "../src/theme";
import { useAppState } from "../src/useAppState";
import VoteSection from "../src/VoteSection";

function formatCountdown(ms: number) {
  if (ms <= 0) return { d: 0, h: 0, m: 0, s: 0 };
  const total = Math.floor(ms / 1000);
  const d = Math.floor(total / 86400);
  const h = Math.floor((total % 86400) / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  return { d, h, m, s };
}

export default function Home() {
  const router = useRouter();
  const { state, refresh } = useAppState();
  const [now, setNow] = useState(Date.now());

  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);

  const pollOpensAt = state ? new Date(state.poll_opens_at).getTime() : 0;
  const nextMatch = state ? new Date(state.next_match).getTime() : 0;
  const target = state?.poll_open ? nextMatch : pollOpensAt;
  const cd = formatCountdown(target - now);
  const targetLabel = state?.poll_open ? "MATCH STARTS IN" : "POLL OPENS IN";

  const matchDate = state
    ? new Date(state.next_match).toLocaleDateString("en-IE", {
        weekday: "long",
        day: "numeric",
        month: "short",
      })
    : "";

  const squadSize = state?.squad_size ?? 16;
  const squadCount = state?.squad.length ?? 0;
  const standbyCount = state?.standby.length ?? 0;
  const fillThreshold = Math.ceil(squadSize * 0.75);
  const remaining = Math.max(0, squadSize - squadCount);
  const isFilling =
    !!state && !state.locked && squadCount >= fillThreshold && squadCount < squadSize;
  const isFull = !!state && !state.locked && squadCount >= squadSize;
  const showReminder = isFilling || isFull;

  const shareReminder = () => {
    if (!state) return;
    const dt = new Date(state.next_match);
    const dateStr = dt.toLocaleDateString("en-IE", {
      weekday: "long",
      day: "numeric",
      month: "short",
    });
    const origin =
      Platform.OS === "web" && typeof window !== "undefined"
        ? window.location.origin
        : "";
    const lines = isFull
      ? [
          "🏏 *LIC CRICKET — SQUAD IS FULL!* 🏏",
          `📅 ${dateStr} | ⏰ ${state.match_time}`,
          `📍 ${state.venue}`,
          "",
          `${squadSize}/${squadSize} players locked in. ${standbyCount} on standby.`,
          "Want a spot if someone drops? Add yourself to STANDBY 👇",
          "",
          origin,
        ]
      : [
          "🏏 *LIC CRICKET — SQUAD FILLING UP!* 🔥",
          `📅 ${dateStr} | ⏰ ${state.match_time}`,
          "",
          `*${squadCount}/${squadSize}* players in. Only *${remaining}* spot${
            remaining === 1 ? "" : "s"
          } left!`,
          "Vote NOW before standby kicks in 👇",
          "",
          origin,
        ];
    const url = `https://wa.me/?text=${encodeURIComponent(lines.join("\n"))}`;
    if (Platform.OS === "web" && typeof window !== "undefined") {
      window.open(url, "_blank");
    } else {
      Linking.openURL(url);
    }
  };

  return (
    <View style={styles.root} testID="home-screen">
      <ImageBackground
        source={{
          uri: "https://images.pexels.com/photos/36230651/pexels-photo-36230651.jpeg?auto=compress&cs=tinysrgb&dpr=2&h=650&w=940",
        }}
        style={styles.heroBg}
        imageStyle={{ opacity: 0.18 }}
      >
        <SafeAreaView edges={["top"]} style={{ flex: 1 }}>
          <ScrollView
            contentContainerStyle={styles.scroll}
            showsVerticalScrollIndicator={false}
            keyboardShouldPersistTaps="handled"
          >
            {/* Logo / Title */}
            <View style={styles.headerRow}>
              <View style={styles.logoBadge}>
                <Ionicons name="tennisball" size={22} color={colors.background} />
              </View>
              <View>
                <Text style={styles.brandTitle}>LIC CRICKET</Text>
                <Text style={styles.brandSub}>Poll & Shuffle</Text>
              </View>
            </View>

            {/* Countdown */}
            <View style={styles.countdownCard} testID="countdown-card">
              <Text style={styles.countdownLabel}>{targetLabel}</Text>
              <View style={styles.countdownRow}>
                <CountBlock value={cd.d} label="DAYS" />
                <Colon />
                <CountBlock value={cd.h} label="HRS" />
                <Colon />
                <CountBlock value={cd.m} label="MIN" />
                <Colon />
                <CountBlock value={cd.s} label="SEC" />
              </View>
              <View style={styles.pollStatusRow}>
                <View
                  style={[
                    styles.statusDot,
                    {
                      backgroundColor: state?.poll_open
                        ? colors.primary
                        : colors.secondary,
                    },
                  ]}
                />
                <Text style={styles.pollStatusText}>
                  {state?.poll_open ? "POLL IS LIVE" : "POLL CLOSED"}
                </Text>
              </View>
            </View>

            {/* Squad-filling reminder banner with one-tap WA share */}
            {showReminder && (
              <TouchableOpacity
                style={[
                  styles.reminderCard,
                  isFull ? styles.reminderFull : styles.reminderFilling,
                ]}
                onPress={shareReminder}
                testID="squad-reminder-card"
                activeOpacity={0.85}
              >
                <View style={styles.reminderIconWrap}>
                  <Ionicons
                    name={isFull ? "checkmark-done-circle" : "flame"}
                    size={26}
                    color={colors.background}
                  />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.reminderTitle}>
                    {isFull ? "SQUAD IS FULL" : "SQUAD FILLING UP!"}
                  </Text>
                  <Text style={styles.reminderSub}>
                    {isFull
                      ? `${squadSize}/${squadSize} in · ${standbyCount} on standby. Tap to share.`
                      : `${squadCount}/${squadSize} in · only ${remaining} spot${
                          remaining === 1 ? "" : "s"
                        } left. Tap to ping the group.`}
                  </Text>
                </View>
                <Ionicons name="logo-whatsapp" size={22} color={colors.background} />
              </TouchableOpacity>
            )}

            {/* Match Info */}
            <View style={styles.matchCard} testID="match-info-card">
              <View style={styles.matchHeader}>
                <Ionicons name="calendar" size={18} color={colors.secondary} />
                <Text style={styles.matchHeaderText}>NEXT MATCH</Text>
              </View>
              <Text style={styles.matchDay}>{matchDate}</Text>
              <View style={styles.matchInfoRow}>
                <Ionicons name="time-outline" size={16} color={colors.textSecondary} />
                <Text style={styles.matchInfoText}>
                  {state?.match_time || "9:00 AM - 10:30 AM"}
                </Text>
              </View>
              <View style={styles.matchInfoRow}>
                <Ionicons name="location-outline" size={16} color={colors.textSecondary} />
                <Text style={styles.matchInfoText}>
                  {state?.venue || "Aura Leisure Centre"}
                </Text>
              </View>
              <View style={styles.divider} />
              <View style={styles.statsRow}>
                <Stat label="SQUAD" value={`${state?.squad.length || 0}/${state?.squad_size || 16}`} accent={colors.primary} />
                <Stat label="STANDBY" value={`${state?.standby.length || 0}`} accent={colors.secondary} />
                <Stat label="STATUS" value={state?.locked ? "LOCKED" : "OPEN"} accent={state?.locked ? colors.danger : colors.success} />
              </View>
            </View>

            {/* Inline vote section (form + your-vote chip + squad/standby with × on own row) */}
            <VoteSection state={state} refresh={refresh} />

            {/* Banter */}
            <View style={styles.banterCard} testID="banter-card">
              <View style={styles.banterHeader}>
                <Text style={styles.banterChip}>WEEKLY BANTER</Text>
              </View>
              <Text style={styles.banterText}>
                &quot;{state?.banter || "Loading the chai-time banter..."}&quot;
              </Text>
            </View>

            <TouchableOpacity
              style={styles.btnSecondary}
              onPress={() => router.push("/captains")}
              activeOpacity={0.85}
              testID="captains-btn"
            >
              <Ionicons name="trophy" size={20} color={colors.background} />
              <Text style={styles.btnSecondaryText}>CAPTAIN SELECTOR</Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.adminLink}
              onPress={() => router.push("/admin")}
              testID="admin-link-btn"
            >
              <Ionicons name="shield-half-outline" size={14} color={colors.textSecondary} />
              <Text style={styles.adminLinkText}>Admin</Text>
            </TouchableOpacity>
          </ScrollView>
        </SafeAreaView>
      </ImageBackground>
    </View>
  );
}

function CountBlock({ value, label }: { value: number; label: string }) {
  return (
    <View style={styles.countBlock}>
      <Text style={styles.countValue}>{String(value).padStart(2, "0")}</Text>
      <Text style={styles.countLabel}>{label}</Text>
    </View>
  );
}
function Colon() {
  return <Text style={styles.colon}>:</Text>;
}
function Stat({ label, value, accent }: { label: string; value: string; accent: string }) {
  return (
    <View style={styles.statBlock}>
      <Text style={[styles.statValue, { color: accent }]}>{value}</Text>
      <Text style={styles.statLabel}>{label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.background },
  heroBg: { flex: 1 },
  scroll: { padding: spacing.lg, paddingBottom: spacing.xxl },
  headerRow: { flexDirection: "row", alignItems: "center", gap: 12, marginBottom: spacing.lg },
  logoBadge: {
    width: 44, height: 44, borderRadius: 12, backgroundColor: colors.primary,
    alignItems: "center", justifyContent: "center",
  },
  brandTitle: { fontFamily: fonts.heading, fontSize: 28, color: colors.white, letterSpacing: 1 },
  brandSub: { fontFamily: fonts.italic, fontSize: 12, color: colors.secondary, marginTop: -4 },
  countdownCard: {
    backgroundColor: colors.surface, borderRadius: 24, padding: spacing.lg,
    borderWidth: 1, borderColor: colors.border, marginBottom: spacing.md, alignItems: "center",
  },
  countdownLabel: {
    fontFamily: fonts.bodySemiBold, fontSize: 11, letterSpacing: 3,
    color: colors.secondary, marginBottom: spacing.md,
  },
  countdownRow: { flexDirection: "row", alignItems: "center", gap: 4 },
  countBlock: { alignItems: "center", minWidth: 56 },
  countValue: { fontFamily: fonts.heading, fontSize: 44, color: colors.primary, lineHeight: 46 },
  countLabel: {
    fontFamily: fonts.bodyMedium, fontSize: 9, color: colors.textSecondary,
    letterSpacing: 2, marginTop: 2,
  },
  colon: { fontFamily: fonts.heading, fontSize: 36, color: colors.border, marginTop: -8 },
  pollStatusRow: { flexDirection: "row", alignItems: "center", gap: 8, marginTop: spacing.md },
  statusDot: { width: 8, height: 8, borderRadius: 4 },
  pollStatusText: {
    fontFamily: fonts.bodySemiBold, fontSize: 11, letterSpacing: 2, color: colors.white,
  },
  matchCard: {
    backgroundColor: colors.surface, borderRadius: 24, padding: spacing.lg,
    borderWidth: 1, borderColor: colors.border, marginBottom: spacing.md,
  },
  matchHeader: { flexDirection: "row", alignItems: "center", gap: 8, marginBottom: 6 },
  matchHeaderText: {
    fontFamily: fonts.bodySemiBold, fontSize: 11, color: colors.secondary, letterSpacing: 2,
  },
  matchDay: { fontFamily: fonts.heading, fontSize: 32, color: colors.white, marginBottom: 8 },
  matchInfoRow: { flexDirection: "row", alignItems: "center", gap: 8, marginBottom: 4 },
  matchInfoText: { fontFamily: fonts.body, fontSize: 14, color: colors.textSecondary },
  divider: { height: 1, backgroundColor: colors.border, marginVertical: spacing.md },
  statsRow: { flexDirection: "row", justifyContent: "space-between" },
  statBlock: { alignItems: "center", flex: 1 },
  statValue: { fontFamily: fonts.heading, fontSize: 26, lineHeight: 28 },
  statLabel: {
    fontFamily: fonts.bodyMedium, fontSize: 10, color: colors.textSecondary,
    letterSpacing: 2, marginTop: 4,
  },
  banterCard: {
    backgroundColor: colors.surfaceLight, borderRadius: 24, padding: spacing.lg,
    borderWidth: 1, borderColor: colors.secondary, marginBottom: spacing.lg,
  },
  banterHeader: { marginBottom: 8 },
  banterChip: {
    fontFamily: fonts.bodySemiBold, fontSize: 10, color: colors.secondary, letterSpacing: 3,
  },
  banterText: { fontFamily: fonts.italic, fontSize: 15, color: colors.white, lineHeight: 22 },
  btnSecondary: {
    flexDirection: "row", alignItems: "center", justifyContent: "center",
    gap: 8, backgroundColor: colors.secondary, borderRadius: 999,
    paddingVertical: 16, marginBottom: spacing.md,
  },
  btnSecondaryText: {
    fontFamily: fonts.bodyBold, fontSize: 14, color: colors.background, letterSpacing: 1,
  },
  adminLink: {
    flexDirection: "row", alignItems: "center", justifyContent: "center",
    gap: 6, paddingVertical: 12,
  },
  adminLinkText: { fontFamily: fonts.bodyMedium, fontSize: 13, color: colors.textSecondary },
  reminderCard: {
    flexDirection: "row", alignItems: "center", gap: 12,
    borderRadius: 18, padding: spacing.md, marginBottom: spacing.md, borderWidth: 2,
  },
  reminderFilling: { backgroundColor: "#F97316", borderColor: "#FB923C" },
  reminderFull: { backgroundColor: colors.success, borderColor: colors.success },
  reminderIconWrap: {
    width: 42, height: 42, borderRadius: 12,
    backgroundColor: "rgba(11,38,19,0.18)",
    alignItems: "center", justifyContent: "center",
  },
  reminderTitle: {
    fontFamily: fonts.heading, fontSize: 20, color: colors.background, letterSpacing: 1.5,
  },
  reminderSub: {
    fontFamily: fonts.bodySemiBold, fontSize: 12, color: colors.background, marginTop: 2,
  },
});
