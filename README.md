# Tactical Tower Defense

Przeglądarkowy **tower defense + roguelite** zbudowany według briefu `PROJECT.md`:
10 fal, 4 wieże w 3 tierach, 4 archetypy wrogów, 8 kart roguelite, dwie zdolności
taktyczne, synergie oraz lokalny co-op na dwóch padach. Gra jest w całości
renderowana przez WebGL 2 (PixiJS v8) w logicznej rozdzielczości **1920×1080**.

Wersja produkcyjna: **GitHub Pages**, wdrażana automatycznie z każdego commita na
`main` przez `.github/workflows/deploy.yml`.

---

## Szybki start

```bash
npm install
npm run dev          # http://localhost:5173
npm run build        # typecheck + produkcyjny build do dist/
npm run preview      # podgląd builda
```

Wymagania: Node 20+ (workflow używa Node 22).

### Pierwsze uruchomienie

1. Wybierz **1 GRACZ** lub **2 GRACZY** oraz ekonomię (Split Budget / Shared Pool).
2. Wybierz **ROZPOCZNIJ** (albo `Enter` / `Y` na padzie).
3. Postaw pierwsze wieże (LPM → menu kołowe, `1–4` → szybka budowa).
4. `Enter` / `Y` wzywa falę. Po każdej fali 2/4/6/8 wybierz 1 z 3 kart.

---

## Sterowanie

| Akcja | Mysz + klawiatura | Pad (Xbox / DualSense) |
| --- | --- | --- |
| Ruch kursora | mysz / strzałki (grid snap) | lewa gałka / D-pad |
| Menu kołowe / zatwierdź | LPM | `A` / `Cross` |
| Anuluj / pauza | PPM / `Esc` | `B` / `Circle` |
| Szybkie ulepszenie | `E` | `X` / `Square` |
| Priorytet celu | `Q` | `RB` / `R1` |
| Transfer 50 złomu (co-op) | `G` | `LB` / `L1` |
| Zdolność taktyczna | `Spacja` (Orbital) / `Shift` (Overclock) | `RT` / `R2`, `LT` / `L2` |
| Start fali | `Enter` | `Y` / `Triangle` |
| Tempo 1× / 2× / 3× | `Tab` | przycisk `1×` na HUD |
| Pauza | `P` / `Esc` | `Start` / `Options` |
| Draft kart | `1–3` lub klik | kursor + `A` |

**Co-op:** P1 = pad 1 lub mysz, P2 = pad 2 lub fallback klawiszowy
`WASD` (kursor), `F` (zatwierdź), `R` (anuluj), `T` (ulepsz), `Y` (priorytet),
`U` (zdolność), `H` (transfer).

Na Android TV przycisk `B / Circle` jest przechwytywany przez `history.pushState`
+ `popstate`, więc zamyka menu w grze zamiast wychodzić ze strony.

---

## Mechaniki

- **4 wieże:** Autocannon (DPS), Railgun (ignoruje pancerz, przebija 2/3 cele),
  Mortar (AoE + `Shattered`), EMP Pylon (tarcze ×3, spowolnienie, `Overloaded`).
- **4 wrogowie:** Swarm Drone, Striker, Aegis Mech (tarcza) i Dreadnought (boss,
  fale 5 i 10).
- **Synergie:** `Overloaded` (+30% obrażeń), `Shattered` (−50% pancerza),
  High Ground (+20% zasięgu, z kartą +35% i +15% obrażeń).
- **Co-op Link Bonus:** sąsiadujące ortogonalnie wieże P1+P2 dają +15%
  szybkostrzelności (karta `Synergy Grid`: +25% i +10% zasięgu).
- **Zdolności:** Orbital Strike (250 dmg, ignoruje pancerz, 0.6 s namierzania)
  i Tactical Overclock (+60% szybkostrzelności, reset Railguna).
- **Roguelite:** 8 kart, wybór 1 z 3 po falach 2, 4, 6 i 8.
- **Ekonomia:** 220 złomu solo / 130 na gracza w co-opie, 100% zwrotu w
  planowaniu, 75% w trakcie fali, Early Wave Call (+20 + 5×nr fali).
- **Fale:** 10 fal z rozwidleniem trasy, eskortami i dwoma bossami.

---

## Architektura

```text
src/
├── main.ts                 # bootstrap, fixed timestep, routing inputu
├── data/                   # balance data-driven: wieże, wrogowie, fale, karty, mapa
├── sim/                    # CZYSTY TypeScript — zero PixiJS/DOM
│   ├── GameState.ts        # stan runu, ekonomia, budowa, karty, zdolności
│   ├── SimulationEngine.ts # krok 1/60 s: spawn, ruch, celowanie, obrażenia
│   ├── Pools.ts            # pule wrogów i pocisków (zero GC w ticku)
│   ├── CombatMath.ts       # wzory tarcz/pancerza/statusów
│   └── routes.ts           # waypointy i długości tras
├── render/
│   ├── AtlasBuilder.ts     # jeden proceduralny atlas 2048×2048
│   ├── SceneRenderer.ts    # warstwy L0–L5, sync stanu → sprite'y
│   ├── FxManager.ts        # cząsteczki, wiązki, kratery, liczby obrażeń
│   ├── RadialMenuView.ts   # menu kołowe P1/P2 w warstwie world UI
│   └── CardView.ts         # draft kart
├── input/                  # mysz + 1–2 pady, grid snap, blokada Back na TV
├── audio/SoundEngine.ts    # pre-baked SFX przez OfflineAudioContext
└── ui/                     # HUD 10-foot, ekrany start/end/pauza, CSS
```

Zasady wydajności z briefu, które są faktycznie wdrożone:

- **Jeden atlas** (`OffscreenCanvas 2048²`) — brak `generateTexture()` w pętli.
- **6 warstw** i jeden blok `blendMode: 'add'` dla poświat.
- **Fixed timestep** 1/60 s z akumulatorem i limitem kroków.
- **Pule obiektów** dla wrogów, pocisków, cząsteczek, kraterów i liczb obrażeń.
- **HUD 4 Hz** tylko przy zmianie wartości, animacje wyłącznie `transform`/`opacity`.
- **Audio pre-baked**, limit 8 głosów i 60 ms cooldownu na typ dźwięku.
- Logiczne 1920×1080 skalowane przez CSS `transform` (bez `devicePixelRatio` na TV).

Symulacja jest niezależna od renderera, więc da się ją uruchomić headless
(np. do balansu) bez przeglądarki.

---

## Deployment (GitHub Pages)

Workflow `.github/workflows/deploy.yml`:

1. `npm ci` + `npm run build` (build zawiera `tsc --noEmit`).
2. Artefakt `dist/` → `actions/upload-pages-artifact`.
3. `actions/deploy-pages` publikuje na GitHub Pages.

Wymagane jednorazowo w repozytorium: **Settings → Pages → Source: GitHub Actions**.
Token workflowu nie ma uprawnień do utworzenia strony Pages (wymaga to roli admina),
więc pierwsze włączenie musi zrobić właściciel repozytorium. Do tego czasu workflow
buduje grę, emituje ostrzeżenie i pomija deploy (main pozostaje zielony). Po włączeniu
Pages uruchom workflow ponownie — kolejne pushe do `main` wdrażają automatycznie.

`vite.config.ts` używa `base: './'`, więc build działa zarówno pod
`https://<user>.github.io/tower-defence/`, jak i pod domeną własną.

---

## Znane ograniczenia MVP

- Brak WebGPU (świadomie: WebGL 2 jest gwarantowany na Google TV).
- Brak zapisu stanu runu — tylko rekord w `localStorage`.
- Fallback P2 na klawiaturze jest ułatwieniem deweloperskim; docelowo dwa pady BT.
- Balans fal 5 i 10 wymaga jeszcze testów na żywej kanapie (Faza 3 z briefu).
