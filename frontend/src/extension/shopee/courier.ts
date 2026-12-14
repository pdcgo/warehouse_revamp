// THE COURIER, MAPPED BY THE EXTENSION — Shopee's courier text onto one of our shipment channels
// (the-app-converts-the-courier-to-a-channel-id: the app maps, our system stores only the id; a wrong mapping is the
// app's defect, corrected on the draft by a person — and here, before sending, by the picker beside it).
//
// ⚠ my spec — the rule: both sides lower-cased with everything but letters and digits dropped; a channel matches when
// its code or its name is found inside the courier text, and the LONGEST such match wins ("J&T Express" → "jtexpress"
// holds "jt", J&T's name; "JNE Reguler" holds "jne"; REG/YES fold onto one courier, a-channel-is-a-courier). Nothing
// found → 0, "not matched", and the person picks.

export interface ChannelKey {
  id: bigint;
  code: string;
  name: string;
}

const squash = (text: string) => text.toLowerCase().replace(/[^a-z0-9]/g, "");

/** The channel id Shopee's courier text maps to, or 0n when none does (or there is no text). */
export function matchChannel(courier: string | undefined, channels: readonly ChannelKey[]): bigint {
  const text = squash(courier ?? "");

  if (text === "") {
    return 0n;
  }

  let best = 0n;
  let bestLength = 0;

  for (const channel of channels) {
    for (const key of [squash(channel.code), squash(channel.name)]) {
      // Two characters at least — a one-letter code would match nearly any courier.
      if (key.length >= 2 && key.length > bestLength && text.includes(key)) {
        best = channel.id;
        bestLength = key.length;
      }
    }
  }

  return best;
}
