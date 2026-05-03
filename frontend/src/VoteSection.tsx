import React, { useEffect, useMemo, useState } from "react";
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  TextInput,
  Platform,
  Alert,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { colors, fonts, spacing } from "./theme";
import {
  vote,
  getDeviceId,
  Player,
  saveMyVoteId,
  getMyVoteId,
  clearMyVoteId,
  selfRemoveVote,
  AppState,
} from "./api";

type Props = {
  state: AppState | null;
  refresh: () => void;
};

export default function VoteSection({ state, refresh }: Props) {
  const [name, setName] = useState("");
  const [last4, setLast4] = useState("");
  const [pickerOpen, setPickerOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [removing, setRemoving] = useState(false);
  const [myVoteId, setMyVoteId] = useState<string | null>(null);

  useEffect(() => {
    setMyVoteId(getMyVoteId());
  }, []);

  const myPlayer = useMemo<Player | null>(() => {
    if (!myVoteId || !state) return null;
    const all = [...state.squad, ...state.standby];
    return all.find((p) => p.id === myVoteId) || null;
  }, [myVoteId, state]);

  const showAlert = (title: string, msg: string) => {
    if (Platform.OS === "web") window.alert(`${title}\n\n${msg}`);
    else Alert.alert(title, msg);
  };

  const confirmDialog = (title: string, msg: string, onYes: () => void) => {
    if (Platform.OS === "web") {
      if (window.confirm(`${title}\n\n${msg}`)) onYes();
    } else {
      Alert.alert(title, msg, [
        { text: "Cancel", style: "cancel" },
        { text: "OK", onPress: onYes, style: "destructive" },
      ]);
    }
  };

  const matchDayName = state
    ? new Date(state.next_match).toLocaleDateString("en-IE", { weekday: "long" })
    : "Sunday";

  const squad = state?.squad || [];
  const standby = state?.standby || [];
  const squadSize = state?.squad_size || 16;
  const isLocked = state?.locked || false;
  const squadFull = squad.length >= squadSize;
  const rosterEnabled = !!state?.roster_enabled;

  // Names already taken (lowercased) so we can hide them from the picker
  const takenNames = useMemo(() => {
    const all = [...squad, ...standby];
    return new Set(all.map((p) => p.name.toLowerCase()));
  }, [squad, standby]);

  const availableRosterNames = useMemo(() => {
    if (!rosterEnabled) return [];
    return (state?.roster_names || []).filter(
      (n) => !takenNames.has(n.toLowerCase()),
    );
  }, [rosterEnabled, state?.roster_names, takenNames]);

  const filteredRoster = useMemo(() => {
    if (!rosterEnabled) return [];
    const q = name.trim().toLowerCase();
    return q
      ? availableRosterNames.filter((n) => n.toLowerCase().includes(q))
      : availableRosterNames;
  }, [rosterEnabled, name, availableRosterNames]);

  const submit = async (status: "available" | "standby") => {
    const trimmed = name.trim();
    if (!trimmed) {
      showAlert("Hold up!", "Please enter your name first.");
      return;
    }
    if (rosterEnabled) {
      if (!availableRosterNames.some((n) => n.toLowerCase() === trimmed.toLowerCase())) {
        showAlert(
          "Pick from the roster",
          "Tap your name from the suggestions list. If your name isn't there, ask the admin to add you.",
        );
        return;
      }
      if (!/^\d{4}$/.test(last4)) {
        showAlert("Last 4 digits", "Please enter the last 4 digits of your mobile number.");
        return;
      }
    }
    setSubmitting(true);
    try {
      const result = await vote(
        trimmed,
        status,
        getDeviceId(),
        rosterEnabled ? last4 : undefined,
      );
      saveMyVoteId(result.player_id);
      setMyVoteId(result.player_id);
      showAlert(
        "Voted!",
        result.status === "squad"
          ? `You're in the SQUAD! See you ${matchDayName}.`
          : "You're on STANDBY. We'll bump you up if a spot opens.",
      );
      setName("");
      setLast4("");
      setPickerOpen(false);
      refresh();
    } catch (e: any) {
      showAlert("Vote failed", e.message || "Something went wrong");
    } finally {
      setSubmitting(false);
    }
  };

  const removeMyVote = () => {
    if (!myPlayer) return;
    const isSquad = myPlayer.status === "squad";
    const msg = isSquad
      ? "This pulls you out of the SQUAD. The first person on STANDBY will be auto-promoted into your spot. Continue?"
      : "Remove your vote from the STANDBY list?";
    confirmDialog("Remove my vote", msg, async () => {
      setRemoving(true);
      try {
        const r = await selfRemoveVote(myPlayer.id, getDeviceId());
        clearMyVoteId();
        setMyVoteId(null);
        const promo = r.promoted ? `\n\n✅ ${r.promoted.name} has been promoted to the squad.` : "";
        showAlert("You're out", `Your vote has been removed.${promo}`);
        refresh();
      } catch (e: any) {
        showAlert("Failed", e.message || "Could not remove your vote");
      } finally {
        setRemoving(false);
      }
    });
  };

  return (
    <View>
      {/* Compact "YOUR VOTE" status chip — quiet, no big remove button */}
      {myPlayer && (
        <View
          style={[
            styles.youChip,
            {
              borderColor:
                myPlayer.status === "squad" ? colors.primary : colors.secondary,
            },
          ]}
          testID="your-vote-chip"
        >
          <View
            style={[
              styles.youDot,
              {
                backgroundColor:
                  myPlayer.status === "squad" ? colors.primary : colors.secondary,
              },
            ]}
          />
          <View style={{ flex: 1 }}>
            <Text style={styles.youLabel}>YOUR VOTE</Text>
            <Text style={styles.youName}>
              {myPlayer.name}{" "}
              <Text
                style={{
                  color:
                    myPlayer.status === "squad" ? colors.primary : colors.secondary,
                  fontFamily: fonts.bodyBold,
                }}
              >
                · {myPlayer.status.toUpperCase()}
              </Text>
            </Text>
          </View>
          <Text style={styles.youHint}>Tap × on your name below to remove</Text>
        </View>
      )}

      {/* Inline vote form — only shown if user hasn't voted on this device */}
      {!myPlayer && (
        <View style={styles.formCard} testID="vote-form-card">
          {isLocked && (
            <View style={[styles.banner, { borderColor: colors.danger }]}>
              <Ionicons name="lock-closed" size={16} color={colors.danger} />
              <Text style={[styles.bannerText, { color: colors.danger }]}>
                Squad is LOCKED — no more votes.
              </Text>
            </View>
          )}
          {squadFull && !isLocked && state?.poll_open && (
            <View style={[styles.banner, { borderColor: colors.secondary }]}>
              <Ionicons name="information-circle" size={16} color={colors.secondary} />
              <Text style={[styles.bannerText, { color: colors.secondary }]}>
                Squad is full ({squadSize}/{squadSize}) — your vote will go to standby.
              </Text>
            </View>
          )}

          <Text style={styles.label}>
            {rosterEnabled ? "PICK YOUR NAME" : "YOUR NAME"}
          </Text>
          <TextInput
            style={styles.input}
            placeholder={rosterEnabled ? "Type to search..." : "e.g. Rahul"}
            placeholderTextColor={colors.textSecondary}
            value={name}
            onChangeText={(t) => {
              setName(t);
              if (rosterEnabled) setPickerOpen(true);
            }}
            onFocus={() => rosterEnabled && setPickerOpen(true)}
            autoCapitalize="words"
            maxLength={30}
            testID="name-input"
            editable={!isLocked && !!state?.poll_open}
          />

          {rosterEnabled && pickerOpen && filteredRoster.length > 0 && (
            <View style={styles.picker} testID="roster-picker">
              {filteredRoster.slice(0, 8).map((n) => (
                <TouchableOpacity
                  key={n}
                  style={styles.pickerItem}
                  onPress={() => {
                    setName(n);
                    setPickerOpen(false);
                  }}
                  testID={`roster-${n}`}
                >
                  <Ionicons name="person-circle-outline" size={18} color={colors.primary} />
                  <Text style={styles.pickerItemText}>{n}</Text>
                </TouchableOpacity>
              ))}
            </View>
          )}
          {rosterEnabled && pickerOpen && filteredRoster.length === 0 && name.trim() && (
            <Text style={styles.pickerEmpty}>
              No match. Tap a name from the list (or ask admin to add you).
            </Text>
          )}

          {rosterEnabled && (
            <>
              <Text style={[styles.label, { marginTop: spacing.md }]}>
                LAST 4 DIGITS OF YOUR MOBILE
              </Text>
              <TextInput
                style={styles.input}
                placeholder="e.g. 1234"
                placeholderTextColor={colors.textSecondary}
                value={last4}
                onChangeText={(t) => setLast4(t.replace(/\D/g, "").slice(0, 4))}
                keyboardType="number-pad"
                maxLength={4}
                testID="last4-input"
                editable={!isLocked && !!state?.poll_open}
              />
              <Text style={styles.hint}>
                The admin uses this to confirm it's really you. Stays private (only admin sees it).
              </Text>
            </>
          )}

          <TouchableOpacity
            style={[
              styles.btnPrimary,
              (submitting || isLocked || !state?.poll_open) && styles.btnDisabled,
            ]}
            disabled={submitting || isLocked || !state?.poll_open}
            onPress={() => submit("available")}
            testID="vote-available-btn"
            activeOpacity={0.85}
          >
            <Ionicons name="checkmark-circle" size={20} color={colors.background} />
            <Text style={styles.btnPrimaryText}>
              {squadFull ? "SQUAD FULL — JOIN STANDBY" : "AVAILABLE TO PLAY"}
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
      )}

      {/* Squad list with × on own row */}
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
        <PlayerRow
          key={p.id}
          player={p}
          idx={idx + 1}
          accent={colors.primary}
          isMe={p.id === myVoteId}
          canRemoveSelf={!removing}
          onRemoveSelf={removeMyVote}
        />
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
        <PlayerRow
          key={p.id}
          player={p}
          idx={idx + 1}
          accent={colors.secondary}
          isMe={p.id === myVoteId}
          canRemoveSelf={!removing}
          onRemoveSelf={removeMyVote}
        />
      ))}
    </View>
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

function PlayerRow({
  player,
  idx,
  accent,
  isMe,
  canRemoveSelf,
  onRemoveSelf,
}: {
  player: Player;
  idx: number;
  accent: string;
  isMe: boolean;
  canRemoveSelf: boolean;
  onRemoveSelf: () => void;
}) {
  return (
    <View
      style={[
        styles.playerRow,
        isMe && { borderColor: accent, backgroundColor: colors.surfaceLight },
      ]}
      testID={`player-row-${player.id}`}
    >
      <View style={[styles.playerIdx, { borderColor: accent }]}>
        <Text style={[styles.playerIdxText, { color: accent }]}>{idx}</Text>
      </View>
      <View style={{ flex: 1 }}>
        <View style={styles.playerNameRow}>
          <Text style={styles.playerName}>{player.name}</Text>
          {isMe && (
            <View style={[styles.youBadge, { backgroundColor: accent }]}>
              <Text style={styles.youBadgeText}>YOU</Text>
            </View>
          )}
          {player.promoted && (
            <View style={styles.promotedBadge}>
              <Ionicons name="arrow-up" size={10} color={colors.background} />
              <Text style={styles.promotedText}>PROMOTED</Text>
            </View>
          )}
        </View>
        <Text style={styles.playerTime}>{player.voted_at_display} IST</Text>
      </View>
      {isMe && (
        <TouchableOpacity
          style={styles.selfRemoveBtn}
          onPress={onRemoveSelf}
          disabled={!canRemoveSelf}
          testID="remove-my-vote-btn"
          activeOpacity={0.7}
        >
          <Ionicons name="close" size={18} color={colors.white} />
        </TouchableOpacity>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  youChip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    backgroundColor: colors.surface,
    borderRadius: 14,
    padding: spacing.md,
    marginBottom: spacing.md,
    borderWidth: 1.5,
  },
  youDot: { width: 10, height: 10, borderRadius: 5 },
  youLabel: {
    fontFamily: fonts.bodySemiBold,
    fontSize: 10,
    color: colors.textSecondary,
    letterSpacing: 2,
  },
  youName: {
    fontFamily: fonts.bodyBold,
    fontSize: 14,
    color: colors.white,
    marginTop: 2,
  },
  youHint: {
    fontFamily: fonts.italic,
    fontSize: 10,
    color: colors.textSecondary,
    maxWidth: 130,
    textAlign: "right",
  },
  formCard: {
    backgroundColor: colors.surface,
    borderRadius: 24,
    padding: spacing.lg,
    borderWidth: 1,
    borderColor: colors.border,
    marginBottom: spacing.lg,
  },
  banner: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    backgroundColor: colors.surfaceLight,
    borderWidth: 1,
    borderRadius: 12,
    padding: spacing.sm,
    marginBottom: spacing.md,
  },
  bannerText: { fontFamily: fonts.bodySemiBold, fontSize: 12, flex: 1 },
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
  },
  hint: {
    fontFamily: fonts.italic,
    fontSize: 11,
    color: colors.textSecondary,
    marginTop: 6,
    marginBottom: spacing.md,
  },
  picker: {
    backgroundColor: colors.background,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.primary,
    marginTop: 6,
    marginBottom: spacing.sm,
    overflow: "hidden",
  },
  pickerItem: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  pickerItemText: { fontFamily: fonts.bodySemiBold, fontSize: 14, color: colors.white },
  pickerEmpty: {
    fontFamily: fonts.italic,
    fontSize: 12,
    color: colors.textSecondary,
    marginTop: 6,
    marginBottom: spacing.sm,
  },
  btnPrimary: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    backgroundColor: colors.primary,
    borderRadius: 999,
    paddingVertical: 16,
    marginTop: spacing.md,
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
  youBadge: { paddingHorizontal: 6, paddingVertical: 2, borderRadius: 6 },
  youBadgeText: {
    fontFamily: fonts.bodyBold,
    fontSize: 9,
    color: colors.background,
    letterSpacing: 1,
  },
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
  selfRemoveBtn: {
    width: 30,
    height: 30,
    borderRadius: 15,
    backgroundColor: colors.danger,
    alignItems: "center",
    justifyContent: "center",
  },
});
