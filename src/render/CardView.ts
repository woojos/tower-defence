/**
 * CardView — roguelite draft rendered in the world UI layer, driven by both
 * players' cursors. Text objects exist only while the draft is open.
 */
import { Container, Graphics, Text, type Texture } from 'pixi.js';
import { CARDS } from '../data/cards';
import type { CardId } from '../sim/types';

const PW = 400;
const PH = 500;
const GAP = 40;
const TOP = 300;
const LEFT = (1920 - PW * 3 - GAP * 2) / 2;

interface CardNode {
  container: Container;
  name: Text;
  desc: Text;
  flavor: Text;
  votes: Text;
}

export class CardView {
  private readonly container = new Container();
  private readonly g = new Graphics();
  private readonly cards: CardNode[] = [];
  private readonly title: Text;
  private readonly subtitle: Text;
  private offer: CardId[] = [];
  private lastKey = '';

  constructor(frames: Map<string, Texture>, parent: Container) {
    void frames;
    this.container.visible = false;
    this.container.addChild(this.g);
    parent.addChild(this.container);

    this.title = new Text({
      text: 'WYBIERZ KARTĘ',
      style: {
        fontFamily: 'Arial, Helvetica, sans-serif',
        fontSize: 42,
        fontWeight: 'bold',
        fill: '#E2E8F0',
        letterSpacing: 6,
      },
    });
    this.title.anchor.set(0.5, 0);
    this.title.position.set(960, 175);
    this.container.addChild(this.title);

    this.subtitle = new Text({
      text: '',
      style: {
        fontFamily: 'Arial, Helvetica, sans-serif',
        fontSize: 22,
        fill: '#94a3b8',
        align: 'center',
      },
    });
    this.subtitle.anchor.set(0.5, 0);
    this.subtitle.position.set(960, 232);
    this.container.addChild(this.subtitle);

    for (let i = 0; i < 3; i++) {
      const c = new Container();
      c.position.set(LEFT + i * (PW + GAP), TOP);
      this.container.addChild(c);
      const name = new Text({
        text: '',
        style: {
          fontFamily: 'Arial, Helvetica, sans-serif',
          fontSize: 28,
          fontWeight: 'bold',
          fill: '#F8FAFC',
          wordWrap: true,
          wordWrapWidth: PW - 48,
        },
      });
      name.position.set(24, 62);
      const desc = new Text({
        text: '',
        style: {
          fontFamily: 'Arial, Helvetica, sans-serif',
          fontSize: 20,
          fill: '#CBD5E1',
          wordWrap: true,
          wordWrapWidth: PW - 48,
          lineHeight: 27,
        },
      });
      desc.position.set(24, 150);
      const flavor = new Text({
        text: '',
        style: {
          fontFamily: 'Georgia, serif',
          fontSize: 18,
          fontStyle: 'italic',
          fill: '#64748b',
          wordWrap: true,
          wordWrapWidth: PW - 48,
        },
      });
      flavor.position.set(24, PH - 130);
      const votes = new Text({
        text: '',
        style: {
          fontFamily: 'Arial, Helvetica, sans-serif',
          fontSize: 20,
          fontWeight: 'bold',
          fill: '#F8FAFC',
        },
      });
      votes.position.set(24, PH - 58);
      c.addChild(name, desc, flavor, votes);
      this.cards.push({ container: c, name, desc, flavor, votes });
    }
  }

  hide(): void {
    this.container.visible = false;
    this.lastKey = '';
  }

  update(
    offer: CardId[],
    highlight: [number, number],
    votes: Array<CardId | null>,
    commander: 1 | 2,
    coop: boolean,
  ): void {
    if (offer.length === 0) {
      this.hide();
      return;
    }
    this.container.visible = true;
    const key = `${offer.join(',')}|${highlight.join(',')}|${votes.join(',')}|${commander}|${coop}`;
    if (key === this.lastKey) return;
    this.lastKey = key;
    this.offer = offer;

    this.subtitle.text = coop
      ? `Obaj gracze głosują. Dowódca fali: P${commander}. Rozstrzygnięcie: wybór dowódcy.`
      : 'Kliknij kartę lub zatwierdź kursorem. Wybór zmienia cały build.';

    const g = this.g;
    g.clear();
    g.rect(0, 0, 1920, 1080).fill({ color: 0x060a10, alpha: 0.82 });

    for (let i = 0; i < 3; i++) {
      const node = this.cards[i];
      const id = offer[i];
      const visible = Boolean(id);
      node.container.visible = visible;
      if (!id) continue;
      const def = CARDS[id];
      const x = LEFT + i * (PW + GAP);

      const hl1 = highlight[0] === i;
      const hl2 = coop && highlight[1] === i;
      const voted1 = votes[0] === id;
      const voted2 = coop && votes[1] === id;

      g.roundRect(x, TOP, PW, PH, 18).fill({ color: 0x0d1621, alpha: 0.98 });
      g.roundRect(x, TOP, PW, PH, 18).stroke({ width: 2, color: 0x334155, alpha: 1 });
      // accent band
      g.roundRect(x, TOP, PW, 8, 4).fill({ color: def.color, alpha: 0.95 });
      // icon plate
      g.roundRect(x + 24, TOP + 90, 52, 42, 10).fill({ color: def.color, alpha: 0.16 });
      g.roundRect(x + 24, TOP + 90, 52, 42, 10).stroke({ color: def.color, alpha: 0.5, width: 1.5 });

      if (hl1) {
        g.roundRect(x - 5, TOP - 5, PW + 10, PH + 10, 22).stroke({ width: 4, color: 0xffb020, alpha: 0.95 });
        g.poly([x + PW / 2 - 16, TOP - 22, x + PW / 2 + 16, TOP - 22, x + PW / 2, TOP - 6]).fill({
          color: 0xffb020,
          alpha: 0.95,
        });
      }
      if (hl2) {
        g.roundRect(x - 11, TOP - 11, PW + 22, PH + 22, 26).stroke({ width: 3, color: 0x22d3ee, alpha: 0.9 });
        g.poly([x + PW / 2 - 16, TOP + PH + 22, x + PW / 2 + 16, TOP + PH + 22, x + PW / 2, TOP + PH + 6]).fill({
          color: 0x22d3ee,
          alpha: 0.95,
        });
      }
      if (voted1) g.circle(x + PW - 32, TOP + 32, 14).fill({ color: 0xffb020 });
      if (voted2) g.circle(x + PW - 66, TOP + 32, 14).fill({ color: 0x22d3ee });

      node.name.text = def.name;
      node.name.style.fill = `#${def.color.toString(16).padStart(6, '0')}`;
      node.desc.text = def.description;
      node.flavor.text = `„${def.flavor}”`;
      node.votes.text = `P1${voted1 ? ' ✓' : ''}${coop ? `    P2${voted2 ? ' ✓' : ''}` : ''}`;
      node.votes.style.fill = def.color === 0x0f1620 ? '#0f1620' : '#F8FAFC';
      // alignment helper for the accent square
      g.circle(x + 50, TOP + 111, 12).fill({ color: def.color, alpha: 0.9 });
    }
    // icon dots
    for (let i = 0; i < 3; i++) {
      if (!offer[i]) continue;
      const x = LEFT + i * (PW + GAP);
      g.circle(x + PW / 2, TOP + PH + 10, 2).fill({ color: 0x334155 });
    }
    this.offer = offer;
  }

  /** Pixel hit test used by mouse clicks. */
  indexAt(px: number, py: number): number {
    if (!this.container.visible) return -1;
    if (py < TOP || py > TOP + PH) return -1;
    for (let i = 0; i < 3; i++) {
      if (!this.offer[i]) continue;
      const x = LEFT + i * (PW + GAP);
      if (px >= x && px <= x + PW) return i;
    }
    return -1;
  }

  /** X-only hit test for gamepad/mouse cursors that snap to the tile grid. */
  indexAtX(px: number): number {
    if (!this.container.visible) return -1;
    for (let i = 0; i < 3; i++) {
      if (!this.offer[i]) continue;
      const x = LEFT + i * (PW + GAP);
      if (px >= x && px <= x + PW) return i;
    }
    return -1;
  }

  cardCenterX(index: number): number {
    return LEFT + index * (PW + GAP) + PW / 2;
  }
}
