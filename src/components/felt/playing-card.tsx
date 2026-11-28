"use client";

import { memo, useEffect, useState } from "react";
import { Club, Diamond, Heart, Spade } from "lucide-react";
import { cn } from "@/lib/utils";
import { DUR, EASE, SPRING } from "@/lib/motion";
import { RANK_CHARS, RANK_WORDS, type Card } from "@/lib/poker/cards";
import { motion, useReducedMotion } from "framer-motion";
import { CARD_BACK_SRC, cardFaceSrc } from "./poker-assets";

const SUIT_NAMES: Record<Card["s"], string> = {
  s: "spades",
  h: "hearts",
  d: "diamonds",
  c: "clubs",
};
const SUIT_ICONS = { s: Spade, h: Heart, d: Diamond, c: Club };

export interface PlayingCardProps {
  card?: Card;
  faceDown?: boolean;
  /** CSS width; height follows the deck's 5:7 ratio. */
  width?: number | string;
  className?: string;
  style?: React.CSSProperties;
  /** entrance animation from the dealer spot */
  deal?: boolean;
  dealIndex?: number;
  /** px offset from the resting spot back to the deck — cards fly the real line */
  from?: { x: number; y: number };
  /** explicit deal delay in ms (overrides the dealIndex stagger) */
  dealDelay?: number;
  /** mount face-down and turn over once landed (community cards, reveals) */
  flip?: boolean;
  /** ms to wait after mounting before the flip starts */
  flipDelay?: number;
}

function CardFaceFallback({ card, hidden }: { card: Card; hidden: boolean }) {
  const SuitIcon = SUIT_ICONS[card.s];
  return (
    <div
      role="img"
      aria-label={`${RANK_WORDS[card.r]} of ${SUIT_NAMES[card.s]}`}
      aria-hidden={hidden || undefined}
      className={cn("absolute inset-0 flex flex-col justify-between rounded-[5px] border-2 border-[#242033] bg-[#f8f4e8] p-1.5 font-mono shadow-md", card.s === "h" || card.s === "d" ? "text-[#bd3525]" : "text-[#232035]")}
      style={{ backfaceVisibility: "hidden" }}
    >
      <span className="flex items-center gap-0.5 text-xs font-bold leading-none">{RANK_CHARS[card.r]}<SuitIcon size={9} strokeWidth={2.5} fill="currentColor" aria-hidden /></span>
      <SuitIcon className="self-center" size={34} strokeWidth={2.25} fill="currentColor" aria-hidden />
      <span className="flex rotate-180 items-center gap-0.5 self-end text-xs font-bold leading-none">{RANK_CHARS[card.r]}<SuitIcon size={9} strokeWidth={2.5} fill="currentColor" aria-hidden /></span>
    </div>
  );
}

export const PlayingCard = memo(function PlayingCard({
  card,
  faceDown = false,
  width = 80,
  className,
  style,
  deal = false,
  dealIndex = 0,
  from,
  dealDelay,
  flip = false,
  flipDelay = 0,
}: PlayingCardProps) {
  const reduce = useReducedMotion();
  const faceSrc = card ? cardFaceSrc(card) : "";
  const [failedFaceSrc, setFailedFaceSrc] = useState("");
  const faceUnavailable = faceSrc !== "" && failedFaceSrc === faceSrc;
  // cards that flip (community cards, showdown reveals) start face-down and
  // turn over once they've landed — flipDelay staggers the reveal
  const [turned, setTurned] = useState(false);
  useEffect(() => {
    if (!flip || reduce) return;
    const t = setTimeout(() => setTurned(true), flipDelay + (deal ? 320 : 60));
    return () => clearTimeout(t);
  }, [flip, flipDelay, deal, reduce]);
  const showingBack = faceDown || !card || (flip && !turned && !reduce);

  const inner = (
    <motion.div
      className="relative h-full w-full"
      style={{ transformStyle: "preserve-3d" }}
      initial={false}
      animate={{ rotateY: showingBack ? 180 : 0 }}
      transition={flip ? { duration: reduce ? 0 : DUR.slow, ease: EASE.travel } : { duration: 0 }}
    >
      {card && !faceDown ? faceUnavailable ? (
        <CardFaceFallback card={card} hidden={showingBack} />
      ) : (
        <img
          src={faceSrc}
          alt={`${RANK_WORDS[card.r]} of ${SUIT_NAMES[card.s]}`}
          aria-hidden={showingBack || undefined}
          draggable={false}
          onError={() => setFailedFaceSrc(faceSrc)}
          className="poker-card-art absolute inset-0"
          style={{ backfaceVisibility: "hidden" }}
        />
      ) : null}
      <img
        src={CARD_BACK_SRC}
        alt=""
        draggable={false}
        className="poker-card-art absolute inset-0"
        style={{ backfaceVisibility: "hidden", transform: "rotateY(180deg)" }}
      />
    </motion.div>
  );

  const boxStyle: React.CSSProperties = {
    width,
    aspectRatio: "5 / 7",
    perspective: 900,
    ...style,
  };

  // the flight: a spring from the deck with a soft rotation settle
  const rot0 = !from ? 0 : from.x > 4 ? -11 : from.x < -4 ? 11 : from.y > 0 ? -8 : 8;

  if (!deal || reduce) {
    return (
      <div className={cn("relative shrink-0 select-none", className)} style={boxStyle} aria-hidden={faceDown || undefined}>
        {inner}
      </div>
    );
  }
  return (
    <motion.div
      className={cn("relative shrink-0 select-none", className)}
      style={boxStyle}
      initial={{ x: from?.x ?? 0, y: from?.y ?? -140, rotate: rot0, opacity: 0, scale: 0.96 }}
      animate={{ x: 0, y: 0, rotate: 0, opacity: 1, scale: 1 }}
      transition={{
        delay: (dealDelay ?? dealIndex * 80) / 1000,
        ...SPRING.card,
        opacity: { duration: DUR.tap, delay: (dealDelay ?? dealIndex * 80) / 1000 },
      }}
      aria-hidden={faceDown || undefined}
    >
      {inner}
    </motion.div>
  );
});

/** Debossed empty slot for the board. */
export function CardSlot({ width = 80 }: { width?: number | string }) {
  return (
    <div
      className="poker-card-slot shrink-0"
      style={{ width, aspectRatio: "5 / 7" }}
      aria-hidden
    />
  );
}

/** A fanned two-card hand. */
export function FanHand({
  cards,
  width = 99,
  reveal = true,
  className,
  from,
  dealDelays,
}: {
  cards: Card[];
  width?: number;
  reveal?: boolean;
  className?: string;
  /** deal origin for the whole hand */
  from?: { x: number; y: number };
  /** per-card deal delays (ms); falls back to index stagger */
  dealDelays?: number[];
}) {
  return (
    <div className={cn("flex items-end justify-center", className)} style={{ height: Math.round(width * 1.4) + 10 }}>
      {cards.map((c, i) => {
        const mid = (cards.length - 1) / 2;
        const off = i - mid;
        return (
          <motion.div
            key={c.id}
            className="origin-bottom"
            initial={false}
            animate={{
              rotate: off * 6,
              y: Math.abs(off) * 4,
              x: off * (width * 0.05),
            }}
            whileHover={{ rotate: 0, y: -9, scale: 1.04, zIndex: 5 }}
            transition={SPRING.fan}
            style={{
              zIndex: i,
              marginLeft: i === 0 ? 0 : -width * 0.4,
            }}
          >
            <PlayingCard
              card={c}
              width={width}
              faceDown={!reveal}
              deal
              dealIndex={i}
              dealDelay={dealDelays?.[i]}
              from={from}
            />
          </motion.div>
        );
      })}
    </div>
  );
}
