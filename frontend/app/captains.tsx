import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  Platform,
  Alert,
  Linking,
  Dimensions,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useRouter, useLocalSearchParams } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import Animated, {
  useSharedValue,
  useAnimatedStyle,
  withTiming,
  Easing,
  runOnJS,
  withSequence,
  withRepeat,
} from "react-native-reanimated";
import Svg, { G, Path, Text as SvgText, Circle } from "react-native-svg";
import ConfettiCannon from "react-native-confetti-cannon";
import { colors, fonts, spacing } from "../src/theme";
import { useAppState } from "../src/useAppState";
import { setCaptainsApi, generateTeams, Player, Captain } from "../src/api";

const { width: SCREEN_W } = Dimensions.get("window");
const WHEEL_SIZE = Math.min(SCREEN_W - 48, 360);
const RADIUS = WHEEL_SIZE / 2;

const SLICE_COLORS = ["#A3E635", "#EAB308", "#10B981", "#225932", "#84CC16", "#CA8A04"];

function polarToCartesian(cx: number, cy: number, r: number, angleDeg: number) {
  const a = (angleDeg - 90) * (Math.PI / 180);
  return { x: cx + r * Math.cos(a), y: cy + r * Math.sin(a) };
}
function describeArc(cx: number, cy: number, r: number, startAngle: number, endAngle: number) {
  const start = polarToCartesian(cx, cy, r, endAngle);
  const end = polarToCartesian(cx, cy, r, startAngle);
  const largeArc = endAngle - startAngle <= 180 ? "0" : "1";
  return `M ${cx} ${cy} L ${start.x} ${start.y} A ${r} ${r} 0 ${largeArc} 0 ${end.x} ${end.y} Z`;
}

function SpinWheel({
  players,
  rotation,
}: {
  players: Player[];
  rotation: Animated.SharedValue<number>;
}) {
  const slice = 360 / Math.max(players.length, 1);
  const animStyle = useAnimatedStyle(() => ({
    transform: [{ rotate: `${rotation.value}deg` }],
  }));

  return (
    <View style={{ width: WHEEL_SIZE + 24, height: WHEEL_SIZE + 24, alignItems: "center", justifyContent: "center" }}>
      {/* Pointer (top) */}
      <View style={styles.pointer} />
      {/* Outer gold ring */}
      <View style={styles.goldRing}>
        <Animated.View style={[{ width: WHEEL_SIZE, height: WHEEL_SIZE }, animStyle]}>
          <Svg width={WHEEL_SIZE} height={WHEEL_SIZE}>
            <G>
              {players.map((p, i) => {
                const start = i * slice;
                const end = (i + 1) * slice;
                const mid = start + slice / 2;
                const { x: tx, y: ty } = polarToCartesian(RADIUS, RADIUS, RADIUS * 0.62, mid);
                return (
                  <G key={p.id}>
                    <Path
                      d={describeArc(RADIUS, RADIUS, RADIUS - 4, start, end)}
                      fill={SLICE_COLORS[i % SLICE_COLORS.length]}
                      stroke="#0B2613"
                      strokeWidth={2}
                    />
                    <SvgText
                      x={tx}
                      y={ty}
                      fill="#0B2613"
                      fontSize={Math.max(10, Math.min(13, 180 / players.length))}
                      fontWeight="bold"
                      textAnchor="middle"
                      transform={`rotate(${mid}, ${tx}, ${ty})`}
                    >
                      {p.name.length > 9 ? p.name.slice(0, 8) + "…" : p.name}
                    </SvgText>
                  </G>
                );
              })}
              <Circle cx={RADIUS} cy={RADIUS} r={20} fill="#0B2613" stroke="#EAB308" strokeWidth={3} />
            </G>
          </Svg>
        </Animated.View>
      </View>
    </View>
  );
}

function Coin({ flipping, result }: { flipping: boolean; result: "heads" | "tails" | null }) {
  const rot = useSharedValue(0);

  useEffect(() => {
    if (flipping) {
      rot.value = withRepeat(withTiming(360, { duration: 250, easing: Easing.linear }), -1, false);
    } else {
      rot.value = withTiming(result === "tails" ? 180 : 0, { duration: 400 });
    }
  }, [flipping, result, rot]);

  const style = useAnimatedStyle(() => ({
    transform: [{ rotateY: `${rot.value}deg` }],
  }));

  return (
    <Animated.View style={[styles.coin, style]}>
      <Text style={styles.coinText}>
        {flipping ? "?" : result === "heads" ? "H" : result === "tails" ? "T" : "—"}
      </Text>
    </Animated.View>
  );
}

export default function Captains() {
  const router = useRouter();
  const params = useLocalSearchParams<{ admin?: string; pw?: string }>();
  const { state, refresh } = useAppState();
  const password = (params.pw as string) || "";

  const [phase, setPhase] = useState<
    "lock_required" | "spin_a" | "spin_b" | "coin" | "teams"
  >("lock_required");
  const [captainA, setCaptainA] = useState<Captain | null>(null);
  const [captainB, setCaptainB] = useState<Captain | null>(null);
  const [coinCall, setCoinCall] = useState<"heads" | "tails" | null>(null);
  const [coinResult, setCoinResult] = useState<"heads" | "tails" | null>(null);
  const [coinFlipping, setCoinFlipping] = useState(false);
  const [showConfetti, setShowConfetti] = useState(false);
  const [spinning, setSpinning] = useState(false);

  const rotation = useSharedValue(0);
  const confettiRef = useRef<any>(null);

  const squad = state?.squad || [];
  const isLocked = state?.locked || false;

  // Pool excludes Captain A once chosen
  const pool: Player[] = useMemo(() => {
    if (phase === "spin_b" && captainA) return squad.filter((p) => p.id !== captainA.id);
    return squad;
  }, [phase, squad, captainA]);

  useEffect(() => {
    if (!isLocked) {
      setPhase("lock_required");
    } else if (state?.teams) {
      setPhase("teams");
      if (state.captains) {
        setCaptainA(state.captains.a);
        setCaptainB(state.captains.b);
      }
    } else if (phase === "lock_required" && isLocked) {
      setPhase("spin_a");
    }
  }, [isLocked, state?.teams, state?.captains, phase]);

  const triggerConfetti = () => {
    setShowConfetti(true);
    setTimeout(() => setShowConfetti(false), 3500);
  };

  const showAlert = (title: string, msg: string) => {
    if (Platform.OS === "web") window.alert(`${title}\n\n${msg}`);
    else Alert.alert(title, msg);
  };

  const spin = () => {
    if (spinning || pool.length === 0) return;
    setSpinning(true);

    const slice = 360 / pool.length;
    const winnerIdx = Math.floor(Math.random() * pool.length);
    // We want winner slice to land at the top (0 deg pointer).
    // Slice i centre is at (i + 0.5) * slice when wheel rotation = 0.
    // After rotation R, slice centre lands at (i + 0.5) * slice + R (mod 360).
    // We want that = 0 (mod 360). So R = -((i + 0.5) * slice) mod 360.
    const targetAngle = 360 - (winnerIdx + 0.5) * slice;
    const fullSpins = 6 * 360;
    const finalRot = fullSpins + targetAngle;
    // Reset rotation to small value first (mod 360) so animation is consistent
    const baseStart = rotation.value % 360;
    rotation.value = baseStart;
    rotation.value = withTiming(
      baseStart + finalRot,
      { duration: 4500, easing: Easing.out(Easing.cubic) },
      (finished) => {
        if (finished) {
          runOnJS(onSpinComplete)(winnerIdx);
        }
      }
    );
  };

  const onSpinComplete = (winnerIdx: number) => {
    const winner = pool[winnerIdx];
    setSpinning(false);
    triggerConfetti();
    if (phase === "spin_a") {
      setCaptainA({ id: winner.id, name: winner.name });
      setTimeout(() => setPhase("spin_b"), 1200);
    } else if (phase === "spin_b") {
      setCaptainB({ id: winner.id, name: winner.name });
      setTimeout(() => setPhase("coin"), 1200);
    }
  };

  const flipCoin = (call: "heads" | "tails") => {
    setCoinCall(call);
    setCoinFlipping(true);
    setCoinResult(null);
    setTimeout(async () => {
      const res: "heads" | "tails" = Math.random() < 0.5 ? "heads" : "tails";
      setCoinResult(res);
      setCoinFlipping(false);
      triggerConfetti();
      // Persist + generate teams
      if (captainA && captainB && password) {
        try {
          await setCaptainsApi(password, captainA.id, captainB.id, res, call);
          await generateTeams(password);
          await refresh();
          setTimeout(() => setPhase("teams"), 1500);
        } catch (e: any) {
          showAlert("Failed", e.message);
        }
      } else {
        // No admin password — just stay on coin screen
        setTimeout(() => setPhase("teams"), 1500);
      }
    }, 2200);
  };

  const reshuffle = async () => {
    if (!password) return;
    try {
      await generateTeams(password);
      await refresh();
      triggerConfetti();
    } catch (e: any) {
      showAlert("Failed", e.message);
    }
  };

  const shareTeams = () => {
    if (!state?.teams || !state.captains) return;
    const dt = new Date(state.next_match);
    const dateStr = dt.toLocaleDateString("en-IE", {
      weekday: "long",
      day: "numeric",
      month: "short",
    });
    const lines = [
      "🏏 *LIC CRICKET — TEAMS* 🏏",
      `📅 ${dateStr}`,
      `📍 ${state.venue} | ⏰ ${state.match_time}`,
      "",
      `*Coin toss:* ${state.coin_result?.call || "-"} called → ${state.coin_result?.result || "-"} 🪙`,
      "",
      `*TEAM A — Captain: ${state.teams.team_a.captain.name} (C)*`,
      ...state.teams.team_a.players.map((p, i) => `${i + 1}. ${p.name}`),
      "",
      `*TEAM B — Captain: ${state.teams.team_b.captain.name} (C)*`,
      ...state.teams.team_b.players.map((p, i) => `${i + 1}. ${p.name}`),
      "",
      "May the best team win! 🏆",
    ];
    const url = `https://wa.me/?text=${encodeURIComponent(lines.join("\n"))}`;
    Linking.openURL(url);
  };

  return (
    <SafeAreaView style={styles.root} edges={["top"]} testID="captains-screen">
      <View style={styles.header}>
        <TouchableOpacity onPress={() => router.back()} style={styles.iconBtn} testID="back-btn">
          <Ionicons name="chevron-back" size={24} color={colors.white} />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>CAPTAINS</Text>
        <View style={{ width: 36 }} />
      </View>

      <ScrollView contentContainerStyle={styles.scroll} showsVerticalScrollIndicator={false}>
        {phase === "lock_required" && (
          <View style={styles.lockCard}>
            <Ionicons name="lock-closed" size={48} color={colors.secondary} />
            <Text style={styles.lockTitle}>SQUAD NOT LOCKED</Text>
            <Text style={styles.lockSub}>
              Admin must lock the {state?.squad_size || 16}-player squad before captains can be picked.
            </Text>
            <TouchableOpacity
              style={styles.btnPrimary}
              onPress={() => router.push("/admin")}
              testID="goto-admin-btn"
            >
              <Text style={styles.btnPrimaryText}>GO TO ADMIN</Text>
            </TouchableOpacity>
          </View>
        )}

        {(phase === "spin_a" || phase === "spin_b") && (
          <View style={styles.center}>
            <Text style={styles.bigLabel}>
              {phase === "spin_a" ? "PICK CAPTAIN A" : "PICK CAPTAIN B"}
            </Text>
            <Text style={styles.smallLabel}>
              {captainA && phase === "spin_b"
                ? `Captain A: ${captainA.name}`
                : "Spin the wheel to randomly pick a captain"}
            </Text>

            <View style={styles.wheelWrap}>
              <SpinWheel players={pool} rotation={rotation} />
            </View>

            <TouchableOpacity
              style={[styles.spinBtn, spinning && styles.btnDisabled]}
              onPress={spin}
              disabled={spinning}
              testID="spin-btn"
              activeOpacity={0.85}
            >
              <Ionicons name="refresh" size={22} color={colors.background} />
              <Text style={styles.spinBtnText}>{spinning ? "SPINNING..." : "SPIN!"}</Text>
            </TouchableOpacity>

            {captainA && phase === "spin_b" && (
              <View style={styles.captainBadge}>
                <Text style={styles.captainBadgeLabel}>CAPTAIN A</Text>
                <Text style={styles.captainBadgeName}>{captainA.name}</Text>
              </View>
            )}
          </View>
        )}

        {phase === "coin" && captainA && captainB && (
          <View style={styles.center}>
            <Text style={styles.bigLabel}>COIN TOSS</Text>

            <View style={styles.captainsRow}>
              <View style={styles.captainCard}>
                <Text style={styles.captainCardLabel}>CAPTAIN A</Text>
                <Text style={styles.captainCardName}>{captainA.name}</Text>
              </View>
              <Text style={styles.vs}>VS</Text>
              <View style={[styles.captainCard, { borderColor: colors.secondary }]}>
                <Text style={[styles.captainCardLabel, { color: colors.secondary }]}>CAPTAIN B</Text>
                <Text style={styles.captainCardName}>{captainB.name}</Text>
              </View>
            </View>

            <View style={{ marginVertical: spacing.lg }}>
              <Coin flipping={coinFlipping} result={coinResult} />
            </View>

            {!coinResult && !coinFlipping && (
              <>
                <Text style={styles.smallLabel}>{captainA.name}, call it!</Text>
                <View style={styles.coinBtnRow}>
                  <TouchableOpacity
                    style={styles.coinBtn}
                    onPress={() => flipCoin("heads")}
                    testID="call-heads-btn"
                  >
                    <Text style={styles.coinBtnText}>HEADS</Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={[styles.coinBtn, { backgroundColor: colors.secondary }]}
                    onPress={() => flipCoin("tails")}
                    testID="call-tails-btn"
                  >
                    <Text style={[styles.coinBtnText, { color: colors.background }]}>TAILS</Text>
                  </TouchableOpacity>
                </View>
              </>
            )}

            {coinResult && (
              <View style={styles.resultBox}>
                <Text style={styles.resultLabel}>RESULT</Text>
                <Text style={styles.resultText}>
                  {coinCall?.toUpperCase()} called → {coinResult.toUpperCase()}
                </Text>
                <Text style={styles.resultWinner}>
                  {coinCall === coinResult
                    ? `${captainA.name} WINS THE TOSS! 🎉`
                    : `${captainB.name} WINS THE TOSS! 🎉`}
                </Text>
              </View>
            )}
          </View>
        )}

        {phase === "teams" && state?.teams && (
          <View>
            <Text style={styles.bigLabel}>TEAMS LOCKED IN!</Text>
            <Text style={styles.smallLabel}>
              {state.coin_result
                ? `${state.coin_result.call?.toUpperCase()} called → ${state.coin_result.result?.toUpperCase()}`
                : ""}
            </Text>

            <TeamCard
              label="TEAM A"
              captain={state.teams.team_a.captain}
              players={state.teams.team_a.players}
              accent={colors.primary}
            />
            <TeamCard
              label="TEAM B"
              captain={state.teams.team_b.captain}
              players={state.teams.team_b.players}
              accent={colors.secondary}
            />

            <View style={styles.actionRow}>
              {password ? (
                <TouchableOpacity
                  style={[styles.btnOutline, { flex: 1 }]}
                  onPress={reshuffle}
                  testID="reshuffle-btn"
                >
                  <Ionicons name="shuffle" size={18} color={colors.primary} />
                  <Text style={styles.btnOutlineText}>RESHUFFLE</Text>
                </TouchableOpacity>
              ) : null}
              <TouchableOpacity
                style={[styles.btnPrimary, { flex: 1 }]}
                onPress={shareTeams}
                testID="share-teams-btn"
              >
                <Ionicons name="logo-whatsapp" size={20} color={colors.background} />
                <Text style={styles.btnPrimaryText}>SHARE</Text>
              </TouchableOpacity>
            </View>
          </View>
        )}

        <View style={{ height: spacing.xxl }} />
      </ScrollView>

      {showConfetti && (
        <View pointerEvents="none" style={StyleSheet.absoluteFill}>
          <ConfettiCannon
            ref={confettiRef}
            count={120}
            origin={{ x: SCREEN_W / 2, y: -10 }}
            fadeOut
            autoStart
            colors={[colors.primary, colors.secondary, "#FFFFFF", colors.success]}
          />
        </View>
      )}
    </SafeAreaView>
  );
}

function TeamCard({
  label,
  captain,
  players,
  accent,
}: {
  label: string;
  captain: Captain;
  players: Captain[];
  accent: string;
}) {
  return (
    <View style={[styles.teamCard, { borderColor: accent }]} testID={`team-card-${label}`}>
      <Text style={[styles.teamLabel, { color: accent }]}>{label}</Text>
      <View style={styles.teamCaptain}>
        <View style={[styles.crown, { backgroundColor: accent }]}>
          <Ionicons name="trophy" size={14} color={colors.background} />
        </View>
        <Text style={styles.captainName}>{captain.name}</Text>
        <Text style={styles.captainTag}>(C)</Text>
      </View>
      {players.map((p, i) => (
        <View key={p.id} style={styles.teamPlayerRow}>
          <Text style={styles.teamPlayerIdx}>{i + 1}.</Text>
          <Text style={styles.teamPlayerName}>{p.name}</Text>
        </View>
      ))}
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
  scroll: { padding: spacing.lg, paddingBottom: spacing.xxl },
  center: { alignItems: "center" },
  lockCard: {
    alignItems: "center",
    padding: spacing.xl,
    backgroundColor: colors.surface,
    borderRadius: 24,
    borderWidth: 1,
    borderColor: colors.border,
    gap: 12,
  },
  lockTitle: {
    fontFamily: fonts.heading,
    fontSize: 28,
    color: colors.white,
    letterSpacing: 2,
  },
  lockSub: {
    fontFamily: fonts.body,
    fontSize: 14,
    color: colors.textSecondary,
    textAlign: "center",
  },
  bigLabel: {
    fontFamily: fonts.heading,
    fontSize: 32,
    color: colors.white,
    letterSpacing: 2,
    textAlign: "center",
    marginBottom: 4,
  },
  smallLabel: {
    fontFamily: fonts.body,
    fontSize: 13,
    color: colors.textSecondary,
    textAlign: "center",
    marginBottom: spacing.md,
  },
  wheelWrap: { marginVertical: spacing.md, alignItems: "center" },
  pointer: {
    position: "absolute",
    top: 0,
    width: 0,
    height: 0,
    borderLeftWidth: 14,
    borderRightWidth: 14,
    borderTopWidth: 22,
    borderLeftColor: "transparent",
    borderRightColor: "transparent",
    borderTopColor: colors.secondary,
    zIndex: 10,
  },
  goldRing: {
    width: WHEEL_SIZE + 16,
    height: WHEEL_SIZE + 16,
    borderRadius: (WHEEL_SIZE + 16) / 2,
    borderWidth: 6,
    borderColor: colors.secondary,
    alignItems: "center",
    justifyContent: "center",
    marginTop: 8,
    backgroundColor: colors.background,
  },
  spinBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    backgroundColor: colors.primary,
    borderRadius: 999,
    paddingVertical: 16,
    paddingHorizontal: 48,
    marginTop: spacing.md,
  },
  spinBtnText: {
    fontFamily: fonts.bodyBold,
    fontSize: 16,
    color: colors.background,
    letterSpacing: 2,
  },
  btnDisabled: { opacity: 0.5 },
  captainBadge: {
    marginTop: spacing.md,
    backgroundColor: colors.surfaceLight,
    paddingHorizontal: spacing.lg,
    paddingVertical: 12,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.primary,
    alignItems: "center",
  },
  captainBadgeLabel: {
    fontFamily: fonts.bodySemiBold,
    fontSize: 11,
    color: colors.primary,
    letterSpacing: 2,
  },
  captainBadgeName: {
    fontFamily: fonts.heading,
    fontSize: 24,
    color: colors.white,
  },
  captainsRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    width: "100%",
    marginTop: spacing.md,
  },
  captainCard: {
    flex: 1,
    backgroundColor: colors.surface,
    borderRadius: 16,
    padding: spacing.md,
    borderWidth: 2,
    borderColor: colors.primary,
    alignItems: "center",
  },
  captainCardLabel: {
    fontFamily: fonts.bodySemiBold,
    fontSize: 11,
    color: colors.primary,
    letterSpacing: 2,
  },
  captainCardName: {
    fontFamily: fonts.heading,
    fontSize: 22,
    color: colors.white,
    marginTop: 4,
  },
  vs: {
    fontFamily: fonts.heading,
    fontSize: 28,
    color: colors.secondary,
    paddingHorizontal: spacing.md,
  },
  coin: {
    width: 100,
    height: 100,
    borderRadius: 50,
    backgroundColor: colors.secondary,
    borderWidth: 4,
    borderColor: colors.secondaryHover,
    alignItems: "center",
    justifyContent: "center",
  },
  coinText: {
    fontFamily: fonts.heading,
    fontSize: 48,
    color: colors.background,
  },
  coinBtnRow: { flexDirection: "row", gap: 12, marginTop: spacing.sm },
  coinBtn: {
    backgroundColor: colors.primary,
    paddingHorizontal: spacing.xl,
    paddingVertical: 14,
    borderRadius: 999,
  },
  coinBtnText: {
    fontFamily: fonts.bodyBold,
    fontSize: 14,
    color: colors.background,
    letterSpacing: 2,
  },
  resultBox: {
    marginTop: spacing.md,
    padding: spacing.lg,
    backgroundColor: colors.surface,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: "center",
  },
  resultLabel: {
    fontFamily: fonts.bodySemiBold,
    fontSize: 11,
    color: colors.secondary,
    letterSpacing: 2,
  },
  resultText: {
    fontFamily: fonts.heading,
    fontSize: 24,
    color: colors.white,
    marginTop: 4,
  },
  resultWinner: {
    fontFamily: fonts.bodyBold,
    fontSize: 14,
    color: colors.primary,
    marginTop: 8,
    textAlign: "center",
  },
  teamCard: {
    backgroundColor: colors.surface,
    borderRadius: 16,
    padding: spacing.md,
    borderWidth: 2,
    marginTop: spacing.md,
  },
  teamLabel: {
    fontFamily: fonts.heading,
    fontSize: 26,
    letterSpacing: 2,
  },
  teamCaptain: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    marginTop: 8,
    marginBottom: spacing.sm,
  },
  crown: {
    width: 26,
    height: 26,
    borderRadius: 13,
    alignItems: "center",
    justifyContent: "center",
  },
  captainName: { fontFamily: fonts.bodyBold, fontSize: 16, color: colors.white },
  captainTag: { fontFamily: fonts.bodyBold, fontSize: 12, color: colors.secondary },
  teamPlayerRow: { flexDirection: "row", alignItems: "center", gap: 8, paddingVertical: 4 },
  teamPlayerIdx: {
    fontFamily: fonts.bodyMedium,
    fontSize: 13,
    color: colors.textSecondary,
    width: 24,
  },
  teamPlayerName: { fontFamily: fonts.body, fontSize: 14, color: colors.white },
  actionRow: { flexDirection: "row", gap: 12, marginTop: spacing.md },
  btnPrimary: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    backgroundColor: colors.primary,
    borderRadius: 999,
    paddingVertical: 14,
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
    paddingVertical: 12,
  },
  btnOutlineText: {
    fontFamily: fonts.bodyBold,
    fontSize: 13,
    color: colors.primary,
    letterSpacing: 1,
  },
});
