// =========================================================
//  Spond Name Learner — Game Overlay
//  Three modes: Flashcard, Multiple Choice, Memory Match
// =========================================================
(function () {
  'use strict';

  /* ---- State ---- */
  let overlay = null;
  let confettiCanvas = null;
  let allMembers = [];
  let groupName = '';
  let excludedIds = new Set();
  let memberStats = {}; // { memberId: { shown: 0, correct: 0, lastSeen: 0 } }

  const ROUND_SIZE = 10;
  const MEMORY_PAIRS = 6; // 6 pairs = 12 cards (4×3 grid)

  /* ---- Public entry point ---- */
  window.SNL_launchOverlay = function (members, group) {
    allMembers = members;
    groupName = group || 'Team';
    loadState().then(() => {
      buildOverlay();
      showHome();
    });
  };

  /* ---- Persistence ---- */

  async function loadState() {
    return new Promise((resolve) => {
      chrome.storage.local.get(['snl_excludedIds', 'snl_memberStats'], (d) => {
        if (d.snl_excludedIds) excludedIds = new Set(d.snl_excludedIds);
        if (d.snl_memberStats) memberStats = d.snl_memberStats;
        resolve();
      });
    });
  }

  function saveState() {
    chrome.storage.local.set({
      snl_excludedIds: [...excludedIds],
      snl_memberStats: memberStats,
    });
  }

  function getActive() {
    return allMembers.filter((m) => !excludedIds.has(m.id));
  }

  function ensureStat(id) {
    if (!memberStats[id]) memberStats[id] = { shown: 0, correct: 0, lastSeen: 0 };
  }

  function recordAnswer(id, correct) {
    ensureStat(id);
    memberStats[id].shown++;
    if (correct) memberStats[id].correct++;
    memberStats[id].lastSeen = Date.now();
    saveState();
  }

  /* ---- Overlay Shell ---- */

  function buildOverlay() {
    if (overlay) overlay.remove();

    overlay = document.createElement('div');
    overlay.id = 'snl-overlay';
    overlay.innerHTML = `
      <div class="snl-container">
        <div class="snl-header">
          <h1 class="snl-title">⚽ Name Learner</h1>
          <div class="snl-header-actions">
            <button class="snl-btn snl-btn-icon" id="snl-settings-btn" title="Settings">⚙️</button>
            <button class="snl-btn snl-btn-icon" id="snl-close-btn" title="Close">✕</button>
          </div>
        </div>
        <div id="snl-content" class="snl-content"></div>
      </div>
    `;
    document.body.appendChild(overlay);
    document.body.style.overflow = 'hidden';

    overlay.querySelector('#snl-close-btn').addEventListener('click', closeOverlay);
    overlay.querySelector('#snl-settings-btn').addEventListener('click', showSettings);
  }

  function closeOverlay() {
    if (!overlay) return;
    overlay.classList.add('snl-closing');
    document.body.style.overflow = '';
    setTimeout(() => {
      overlay.remove();
      overlay = null;
      if (confettiCanvas) { confettiCanvas.remove(); confettiCanvas = null; }
    }, 350);
  }

  function content() {
    return document.getElementById('snl-content');
  }

  /* ---- Utility helpers ---- */

  function shuffle(arr) {
    const a = [...arr];
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  }

  /** Pick members weighted toward those the user knows least. */
  function weightedPick(pool, count) {
    count = Math.min(count, pool.length);
    const scored = pool.map((m) => {
      ensureStat(m.id);
      const s = memberStats[m.id];
      const accuracy = s.shown > 0 ? s.correct / s.shown : 0;
      // Lower accuracy → higher weight. Never‑seen members get max weight.
      const weight = s.shown === 0 ? 10 : Math.max(1, 10 - accuracy * 9);
      return { m, weight };
    });
    const picked = [];
    while (picked.length < count && scored.length > 0) {
      const total = scored.reduce((s, x) => s + x.weight, 0);
      let r = Math.random() * total;
      for (let i = 0; i < scored.length; i++) {
        r -= scored[i].weight;
        if (r <= 0) {
          picked.push(scored[i].m);
          scored.splice(i, 1);
          break;
        }
      }
    }
    return picked;
  }

  function normalize(s) {
    return s.toLowerCase().replace(/[^a-zæøåäöü0-9]/g, '');
  }

  /* ---- HOME screen ---- */

  function showHome() {
    const active = getActive();
    const totalShown = Object.values(memberStats).reduce((s, v) => s + v.shown, 0);
    const totalCorrect = Object.values(memberStats).reduce((s, v) => s + v.correct, 0);
    const accuracy = totalShown > 0 ? Math.round((totalCorrect / totalShown) * 100) : 0;

    content().innerHTML = `
      <div class="snl-home">
        <div class="snl-home-stats">
          <div class="snl-stat-badge">
            <span class="snl-stat-number">${active.length}</span>
            <span class="snl-stat-label">Players</span>
          </div>
          <div class="snl-stat-badge">
            <span class="snl-stat-number">${accuracy}%</span>
            <span class="snl-stat-label">Accuracy</span>
          </div>
          <div class="snl-stat-badge">
            <span class="snl-stat-number">${totalShown}</span>
            <span class="snl-stat-label">Attempts</span>
          </div>
        </div>

        <div class="snl-mode-grid">
          <div class="snl-mode-card" data-mode="flashcard">
            <div class="snl-mode-icon">🎴</div>
            <h3>Flashcard Quiz</h3>
            <p>See a photo, type the name</p>
          </div>
          <div class="snl-mode-card" data-mode="choice">
            <div class="snl-mode-icon">🎯</div>
            <h3>Multiple Choice</h3>
            <p>Pick the right name from 4 options</p>
          </div>
          <div class="snl-mode-card" data-mode="memory">
            <div class="snl-mode-icon">🧩</div>
            <h3>Memory Match</h3>
            <p>Match photos to names</p>
          </div>
        </div>
      </div>
    `;

    content().querySelectorAll('.snl-mode-card').forEach((card) => {
      card.addEventListener('click', () => {
        const mode = card.dataset.mode;
        if (mode === 'flashcard') startFlashcard();
        else if (mode === 'choice') startMultipleChoice();
        else if (mode === 'memory') startMemoryMatch();
      });
    });
  }

  /* ===========================================================
     GAME 1 — Flashcard Quiz
     =========================================================== */

  function startFlashcard() {
    const active = getActive();
    if (active.length < 2) return alert('Need at least 2 members with photos.');

    const round = weightedPick(active, ROUND_SIZE);
    let idx = 0;
    let correct = 0;
    let wrong = 0;
    let attempts = 0; // attempts on current card

    function render() {
      if (idx >= round.length) return showSummary('flashcard', correct, wrong, round.length, startFlashcard);

      const member = round[idx];
      content().innerHTML = `
        <div class="snl-game-area">
          <div class="snl-game-header">
            <button class="snl-btn snl-btn-back" id="snl-fc-back">← Back</button>
            <h2>Flashcard Quiz</h2>
            <div class="snl-game-progress">
              <span>${idx + 1} / ${round.length}</span>
              <div class="snl-progress-bar">
                <div class="snl-progress-fill" style="width:${((idx) / round.length) * 100}%"></div>
              </div>
            </div>
          </div>

          <div class="snl-flashcard-area">
            <div class="snl-photo-card" id="snl-fc-photo">
              <img src="${member.imageUrl}" alt="Who is this?" />
            </div>
            <div class="snl-input-area">
              <input type="text" class="snl-text-input" id="snl-fc-input"
                     placeholder="Type the name…" autocomplete="off" autofocus />
              <div class="snl-hint" id="snl-fc-hint"></div>
              <button class="snl-btn snl-btn-primary" id="snl-fc-submit">Check</button>
            </div>
          </div>
        </div>
      `;

      const input = content().querySelector('#snl-fc-input');
      const hint = content().querySelector('#snl-fc-hint');
      const photo = content().querySelector('#snl-fc-photo');
      const submitBtn = content().querySelector('#snl-fc-submit');
      attempts = 0;

      content().querySelector('#snl-fc-back').addEventListener('click', showHome);

      // Focus input
      setTimeout(() => input.focus(), 100);

      function check() {
        const val = input.value.trim();
        if (!val) return;

        const parts = member.name.toLowerCase().split(/\s+/);
        const answer = normalize(val);

        // Accept first name only, or full match
        const firstMatch = normalize(parts[0]) === answer;
        const fullMatch = normalize(member.name) === answer;

        if (firstMatch || fullMatch) {
          // Correct!
          correct++;
          recordAnswer(member.id, true);
          photo.classList.add('snl-correct');
          input.classList.add('snl-input-correct');
          input.disabled = true;
          submitBtn.disabled = true;

          // Show full name
          const reveal = document.createElement('div');
          reveal.className = 'snl-answer-reveal snl-correct-text';
          reveal.textContent = `✓ ${member.name}`;
          content().querySelector('.snl-input-area').appendChild(reveal);

          spawnConfetti();
          setTimeout(() => { idx++; render(); }, 1500);
        } else {
          attempts++;
          wrong++;
          recordAnswer(member.id, false);
          photo.classList.add('snl-wrong');
          input.classList.add('snl-input-wrong');
          setTimeout(() => {
            photo.classList.remove('snl-wrong');
            input.classList.remove('snl-input-wrong');
          }, 500);

          if (attempts >= 2) {
            // Reveal correct answer
            input.disabled = true;
            submitBtn.disabled = true;
            const reveal = document.createElement('div');
            reveal.className = 'snl-answer-reveal snl-wrong-text';
            reveal.textContent = `✗ ${member.name}`;
            content().querySelector('.snl-input-area').appendChild(reveal);
            setTimeout(() => { idx++; render(); }, 2000);
          } else {
            // Give a hint
            const firstName = parts[0];
            hint.textContent = `Hint: starts with "${firstName.charAt(0).toUpperCase()}" — ${firstName.length} letters`;
            input.value = '';
            input.focus();
          }
        }
      }

      submitBtn.addEventListener('click', check);
      input.addEventListener('keydown', (e) => { if (e.key === 'Enter') check(); });
    }

    render();
  }

  /* ===========================================================
     GAME 2 — Multiple Choice
     =========================================================== */

  function startMultipleChoice() {
    const active = getActive();
    if (active.length < 4) return alert('Need at least 4 members with photos.');

    const round = weightedPick(active, ROUND_SIZE);
    let idx = 0;
    let correct = 0;
    let wrong = 0;

    function render() {
      if (idx >= round.length) return showSummary('choice', correct, wrong, round.length, startMultipleChoice);

      const member = round[idx];
      // Pick 3 distractors
      const distractors = shuffle(active.filter((m) => m.id !== member.id)).slice(0, 3);
      const options = shuffle([member, ...distractors]);

      content().innerHTML = `
        <div class="snl-game-area">
          <div class="snl-game-header">
            <button class="snl-btn snl-btn-back" id="snl-mc-back">← Back</button>
            <h2>Multiple Choice</h2>
            <div class="snl-game-progress">
              <span>${idx + 1} / ${round.length}</span>
              <div class="snl-progress-bar">
                <div class="snl-progress-fill" style="width:${((idx) / round.length) * 100}%"></div>
              </div>
            </div>
          </div>

          <div class="snl-choice-area">
            <div class="snl-photo-card">
              <img src="${member.imageUrl}" alt="Who is this?" />
            </div>
            <div class="snl-choices-grid" id="snl-mc-options">
              ${options
                .map(
                  (o) =>
                    `<button class="snl-choice-btn" data-id="${o.id}" data-name="${o.name}">${o.name}</button>`
                )
                .join('')}
            </div>
          </div>
        </div>
      `;

      content().querySelector('#snl-mc-back').addEventListener('click', showHome);

      const btns = content().querySelectorAll('.snl-choice-btn');
      btns.forEach((btn) => {
        btn.addEventListener('click', () => {
          // Disable all buttons
          btns.forEach((b) => (b.disabled = true));

          if (btn.dataset.id === member.id) {
            // Correct
            btn.classList.add('snl-choice-correct');
            correct++;
            recordAnswer(member.id, true);
            spawnConfetti();
          } else {
            // Wrong — highlight wrong and show correct
            btn.classList.add('snl-choice-wrong');
            wrong++;
            recordAnswer(member.id, false);
            btns.forEach((b) => {
              if (b.dataset.id === member.id) b.classList.add('snl-choice-correct');
            });
          }

          setTimeout(() => { idx++; render(); }, 1400);
        });
      });
    }

    render();
  }

  /* ===========================================================
     GAME 3 — Memory Match
     =========================================================== */

  function startMemoryMatch() {
    const active = getActive();
    if (active.length < MEMORY_PAIRS) return alert(`Need at least ${MEMORY_PAIRS} members with photos.`);

    const picked = weightedPick(active, MEMORY_PAIRS);
    // Create card pairs: one photo card + one name card per member
    const cards = [];
    picked.forEach((m) => {
      cards.push({ memberId: m.id, type: 'photo', imageUrl: m.imageUrl, name: m.name });
      cards.push({ memberId: m.id, type: 'name', imageUrl: m.imageUrl, name: m.name });
    });
    const shuffled = shuffle(cards);

    let flipped = [];
    let matched = new Set();
    let moves = 0;
    let lockBoard = false;

    function render() {
      content().innerHTML = `
        <div class="snl-game-area snl-memory-area">
          <div class="snl-game-header">
            <button class="snl-btn snl-btn-back" id="snl-mem-back">← Back</button>
            <h2>Memory Match</h2>
            <div class="snl-game-progress">
              <span id="snl-mem-pairs">${matched.size / 2} / ${MEMORY_PAIRS}</span>
              <div class="snl-progress-bar">
                <div class="snl-progress-fill" id="snl-mem-bar" style="width:0%"></div>
              </div>
            </div>
          </div>

          <div class="snl-memory-stats">
            <div class="snl-memory-stat">
              <span class="snl-memory-stat-val" id="snl-mem-moves">0</span>
              <span class="snl-memory-stat-label">Moves</span>
            </div>
            <div class="snl-memory-stat">
              <span class="snl-memory-stat-val" id="snl-mem-matched">0</span>
              <span class="snl-memory-stat-label">Matched</span>
            </div>
          </div>

          <div class="snl-memory-grid" id="snl-mem-grid">
            ${shuffled
              .map(
                (card, i) => `
              <div class="snl-memory-card" data-idx="${i}" data-member="${card.memberId}" data-type="${card.type}">
                <div class="snl-memory-card-inner">
                  <div class="snl-memory-card-front"></div>
                  <div class="snl-memory-card-back">
                    ${
                      card.type === 'photo'
                        ? `<img src="${card.imageUrl}" alt="Player" />`
                        : `<div class="snl-memory-name">${card.name}</div>`
                    }
                  </div>
                </div>
              </div>`
              )
              .join('')}
          </div>
        </div>
      `;

      content().querySelector('#snl-mem-back').addEventListener('click', showHome);

      const cardEls = content().querySelectorAll('.snl-memory-card');
      cardEls.forEach((el) => {
        el.addEventListener('click', () => {
          if (lockBoard) return;
          const idx = parseInt(el.dataset.idx);
          if (matched.has(idx)) return;
          if (flipped.length === 1 && flipped[0].idx === idx) return;

          // Flip card
          el.classList.add('snl-flipped');
          flipped.push({ idx, memberId: el.dataset.member, type: el.dataset.type, el });

          if (flipped.length === 2) {
            moves++;
            content().querySelector('#snl-mem-moves').textContent = moves;

            const [a, b] = flipped;
            if (a.memberId === b.memberId && a.type !== b.type) {
              // Match!
              matched.add(a.idx);
              matched.add(b.idx);
              a.el.classList.add('snl-matched');
              b.el.classList.add('snl-matched');
              recordAnswer(a.memberId, true);

              const matchCount = matched.size / 2;
              content().querySelector('#snl-mem-matched').textContent = matchCount;
              content().querySelector('#snl-mem-pairs').textContent = `${matchCount} / ${MEMORY_PAIRS}`;
              content().querySelector('#snl-mem-bar').style.width = `${(matchCount / MEMORY_PAIRS) * 100}%`;

              flipped = [];

              if (matchCount === MEMORY_PAIRS) {
                // All matched!
                spawnConfetti();
                setTimeout(() => {
                  showMemorySummary(moves, MEMORY_PAIRS);
                }, 1200);
              }
            } else {
              // No match
              lockBoard = true;
              a.el.classList.add('snl-mismatched');
              b.el.classList.add('snl-mismatched');
              setTimeout(() => {
                a.el.classList.remove('snl-flipped', 'snl-mismatched');
                b.el.classList.remove('snl-flipped', 'snl-mismatched');
                flipped = [];
                lockBoard = false;
              }, 900);
            }
          }
        });
      });
    }

    render();
  }

  function showMemorySummary(moves, pairs) {
    const perfect = pairs; // minimum moves is pairs
    const ratio = Math.max(0, Math.min(1, perfect / moves));
    const pct = Math.round(ratio * 100);
    const scoreClass = pct >= 70 ? 'snl-score-great' : pct >= 40 ? 'snl-score-ok' : 'snl-score-low';

    content().innerHTML = `
      <div class="snl-summary">
        <div class="snl-summary-score ${scoreClass}">${pct}%</div>
        <div class="snl-summary-label">Memory Efficiency</div>
        <div class="snl-summary-detail">
          <div class="snl-summary-item">
            <div class="snl-summary-item-val snl-val-correct">${pairs}</div>
            <div class="snl-summary-item-label">Pairs Matched</div>
          </div>
          <div class="snl-summary-item">
            <div class="snl-summary-item-val">${moves}</div>
            <div class="snl-summary-item-label">Total Moves</div>
          </div>
          <div class="snl-summary-item">
            <div class="snl-summary-item-val">${pairs}</div>
            <div class="snl-summary-item-label">Perfect Score</div>
          </div>
        </div>
        <div class="snl-summary-actions">
          <button class="snl-btn snl-btn-primary snl-btn-large" id="snl-sum-again">Play Again</button>
          <button class="snl-btn snl-btn-large" id="snl-sum-home">Home</button>
        </div>
      </div>
    `;

    content().querySelector('#snl-sum-again').addEventListener('click', startMemoryMatch);
    content().querySelector('#snl-sum-home').addEventListener('click', showHome);
  }

  /* ---- Round Summary (flashcard / multiple choice) ---- */

  function showSummary(mode, correct, wrong, total, replayFn) {
    const pct = Math.round((correct / total) * 100);
    const scoreClass = pct >= 70 ? 'snl-score-great' : pct >= 40 ? 'snl-score-ok' : 'snl-score-low';
    const emoji = pct === 100 ? '🏆' : pct >= 70 ? '🎉' : pct >= 40 ? '💪' : '📚';

    content().innerHTML = `
      <div class="snl-summary">
        <div style="font-size:64px;margin-bottom:16px">${emoji}</div>
        <div class="snl-summary-score ${scoreClass}">${pct}%</div>
        <div class="snl-summary-label">Round Complete</div>
        <div class="snl-summary-detail">
          <div class="snl-summary-item">
            <div class="snl-summary-item-val snl-val-correct">${correct}</div>
            <div class="snl-summary-item-label">Correct</div>
          </div>
          <div class="snl-summary-item">
            <div class="snl-summary-item-val snl-val-wrong">${wrong}</div>
            <div class="snl-summary-item-label">Wrong</div>
          </div>
        </div>
        <div class="snl-summary-actions">
          <button class="snl-btn snl-btn-primary snl-btn-large" id="snl-sum-again">Play Again</button>
          <button class="snl-btn snl-btn-large" id="snl-sum-home">Home</button>
        </div>
      </div>
    `;

    if (pct >= 70) spawnConfetti();

    content().querySelector('#snl-sum-again').addEventListener('click', replayFn);
    content().querySelector('#snl-sum-home').addEventListener('click', showHome);
  }

  /* ---- Settings Panel ---- */

  function showSettings() {
    const active = getActive();

    content().innerHTML = `
      <div class="snl-settings">
        <div class="snl-game-header">
          <button class="snl-btn snl-btn-back" id="snl-set-back">← Back</button>
          <h2>Settings</h2>
          <div></div>
        </div>
        <p class="snl-settings-desc">
          Toggle members on or off. Excluded members won't appear in games.<br>
          Use this to exclude parents/guardians or focus on specific players.
        </p>
        <div class="snl-settings-actions">
          <button class="snl-btn" id="snl-set-all">Include All</button>
          <button class="snl-btn" id="snl-set-none">Exclude All</button>
          <button class="snl-btn snl-btn-primary" id="snl-set-reset">Reset Progress</button>
        </div>
        <div class="snl-member-list" id="snl-member-list">
          ${allMembers
            .map(
              (m) => `
            <div class="snl-member-item ${excludedIds.has(m.id) ? 'snl-excluded' : ''}" data-id="${m.id}">
              <img class="snl-member-thumb" src="${m.imageUrl}" alt="${m.name}" />
              <span class="snl-member-name">${m.name}</span>
              <span class="snl-member-toggle">${excludedIds.has(m.id) ? '' : '✓'}</span>
            </div>
          `
            )
            .join('')}
        </div>
      </div>
    `;

    content().querySelector('#snl-set-back').addEventListener('click', showHome);

    // Toggle individual members
    content().querySelectorAll('.snl-member-item').forEach((el) => {
      el.addEventListener('click', () => {
        const id = el.dataset.id;
        if (excludedIds.has(id)) {
          excludedIds.delete(id);
          el.classList.remove('snl-excluded');
          el.querySelector('.snl-member-toggle').textContent = '✓';
        } else {
          excludedIds.add(id);
          el.classList.add('snl-excluded');
          el.querySelector('.snl-member-toggle').textContent = '';
        }
        saveState();
      });
    });

    // Include all
    content().querySelector('#snl-set-all').addEventListener('click', () => {
      excludedIds.clear();
      content().querySelectorAll('.snl-member-item').forEach((el) => {
        el.classList.remove('snl-excluded');
        el.querySelector('.snl-member-toggle').textContent = '✓';
      });
      saveState();
    });

    // Exclude all
    content().querySelector('#snl-set-none').addEventListener('click', () => {
      allMembers.forEach((m) => excludedIds.add(m.id));
      content().querySelectorAll('.snl-member-item').forEach((el) => {
        el.classList.add('snl-excluded');
        el.querySelector('.snl-member-toggle').textContent = '';
      });
      saveState();
    });

    // Reset progress
    content().querySelector('#snl-set-reset').addEventListener('click', () => {
      if (confirm('Reset all learning progress? This cannot be undone.')) {
        memberStats = {};
        saveState();
        showSettings(); // refresh the view
      }
    });
  }

  /* ---- Confetti ---- */

  function spawnConfetti() {
    if (confettiCanvas) confettiCanvas.remove();

    confettiCanvas = document.createElement('canvas');
    confettiCanvas.id = 'snl-confetti';
    document.body.appendChild(confettiCanvas);

    const ctx = confettiCanvas.getContext('2d');
    confettiCanvas.width = window.innerWidth;
    confettiCanvas.height = window.innerHeight;

    const colors = ['#14b8a6', '#6366f1', '#a855f7', '#f59e0b', '#22c55e', '#ef4444', '#ec4899'];
    const particles = [];

    for (let i = 0; i < 80; i++) {
      particles.push({
        x: Math.random() * confettiCanvas.width,
        y: Math.random() * confettiCanvas.height * 0.4 - confettiCanvas.height * 0.1,
        w: Math.random() * 10 + 5,
        h: Math.random() * 6 + 3,
        color: colors[Math.floor(Math.random() * colors.length)],
        vx: (Math.random() - 0.5) * 6,
        vy: Math.random() * 4 + 2,
        rot: Math.random() * 360,
        rotSpeed: (Math.random() - 0.5) * 12,
        opacity: 1,
      });
    }

    let frame = 0;
    const maxFrames = 120;

    function animate() {
      frame++;
      ctx.clearRect(0, 0, confettiCanvas.width, confettiCanvas.height);

      particles.forEach((p) => {
        p.x += p.vx;
        p.vy += 0.12;
        p.y += p.vy;
        p.rot += p.rotSpeed;
        p.opacity = Math.max(0, 1 - frame / maxFrames);

        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate((p.rot * Math.PI) / 180);
        ctx.globalAlpha = p.opacity;
        ctx.fillStyle = p.color;
        ctx.fillRect(-p.w / 2, -p.h / 2, p.w, p.h);
        ctx.restore();
      });

      if (frame < maxFrames) {
        requestAnimationFrame(animate);
      } else {
        confettiCanvas.remove();
        confettiCanvas = null;
      }
    }

    requestAnimationFrame(animate);
  }
})();
