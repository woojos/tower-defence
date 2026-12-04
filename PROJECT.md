# Brief Projektowy: Tactical Tower Defense (Final MVP Blueprint v2.0)

**Status dokumentu:** Wersja 2.0 — Production Lock (Gotowy do startu Fazy 0 i MVP)
**Platformy docelowe:** Przeglądarka Desktop (PC) + Przeglądarka Smart TV (Google TV — baseline: **TCL 65C855**)
**Tryby gry:** 1 gracz (Solo) oraz 2 graczy lokalnie (Couch Co-op na 2 padach BT)
**Sterowanie:** Mysz + Klawiatura (PC) / 1–2× Pad Bluetooth przez `Gamepad API` (TV i PC)

---

## 1. Wizja i Filary Satysfakcji (Dlaczego to będzie wciągać?)

Przeglądarkowa gra **Tower Defense + Roguelite** łącząca taktyczną głębię nowoczesnych hitów PC (*Thronefall*, *Tower Dominion*, *Into the Breach*) z natychmiastowym startem w przeglądarce i emocjami kanapowego co-opa na 65-calowym ekranie.

### 4 Filary „Angażującej i Satysfakcjonującej” Rozgrywki
1. **Czytelne Synergie zamiast pustych statystyk:** Gracz czuje się sprytny, gdy łączy role wież (np. EMP zdejmuje tarcze i nakłada podatność, po czym Railgun przebija rząd wrogów jednym strzałem) oraz wykorzystuje wysokość terenu.
2. **Sprawczość w trakcie fali (Zero nudnego czekania):** W fazie planowania myślisz bez pośpiechu; w fazie walki odpalasz **celowane zdolności taktyczne** (ładowane energią z zabójstw), przełączasz tempo lub ryzykujesz wcześniejsze wezwanie fali (*Early Wave Call*) za premię złomu.
3. **Mięsisty „Game Feel” (Pętla Dopaminowa):** Każdy strzał, zniszczenie tarczy i wybuch ma fizyczną odpowiedź wizualną i dźwiękową (hit-flash, odrzut lufy, rosnący ton dźwięku przy serii zabójstw, trwałe kratery na mapie, podsumowanie MVP po rundzie).
4. **Prawdziwy Kanapowy Co-op bez tarcia:** Dwa niezależne kursory, lokalne menu kołowe (*Radial Menu*) przy kursorze każdego gracza, fizyczne połączenia energetyczne między wieżami P1 i P2 (*Link Bonus*) oraz bezkarna sprzedaż wieży za 100% kosztu w fazie planowania.

---

## 2. Specyfikacja Sprzętowa i Budżet Wydajności (Baseline: TCL 65C855)

Platformą wyznaczającą twarde limity architektoniczne jest przeglądarka Google TV uruchomiona na **TCL 65C855 (MediaTek Pentonic 700 / MT9653)**.

### Ograniczenia referencyjne
* **CPU:** 4× ARM Cortex-A73 (maks. 1,4 GHz) — niska tolerancja na alokacje pamięci i pauzy Garbage Collectora w pętli gry.
* **GPU:** ARM Mali-G52 MC1 (1 rdzeń, Bifrost) — bardzo niski *fill-rate*; krytyczna wrażliwość na *overdraw*, wieloprzebiegowe filtry (Blur/Bloom) i łamanie batchingu przez mieszanie `blendMode`.
* **API:** **WebGL 2** jako główny, gwarantowany renderer (WebGPU wyłącznie jako opcjonalna ścieżka na desktopie).
* **RAM:** ~2,5 GB współdzielone z systemem Google TV — przekroczenie 300–400 MB przez kartę przeglądarki grozi ubiciem procesu (LMK).
* **Ekran:** 65" Mini LED VA (wysoki kontrast + strefowe wygaszanie) — wymaga skali „10-foot UI” (czytelność z 3 metrów) i unikania cienkich neonów na czystej czerni `#000000`.

### Twarde KPI wydajnościowe
* **Płynność:** Betonowe **60 FPS** (`frame time <= 16.6 ms`) podczas najgęstszej 10. fali (do 200 wrogów + 400 pocisków/cząsteczek).
* **Rozdzielczość wewnętrzna Canvasa:** Przestrzeń logiczna gry to zawsze `1920x1080`. Maksymalna rozdzielczość renderowania jest ograniczona do `1920x1080` (ignorujemy wysokie `devicePixelRatio` na TV), z przełącznikiem trybu *Performance* (`1280x720` skalowane sprzętowo).
* **Budżet Draw Calls:** Maksymalnie **15 draw calli** na klatkę w trakcie bitwy.
* **Budżet RAM:** Poniżej **150 MB** łącznie (JS Heap + tekstury GPU).

---

## 3. Kierunek Artystyczny 2.5D („Illuminated Command Table”) i Game Feel

Odrzucamy płaski „programmer art” (cienkie cyjanowe linie na czarnym tle). Gra wygląda jak **nowoczesny, podświetlany stół taktyczny z fizyczną głębią 2.5D**.

### 3.1. Paleta barw (Anty-blooming Mini LED + Czytelność z 3 m)

| Element | HEX | Przeznaczenie |
| :--- | :--- | :--- |
| **Teren niski (Baza)** | `#0F1620` / `#16202E` | Ciemny łupek taktyczny z subtelną fakturą mapy i warstwicami (redukuje poświaty strefowe Mini LED). |
| **Płaskowyże (High Ground)** | `#1E2B3C` + krawędź `#384E68` | Widoczna dolna ścianka (ekstruzja 2.5D o wysokości 14 px) + kierunkowy cień rzucany na poziom niżej. |
| **Ścieżka wrogów** | `#121A26` + akcent `#FF3B47` (15%) | Wyraźnie zagłębiony korytarz z subtelnymi, płynącymi wektorami kierunku kolejnej fali. |
| **Gracz 1 (P1 / Solo)** | `#FFB020` (Bursztyn) + `#E2E8F0` | Masywna stal + ciepłe, wojskowe podświetlenie rdzenia i kursora. |
| **Gracz 2 (P2 — Co-op)** | `#22D3EE` (Cyjan) + `#E2E8F0` | Natychmiastowe wizualne rozróżnienie kursora, wież i stref drugiego gracza. |
| **Wrogowie / Zagrożenie** | `#FF3B47` (Karmazyn) + `#FF6B2B` | Jasne rdzenie, ciemne pancerze, wyraźna niebieska obwódka dla aktywnej tarczy energetycznej (`#38BDF8`). |
| **Statusy / Synergie** | `#A855F7` (EMP / Overloaded), `#34D399` (Link Bonus) | Czytelne pierścienie pod wrogami i świetlne mostki łączące wieże P1+P2. |

### 3.2. Specyfikacja „Juice” (Detale budujące satysfakcję)
1. **Ewolucja sylwetki (Tier 1 → 2 → 3):** Zamiast mikroskopijnych kropek, awans fizycznie rozbudowuje bryłę wieży (szerszy pancerz podstawy, podwójne/potrójne lufy, widoczne żebra chłodzenia i większy rdzeń świecący).
2. **Reakcje trafienia:**
   * **Hit-Flash:** Trafiony wróg zmienia tint na `#FFFFFF` przez dokładnie 2 klatki symulacji (33 ms).
   * **Odrzut lufy (Recoil):** Wieżyczka cofa się o 4–8 px w osi strzału i sprężyście wraca.
   * **Pociski z obecnością:** Działko strzela rozciągniętymi smugami (tracer), Railgun zostawia grubą wiązkę zanikającą przez 220 ms, a Moździerz rysuje lecący po paraboli pocisk z **oddzielnym cieniem na ziemi**, który zbiega się z celem tuż przed wybuchem.
3. **Ślady bitwy (Decals):** Eksplozje i zniszczone ciężkie jednostki zostawiają na warstwie `L1` przyciemnione kratery/spaleniznę (maks. 60 aktywnych z puli, powoli wygaszane).
4. **Mikro-wstrząs i dźwięk:**
   * Subtelny *screen-shake* (3–6 px, czas 120–200 ms) wyłącznie przy strzale Railguna Tier 3, wybuchu Moździerza, śmierci Bossa i zdolności orbitalnej (z opcją wyłączenia w menu).
   * **Pitch Escalation:** Seria szybkich zabójstw (poniżej 400 ms między zgonami) delikatnie podnosi wysokość dźwięku potwierdzenia zabójstwa (o +4% na krok, maks. 6 kroków) — tworzy naturalny, niezwykle przyjemny rytm czyszczenia fali.

---

## 4. Kompletny Projekt Mechanik MVP (Data-Driven)

### 4.1. Topologia Mapy MVP
* **Siatka:** **16 × 9 dużych kafelków** (w przestrzeni `1920x1080` każdy kafelek ma rozmiar **120 × 120 px** — idealny pod nawigację gałką pada i czytelność z 3 metrów).
* **Ruch wrogów w MVP:** Stała ścieżka zdefiniowana przez punkty nawigacyjne (waypointy) z **jednym taktycznym rozwidleniem** w połowie mapy (fale mogą iść górną, dolną lub obiema nitkami naraz — wyraźnie sygnalizowane strzałkami przed startem fali). Brak ciężkiego A* w MVP gwarantuje brak blokowania ścieżki w co-opie i minimalne zużycie CPU.
* **Wysokość terenu (2 poziomy):**
  * Poziom `0` (Nizina): standardowe statystyki wieży.
  * Poziom `1` (Płaskowyż / High Ground): **+20% zasięgu** dla każdej postawionej wieży (wyraźnie oznaczone ikoną `▲ +20% RNG` przy celowaniu kursorem).
* **Rdzeń Bazy:** **20 punktów integralności (HP)**. Standardowy wróg zabiera 1 HP, Ciężki 3 HP, Boss 10 HP.

### 4.2. Cztery Wieże MVP (Zbalansowany rdzeń taktyczny)

| Wieża | Koszt (T1 / T2 / T3) | Zasięg (kafle) | Szybkostrzelność | Obrażenia (T1) | Rola i specjalizacja |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **1. Autocannon** (Działko) | `60` / `80` / `130` | `2.6` | `4.0 / s` | `10` | Wysoki DPS na lekko opancerzone roje; świetna pod buffy szybkostrzelności. |
| **2. Railgun** (Kinetyczna) | `110` / `140` / `210` | `4.5` | `0.45 / s` | `85` | **Ignoruje 100% pancerza**, przebija do 2 wrogów w linii (T3: 3 wrogów). Niszczyciel Bossów. |
| **3. Mortar** (Moździerz) | `95` / `120` / `180` | `3.8` | `0.65 / s` | `45` (AoE `1.1` kafla) | Obrażenia obszarowe, **kruszy pancerz** (`Shattered`: -50% pancerza na 4 s). |
| **4. EMP Pylon** (Wsparcie) | `85` / `100` / `150` | `2.3` | `0.8 / s` (puls) | `12` (3× w tarcze) | Spowalnia wrogów o `35%` (T3: `50%`) na 2.5 s, zdejmuje tarcze i nakłada status **`Overloaded` (+30% obrażeń od wszystkich źródeł)**. |

* **Priorytety celowania (przełączane na każdej wieży):** `Pierwszy` (domyślnie) / `Najsilniejszy` / `Najbliższy` / `Ostatni`.
* **Zasada sprzedaży:** **100% zwrotu kosztu** za wieże postawione w bieżącej fazie planowania; **75% zwrotu** po rozpoczęciu fali (zachęca do eksperymentowania bez kary za pomyłkę).

### 4.3. Cztery Archetypy Wrogów i Formuła Obrażeń

**Formuła obrażeń na HP (prosta, przejrzysta, łatwa do zbalansowania):**
* Jeśli wróg ma aktywną **Tarczę (Shield)**, obrażenia najpierw zbijają tarczę (EMP zadaje jej $3\times$ obrażeń).
* Po zbiciu tarczy obrażenia trafiają w HP, redukowane przez **Pancerz (Armor)**:
  $$D_{\text{final}} = \max\left(1,\; D_{\text{base}} \cdot M_{\text{status}} \cdot \frac{100}{100 + A_{\text{eff}}}\right)$$
  gdzie $M_{\text{status}} = 1.3$ dla celu ze statusem `Overloaded`, a $A_{\text{eff}}$ wynosi $0$ dla Railguna lub $0.5 \cdot A$ dla celu ze statusem `Shattered`.

| Wróg | Bazowe HP (Fala 1–10 skala) | Tarcza | Pancerz ($A$) | Prędkość (kafle/s) | Nagroda (Złom) | Kontra taktyczna |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **Swarm Drone** (Rój) | `35` | `0` | `0` | `1.85` | `7` | Autocannon / Mortar |
| **Striker** (Piechur) | `90` | `0` | `20` | `1.15` | `12` | Zbalansowany ogień |
| **Aegis Mech** (Ciężki) | `220` | `120` | `80` | `0.70` | `28` | EMP (zbicie tarczy) + Railgun / Mortar |
| **Dreadnought** (Boss — Fala 5 i 10) | `1400` / `3200` | `600` / `1400` | `100` | `0.48` | `150` | Pełne combo: EMP + Mortar + Railgun + Zdolności |

### 4.4. Synergie, Co-op Link Bonus i Zdolności Taktyczne
* **Combo System (Solo & Co-op):**
  * `EMP` $\rightarrow$ zdejmuje tarczę i nakłada `Overloaded` (+30% dmg).
  * `Mortar` $\rightarrow$ kruszy pancerz (`Shattered`), przez co szybki `Autocannon` nagle topi ciężkie jednostki.
* **Co-op Link Bonus (wyłącznie w trybie 2P):** Jeśli wieża gracza P1 stoi na kafelku sąsiadującym ortogonalnie (góra/dół/lewo/prawo) z wieżą gracza P2, pojawia się między nimi zielono-złoty promień synchronizacji — obie wieże zyskują **+15% szybkostrzelności**.
* **Aktywne Zdolności Taktyczne (ładowane energią z zabójstw — pasek 0–100%):**
  * **Orbital Strike (Gracz 1 / Solo — przycisk `RT/R2` lub `Spacja`):** Po 0.6 s opóźnienia (laserowe namierzanie!) uderza w kursor, zadając `250` obrażeń obszarowych (promień 1.6 kafla) ignorujących pancerz.
  * **Tactical Overclock (Gracz 2 w Co-op, lub 2. slot w Solo — `LT/L2`):** W promieniu 2.2 kafla wokół kursora na 6 sekund zwiększa szybkostrzelność wszystkich wież o **+60%** i resetuje cooldown Railguna.

### 4.5. Pula 8 Kart Roguelite dla MVP (Wybór 1 z 3 po Fali 2, 4, 6 i 8)
Karty realnie zmieniają styl gry zamiast dodawać nudne „+5%”:
1. **Ricochet Rounds:** Pociski `Autocannon` mają 35% szans na rykoszet do kolejnego wroga w zasięgu 1.5 kafla.
2. **High-Voltage Arc:** `EMP Pylon` przy każdym pulsie przeskakuje łańcuchem wyładowań na 2 losowych spowolnionych wrogów (`+40` obrażeń).
3. **Thermobaric Shells:** Wybuchy `Mortara` zostawiają na ziemi płonącą strefę na 3 s (`20` DPS).
4. **Rail Overpenetration:** `Railgun` zadaje `+25%` więcej obrażeń każdemu kolejnemu wrogowi przebitemu tą samą wiązką.
5. **Command Elevation:** Bonus zasięgu na płaskowyżach (High Ground) rośnie z `+20%` do `+35%`, a wieże tam stojące zyskują `+15%` obrażeń.
6. **Salvage Protocol:** Zabici wrogowie ze statusem `Overloaded` dają `+25%` dodatkowego złomu.
7. **Emergency Capacitor:** Pasek Zdolności Taktycznych ładuje się o `35%` szybciej, a jej użycie wywołuje falę uderzeniową odrzucającą małe jednostki.
8. **Synergy Grid (Co-op / Solo):** W Co-op *Link Bonus* rośnie do `+25%` i daje `+10%` zasięgu; w Solo każda wieża zyskuje `+8%` szybkostrzelności za każdą sąsiednią wieżę **innego typu**.

### 4.6. Ekonomia i Pacing 10 Fal MVP (~8–10 min sesja)
* **Zasoby startowe:** `220` Złomu (Solo) lub `130` Złomu na osobę w Co-op (Split Budget).
* **Early Wave Call:** Wciśnięcie `Start Wave` przed końcem bieżącej fali (gdy wyszli już wszyscy wrogowie z portalu) lub szybkie odpalenie fali w fazie planowania przyznaje natychmiastowy bonus: $+20 + (5 \times \text{nr fali})$ Złomu.
* **Struktura fal:**
  * **Fale 1–2:** Rozgrzewka (Roje + Piechota) $\rightarrow$ pierwsza Karta Roguelite po Fali 2.
  * **Fale 3–4:** Wprowadzenie rozwidlenia ścieżki + pierwsze `Aegis Mechy` z tarczami $\rightarrow$ Karta po Fali 4.
  * **Fala 5 (Mini-Boss):** Pierwszy `Dreadnought` z eskortą rojów (test synergii EMP + Railgun).
  * **Fale 6–8:** Mieszane natarcia na obie ścieżki jednocześnie $\rightarrow$ Karty po Fali 6 i 8 (moment, gdy build gracza zaczyna „łamać grę” i dawać masę frajdy).
  * **Fala 9:** Test ciśnienia (duża gęstość Aegis Mechów + szybkie roje).
  * **Fala 10 (Finał MVP):** Finałowy `Dreadnought` + podwójna fala szturmowa $\rightarrow$ Ekran Zwycięstwa ze statystykami obrażeń (MVP Tower + P1 vs P2).

---

## 5. UX Kanapowy, Tryb Co-op i Kontrakt Sterowania

### 5.1. Rozwiązywanie konfliktów w Co-op (2 Pady BT)
* **First Lock Wins:** Jeśli P1 otworzy *Radial Menu* na kafelku `(x, y)`, kafelek dostaje blokadę (`lockedBy = 1`). Kursor P2 może po nim przejechać, ale nie może otworzyć na nim drugiego menu, dopóki P1 go nie zamknie.
* **Ekonomia 2P:** Domyślnie **Split Budget** (każdy gracz dostaje połowę złomu z każdego zabójstwa — zaokrąglane w górę, by nie tracić wartości — dzięki czemu nikt nie „wyczyści konta” partnerowi). Dodatkowo przycisk `LB / L1` natychmiast przesyła `50` Złomu na konto partnera (z widoczną latającą iskierką złomu między licznikami!). W ekranie startowym dostępny przełącznik na **Shared Pool** (wspólna kasa).
* **Wybór Karty Roguelite w 2P:** Na ekranie wyboru 1 z 3 kart obaj gracze widzą swoje kursory (`P1` i `P2`) i mogą zaznaczyć kartę. Wygrywa karta wybrana jednogłośnie; jeśli głosy się rozchodzą, po krótkim odliczaniu (lub wciśnięciu `Start`) rozstrzyga wskazanie gracza „Dowódcy Fali” (zmienia się naprzemiennie co wybór: P1 $\leftrightarrow$ P2).

### 5.2. Mapowanie Sterowania (Standard Gamepad API + PC)

| Akcja | Pad BT (Xbox / DualSense / Generic) | PC (Mysz + Klawiatura) |
| :--- | :--- | :--- |
| Ruch kursora po siatce `16x9` | Lewa gałka / D-Pad (auto-repeat `140 ms`) | Ruch myszą (grid snap) |
| Wybór opcji w Radial Menu | Lewa lub Prawa gałka (4 kierunki) | Ruch myszą / `[1-4]` |
| Otwórz Radial Menu / Zatwierdź | `A` / `Cross` (index `0`) | `LPM` |
| Anuluj / Zamknij menu | `B` / `Circle` (index `1`) | `PPM` / `Esc` |
| Szybkie ulepszenie wieży | `X` / `Square` (index `2`) | `E` |
| Zmiana priorytetu celu | `RB` / `R1` (index `5`) | `Q` |
| Prześlij 50 Złomu partnerowi (2P) | `LB` / `L1` (index `4`) | `G` |
| Zdolność Taktyczna (w kursor) | `RT` / `R2` (index `7`) | `Spacja` |
| Start fali / Prędkość `1x/2x/3x` | `Y` / `Triangle` (index `3`) | `Enter` / `Tab` |
| Pauza taktyczna | `Start` / `Options` (index `9`) | `P` / `Esc` |

> **Krytyczna uwaga pod Google TV:** W przeglądarkach na Android TV wciśnięcie `B / Circle` potrafi wywołać systemowe „Cofnij” i opuścić stronę. Należy wdrożyć obsługę `history.pushState` + nasłuch `popstate` (przechwytujący cofnięcie jako zamknięcie menu w grze) oraz zweryfikować zachowanie obu padów w Fazie 0.

---

## 6. Architektura Kodu i Standardy Inżynierskie (Anti-Jank)

### 6.1. Stack i Separacja Symulacji
* **Stack:** `TypeScript` + `Vite` + `PixiJS v8` (wymuszony `preference: 'webgl'`) + czysty `HTML/CSS` na statyczne/rzadko aktualizowane panele UI + `Web Audio API`.
* **Fixed Timestep (`SimulationEngine`):** Cała logika gry (ruch, celowanie, pociski, cooldowny, ekonomia) działa w sztywnym kroku czasowym:
  $$\text{FIXED\_DT} = \frac{1}{60}\text{ s}$$
  z akumulatorem czasu i limitem maks. 4 kroków na klatkę (ochrona przed *spiral of death*). Prędkość `2x` wykonuje 2 kroki symulacji na 1 klatkę renderowania. Silnik symulacji **nie importuje niczego z `pixi.js`** — jest czystym TypeScriptem.

### 6.2. Pięć Żelaznych Reguł Wydajności (Mali-G52 MC1)
1. **Single Runtime Texture Atlas:** Przy starcie gry `AtlasBuilder` rysuje proceduralnie wszystkie elementy 2.5D (kafle, krawędzie wysokości, cienie, 3 tiery × 4 wieże, 4 wrogów, pociski, poświaty radialne) na **jeden Offscreen Canvas (`2048x2048`)** i eksportuje jeden `TextureSource` + mapę `frame`-ów. Zero osobnych `generateTexture()`.
2. **Sztywna hierarchia 6 warstw (Zero łamania batchingu):**
   * `L0: terrainLayer` (`normal`) — statyczna mapa 2.5D (zbuforowana).
   * `L1: decalLayer` (`normal`) — ślady wybuchów, pulsująca ścieżka.
   * `L2: shadowLayer` (`normal`) — cienie kontaktowe wież, wrogów i pocisków moździerza.
   * `L3: entityLayer` (`normal`) — cokoły, wieżyczki, wrogowie, paski HP, pociski.
   * `L4: fxGlowLayer` (`add`) — wszystkie wiązki laserowe, poświaty i eksplozje w jednym spójnym bloku `add`.
   * `L5: worldUiLayer` (`normal`) — kursory P1/P2, zasięgi, lokalne Radial Menu, liczby obrażeń.
3. **Object Pooling (Zero GC w `tick`):** Pre-alokowane pule dla wrogów (`250`), pocisków (`500`), cząsteczek (`800`), śladów kraterów (`60`) i tekstów obrażeń (`80`).
4. **Throttling DOM (HTML HUD):** Brak `backdrop-filter: blur()`. Górny pasek zasobów, numer fali i pasek zdolności aktualizowane są wyłącznie przy zmianie wartości (maks. 4 Hz). Animacje CSS wyłącznie na `transform` i `opacity`.
5. **Pre-baked Procedural Audio:** Wszystkie efekty dźwiękowe syntetyzowane raz przy starcie przez `OfflineAudioContext` do `AudioBuffer`. Globalny cooldown `60 ms` na ten sam typ dźwięku broni + limiter polifonii (maks. 8 jednoczesnych głosów).

### 6.3. Struktura katalogów projektu (`src/`)

```text
src/
├── main.ts                 # Bootstrap, pętla rAF + Fixed Timestep, konfiguracja rozdzielczości
├── data/                   # Czyste pliki konfiguracyjne (Data-Driven Balance)
│   ├── towers.ts           # Statystyki T1-T3, koszty, zasięgi
│   ├── enemies.ts          # Archetypy, HP, tarcze, pancerz
│   ├── waves.ts            # Definicja 10 fal MVP + ścieżki
│   ├── cards.ts            # Pula 8 kart Roguelite
│   └── map_sector01.ts     # Siatka 16x9, wysokości terenu, waypointy
├── sim/                    # Czysty TypeScript (ZERO zależności od PixiJS / DOM)
│   ├── GameState.ts        # Stan rundy, ekonomia Solo/Co-op, kolejka zdarzeń (EventBus)
│   ├── SimulationEngine.ts # Krok FIXED_DT: spawn, ruch, celowanie, kolizje, statusy
│   ├── Pools.ts            # Object Pooling dla wrogów, pocisków, efektów logicznych
│   └── CombatMath.ts       # Wzory obrażeń, pancerza, tarcz, Link Bonus i High Ground
├── render/                 # Warstwa PixiJS v8 (WebGL 2)
│   ├── AtlasBuilder.ts     # Generator jednego Offscreen Canvas 2048x2048 (2.5D + Glow)
│   ├── SceneRenderer.ts    # Warstwy L0-L5, synchronizacja stanu symulacji ze sprite'ami
│   ├── FxManager.ts        # Cząsteczki, wiązki Railguna, hit-flash, kratery, screen-shake
│   └── RadialMenuView.ts   # Renderowane w WebGL lokalne menu kołowe dla P1 i P2
├── input/                  # Obsługa Mysz+Klawiatura oraz 1-2 Padów BT
│   ├── InputManager.ts     # Ujednolicone akcje P1/P2, grid-snap, repeat-delay, blokada Back TV
│   └── GamepadMapper.ts    # Normalizacja osi/przycisków i deadzone (Android TV vs PC)
├── audio/
│   └── SoundEngine.ts      # Pre-baking przez OfflineAudioContext + pitch escalation + limiter
└── ui/                     # Lekki HTML/CSS HUD (10-foot UI)
    ├── HudController.ts    # Throttled aktualizacje górnego paska i ekranów modalnych
    └── overlays.css        # Styl taktyczny bez backdrop-filter
```

---

## 7. Definition of Done (MVP) i Roadmapa Wdrożenia

### Kryteria ukończenia MVP
1. Kompletna, grywalna sesja **10 fal** na mapie `16x9` (czas przejścia 8–10 min) z ekranem Zwycięstwa/Porażki i statystykami obrażeń (MVP Tower + P1 vs P2).
2. Działające **4 wieże (T1–T3 z ewolucją sylwetek)**, **4 archetypy wrogów**, synergie (`Overloaded` / `Shattered` / `High Ground`), **8 kart Roguelite** oraz **2 Zdolności Taktyczne**.
3. Pełna grywalność zarówno na **PC (mysz+klawiatura)**, jak i na **TCL 65C855 (1 i 2 pady BT)** przy stabilnych **60 FPS** bez wycieków RAM.

### Kolejność prac
* **Faza 0 — Benchmark & Gamepad Lab (1 wieczór):** Minimalny projekt `Vite + TS + PixiJS v8` odpalony bezpośrednio na TCL 65C855. Weryfikuje: 1 runtime atlas, 250 wrogów + 400 pocisków + warstwę `fxGlow` (cel: 60 FPS, <15 draw calli) oraz żywy odczyt indeksów przycisków 2 sparowanych padów BT i blokadę przycisku „Wstecz”.
* **Faza 1 — Vertical Slice Solo:** `SimulationEngine` (`Fixed Timestep`), mapa `16x9` 2.5D, 4 wieże T1–T3, 4 wrogów, fale 1–10, kompletny *Juice* i pre-baked audio.
* **Faza 2 — Co-op 2P & Roguelite:** Podwójne kursory, lokalne Radial Menu z *First Lock Wins*, *Link Bonus*, Split Budget + transfer zasobów, ekran wyboru 1 z 3 kart oraz aktywne zdolności.
* **Faza 3 — Balans, Szlify i Statystyki:** Strojenie krzywej trudności fal 5 i 10 na żywych testach na kanapie, ekran MVP Scoreboard i zapis najlepszych wyników w `localStorage`.
