# Decisions — the Profile page

The owner's decisions about **`/profile`** (`frontend/src/pages/profile/`) — the page where a person changes their OWN
details: their picture, name, email and phone, their password, and the AI agents they connected. Opened from the user
card's menu on a desktop and *Edit Profil* in the phone's menu sheet ([context_decision.md](context_decision.md)).
**Append-only** (RULE 12): a reversed decision is renamed and its references grepped.

The rules every screen follows are in [context_decision.md](context_decision.md); its team-level twin is
[settings_decision.md](settings_decision.md).

| decision | what it decided |
| --- | --- |
| [profile-is-laid-out-as-settings](#profile-is-laid-out-as-settings) | Profile is laid out as Settings — full width, three sections that fold (Data diri, Kata sandi, Agen AI), each with its icon, open on arrival and a fold remembered |

---

## profile-is-laid-out-as-settings

> Owner (Heri), in revamp_dev's desktop chat (2026-12-01): *"lets talk about profile page"*, then *"can we make style
> layout like setting page"* — his own instruction, no option offered. The open details are ⚠ *my spec*, for him to
> correct.

**The verdict.** Profile is laid out as Settings is
([settings-is-full-width-sections-that-fold](settings_decision.md#settings-is-full-width-sections-that-fold),
[a-settings-section-carries-its-icon](settings_decision.md#a-settings-section-carries-its-icon),
[settings-sections-start-open-and-remember-a-fold](settings_decision.md#settings-sections-start-open-and-remember-a-fold)):
the canvas's **full width**, every card a **section that folds** from its title, an icon before each title, every
section open on arrival and a fold remembered in that browser.

```
Profil Saya
┌────────────────────────────────────────────────────────────────────────────────┐
│ [CircleUser] Data diri                                                       ˄ │
│ (foto)  Ganti foto            Masuk sebagai heri                               │
│                               Nama     [ Heri Santoso              ]           │
│                               Email    [ heri@example.com          ]           │
│                               Telepon  [ 0812…                     ]           │
│                                                                   [ Simpan ]   │
└────────────────────────────────────────────────────────────────────────────────┘
┌────────────────────────────────────────────────────────────────────────────────┐
│ [KeyRound] Kata sandi                                                        ˅ │   folded: its title bar alone
└────────────────────────────────────────────────────────────────────────────────┘
┌────────────────────────────────────────────────────────────────────────────────┐
│ [Bot] Agen AI                                                                ˄ │
│ (the agents this person connected, and how to connect one — as today)          │
└────────────────────────────────────────────────────────────────────────────────┘
```

| | |
| --- | --- |
| the page | no width cap — the sections span the canvas (today `maxW="md"`, 448px), the title *Profil Saya* at the left |
| a section | every card; its title bar is the switch (icon, title, a chevron at its right end); folded, the card is its title bar alone — Settings' drawing and motion |
| the sections | ⚠ *my spec* — three: **Data diri** (`CircleUser`, the menu's Profile icon) · **Kata sandi** (`KeyRound`) · **Agen AI** (`Bot`, as on Settings) |
| Data diri | ⚠ *my spec* — the picture card and the details card become ONE section, as Settings' *Profil tim*: the picture (its own upload, unchanged) beside *Masuk sebagai* and the three fields Nama, Email, Telepon; stacked where both do not fit |
| a field | kept readable — about 560px at most, as Settings' single fields; never stretched across the card |
| Simpan | at its own width at the section's right end; it saves what it saves today — only the fields that changed, so a name-only save keeps the email and the phone |
| Kata sandi | the warning and *Ganti kata sandi* (its dialog) unchanged |
| Agen AI | the agents card's contents unchanged under the section's title — the list, its empty and error states, how to connect one |
| how they start | every section open; a section folded stays folded in that browser — its own key, apart from Settings' folds (⚠ *my spec*) |
| a phone | one column; the same sections fold the same way |
| test ids | every one kept; each title bar gets its own |
| the shell | one shell for both pages — the fold section moves out of `pages/settings/` into the design system (`components/chrome/`), since a second page uses it (CLAUDE.md: a page's `components/` is that page's only). Settings' look, its stored folds and its test ids unchanged |
| given up | a left section menu or tabs — as on Settings, the page is shortened by folding |

*(Not asked — the build's defaults: the loading spinner and a failed ProfileDetail read (the form starting empty) as
today; the picture's no-team hint as today; nothing changes in the phone menu's profile view or the user card's menu.)*

⛔ Not built — backlog #203.

✅ **Built 2026-12-01** — `/profile` has no width cap; its three cards are sections that fold, drawn by the design system's `components/chrome/FoldSection.tsx` (Settings' shell moved there, generic: the page passes its browser key, the section's key and the title bar's test id; `READABLE_FIELD_MAX_W` and `SAVE_AT_THE_RIGHT` with it; story `Components/Chrome/FoldSection`). Settings passes `wh-settings-folded` through `pages/settings/components/settingsFolds.ts` — its look, keys and test ids unchanged. Profile's sections (`pages/profile/components/profileFolds.ts`, key `wh-profile-folded`): *Data diri* (`CircleUser`, `profile-details`) — the picture and its upload beside *Masuk sebagai* and Nama, Email, Telepon in a column of 560px at most, stacked where both do not fit, Simpan at its own width at the right, saving only the fields that changed; *Kata sandi* (`KeyRound`, `profile-password`) — the warning and *Ganti kata sandi*, its button at its own width at the right; *Agen AI* (`Bot`, `profile-agents`) — the agents card draws the section itself, its own card and heading gone. Title bars `profile-fold-details|password|agents`. Stories `Pages/Profile/ProfilePage` (`EverySectionStartsOpen`, `AFoldIsRemembered`, `ASecondClickOpensIt`, `AFoldLeavesTheOthersOpen`, `ProfileAndSettingsFoldApart`, `SimpanSendsOnlyWhatChanged`, `FullWidthOnA1440Screen`, `OnA1280Screen`, `OnA390Phone`, `OnA320PhoneASectionFolds`).

🔄 *(2026-12-01, the build's pick — ⚠ my spec, the owner may still change it)* *Ubah Kata Sandi* sits at its own width at the *Kata sandi* section's right end, as Simpan does — before, it stretched across the card. The dialog it opens is unchanged.

🔄 *(2026-12-11)* The **Agen AI** section leaves `/profile` — it moves whole to the **Agen AI (MCP)** app's page ([the-mcp-is-a-built-in-app](../../business/apps/context_decision.md#the-mcp-is-a-built-in-app)); Profile keeps *Data diri* and *Kata sandi*.

✅ **Built 2026-12-11 (backlog #367)** — the Agen AI section is off `/profile` (`AgentConnectionsCard` deleted; `profileFolds.ts` keys `details` · `password` · `notifications`); the person's agents are *Agen Saya* on the Agen AI (MCP) app's page ([the-mcp-app-prototype-is-accepted](../../business/apps/context_decision.md#the-mcp-app-prototype-is-accepted)). Stories `Pages/Outside the Menu/Profile` folded Kata sandi where they folded Agen AI.
