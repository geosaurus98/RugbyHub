import type { Id, Match } from '../domain/types';
import { finishedMatches, mean, sd, type ModelSpec, type TrainedModel } from './model';

/**
 * Model A — baseline. Historical home/away records shrunk toward competition averages. Deliberately simple:
 * every more complex model must beat this to justify its complexity.
 */
const KAPPA = 6; // pseudo-games of league-average evidence

export const baselineModel: ModelSpec = {
  id: 'baseline',
  name: 'Model A — Baseline',
  description: 'Home/away win rates and points averages per team, shrunk toward the competition average.',
  fit(train: Match[]): TrainedModel {
    const fm = finishedMatches(train);
    const n = fm.length || 1;
    const lgHomeWin = fm.length ? fm.filter((m) => m.score.home > m.score.away).length / n : 0.5;
    const lgDraw = fm.length ? fm.filter((m) => m.score.home === m.score.away).length / n : 0.02;
    const lgHome = fm.length ? mean(fm.map((m) => m.score.home)) : 25;
    const lgAway = fm.length ? mean(fm.map((m) => m.score.away)) : 22;
    const margins = fm.map((m) => m.score.home - m.score.away);
    const marginSd = fm.length > 5 ? sd(margins) : 17;

    interface Rec { homeG: number; homeW: number; homeF: number; homeA: number; awayG: number; awayW: number; awayF: number; awayA: number }
    const rec = new Map<Id, Rec>();
    const r = (id: Id) => rec.get(id) ?? rec.set(id, { homeG: 0, homeW: 0, homeF: 0, homeA: 0, awayG: 0, awayW: 0, awayF: 0, awayA: 0 }).get(id)!;
    for (const m of fm) {
      const h = r(m.homeId), a = r(m.awayId);
      h.homeG++; h.homeF += m.score.home; h.homeA += m.score.away; if (m.score.home > m.score.away) h.homeW++;
      a.awayG++; a.awayF += m.score.away; a.awayA += m.score.home; if (m.score.away > m.score.home) a.awayW++;
    }
    const shrink = (sum: number, g: number, prior: number) => (sum + KAPPA * prior) / (g + KAPPA);

    return {
      id: 'baseline',
      predict(ctx, madeAt) {
        const h = r(ctx.homeId), a = r(ctx.awayId);
        const homeStrength = shrink(h.homeW, h.homeG, lgHomeWin);
        const awayWeak = shrink(a.awayG - a.awayW, a.awayG, lgHomeWin); // away team's loss rate away from home
        const pHomeRaw = ctx.neutral ? 0.5 : (homeStrength + awayWeak) / 2;
        const expHome = lgHome + (shrink(h.homeF, h.homeG, lgHome) - lgHome) + (shrink(a.awayA, a.awayG, lgHome) - lgHome);
        const expAway = lgAway + (shrink(a.awayF, a.awayG, lgAway) - lgAway) + (shrink(h.homeA, h.homeG, lgAway) - lgAway);
        const margin = expHome - expAway;
        const pHome = Math.max(0.02, pHomeRaw - lgDraw / 2), pAway = Math.max(0.02, 1 - pHomeRaw - lgDraw / 2);
        const tot = pHome + pAway + lgDraw;
        const z = 1.2816 * marginSd;
        return {
          matchId: ctx.matchId, modelId: 'baseline', madeAt,
          pHome: pHome / tot, pDraw: lgDraw / tot, pAway: pAway / tot,
          expHome, expAway, expMargin: margin, marginLo: margin - z, marginHi: margin + z,
          factors: [
            { label: 'Home team home win rate (shrunk)', value: `${(homeStrength * 100).toFixed(0)}%`, effect: homeStrength - lgHomeWin },
            { label: 'Away team away loss rate (shrunk)', value: `${(awayWeak * 100).toFixed(0)}%`, effect: awayWeak - lgHomeWin },
          ],
        };
      },
    };
  },
};

