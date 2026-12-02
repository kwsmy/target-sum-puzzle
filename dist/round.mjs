export const ROUND_SECONDS = 60;

export const difficultyLabels = { easy: '易しい', medium: '普通', hard: '難しい' };
const order = Object.keys(difficultyLabels);
const fallback = {
  easy: ['easy', 'medium', 'hard'],
  medium: ['medium', 'easy', 'hard'],
  hard: ['hard', 'medium', 'easy'],
};

export function createRound(tables, targetPreference, { now = () => performance.now(), random = Math.random } = {}) {
  const available = tables.map(([cards, targets]) => ({
    cards,
    targets,
    choices: Object.keys(targets).filter(target => targetPreference === 'random' || target === targetPreference),
  })).filter(mode => mode.choices.length);
  if (!available.length) throw new Error('この設定で遊べる問題がありません。');

  const queues = new Map();
  let correct = 0;
  let passed = 0;
  let deadline;
  let puzzle = draw();

  function pick(list) {
    return list[Math.floor(random() * list.length)];
  }

  function draw() {
    const { cards, targets, choices } = pick(available);
    const target = pick(choices);
    const pools = targets[target];
    const tier = fallback[order[correct % order.length]].find(name => pools[name].length);
    const key = cards + '-' + target + '-' + tier;
    const previous = queues.get(key);
    if (!previous?.remaining.length) {
      const remaining = [...pools[tier]];
      for (let index = remaining.length - 1; index > 0; index--) {
        const swap = Math.floor(random() * (index + 1));
        [remaining[index], remaining[swap]] = [remaining[swap], remaining[index]];
      }
      const last = remaining.length - 1;
      if (last > 0 && remaining[last] === previous?.last) {
        [remaining[last], remaining[0]] = [remaining[0], remaining[last]];
      }
      queues.set(key, { remaining });
    }

    const queue = queues.get(key);
    queue.last = queue.remaining.pop();
    return { target: Number(target), tier, numbers: Array.from(queue.last, Number) };
  }

  function active() {
    return deadline !== undefined && now() < deadline;
  }

  return {
    get puzzle() { return puzzle; },
    get correct() { return correct; },
    get passed() { return passed; },
    start() {
      deadline ??= now() + ROUND_SECONDS * 1_000;
    },
    secondsLeft() {
      return deadline === undefined ? ROUND_SECONDS : Math.max(0, Math.ceil((deadline - now()) / 1_000));
    },
    active,
    advance(outcome) {
      if (!active()) return false;
      if (outcome === 'correct') correct++;
      else if (outcome === 'pass') passed++;
      else throw new Error('Unknown round outcome.');
      puzzle = draw();
      return true;
    },
  };
}
