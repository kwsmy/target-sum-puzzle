import { evaluate } from './math.mjs';
import { createRound, difficultyLabels } from './round.mjs';
import { renderReview } from './review.mjs';

const $ = id => document.getElementById(id);
const modeCards = $('cards');
const modeTarget = $('target');
const tiles = $('tiles');
const operatorButtons = [...$('operators').querySelectorAll('[data-token]')];
const cache = new Map();
const keyboard = new Map([['+', '+'], ['-', '−'], ['*', '×'], ['/', '÷'], ['(', '('], [')', ')']]);
let manifest;
let round;
let roundHistory = [];
let phase = 'idle';
let tokens = [];
let timer;

async function getData(name) {
  if (!cache.has(name)) {
    const pending = fetch(new URL(`./data/${name}.json`, import.meta.url)).then(response => {
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      return response.json();
    }).catch(error => {
      cache.delete(name);
      throw error;
    });
    cache.set(name, pending);
  }
  return cache.get(name);
}

function setOptions(select, options, preferred, format) {
  select.replaceChildren(...options.map(value => new Option(format(value), value)), new Option('ランダム', 'random'));
  const value = String(preferred);
  select.value = options.includes(value) || value === 'random' ? value : options[0];
}

function cardChoices() {
  return modeCards.value === 'random' ? Object.keys(manifest.counts) : [modeCards.value];
}

function setTargets(preferred) {
  const choices = [...new Set(cardChoices().flatMap(n => Object.keys(manifest.counts[n])))].sort((a, b) => a - b);
  setOptions(modeTarget, choices, preferred, value => value);
}

function message(text = '', state = '') {
  $('message').textContent = text;
  $('message').dataset.state = state;
}

function setPhase(next) {
  phase = next;
  const locked = !manifest || phase === 'loading' || phase === 'playing';
  modeCards.disabled = locked;
  modeTarget.disabled = locked;
  $('start').disabled = phase === 'loading' || phase === 'playing';
  $('start').hidden = phase === 'finished' || (phase === 'loading' && !$('result').hidden);
  $('start').textContent = phase === 'loading' ? '読み込み中…' : '60 秒に挑戦';
  $('retry').disabled = phase === 'loading';
  $('retry').textContent = phase === 'loading' ? '読み込み中…' : 'もう一度挑戦';
}

function paint() {
  const playing = phase === 'playing';
  const numbers = round?.puzzle.numbers ?? [];
  const used = new Set(tokens.filter(token => typeof token === 'object').map(token => token.index));
  [...tiles.children].forEach((tile, index) => {
    tile.disabled = !playing || used.has(index);
    tile.setAttribute('aria-label', `${index + 1} 枚目、数字 ${numbers[index]}${used.has(index) ? '、使用済み' : ''}`);
  });
  $('usage').textContent = playing ? `${used.size} / ${numbers.length} 枚使用` : '';
  const display = $('expression');
  display.replaceChildren();
  if (tokens.length) {
    for (const token of tokens) {
      const segment = document.createElement('span');
      segment.textContent = typeof token === 'object' ? numbers[token.index] : token;
      display.append(segment);
    }
  } else {
    const placeholder = document.createElement('span');
    placeholder.className = 'placeholder';
    placeholder.textContent = playing ? '数字カードを選んで式を入力' : 'ここに式が表示されます';
    display.append(placeholder);
  }
  for (const button of operatorButtons) button.disabled = !playing;
  for (const id of ['check', 'clear', 'undo']) $(id).disabled = !playing || !tokens.length;
  $('pass').disabled = !playing;
}

function showPuzzle() {
  const { numbers, target, tier } = round.puzzle;
  tokens = [];
  $('goal').textContent = target;
  $('difficulty').textContent = difficultyLabels[tier];
  $('difficulty').dataset.tier = tier;
  $('score').textContent = round.correct;
  tiles.style.setProperty('--columns', numbers.length);
  tiles.replaceChildren(...numbers.map((number, index) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'tile';
    button.textContent = number;
    button.addEventListener('click', () => {
      addCard(index);
      if (phase === 'playing') $('expression').focus();
    });
    return button;
  }));
  paint();
  roundHistory.push({ numbers, target, outcome: 'timeout' });
}

function updateClock() {
  if (phase !== 'playing') return false;
  const left = round.secondsLeft();
  const display = String(left).padStart(2, '0');
  if ($('clock').textContent !== display) {
    $('clock').textContent = display;
    $('clock').dataset.urgent = String(left <= 10);
  }
  if (left > 0) return true;

  clearInterval(timer);
  setPhase('finished');
  $('goal').textContent = '—';
  $('difficulty').textContent = '終了';
  $('difficulty').removeAttribute('data-tier');
  $('score').textContent = round.correct;
  $('result-score').textContent = round.correct;
  $('result-passes').textContent = round.passed;
  $('play-area').hidden = true;
  $('result').hidden = false;
  message();
  if ($('help-dialog').open) $('help-dialog').close();
  $('result-title').focus();
  renderReview($('review-content'), roundHistory, getData);
  return false;
}

async function start() {
  if (phase === 'loading' || phase === 'playing') return;
  setPhase('loading');
  message('問題を読み込み中…');
  try {
    if (!manifest) return await initialize();
    const target = modeTarget.value;
    const eligible = cardChoices().filter(cards => target === 'random' || manifest.counts[cards][target]);
    const tables = await Promise.all(eligible.map(async cards => [cards, await getData('challenge-' + cards)]));
    round = createRound(tables, target);
  } catch {
    setPhase($('result').hidden ? 'idle' : 'finished');
    message('問題を読み込めませんでした。もう一度お試しください。', 'error');
    return;
  }

  setPhase('playing');
  roundHistory = [];
  $('review-content').replaceChildren();
  $('welcome').hidden = true;
  $('result').hidden = true;
  $('play-area').hidden = false;
  message();
  showPuzzle();
  $('expression').focus();
  round.start();
  updateClock();
  timer = setInterval(updateClock, 100);
}

function addToken(token) {
  if (!updateClock()) return;
  if (tokens.length >= 64) {
    message('式が長すぎます。括弧や演算子を減らしてください。', 'error');
    return;
  }
  tokens.push(token);
  message();
  paint();
}

function addCard(index) {
  if (!tokens.some(token => token.index === index)) addToken({ index });
}

function reviseExpression(clear) {
  if (!updateClock()) return;
  if (clear) tokens = [];
  else tokens.pop();
  message();
  paint();
}

function advance(outcome) {
  if (phase !== 'playing') return;
  if (!round.advance(outcome)) {
    updateClock();
    return;
  }
  roundHistory.at(-1).outcome = outcome;
  if (!updateClock()) return;
  showPuzzle();
  $('expression').focus();
  if (outcome === 'correct') message('正解！ 次の問題です。', 'success');
  else message('パスしました。次の問題です。');
}

function check() {
  if (!updateClock()) return;
  const { numbers, target } = round.puzzle;
  const used = tokens.filter(token => typeof token === 'object').length;
  if (used !== numbers.length) {
    message('すべての数字カードを使ってください。', 'error');
    return;
  }
  try {
    const [top, bottom] = evaluate(tokens.map(token => typeof token === 'object' ? numbers[token.index] : token));
    if (top === BigInt(target) * bottom) {
      advance('correct');
    } else {
      const value = bottom === 1n ? String(top) : `${top}/${bottom}`;
      message(`式の値は ${value} です。${target} を作ってみましょう。`, 'error');
    }
  } catch (error) {
    message(error.message, 'error');
  }
}

async function initialize() {
  setPhase('loading');
  try {
    manifest = await getData('index');
    setOptions(modeCards, Object.keys(manifest.counts), manifest.defaultCards, value => value + ' 枚');
    setTargets(manifest.defaultTarget);
    setPhase('idle');
    message();
  } catch {
    setPhase('idle');
    $('start').textContent = '再読み込み';
    message('設定を読み込めませんでした。', 'error');
  }
}

modeCards.addEventListener('change', () => setTargets(modeTarget.value));
for (const button of operatorButtons) button.addEventListener('click', () => addToken(button.dataset.token));
$('start').addEventListener('click', start);
$('retry').addEventListener('click', start);
$('pass').addEventListener('click', () => advance('pass'));
$('undo').addEventListener('click', () => reviseExpression(false));
$('clear').addEventListener('click', () => reviseExpression(true));
$('check').addEventListener('click', check);
$('open-help').addEventListener('click', () => $('help-dialog').showModal());
document.addEventListener('visibilitychange', updateClock);
document.addEventListener('keydown', event => {
  if (phase !== 'playing' || event.defaultPrevented || event.isComposing || event.ctrlKey || event.metaKey ||
      event.altKey || $('help-dialog').open || event.target.closest('select, a, summary, dialog')) return;
  if (/^[1-9]$/.test(event.key)) {
    const index = round.puzzle.numbers.findIndex((number, i) => number === Number(event.key) && !tiles.children[i].disabled);
    if (index !== -1) addCard(index);
  } else if (keyboard.has(event.key)) {
    addToken(keyboard.get(event.key));
  } else if (event.key === 'Backspace') {
    reviseExpression(false);
  } else if (event.key === 'Enter' && !event.target.closest('button')) {
    check();
  } else {
    return;
  }
  event.preventDefault();
});

initialize();
