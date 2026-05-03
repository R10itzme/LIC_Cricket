import React, { useEffect, useState } from "react";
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
import {
  adminLogin,
  removePlayer,
  toggleLock,
  resetPoll,
  setSquadSize,
  setMatchDate,
  getRoster,
  setRoster,
  toggleRoster,
  Player,
  RosterEntry,
} from "../src/api";

export default function Admin() {
  const router = useRouter();
  const { state, refresh } = useAppState();
  const [authed, setAuthed] = useState(false);
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [matchDateInput, setMatchDateInput] = useState("");
  const [rosterRaw, setRosterRaw] = useState("");
  const [rosterLoaded, setRosterLoaded] = useState(false);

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

  const loadRoster = async (pw: string) => {
    try {
      const r = await getRoster(pw);
      const text = r.roster.map((e) => `${e.name} : ${e.phone_last4}`).join("\n");
      setRosterRaw(text);
      setRosterLoaded(true);
    } catch {
      // ignore — not a blocker for login
    }
  };

  useEffect(() => {
    if (authed && password && !rosterLoaded) {
      loadRoster(password);
    }
  }, [authed, password, rosterLoaded]);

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

  const handleSquadSize = (size: number) => {
    confirm(
      `Set squad size to ${size}`,
      "Standby players may be promoted (or excess squad demoted) automatically.",
      async () => {
        try {
          await setSquadSize(password, size);
          refresh();
        } catch (e: any) {
          showAlert("Failed", e.message);
        }
      },
    );
  };

  const handleSetMatch = async () => {
    const raw = matchDateInput.trim();
    if (!raw) {
      showAlert("Match date", "Enter a date as YYYY-MM-DD (e.g. 2026-05-12). Time defaults to 09:00.");
      return;
    }
    const iso = /^\d{4}-\d{2}-\d{2}$/.test(raw) ? `${raw}T09:00:00` : raw;
    try {
      await setMatchDate(password, iso);
      setMatchDateInput("");
      showAlert("Match date set", "Countdown will now point to your custom date.");
      refresh();
    } catch (e: any) {
      showAlert("Failed", e.message);
    }
  };

  const handleClearMatch = async () => {
    try {
      await setMatchDate(password, null);
      setMatchDateInput("");
      showAlert("Match date cleared", "Reverted to default Sunday 9:00 AM.");
      refresh();
    } catch (e: any) {
      showAlert("Failed", e.message);
    }
  };

  // Parse "Name : 1234" lines (also accepts "Name, 1234" / "Name 1234" / "Name:1234")
  const parseRoster = (raw: string): RosterEntry[] => {
    const out: RosterEntry[] = [];
    raw.split(/\r?\n/).forEach((line) => {
      const t = line.trim();
      if (!t) return;
      const m = t.match(/^(.+?)[\s,:]+(\d{4})\s*$/);
      if (!m) {
        throw new Error(`Bad line: "${line}". Use format "Name : 1234"`);
      }
      const name = m[1].trim();
      const last4 = m[2];
      if (!name) throw new Error(`Bad line: "${line}". Name is empty`);
      out.push({ name, phone_last4: last4 });
    });
    return out;
  };

  const handleSaveRoster = async () => {
    let parsed: RosterEntry[];
    try {
      parsed = parseRoster(rosterRaw);
    } catch (e: any) {
      showAlert("Roster format", e.message);
      return;
    }
    try {
      await setRoster(password, parsed);
      showAlert("Roster saved", `${parsed.length} player${parsed.length === 1 ? "" : "s"} on the roster.`);
      refresh();
    } catch (e: any) {
      showAlert("Failed", e.message);
    }
  };

  const handleToggleRoster = async () => {
    const enable = !state?.roster_enabled;
    try {
      await toggleRoster(password, enable);
      showAlert(enable ? "Roster mode ON" : "Roster mode OFF", enable
        ? "Voters must now pick their name from the roster and confirm last 4 digits of mobile."
        : "Voting is back to free-text names.");
      refresh();
    } catch (e: any) {
      showAlert("Failed", e.message);
    }
  };

  const shareSquadToWA = () => {
    if (!state) return;
    const dt = new Date(state.next_match);
    const dateStr = dt.toLocaleDateString("en-IE", { weekday: "long", day: "numeric", month: "short" });
    const dayName = dt.toLocaleDateString("en-IE", { weekday: "long" }).toUpperCase();
    const lines = [
      `🏏 *LIC CRICKET — ${dayName} SQUAD* 🏏`,
      `📅 ${dateStr}`,
      `📍 ${state.venue} | ⏰ ${state.match_time}`,
      "",
      `*SQUAD (${state.squad_size}):*`,
      ...state.squad.map((p, i) => `${i + 1}. ${p.name}${p.promoted ? " ⭐" : ""}`),
      "",
      state.standby.length ? `*Standby:* ${state.standby.map((p) => p.name).join(", ")}` : "",
      "",
      "See you on the pitch! 🇮🇪",
    ].filter(Boolean);
    const url = `https://wa.me/?text=${encodeURIComponent(lines.join("\n"))}`;
    Linking.openURL(url);
  };

  if (!authed) {
    return (
      <SafeAreaView style={styles.root} edges={["top"]} testID="admin-screen">
        <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : undefined} style={{ flex: 1 }}>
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
  const rosterEnabled = !!state?.roster_enabled;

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

      <ScrollView contentContainerStyle={styles.scroll} showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
        <View style={styles.actionGrid}>
          <TouchableOpacity
            style={[styles.actionCard, { backgroundColor: isLocked ? colors.danger : colors.secondary }]}
            onPress={handleLock}
            testID="lock-toggle-btn"
            activeOpacity={0.85}
          >
            <Ionicons name={isLocked ? "lock-open" : "lock-closed"} size={22} color={colors.background} />
            <Text style={styles.actionText}>{isLocked ? "UNLOCK SQUAD" : "LOCK SQUAD"}</Text>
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
            onPress={() => router.push({ pathname: "/captains", params: { admin: "1", pw: password } })}
            testID="open-captains-btn"
            activeOpacity={0.85}
          >
            <Ionicons name="trophy" size={20} color={colors.background} />
            <Text style={styles.captainBtnText}>OPEN CAPTAIN SELECTOR</Text>
            <Ionicons name="arrow-forward" size={18} color={colors.background} />
          </TouchableOpacity>
        )}

        <View style={styles.statsBar}>
          <Stat label="SQUAD" value={`${squad.length}/${state?.squad_size || 16}`} color={colors.primary} />
          <Stat label="STANDBY" value={`${standby.length}`} color={colors.secondary} />
          <Stat label="LOCKED" value={isLocked ? "YES" : "NO"} color={isLocked ? colors.danger : colors.success} />
        </View>

        <View style={styles.settingsCard} testID="admin-settings">
          <Text style={styles.settingsTitle}>SETTINGS</Text>

          <Text style={styles.settingsLabel}>SQUAD SIZE</Text>
          <View style={styles.sizeRow}>
            {[16, 18, 20].map((sz) => {
              const active = (state?.squad_size || 16) === sz;
              return (
                <TouchableOpacity
                  key={sz}
                  style={[styles.sizePill, active && styles.sizePillActive]}
                  onPress={() => handleSquadSize(sz)}
                  testID={`squad-size-${sz}`}
                  activeOpacity={0.85}
                >
                  <Text style={[styles.sizePillText, active && styles.sizePillTextActive]}>{sz}</Text>
                </TouchableOpacity>
              );
            })}
          </View>
          <Text style={styles.settingsHint}>
            Default 16. Standby has no cap.
          </Text>

          <View style={styles.settingsDivider} />

          <Text style={styles.settingsLabel}>NEXT MATCH DATE</Text>
          <Text style={styles.settingsHint}>
            Default: every Sunday 9:00 AM. Override here for public holidays.
          </Text>
          {state?.match_date_override ? (
            <View style={styles.overrideRow}>
              <Ionicons name="calendar" size={16} color={colors.secondary} />
              <Text style={styles.overrideText}>
                Override: {new Date(state.match_date_override).toLocaleString("en-IE", {
                  weekday: "long",
                  day: "numeric",
                  month: "short",
                  hour: "2-digit",
                  minute: "2-digit",
                })}
              </Text>
            </View>
          ) : null}
          <TextInput
            style={styles.dateInput}
            placeholder="YYYY-MM-DD (e.g. 2026-05-12)"
            placeholderTextColor={colors.textSecondary}
            value={matchDateInput}
            onChangeText={setMatchDateInput}
            autoCapitalize="none"
            autoCorrect={false}
            testID="match-date-input"
          />
          <View style={styles.dateBtnRow}>
            <TouchableOpacity
              style={[styles.btnPrimary, { flex: 1 }]}
              onPress={handleSetMatch}
              testID="set-match-btn"
              activeOpacity={0.85}
            >
              <Text style={styles.btnPrimaryText}>SET MATCH DATE</Text>
            </TouchableOpacity>
            {state?.match_date_override ? (
              <TouchableOpacity
                style={[styles.btnGhost, { flex: 1 }]}
                onPress={handleClearMatch}
                testID="clear-match-btn"
                activeOpacity={0.85}
              >
                <Text style={styles.btnGhostText}>USE DEFAULT SUNDAY</Text>
              </TouchableOpacity>
            ) : null}
          </View>

          <View style={styles.settingsDivider} />

          {/* ROSTER MODE */}
          <View style={styles.rosterHeader}>
            <Text style={styles.settingsLabel}>ROSTER MODE</Text>
            <TouchableOpacity
              style={[
                styles.toggleBtn,
                { backgroundColor: rosterEnabled ? colors.primary : colors.surfaceLight },
              ]}
              onPress={handleToggleRoster}
              testID="roster-toggle-btn"
              activeOpacity={0.85}
            >
              <View style={[styles.toggleDot, rosterEnabled ? { alignSelf: "flex-end" } : {}]} />
            </TouchableOpacity>
          </View>
          <Text style={styles.settingsHint}>
            When ON, voters MUST pick their name from the roster and confirm the last 4 digits
            of their mobile. Stops impersonation and "Manav 2 / Manav.K" duplicates.
          </Text>

          <Text style={[styles.settingsLabel, { marginTop: spacing.md }]}>
            ROSTER LIST  ·  one per line: <Text style={{ color: colors.white }}>Name : 1234</Text>
          </Text>
          <TextInput
            style={[styles.dateInput, { minHeight: 140, textAlignVertical: "top" }]}
            placeholder={"Manav Patel : 1234\nSahil Kumar : 5678\nRahul Mehta : 9012"}
            placeholderTextColor={colors.textSecondary}
            value={rosterRaw}
            onChangeText={setRosterRaw}
            multiline
            autoCapitalize="words"
            autoCorrect={false}
            testID="roster-textarea"
          />
          <TouchableOpacity
            style={[styles.btnPrimary, { marginTop: 0 }]}
            onPress={handleSaveRoster}
            testID="roster-save-btn"
            activeOpacity={0.85}
          >
            <Text style={styles.btnPrimaryText}>SAVE ROSTER</Text>
          </TouchableOpacity>
          <Text style={styles.settingsHint}>
            Last-4 digits stay private — only admin sees them. Voters never see other people's
            digits in the squad list.
          </Text>
        </View>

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
              <TouchableOpacity style={styles.removeBtn} onPress={() => handleRemove(p)} testID={`remove-${p.id}`}>
                <Ionicons name="close" size={18} color={colors.white} />
              </TouchableOpacity>
            )}
          </View>
        ))}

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
              <TouchableOpacity style={styles.removeBtn} onPress={() => handleRemove(p)} testID={`remove-${p.id}`}>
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
    width: 36, height: 36, borderRadius: 18,
    backgroundColor: colors.surface, alignItems: "center", justifyContent: "center",
  },
  headerTitle: { fontFamily: fonts.heading, fontSize: 24, color: colors.white, letterSpacing: 2 },
  loginWrap: { flex: 1, padding: spacing.lg, alignItems: "center", justifyContent: "center" },
  loginIcon: {
    width: 80, height: 80, borderRadius: 40, backgroundColor: colors.secondary,
    alignItems: "center", justifyContent: "center", marginBottom: spacing.lg,
  },
  loginTitle: { fontFamily: fonts.heading, fontSize: 36, color: colors.white, letterSpacing: 3 },
  loginSub: {
    fontFamily: fonts.body, fontSize: 14, color: colors.textSecondary,
    marginTop: 4, marginBottom: spacing.lg, textAlign: "center",
  },
  input: {
    width: "100%", backgroundColor: colors.surfaceLight, borderWidth: 1, borderColor: colors.border,
    borderRadius: 12, paddingHorizontal: 16, paddingVertical: 14,
    fontFamily: fonts.body, fontSize: 16, color: colors.white, marginBottom: spacing.md,
  },
  btnPrimary: {
    width: "100%", backgroundColor: colors.primary, borderRadius: 999,
    paddingVertical: 16, alignItems: "center", marginTop: spacing.sm, marginBottom: spacing.sm,
  },
  btnPrimaryText: {
    fontFamily: fonts.bodyBold, fontSize: 14, color: colors.background, letterSpacing: 2,
  },
  btnDisabled: { opacity: 0.5 },
  scroll: { padding: spacing.lg, paddingBottom: spacing.xxl },
  actionGrid: { flexDirection: "row", gap: 12, marginBottom: spacing.md },
  actionCard: { flex: 1, paddingVertical: 16, borderRadius: 16, alignItems: "center", gap: 6 },
  actionText: {
    fontFamily: fonts.bodyBold, fontSize: 12, color: colors.background, letterSpacing: 1,
  },
  captainBtn: {
    flexDirection: "row", alignItems: "center", justifyContent: "center",
    gap: 8, backgroundColor: colors.secondary, borderRadius: 16,
    paddingVertical: 16, marginBottom: spacing.md,
  },
  captainBtnText: {
    fontFamily: fonts.bodyBold, fontSize: 14, color: colors.background, letterSpacing: 1,
  },
  statsBar: {
    flexDirection: "row", backgroundColor: colors.surface, borderRadius: 16,
    padding: spacing.md, marginBottom: spacing.md, borderWidth: 1, borderColor: colors.border,
  },
  statCell: { flex: 1, alignItems: "center" },
  statValue: { fontFamily: fonts.heading, fontSize: 24 },
  statLabel: {
    fontFamily: fonts.bodyMedium, fontSize: 10, color: colors.textSecondary,
    letterSpacing: 1, marginTop: 2,
  },
  sectionTitle: {
    fontFamily: fonts.heading, fontSize: 22, color: colors.white,
    letterSpacing: 2, marginBottom: spacing.sm,
  },
  empty: {
    fontFamily: fonts.italic, fontSize: 13, color: colors.textSecondary,
    paddingVertical: spacing.md,
  },
  row: {
    flexDirection: "row", alignItems: "center", gap: 12, backgroundColor: colors.surface,
    borderRadius: 14, padding: spacing.md, marginBottom: 8,
    borderWidth: 1, borderColor: colors.border,
  },
  idxCircle: {
    width: 32, height: 32, borderRadius: 16, borderWidth: 1.5,
    alignItems: "center", justifyContent: "center",
  },
  idxText: { fontFamily: fonts.bodyBold, fontSize: 13 },
  nameRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  name: { fontFamily: fonts.bodySemiBold, fontSize: 15, color: colors.white },
  time: { fontFamily: fonts.body, fontSize: 11, color: colors.textSecondary, marginTop: 2 },
  promoted: {
    backgroundColor: colors.secondary, paddingHorizontal: 6, paddingVertical: 2, borderRadius: 6,
  },
  promotedText: {
    fontFamily: fonts.bodyBold, fontSize: 9, color: colors.background, letterSpacing: 1,
  },
  removeBtn: {
    width: 32, height: 32, borderRadius: 16,
    backgroundColor: colors.danger, alignItems: "center", justifyContent: "center",
  },
  dangerBtn: {
    flexDirection: "row", alignItems: "center", justifyContent: "center",
    gap: 8, borderWidth: 1, borderColor: colors.danger, borderRadius: 999, paddingVertical: 12,
  },
  dangerBtnText: {
    fontFamily: fonts.bodySemiBold, fontSize: 12, color: colors.danger, letterSpacing: 1,
  },
  settingsCard: {
    backgroundColor: colors.surface, borderRadius: 16, padding: spacing.md,
    borderWidth: 1, borderColor: colors.border, marginBottom: spacing.md,
  },
  settingsTitle: {
    fontFamily: fonts.heading, fontSize: 22, color: colors.white,
    letterSpacing: 2, marginBottom: spacing.sm,
  },
  settingsLabel: {
    fontFamily: fonts.bodySemiBold, fontSize: 11, color: colors.secondary,
    letterSpacing: 2, marginBottom: 8, marginTop: 4,
  },
  settingsHint: {
    fontFamily: fonts.italic, fontSize: 11, color: colors.textSecondary, marginTop: 6,
  },
  settingsDivider: { height: 1, backgroundColor: colors.border, marginVertical: spacing.md },
  sizeRow: { flexDirection: "row", gap: 8 },
  sizePill: {
    flex: 1, backgroundColor: colors.surfaceLight, borderRadius: 999,
    paddingVertical: 10, alignItems: "center",
    borderWidth: 1, borderColor: colors.border,
  },
  sizePillActive: { backgroundColor: colors.primary, borderColor: colors.primary },
  sizePillText: { fontFamily: fonts.bodyBold, fontSize: 14, color: colors.white, letterSpacing: 1 },
  sizePillTextActive: { color: colors.background },
  overrideRow: {
    flexDirection: "row", alignItems: "center", gap: 6,
    marginTop: 8, marginBottom: 4,
  },
  overrideText: { fontFamily: fonts.bodySemiBold, fontSize: 12, color: colors.secondary },
  dateInput: {
    backgroundColor: colors.surfaceLight, borderWidth: 1, borderColor: colors.border,
    borderRadius: 12, paddingHorizontal: 14, paddingVertical: 12,
    fontFamily: fonts.body, fontSize: 14, color: colors.white,
    marginTop: 8, marginBottom: spacing.sm,
  },
  dateBtnRow: { flexDirection: "row", gap: 8 },
  btnGhost: {
    borderRadius: 999, paddingVertical: 14, alignItems: "center",
    borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surfaceLight,
  },
  btnGhostText: {
    fontFamily: fonts.bodyBold, fontSize: 11, color: colors.white, letterSpacing: 1,
  },
  rosterHeader: {
    flexDirection: "row", alignItems: "center", justifyContent: "space-between",
  },
  toggleBtn: {
    width: 44, height: 24, borderRadius: 12, padding: 2, justifyContent: "center",
  },
  toggleDot: {
    width: 20, height: 20, borderRadius: 10, backgroundColor: colors.background,
  },
});
