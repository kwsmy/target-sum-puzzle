const outcomes = { correct: '正解', pass: 'パス', timeout: '時間切れ' };

function element(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text) node.textContent = text;
  return node;
}

function showExamples(content, examples, target) {
  if (!examples?.length) {
    content.textContent = '解答例が見つかりませんでした。';
    return;
  }
  const formula = expression => expression + ' = ' + target;
  const first = element('p', 'review-example', '解答例 ' + formula(examples[0]));
  content.replaceChildren(first);
  if (examples.length === 1) return;

  const details = element('details', 'review-more');
  const list = element('ul');
  list.append(...examples.slice(1).map(expression => element('li', 'review-example', formula(expression))));
  details.append(element('summary', null, 'ほかの解答例'), list);
  content.append(details);
}

export function renderReview(container, history, getData) {
  const list = element('ol', 'review-list');
  const retry = element('button', 'secondary', '解答例を再読み込み');
  const note = element('p', 'review-note');
  note.setAttribute('role', 'status');
  retry.type = 'button';
  retry.hidden = true;
  const modes = new Map();
  const failed = new Set();

  for (const { numbers, target, outcome } of history) {
    const row = element('li', 'review-item');
    const problem = element('div', 'review-problem');
    const status = element('span', 'review-outcome', outcomes[outcome]);
    status.dataset.outcome = outcome;
    problem.append(
      element('strong', 'review-cards', '数字 ' + numbers.join('・')),
      element('span', 'review-target', '目標 ' + target),
      status,
    );
    const content = element('div', 'review-answers');
    row.append(problem, content);
    list.append(row);
    const mode = numbers.length + '-' + target;
    if (!modes.has(mode)) modes.set(mode, []);
    const key = [...numbers].sort((a, b) => a - b).join(',');
    modes.get(mode).push({ key, target, content });
  }
  container.replaceChildren(list, note, retry);

  async function load(keys) {
    retry.disabled = true;
    note.textContent = '解答例を読み込み中…';
    await Promise.all(keys.map(async mode => {
      const entries = modes.get(mode);
      for (const { content } of entries) content.textContent = '解答例を読み込み中…';
      try {
        const { solutionsByNumbers } = await getData(mode);
        for (const { key, target, content } of entries) {
          showExamples(content, solutionsByNumbers?.[key]?.[target], target);
        }
        failed.delete(mode);
      } catch {
        failed.add(mode);
        for (const { content } of entries) content.textContent = '解答例を読み込めませんでした。';
      }
    }));
    retry.hidden = !failed.size;
    retry.disabled = false;
    note.textContent = failed.size ? '解答例を読み込めなかった問題があります。' : '';
  }

  retry.addEventListener('click', () => load([...failed]));
  return load([...modes.keys()]);
}
