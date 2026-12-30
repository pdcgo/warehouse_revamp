import notPackedUrl from "../assets/sounds/belum-selesai-packing.m4a";
import checkErrorUrl from "../assets/sounds/check-error.mp3";
import correctUrl from "../assets/sounds/correct.mp3";
import fulfilledUrl from "../assets/sounds/fulfilled.wav";
import onTheWayUrl from "../assets/sounds/on-the-way.mp3";
import returnedUrl from "../assets/sounds/order-return.mp3";
import wrongUrl from "../assets/sounds/wrong.wav";

// THE SCANNER'S SOUNDS — the warehouse's own audio files (assets/sounds), the ones the crew already knows by ear.
//
// A crew scanning a pile of parcels is looking at the parcels, not the screen; the sound is the answer.
//
//   correct      a scan that did what was asked
//   fulfilled    already there — the same label again, or a product already counted in full; neither is a mistake
//   wrong        not found, or not this one
//   checkError   found, but the act does not take it (another step, several orders on one label, a label to reprint)
//   notPacked    the spoken "belum selesai packing" — a parcel brought to the courier before it was packed
//   onTheWay     already with the courier
//   returned     an order coming back or back
//
// ⚠ IT FAILS SILENT. No audio (a test runner, a page that has not been interacted with yet, a muted tablet) means no
// sound — never an error in the middle of a scan.

export type BeepKind = "correct" | "fulfilled" | "wrong" | "checkError" | "notPacked" | "onTheWay" | "returned";

/** Each sound's file. */
export const BEEP_URLS: Record<BeepKind, string> = {
  correct: correctUrl,
  fulfilled: fulfilledUrl,
  wrong: wrongUrl,
  checkError: checkErrorUrl,
  notPacked: notPackedUrl,
  onTheWay: onTheWayUrl,
  returned: returnedUrl,
};

// One element per sound, rewound before each play — two scans in quick succession both sound.
const players = new Map<BeepKind, HTMLAudioElement>();

// Which call is sounding: a newer one drops what an older one still had to play.
let turn = 0;

export function beep(kind: BeepKind): void {
  turn += 1;
  play(kind);
}

/** Several answers at once, one AFTER the other — played together they are one noise. */
export function beepInTurn(kinds: BeepKind[]): void {
  turn += 1;
  const mine = turn;
  const next = (at: number) => {
    const kind = kinds[at];
    if (kind !== undefined && turn === mine) play(kind, () => next(at + 1));
  };
  next(0);
}

function play(kind: BeepKind, then?: () => void): void {
  if (typeof Audio === "undefined") return;

  try {
    let player = players.get(kind);
    if (!player) {
      player = new Audio(BEEP_URLS[kind]);
      players.set(kind, player);
    }
    player.onended = then ?? null;
    player.currentTime = 0;
    // Sound is a courtesy; a scan never fails because the speaker did.
    void player.play().catch(() => undefined);
  } catch {
    // The same.
  }
}
