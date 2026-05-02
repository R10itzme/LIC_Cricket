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
  Linking,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useRouter } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { colors, fonts, spacing } from "../src/theme";
import { useAppState } from "../src/useAppState";
import { adminLogin, removePlayer, toggleLock, resetPoll, Player } from "../src/api";

export default function Admin() {
  const router = useRouter();
  const { state, refresh } = useAppState();
  const [authed, setAuthed] = useState(false);
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);

  const showAlert = (title: string, msg: string) => {
    if (Platform.OS === "web") window.alert(`${title}\n\n${msg}`);
    else Alert.alert(title, msg);
  };

  const confirm = (title: string, msg: string, onYes: () => void) => {
    if (Platform.OS === "web") {
      if (window.confirm(`${title}\n\n${msg}`)) onYes();
    } else {
      Alert.alert(title, msg, [
        { text: "Cancel", style: "cancel" },
        { text: "OK", onPress: onYes, style: "destructive" },
      ]);
    }
  };

  const handleLogin = async () => {
    if (!password) return;
    setBusy(true);
    try {
      await adminLogin(password);
      setAuthed(true);
    } catch (e: any) {
      showAlert("Login failed", e.message || "Wrong password");
    } finally {
      setBusy(false);
    }
  };

  const handleRemove = (p: Player) => {
    confirm("Remove player", `Remove ${p.name} from the squad?`, async () => {
      try {
        await removePlayer(p.id, password);
        refresh();
      } catch (e: any) {
        showAlert("Failed", e.message);
      }
    });
  };

  const handleLock = async () => {
    try {
      const r = await toggleLock(password);
      showAlert(r.locked ? "Squad LOCKED" : "Squad UNLOCKED", "");
      refresh();
    } catch (e: any) {
      showAlert("Failed", e.message);
    }
  };

  const handleReset = () => {
    confirm("Reset Poll", "This wipes all votes for the week. Continue?", async () => {
      try {
        await resetPoll(password);
        refresh();
      } catch (e: any) {
        showAlert("Failed", e.message);
      }
    });
  };

  const shareSquadToWA = () => {
    if (!state) return;
    const dt = new Date(state.next_match);
    const dateStr = dt.toLocaleDateString("en-IE", {
      weekday: "long",
      day: "numeric",
      month: "short",
    });
    const lines = [
      "🏏 *LIC CRICKET — TUESDAY SQUAD* 🏏",
      `📅 ${dateStr}`,
      `📍 ${state.venue} | ⏰ ${state.match_time}`,
      "",
      "*SQUAD (16):*",
      ...state.squad.map((p, i) => `${i + 1}. ${p.name}${p.promoted ? " ⭐" : ""}`),
      "",
      state.standby.length
        ? `*Standby:* ${state.standby.map((p) => p.name).join(", ")}`
        : "",
      "",
      "See you on the pitch! 🇮🇪",
    ].filter(Boolean);
    const url = `https://wa.me/?text=${encodeURIComponent(lines.join("\n"))}`;
    Linking.openURL(url);
  };

  if (!authed) {
    return (
      <SafeAreaView style={styles.root} edges={["top"]} testID="admin-screen">
        <KeyboardAvoidingView
          behavior={Platform.OS === "ios" ? "padding" : undefined}
          style={{ flex: 1 }}
        >
          <View style={styles.header}>
            <TouchableOpacity onPress={() => router.back()} style={styles.iconBtn} testID="back-btn">
              <Ionicons name="chevron-back" size={24} color={colors.white} />
            </TouchableOpacity>
            <Text style={styles.headerTitle}>ADMIN</Text>
            <View style={{ width: 36 }} />
          </View>
          <View style={styles.loginWrap}>
            <View style={styles.loginIcon}>
              <Ionicons name="shield-checkmark" size={36} color={colors.background} />
            </View>
            <Text style={styles.loginTitle}>ADMIN LOGIN</Text>
            <Text style={styles.loginSub}>Enter the admin password to continue</Text>

            <TextInput
              style={styles.input}
              placeholder="Password"
              placeholderTextColor={colors.textSecondary}
              secureTextEntry
              value={password}
              onChangeText={setPassword}
              testID="admin-password-input"
              onSubmitEditing={handleLogin}
            />

            <TouchableOpacity
              style={[styles.btnPrimary, busy && styles.btnDisabled]}
              onPress={handleLogin}
              disabled={busy}
              testID="admin-login-btn"
              activeOpacity={0.85}
            >
              <Text style={styles.btnPrimaryText}>{busy ? "CHECKING..." : "LOGIN"}</Text>
            </TouchableOpacity>
          </View>
        </KeyboardAvoidingView>
      </SafeAreaView>
    );
  }

  const squad = state?.squad || [];
  const standby = state?.standby || [];
  const isLocked = state?.locked || false;

  return (
    <SafeAreaView style={styles.root} edges={["top"]} testID="admin-dashboard">
      <View style={styles.header}>
        <TouchableOpacity onPress={() => router.back()} style={styles.iconBtn} testID="back-btn">
          <Ionicons name="chevron-back" size={24} color={colors.white} />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>ADMIN</Text>
        <TouchableOpacity onPress={() => setAuthed(false)} style={styles.iconBtn} testID="logout-btn">
          <Ionicons name="log-out-outline" size={20} color={colors.white} />
        </TouchableOpacity>
      </View>

      <ScrollView contentContainerStyle={styles.scroll} showsVerticalScrollIndicator={false}>
        {/* Action Buttons */}
        <View style={styles.actionGrid}>
          <TouchableOpacity
            style={[
              styles.actionCard,
              { backgroundColor: isLocked ? colors.danger : colors.secondary },
            ]}
            onPress={handleLock}
            testID="lock-toggle-btn"
            activeOpacity={0.85}
          >
            <Ionicons
              name={isLocked ? "lock-open" : "lock-closed"}
              size={22}
              color={colors.background}
            />
            <Text style={styles.actionText}>
              {isLocked ? "UNLOCK SQUAD" : "LOCK SQUAD"}
            </Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={[styles.actionCard, { backgroundColor: colors.primary }]}
            onPress={shareSquadToWA}
            testID="share-squad-btn"
            activeOpacity={0.85}
          >
            <Ionicons name="logo-whatsapp" size={22} color={colors.background} />
            <Text style={styles.actionText}>SHARE SQUAD</Text>
          </TouchableOpacity>
        </View>

        {isLocked && (
          <TouchableOpacity
            style={styles.captainBtn}
            onPress={() =>
              router.push({ pathname: "/captains", params: { admin: "1", pw: password } })
            }
            testID="open-captains-btn"
            activeOpacity={0.85}
          >
            <Ionicons name="trophy" size={20} color={colors.background} />
            <Text style={styles.captainBtnText}>OPEN CAPTAIN SELECTOR</Text>
            <Ionicons name="arrow-forward" size={18} color={colors.background} />
          </TouchableOpacity>
        )}

        <View style={styles.statsBar}>
          <Stat label="SQUAD" value={`${squad.length}/16`} color={colors.primary} />
          <Stat label="STANDBY" value={`${standby.length}`} color={colors.secondary} />
          <Stat label="LOCKED" value={isLocked ? "YES" : "NO"} color={isLocked ? colors.danger : colors.success} />
        </View>

        {/* Squad list */}
        <Text style={styles.sectionTitle}>SQUAD</Text>
        {squad.length === 0 && <Text style={styles.empty}>No players yet.</Text>}
        {squad.map((p, idx) => (
          <View key={p.id} style={styles.row}>
            <View style={[styles.idxCircle, { borderColor: colors.primary }]}>
              <Text style={[styles.idxText, { color: colors.primary }]}>{idx + 1}</Text>
            </View>
            <View style={{ flex: 1 }}>
              <View style={styles.nameRow}>
                <Text style={styles.name}>{p.name}</Text>
                {p.promoted && (
                  <View style={styles.promoted}>
                    <Text style={styles.promotedText}>PROMOTED</Text>
                  </View>
                )}
              </View>
              <Text style={styles.time}>{p.voted_at_display} IST</Text>
            </View>
            {!isLocked && (
              <TouchableOpacity
                style={styles.removeBtn}
                onPress={() => handleRemove(p)}
                testID={`remove-${p.id}`}
              >
                <Ionicons name="close" size={18} color={colors.white} />
              </TouchableOpacity>
            )}
          </View>
        ))}

        {/* Standby list */}
        <Text style={[styles.sectionTitle, { marginTop: spacing.lg }]}>STANDBY</Text>
        {standby.length === 0 && <Text style={styles.empty}>No standby players.</Text>}
        {standby.map((p, idx) => (
          <View key={p.id} style={styles.row}>
            <View style={[styles.idxCircle, { borderColor: colors.secondary }]}>
              <Text style={[styles.idxText, { color: colors.secondary }]}>{idx + 1}</Text>
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.name}>{p.name}</Text>
              <Text style={styles.time}>{p.voted_at_display} IST</Text>
            </View>
            {!isLocked && (
              <TouchableOpacity
                style={styles.removeBtn}
                onPress={() => handleRemove(p)}
                testID={`remove-${p.id}`}
              >
                <Ionicons name="close" size={18} color={colors.white} />
              </TouchableOpacity>
            )}
          </View>
        ))}

        <View style={{ height: spacing.lg }} />
        <TouchableOpacity style={styles.dangerBtn} onPress={handleReset} testID="reset-poll-btn">
          <Ionicons name="refresh" size={16} color={colors.danger} />
          <Text style={styles.dangerBtnText}>RESET POLL (DEV)</Text>
        </TouchableOpacity>
        <View style={{ height: spacing.xxl }} />
      </ScrollView>
    </SafeAreaView>
  );
}

function Stat({ label, value, color }: { label: string; value: string; color: string }) {
  return (
    <View style={styles.statCell}>
      <Text style={[styles.statValue, { color }]}>{value}</Text>
      <Text style={styles.statLabel}>{label}</Text>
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
  headerTitle: { fontFamily: fonts.heading, fontSize: 24, color: colors.white, letterSpacing: 2 },
  loginWrap: { flex: 1, padding: spacing.lg, alignItems: "center", justifyContent: "center" },
  loginIcon: {
    width: 80,
    height: 80,
    borderRadius: 40,
    backgroundColor: colors.secondary,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: spacing.lg,
  },
  loginTitle: { fontFamily: fonts.heading, fontSize: 36, color: colors.white, letterSpacing: 3 },
  loginSub: {
    fontFamily: fonts.body,
    fontSize: 14,
    color: colors.textSecondary,
    marginTop: 4,
    marginBottom: spacing.lg,
    textAlign: "center",
  },
  input: {
    width: "100%",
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
    width: "100%",
    backgroundColor: colors.primary,
    borderRadius: 999,
    paddingVertical: 16,
    alignItems: "center",
  },
  btnPrimaryText: {
    fontFamily: fonts.bodyBold,
    fontSize: 14,
    color: colors.background,
    letterSpacing: 2,
  },
  btnDisabled: { opacity: 0.5 },
  scroll: { padding: spacing.lg, paddingBottom: spacing.xxl },
  actionGrid: { flexDirection: "row", gap: 12, marginBottom: spacing.md },
  actionCard: {
    flex: 1,
    paddingVertical: 16,
    borderRadius: 16,
    alignItems: "center",
    gap: 6,
  },
  actionText: {
    fontFamily: fonts.bodyBold,
    fontSize: 12,
    color: colors.background,
    letterSpacing: 1,
  },
  captainBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    backgroundColor: colors.secondary,
    borderRadius: 16,
    paddingVertical: 16,
    marginBottom: spacing.md,
  },
  captainBtnText: {
    fontFamily: fonts.bodyBold,
    fontSize: 14,
    color: colors.background,
    letterSpacing: 1,
  },
  statsBar: {
    flexDirection: "row",
    backgroundColor: colors.surface,
    borderRadius: 16,
    padding: spacing.md,
    marginBottom: spacing.md,
    borderWidth: 1,
    borderColor: colors.border,
  },
  statCell: { flex: 1, alignItems: "center" },
  statValue: { fontFamily: fonts.heading, fontSize: 24 },
  statLabel: {
    fontFamily: fonts.bodyMedium,
    fontSize: 10,
    color: colors.textSecondary,
    letterSpacing: 1,
    marginTop: 2,
  },
  sectionTitle: {
    fontFamily: fonts.heading,
    fontSize: 22,
    color: colors.white,
    letterSpacing: 2,
    marginBottom: spacing.sm,
  },
  empty: {
    fontFamily: fonts.italic,
    fontSize: 13,
    color: colors.textSecondary,
    paddingVertical: spacing.md,
  },
  row: {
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
  idxCircle: {
    width: 32,
    height: 32,
    borderRadius: 16,
    borderWidth: 1.5,
    alignItems: "center",
    justifyContent: "center",
  },
  idxText: { fontFamily: fonts.bodyBold, fontSize: 13 },
  nameRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  name: { fontFamily: fonts.bodySemiBold, fontSize: 15, color: colors.white },
  time: { fontFamily: fonts.body, fontSize: 11, color: colors.textSecondary, marginTop: 2 },
  promoted: {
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
  removeBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: colors.danger,
    alignItems: "center",
    justifyContent: "center",
  },
  dangerBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    borderWidth: 1,
    borderColor: colors.danger,
    borderRadius: 999,
    paddingVertical: 12,
  },
  dangerBtnText: {
    fontFamily: fonts.bodySemiBold,
    fontSize: 12,
    color: colors.danger,
    letterSpacing: 1,
  },
});
