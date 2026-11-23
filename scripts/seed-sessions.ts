/**
 * Seeds a realistic ledger for the test profile by calling the REAL settle
 * API — same path the game uses — so rating math, sessions and the profile
 * aggregates are exercised end to end.
 *
 * bun scripts/seed-sessions.ts <playerName>
 */
import { db } from "../backend/src/lib/db";

const name = process.argv[2] ?? "Kai";

// a fixed table of rivals that exist on the ladder
const rivals = [
  { id: "rival_osipenko", name: "V. Osipenko" },
  { id: "rival_knuckleball", name: "knuckleball" },
  { id: "rival_ferreira", name: "M. Ferreira" },
  { id: "rival_henrik", name: "flat_henrik" },
  { id: "rival_june", name: "June K." },
];

interface Script {
  place: number;
  hands: number;
  finalStack: number;
  biggestPot: number;
  potsWon: number;
  bestHand?: string;
  exit?: string;
}

const SCRIPTS: Script[] = [
  { place: 4, hands: 21, finalStack: 0, biggestPot: 340, potsWon: 3, exit: "out in hand 21 — the $340 pot went to M. Ferreira" },
  { place: 2, hands: 34, finalStack: 2380, biggestPot: 920, potsWon: 9, bestHand: "Two Pair, Kings and Nines" },
  { place: 5, hands: 17, finalStack: 0, biggestPot: 210, potsWon: 1, exit: "out in hand 17 — the $210 pot went to flat_henrik" },
  { place: 1, hands: 41, finalStack: 4105, biggestPot: 1480, potsWon: 14, bestHand: "Full House, Tens over Fours" },
  { place: 6, hands: 12, finalStack: 0, biggestPot: 160, potsWon: 0, exit: "out in hand 12 — the $160 pot went to V. Osipenko" },
  { place: 3, hands: 38, finalStack: 1240, biggestPot: 760, potsWon: 7, bestHand: "Straight, Nine high" },
  { place: 2, hands: 29, finalStack: 2860, biggestPot: 1100, potsWon: 11 },
  { place: 5, hands: 19, finalStack: 0, biggestPot: 505, potsWon: 2, exit: "out in hand 19 — the $505 pot went to knuckleball" },
  { place: 1, hands: 33, finalStack: 3480, biggestPot: 1290, potsWon: 12, bestHand: "Flush, King high" },
];

async function main() {
  let me = await db.player.findFirst({ where: { name, isRival: false } });
  if (!me) {
    me = await db.player.create({ data: { name, rating: 1200, peak: 1200 } });
    console.log("created", me.id);
  }

  const oppIds = rivals.map((r) => r.id);
  // make sure the rivals exist
  for (const r of rivals) {
    const found = await db.player.findUnique({ where: { id: r.id } });
    if (!found) {
      await db.player.create({
        data: {
          id: r.id,
          name: r.name,
          rating: 1180 + Math.floor(Math.random() * 700),
          hands: 900,
          cashes: 90,
          isRival: true,
        },
      });
    }
  }

  for (const s of SCRIPTS) {
    // opponents finish in the remaining places, shuffled deterministically
    const others = [1, 2, 3, 4, 5, 6].filter((p) => p !== s.place);
    const places = others.map((p, i) => p);
    const res = await fetch("http://localhost:3000/api/settle", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        token: me!.id,
        hands: s.hands,
        finalStack: s.finalStack,
        place: s.place,
        seats: 6,
        biggestPot: s.biggestPot,
        bestHand: s.bestHand ?? null,
        exit: s.exit ?? null,
        potsWon: s.potsWon,
        opponentIds: oppIds,
        places,
      }),
    });
    const data = (await res.json()) as { ratingAfter?: number; delta?: number; error?: string };
    if (!res.ok || !data.ratingAfter) {
      console.error(`place ${s.place} failed:`, res.status, JSON.stringify(data));
      continue;
    }
    console.log(`place ${s.place} → rating ${data.ratingAfter} (${data.delta})`);
  }

  const final = await db.player.findUnique({ where: { id: me.id } });
  console.log("final rating", final?.rating, "sessions", await db.session.count({ where: { playerId: me.id } }));
  process.exit(0);
}

void main();
