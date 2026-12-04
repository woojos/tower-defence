import type { CardId } from '../sim/types';

export interface CardDef {
  id: CardId;
  name: string;
  description: string;
  flavor: string;
  color: number;
}

/** 8 roguelite cards — each one changes how you play, not just a flat stat. */
export const CARDS: Record<CardId, CardDef> = {
  ricochet: {
    id: 'ricochet',
    name: 'Ricochet Rounds',
    description: 'Pociski Autocannona mają 35% szans na rykoszet do kolejnego wroga w promieniu 1.5 kafla.',
    flavor: 'Stal nie zna linii prostej.',
    color: 0xffb020,
  },
  highVoltage: {
    id: 'highVoltage',
    name: 'High-Voltage Arc',
    description: 'Każdy puls EMP przeskakuje łukiem na 2 spowolnionych wrogów (+40 obrażeń).',
    flavor: 'Sieć przypomina o sobie.',
    color: 0xa855f7,
  },
  thermobaric: {
    id: 'thermobaric',
    name: 'Thermobaric Shells',
    description: 'Wybuchy Moździerza zostawiają płonącą strefę na 3 s (20 DPS).',
    flavor: 'Ziemia pamięta ciepło.',
    color: 0xff6b2b,
  },
  overpenetration: {
    id: 'overpenetration',
    name: 'Rail Overpenetration',
    description: 'Railgun zadaje +25% obrażeń każdemu kolejnemu wrogowi przebitemu tą samą wiązką.',
    flavor: 'Jeden strzał, trzy wnioski.',
    color: 0x93c5fd,
  },
  elevation: {
    id: 'elevation',
    name: 'Command Elevation',
    description: 'High Ground daje +35% zasięgu, a wieże na płaskowyżu +15% obrażeń.',
    flavor: 'Wyżej znaczy mądrzej.',
    color: 0x38bdf8,
  },
  salvage: {
    id: 'salvage',
    name: 'Salvage Protocol',
    description: 'Wrogowie zabici ze statusem Overloaded dają +25% złomu.',
    flavor: 'Rozbierz, zanim ostygnie.',
    color: 0xfbbf24,
  },
  capacitor: {
    id: 'capacitor',
    name: 'Emergency Capacitor',
    description: 'Zdolność ładuje się o 35% szybciej, a jej użycie odrzuca małe jednostki.',
    flavor: 'Rezerwa, która ratuje falę.',
    color: 0x34d399,
  },
  synergyGrid: {
    id: 'synergyGrid',
    name: 'Synergy Grid',
    description: 'Co-op: Link Bonus +25% i +10% zasięgu. Solo: +8% szybkostrzelności za sąsiednią wieżę innego typu.',
    flavor: 'Dwie myśli, jedna sieć.',
    color: 0x34d399,
  },
};

export const CARD_ORDER: CardId[] = [
  'ricochet',
  'highVoltage',
  'thermobaric',
  'overpenetration',
  'elevation',
  'salvage',
  'capacitor',
  'synergyGrid',
];

export const CARD_OFFER_COUNTS: Record<number, number> = { 2: 3, 4: 3, 6: 3, 8: 3 };
