(() => {
  'use strict';

  const $ = id => document.getElementById(id);
  const colors = ['', '黑棋', '白棋'];
  const classes = ['', 'black', 'white'];
  const icons = {
    book: 'M12 6Q7 3 2 5v15q5-2 10 1 5-3 10-1V5q-5-2-10 1v15',
    music: 'M9 17V5l12-3v12M9 9l12-3 M9 17a3.5 2.8 0 1 1-7 1 3.5 2.8 0 0 1 7-1 M21 14a3.5 2.8 0 1 1-7 1 3.5 2.8 0 0 1 7-1',
    volume: 'M3 9h4l5-5v16l-5-5H3z M16 8q4 4 0 8M19 5q7 7 0 14',
    screen: 'M4 9V4h5 M15 4h5v5M20 15v5h-5M9 20H4v-5',
    players: 'M2 20v-1c0-6 13-6 13 0v1M12 8a3.5 3.5 0 1 1-7 0 3.5 3.5 0 1 1 7 0M16 5q6 3 0 6M18 15q4 1 4 5',
    bot: 'M12 7V3h-2M5 7h14q2 0 2 2v9q0 2-2 2H5q-2 0-2-2V9q0-2 2-2M8 12v2M16 12v2',
    undo: 'M9 4 3 10l6 6M4 10h10q7 0 7 6v3',
    pass: 'M4 5v14l10-7z M19 5v14',
    flag: 'M5 22V4c6-4 9 4 15 0v10c-6 4-9-4-15 0',
    record: 'M6 3h13v15M19 18H6a2.5 2.5 0 0 1 0-5h13M19 18v3H6a2.5 2.5 0 0 1-2.5-2.5V5.5A2.5 2.5 0 0 1 6 3M8 8h7',
    reset: 'M3 10a9 9 0 1 1 2 8M3 4v6h6',
    x: 'M5 5l14 14M19 5 5 19',
    first: 'M19 5l-8 7 8 7M5 5v14',
    prev: 'M15 5l-8 7 8 7',
    next: 'M9 5l8 7-8 7',
    last: 'M5 5l8 7-8 7M19 5v14',
    award: 'M19 9A7 7 0 1 1 5 9a7 7 0 0 1 14 0M8 15 6 22l6-3 6 3-2-7'
  };
  function svg(name, off = false) {
    return `<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="${icons[name]}${off ? ' M3 3l18 18' : ''}"/></svg>`;
  }
  document.querySelectorAll('[data-icon]').forEach(el => el.insertAdjacentHTML('afterbegin', svg(el.dataset.icon)));

  // 保留每一手的盤面，悔棋或檢視棋譜不會改動其他時點的棋局。
  let frames = [Go.start()];
  let solo = false, reviewing = null, result = null, selected = null;
  const levels = {
    easy: ['入門', '看下一手，練習圍地、提子和救棋。'],
    normal: ['進階', '推演三手，預判反擊並追蹤叫吃。'],
    hard: ['挑戰', '推演五手，擴大選點範圍，深入追算攻防。']
  };
  let level = 'normal';
  try {
    const saved = localStorage.getItem('go9.level');
    if (Object.hasOwn(levels, saved)) level = saved;
  } catch {}
  let botTimer, noticeTimer;
  const live = () => frames.at(-1);
  const current = () => reviewing === null ? live() : frames[reviewing];
  const thinking = () => solo && !result && live().phase === 'play' && live().turn === 2;
  const canPlay = () => !thinking() && !result && reviewing === null && live().phase === 'play';
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const cells = [];
  const element = (className, text = '') => {
    const item = document.createElement('span');
    item.className = className;
    item.textContent = text;
    return item;
  };

  function buildBoard() {
    function mark(name, x, y, text) {
      const el = element(name, text);
      if (x !== null) el.style.left = x + '%';
      if (y !== null) el.style.top = y + '%';
      $('lines').append(el);
    }
    for (let i = 0; i < 9; i++) {
      const at = i * 12.5;
      const edge = i === 0 || i === 8 ? ' edge' : '';
      mark('line' + edge, null, at);
      mark('line vert' + edge, at, null);
      for (const end of [-6.3, 106.3]) {
        mark('label', at, end, Go.coord(i)[0]);
        mark('label', end, at, 9 - i);
      }
    }
    for (const [x,y] of [[2,2], [6,2], [4,4], [2,6], [6,6]]) mark('star', x * 12.5, y * 12.5);
    for (let p = 0; p < 81; p++) {
      const btn = document.createElement('button');
      btn.className = 'cell';
      btn.tabIndex = p === 40 ? 0 : -1;
      btn.dataset.point = Go.coord(p);
      btn.onclick = () => pick(p);
      btn.onfocus = () => {
        cells.forEach((c,i) => { c.tabIndex = p === i ? 0 : -1; });
      };
      btn.onkeydown = e => {
        const delta = { ArrowLeft: p % 9 ? -1 : 0, ArrowRight: p % 9 < 8 ? 1 : 0, ArrowUp: -9, ArrowDown: 9 }[e.key];
        if (delta === undefined) return;
        e.preventDefault();
        cells[p + delta]?.focus({preventScroll: true});
      };
      cells.push(btn);
      $('cells').append(btn);
    }
  }

  function tell(text, warn = false, ms = 2600) {
    clearTimeout(noticeTimer);
    $('message').className = warn ? 'warn' : '';
    $('message').textContent = text;
    $('message').hidden = !text;
    if (text && ms) noticeTimer = setTimeout(() => {
      $('message').hidden = true;
      if (selected !== null) { selected = null; draw(); }
    }, ms);
  }
  function draw(animate = false) {
    const state = current();
    const latest = state.moves.at(-1);
    const score = reviewing === null && result && !result.resign ? result : null;
    const inspection = Go.group(state.board, selected);
    cells.forEach((el, p) => {
      el.replaceChildren();
      const removed = score && score.dead.includes(p);
      const color = removed ? 0 : state.board[p];
      let label = Go.coord(p);
      if (removed) label += ' 已移除' + colors[state.board[p]] + '死子';
      if (color) {
        label += ' ' + colors[color];
        const stone = element('piece ' + classes[color]);
        if (latest?.point === p && !score) {
          stone.classList.add('last');
          if (animate && !reduced.matches) {
            stone.classList.add('falling');
            el.append(element('ripple'));
          }
        }
        if (inspection.stones.includes(p)) stone.classList.add('selected');
        el.append(stone);
      } else if (canPlay()) {
        const attempt = Go.play(state,p);
        if (attempt.ok) el.append(element('preview piece ' + classes[state.turn]));
        else {
          el.append(element('preview cross'));
          label += attempt.error === 'ko' ? ' 同形禁手' : ' 自殺禁手';
        }
      }
      if (inspection.liberties.includes(p)) {
        el.append(element('liberty' + (inspection.liberties.length === 1 ? ' atari' : '')));
      }
      if (score && !color && score.owner[p]) {
        el.append(element('land' + (score.owner[p] === 1 ? ' dark' : '')));
        label += ' ' + colors[score.owner[p]] + '圍地';
      }
      el.setAttribute('aria-label', label);
    });
    return score;
  }

  function render(animate = false) {
    selected = null;
    tell('');
    const state = current();
    const inReview = reviewing !== null;
    const ended = result && !inReview;
    const score = draw(animate);
    const last = state.moves.at(-1);
    const total = state.moves.length;
    const turn = ended ? result.winner : state.turn;
    $('turnStone').className = 'piece ' + classes[turn];
    $('turnStone').hidden = inReview;
    $('turnText').textContent = inReview ? '棋譜回放' : ended ? colors[turn] + '勝' :
      thinking() ? '電腦思考中' : colors[turn] + '回合';
    $('detail').textContent = inReview ? `${total} / ${live().moves.length} 手` :
      ended ? (result.resign ? '對手認輸' : '勝差 ' + result.margin + ' 點') :
      `第 ${total + 1} 手`;
    for (const c of [1,2]) {
      const player = $(classes[c]);
      player.classList.toggle('cpu', solo && c === 2);
      player.querySelector('h2').textContent = solo && c === 2 ? '白棋・電腦' : colors[c];
      player.classList.toggle('active', !inReview && c === turn);
      player.querySelector('.stat').innerHTML = score ?
        `<span class="sum">面積${c === 2 ? ' + 貼' : ''}</span><b>${score.totals[c]}</b>` :
        `<i class="piece ${classes[3-c]}"></i>提子 <b>${state.captures[c]}</b>`;
    }
    const bar = inReview ? 'replay' : ended ? 'finished' : 'controls';
    $('resume').hidden = !score;
    document.querySelectorAll('.bar').forEach(el => { el.hidden = el.id !== bar; });
    $('mode').querySelector('span').textContent = solo ? '單人・' + levels[level][0] : '雙人對弈';
    $('mode').title = solo ? '切換對弈模式或電腦難度' : '切換單人練習或雙人對弈';
    $('mode').querySelector('svg').outerHTML = svg(solo ? 'bot' : 'players');
    $('undo').disabled = !total;
    $('pass').disabled = $('resign').disabled = thinking();
    $('record').disabled = !total || thinking();
    $('review').disabled = !total;
    $('step').max = live().moves.length;
    $('step').value = total;
    $('first').disabled = $('prev').disabled = total === 0;
    $('next').disabled = $('last').disabled = total === live().moves.length;
    const info = last ? colors[last.color] + ' ' + (last.point === null ? '停一手' : Go.coord(last.point)) : '開局';
    const sep = '<i>·</i>';
    $('hint').innerHTML = inReview ? info + (last?.captured.length ? sep + '提 ' + last.captured.length + ' 子' : '') :
      ended ? (result.resign ? colors[3-turn] + '認輸' : `黑 ${score.totals[1]} 點${sep}白 ${score.totals[2]} 點（含貼 7.5）`) :
      state.passes ? info + sep + '再停一手將自動計分' :
      (last ? info + sep + '點棋子看氣' : '點交叉點落子') + sep + '白貼 7.5 點';
  }

  // 提子沿弧線收回得子的棋罐。動畫只使用副本，盤面立即生效。
  function collect(move) {
    if (reduced.matches) return;
    const target = $(classes[move.color]).querySelector('.bowl').getBoundingClientRect();
    move.captured.forEach((p,i) => {
      const rect = cells[p].getBoundingClientRect();
      const stone = element('piece flying ' + classes[3 - move.color]);
      Object.assign(stone.style,{left:rect.left + 'px',top:rect.top + 'px',width:rect.width * .94 + 'px'});
      document.body.append(stone);
      const x = target.left + target.width/2 - rect.left - rect.width/2;
      const y = target.top + target.height/2 - rect.top - rect.height/2;
      const flight = stone.animate([
        { transform:'none' },
        { transform:`translate(${x*.45}px,${y*.45-60}px) scale(.85)`, offset:.46 },
        { transform:`translate(${x}px,${y}px) scale(.23)`, opacity:0 }
      ], {duration:580, delay:100 + Math.min(i*48,420), easing:'ease-in-out', fill:'forwards'});
      flight.onfinish = () => stone.remove();
    });
  }

  function scheduleBot() {
    clearTimeout(botTimer);
    if (!thinking()) return;
    botTimer = setTimeout(() => {
      if ($('modal').open) return;
      if (thinking()) move(GoBot.choose(live(), level));
    }, 680);
  }
  function move(p) {
    const attempt = Go.play(live(), p);
    if (!attempt.ok) {
      const el = cells[p];
      selected = null;
      draw();
      const cross = el.querySelector('.cross');
      cross?.classList.add('shake');
      setTimeout(() => cross?.classList.remove('shake'), 1900);
      tell(attempt.error === 'ko' ? '劫禁手・不能重現先前盤面' : '自殺禁手・無氣且無法提子', true);
      GoAudio.play('invalid');
      return;
    }
    frames.push(attempt.state);
    const last = live().moves.at(-1);
    GoAudio.play(p === null ? 'pass' : 'place', last.color);
    if (live().phase === 'score') return finish(Go.settle(live()));
    if (last.captured.length) {
      collect(last);
      GoAudio.play('capture', last.color, last.captured.length);
    }
    render(true);
    if (last.captured.length) tell(`${colors[last.color]}提了 ${last.captured.length} 子`, false, 1450);
    scheduleBot();
  }
  function pick(p) {
    if (result || reviewing !== null) return;
    const state = live();
    if (state.board[p]) {
      selected = p === selected ? null : p;
      draw();
      if (selected === null) return tell('');
      const group = Go.group(state.board,p);
      const n = group.liberties.length;
      tell(`${colors[state.board[p]]} ${group.stones.length} 子・剩 ${n} 氣${n === 1 ? '（叫吃）' : ''}`, false, 3700);
    } else if (canPlay()) move(p);
  }

  function dialog(title, body, buttons) {
    $('modalTitle').textContent = title;
    $('content').innerHTML = body;
    $('options').replaceChildren();
    for (const [text, action, primary] of buttons) {
      const btn = document.createElement('button');
      btn.textContent = text;
      if (primary) btn.className = 'primary';
      btn.onclick = () => { $('modal').close(); action?.(); };
      $('options').append(btn);
    }
    $('modal').showModal();
    $('content').querySelector('.rules')?.scrollTo(0,0);
  }
  $('modal').onclose = scheduleBot;
  $('close').onclick = () => $('modal').close();
  $('modal').onclick = e => {
    if (e.target !== $('modal')) return;
    const r = $('modal').getBoundingClientRect();
    if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) $('modal').close();
  };
  $('rules').onclick = () => dialog('遊戲規則', $('rulesText').innerHTML, [['知道了', null, true]]);
  function reset(asSolo) {
    clearTimeout(botTimer);
    frames = [Go.start()];
    solo = asSolo;
    result = null;
    reviewing = null;
    render();
  }
  $('mode').onclick = () => {
    let choice = level;
    const choices = Object.entries(levels).map(([key, [name]]) =>
      `<label><input type="radio" name="level" value="${key}" ${choice===key?'checked':''}><span>${name}</span></label>`
    ).join('');
    const body = '雙人輪流下棋，單人由你執黑先下。' +
      `<fieldset class="levels"><legend>單人練習難度</legend>${choices}</fieldset>
       <div id="levelHint" aria-live="polite">${levels[choice][1]}</div>` +
      (live().moves.length ? '<small>切換單雙人會開新局，只調難度會保留棋局。</small>' : '');
    dialog('對弈模式', body, [
      ['雙人對弈', () => { if (solo) reset(false); }],
      [solo ? '套用難度' : '單人練習', () => {
        level = choice;
        try { localStorage.setItem('go9.level', level); } catch {}
        if (solo) render();
        else reset(true);
      }, true]
    ]);
    $('content').querySelector('.levels').onchange = event => {
      choice = event.target.value;
      $('levelHint').textContent = levels[choice][1];
    };
  };
  $('reset').onclick = () => dialog('開始新局', '目前的棋局與棋譜將會清除。', [['取消'],['開始新局', () => reset(solo), true]]);
  $('again').onclick = () => reset(solo);
  $('pass').onclick = () => { if (canPlay()) move(null); };
  $('undo').onclick = () => {
    clearTimeout(botTimer);
    do { frames.pop(); } while (solo && live().turn === 2);
    if (live().phase === 'score') frames[frames.length - 1] = Go.resume(live());
    GoAudio.play('undo');
    render();
  };
  $('resume').onclick = () => {
    result = null;
    frames[frames.length - 1] = Go.resume(live());
    render();
    scheduleBot();
  };
  function breakdown(s) {
    const row = (label,a,b) => `<tr><td>${label}</td><td>${a}</td><td>${b}</td></tr>`;
    const removed = s.dead.length ? `自動移除 ${s.dead.length} 顆死子（${s.dead.map(Go.coord).join('、')}）。` : '沒有判定為死子的棋串。';
    return `<table><tr><th>項目</th><th>黑棋</th><th>白棋</th></tr>
      ${row('活子',s.stones[1],s.stones[2])}${row('圍地',s.territory[1],s.territory[2])}
      ${row('貼點',0,7.5)}${row('總分',s.totals[1],s.totals[2])}</table>
      ${removed}<br>${s.neutral} 個中立點不計分，提子不另加分。<br>若有爭議，可查看盤面後繼續對弈。`;
  }
  function finish(outcome) {
    result = outcome;
    GoAudio.play('end', result.winner);
    render();
    showResult();
  }
  function showResult() {
    dialog(colors[result.winner] + (result.resign ? '中盤勝' : '勝 ' + result.margin + ' 點'),
      result.resign ? colors[3 - result.winner] + '認輸，本局共 ' + live().moves.length + ' 手。' : breakdown(result),
      [['查看盤面'],['再來一局', () => reset(solo), true]]);
  }
  $('result').onclick = showResult;
  $('resign').onclick = () => dialog(colors[live().turn] + '認輸？', '確認後，本局將由' + colors[3 - live().turn] + '獲勝。',
    [['取消'],['確認認輸', () => finish({winner: 3-live().turn, resign:true}), true]]);

  function review(index) { reviewing = index; render(index !== null); }
  $('record').onclick = $('review').onclick = $('last').onclick = () => review(live().moves.length);
  $('prev').onclick = () => review(reviewing-1);
  $('next').onclick = () => review(reviewing+1);
  $('first').onclick = () => review(0);
  $('step').oninput = e => review(Number(e.target.value));
  $('exit').onclick = () => review(null);

  // 音訊由首次使用者操作解鎖，瀏覽器未允許儲存偏好時仍可使用。
  for (const name of ['music','effects']) {
    const btn = $(name);
    function toggle(on) {
      GoAudio[name](on);
      btn.setAttribute('aria-pressed', String(on));
      btn.title = (on ? '關閉' : '開啟') + btn.getAttribute('aria-label');
      btn.innerHTML = svg(btn.dataset.icon,!on);
    }
    let enabled = true;
    try { enabled = localStorage.getItem('go9.'+name) !== 'off'; } catch {}
    toggle(enabled);
    btn.onclick = () => {
      enabled = !enabled;
      toggle(enabled);
      if (name === 'effects' && enabled) GoAudio.play('place');
      try { localStorage.setItem('go9.'+name,enabled ? 'on' : 'off'); } catch {}
    };
  }
  document.addEventListener('click', GoAudio.unlock, true);
  document.addEventListener('keydown', GoAudio.unlock, true);
  $('screen').hidden = !document.fullscreenEnabled;
  $('screen').onclick = async () => {
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else await document.documentElement.requestFullscreen();
    } catch { tell('此瀏覽器無法切換全螢幕'); }
  };
  document.onfullscreenchange = () => {
    $('screen').title = document.fullscreenElement ? '退出全螢幕' : '全螢幕';
    $('screen').setAttribute('aria-label',$('screen').title);
  };
  buildBoard();
  render();
})();
