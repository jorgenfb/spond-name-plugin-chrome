// =========================================================
//  Spond Name Learner — Game Overlay
//  Two modes: Flashcard, Multiple Choice
// =========================================================
(function () {
  'use strict';

  /* ---- State ---- */
  let overlay = null;
  let confettiCanvas = null;
  let allMembers = [];
  let groupName = '';
  let groupContext = null;
  let excludedIds = new Set();
  let memberStats = {}; // { memberId: { shown: 0, correct: 0, lastSeen: 0 } }

  const ROUND_SIZE = 10;


  /* ---- Public entry point ---- */
  window.SNL_launchOverlay = function (members, group) {
    allMembers = members;
    if (group && typeof group === 'object') {
      groupContext = window.SNL_storage.buildGroupContext(group);
      groupName = groupContext.groupName;
    } else {
      groupContext = window.SNL_storage.buildGroupContext({ groupName: group || 'Lag' });
      groupName = groupContext.groupName;
    }
    loadState().then(() => {
      buildOverlay();
      showHome();
    });
  };

  /* ---- Persistence ---- */

  async function loadState() {
    const state = await window.SNL_storage.getGroupState(groupContext);
    groupContext = state.context;
    groupName = state.group.groupName;
    excludedIds = new Set(state.group.settings.excludedIds || []);
    memberStats = state.group.stats.memberStats || {};
  }

  function saveState() {
    window.SNL_storage.updateGroupState(groupContext, (group) => {
      group.groupName = groupName;
      group.members = allMembers;
      group.settings.excludedIds = [...excludedIds];
      group.stats.memberStats = memberStats;
      return group;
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
          <h1 class="snl-title">⚽ SpondFaces</h1>
          <div class="snl-header-actions">
            <button class="snl-btn snl-btn-icon" id="snl-settings-btn" title="Innstillinger"><svg viewBox="0 0 24 24" fill="currentColor" width="20" height="20" style="display:block;"><path d="M19.14,12.94c0.04-0.3,0.06-0.61,0.06-0.94c0-0.32-0.02-0.64-0.06-0.94l2.03-1.58c0.18-0.14,0.23-0.41,0.12-0.61 l-1.92-3.32c-0.12-0.22-0.37-0.29-0.59-0.22l-2.39,0.96c-0.5-0.38-1.03-0.7-1.62-0.94L14.4,2.81c-0.04-0.24-0.24-0.41-0.48-0.41 h-3.84c-0.24,0-0.43,0.17-0.47,0.41L9.25,5.35C8.66,5.59,8.12,5.92,7.63,6.29L5.24,5.33c-0.22-0.08-0.47,0-0.59,0.22L2.73,8.87 C2.62,9.08,2.66,9.34,2.86,9.48l2.03,1.58C4.84,11.36,4.8,11.69,4.8,12s0.02,0.64,0.06,0.94l-2.03,1.58 c-0.18,0.14-0.23,0.41-0.12,0.61l1.92,3.32c0.12,0.22,0.37,0.29,0.59,0.22l2.39-0.96c0.5,0.38,1.03,0.7,1.62,0.94l0.36,2.54 c0.05,0.24,0.24,0.41,0.48,0.41h3.84c0.24,0,0.43-0.17,0.47-0.41l0.36-2.54c0.59-0.24,1.13-0.56,1.62-0.94l2.39,0.96 c0.22,0.08,0.47,0,0.59-0.22l1.92-3.32c0.12-0.22,0.07-0.49-0.12-0.61L19.14,12.94z M12,15.6c-1.98,0-3.6-1.62-3.6-3.6 s1.62-3.6,3.6-3.6s3.6,1.62,3.6,3.6S13.98,15.6,12,15.6z"/></svg></button>
            <button class="snl-btn snl-btn-icon" id="snl-close-btn" title="Lukk"><svg viewBox="0 0 24 24" fill="currentColor" width="20" height="20" style="display:block;"><path d="M19 6.41L17.59 5 12 10.59 6.41 5 5 6.41 10.59 12 5 17.59 6.41 19 12 13.41 17.59 19 19 17.59 13.41 12 19 6.41z"/></svg></button>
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
    }, 200);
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
            <span class="snl-stat-label">Spillere</span>
          </div>
          <div class="snl-stat-badge">
            <span class="snl-stat-number">${accuracy}%</span>
            <span class="snl-stat-label">Treffsikkerhet</span>
          </div>
          <div class="snl-stat-badge">
            <span class="snl-stat-number">${totalShown}</span>
            <span class="snl-stat-label">Fors\u00f8k</span>
          </div>
        </div>

        <div class="snl-mode-grid">
          <div class="snl-mode-card" data-mode="flashcard">
            <div class="snl-mode-icon">🎴</div>
            <h3>Bildequiz</h3>
            <p>Se et bilde og skriv navnet</p>
          </div>
          <div class="snl-mode-card" data-mode="choice">
            <div class="snl-mode-icon">🎯</div>
            <h3>Flervalg</h3>
            <p>Velg riktig navn blant 4 alternativer</p>
          </div>
        </div>
      </div>
    `;

    content().querySelectorAll('.snl-mode-card').forEach((card) => {
      card.addEventListener('click', () => {
        const mode = card.dataset.mode;
        if (mode === 'flashcard') startFlashcard();
        else if (mode === 'choice') startMultipleChoice();
      });
    });
  }

  /* ===========================================================
     GAME 1 — Flashcard Quiz
     =========================================================== */

  function startFlashcard() {
    const active = getActive();
    if (active.length < 2) return alert('Du trenger minst 2 medlemmer med bilde.');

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
            <button class="snl-btn snl-btn-back" id="snl-fc-back"><svg viewBox="0 0 24 24" fill="currentColor" width="18" height="18" style="margin-right:2px; margin-left:-4px;"><path d="M20 11H7.83l5.59-5.59L12 4l-8 8 8 8 1.41-1.41L7.83 13H20v-2z"/></svg>Tilbake</button>
            <h2>Bildequiz</h2>
            <div class="snl-game-progress">
              <span>${idx + 1} / ${round.length}</span>
              <div class="snl-progress-bar">
                <div class="snl-progress-fill" style="width:${((idx) / round.length) * 100}%"></div>
              </div>
            </div>
          </div>

          <div class="snl-flashcard-area">
            <div class="snl-photo-card" id="snl-fc-photo">
              <img src="${member.imageUrl}" alt="Hvem er dette?" />
            </div>
            <div class="snl-input-area">
              <input type="text" class="snl-text-input" id="snl-fc-input"
                     placeholder="Skriv navnet..." autocomplete="off" autofocus />
              <div class="snl-hint" id="snl-fc-hint"></div>
              <button class="snl-btn snl-btn-white" id="snl-fc-submit">Sjekk</button>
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
          setTimeout(() => { idx++; render(); }, 1000);
        } else {
          attempts++;
          wrong++;
          recordAnswer(member.id, false);
          photo.classList.add('snl-wrong');
          input.classList.add('snl-input-wrong');
          setTimeout(() => {
            photo.classList.remove('snl-wrong');
            input.classList.remove('snl-input-wrong');
          }, 300);

          if (attempts >= 2) {
            // Reveal correct answer
            input.disabled = true;
            submitBtn.disabled = true;
            const reveal = document.createElement('div');
            reveal.className = 'snl-answer-reveal snl-wrong-text';
            reveal.textContent = `✗ ${member.name}`;
            content().querySelector('.snl-input-area').appendChild(reveal);
            setTimeout(() => { idx++; render(); }, 1200);
          } else {
            // Give a hint
            const firstName = parts[0];
            hint.textContent = `Hint: starter med "${firstName.charAt(0).toUpperCase()}" - ${firstName.length} bokstaver`;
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
    if (active.length < 4) return alert('Du trenger minst 4 medlemmer med bilde.');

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
            <button class="snl-btn snl-btn-back" id="snl-mc-back"><svg viewBox="0 0 24 24" fill="currentColor" width="18" height="18" style="margin-right:2px; margin-left:-4px;"><path d="M20 11H7.83l5.59-5.59L12 4l-8 8 8 8 1.41-1.41L7.83 13H20v-2z"/></svg>Tilbake</button>
            <h2>Flervalg</h2>
            <div class="snl-game-progress">
              <span>${idx + 1} / ${round.length}</span>
              <div class="snl-progress-bar">
                <div class="snl-progress-fill" style="width:${((idx) / round.length) * 100}%"></div>
              </div>
            </div>
          </div>

          <div class="snl-choice-area">
            <div class="snl-photo-card">
              <img src="${member.imageUrl}" alt="Hvem er dette?" />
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
          let revealDelayMs = 1000;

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
            revealDelayMs = 1800;
            btns.forEach((b) => {
              if (b.dataset.id === member.id) b.classList.add('snl-choice-correct');
            });
          }

          setTimeout(() => { idx++; render(); }, revealDelayMs);
        });
      });
    }

    render();
  }


  /* ---- Round Summary (flashcard / multiple choice) ---- */

  function showSummary(mode, correct, wrong, total, replayFn) {
    const totalAttempts = correct + wrong;
    const pct = totalAttempts > 0 ? Math.round((correct / totalAttempts) * 100) : 0;
    const scoreClass = pct >= 70 ? 'snl-score-great' : pct >= 40 ? 'snl-score-ok' : 'snl-score-low';
    const emoji = pct === 100 ? '🏆' : pct >= 70 ? '🎉' : pct >= 40 ? '💪' : '📚';

    content().innerHTML = `
      <div class="snl-summary">
        <div style="font-size:64px;margin-bottom:16px">${emoji}</div>
        <div class="snl-summary-score ${scoreClass}">${pct}%</div>
        <div class="snl-summary-label">Runden er ferdig</div>
        <div class="snl-summary-detail">
          <div class="snl-summary-item">
            <div class="snl-summary-item-val snl-val-correct">${correct}</div>
            <div class="snl-summary-item-label">Riktig</div>
          </div>
          <div class="snl-summary-item">
            <div class="snl-summary-item-val snl-val-wrong">${wrong}</div>
            <div class="snl-summary-item-label">Feil</div>
          </div>
        </div>
        <div class="snl-summary-actions">
          <button class="snl-btn snl-btn-white snl-btn-large" id="snl-sum-again">Spill igjen</button>
          <button class="snl-btn snl-btn-large" id="snl-sum-home">Hjem</button>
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
          <button class="snl-btn snl-btn-back" id="snl-set-back"><svg viewBox="0 0 24 24" fill="currentColor" width="18" height="18" style="margin-right:2px; margin-left:-4px;"><path d="M20 11H7.83l5.59-5.59L12 4l-8 8 8 8 1.41-1.41L7.83 13H20v-2z"/></svg>Tilbake</button>
          <h2>Innstillinger</h2>
          <div></div>
        </div>
        <p class="snl-settings-desc">
          Sl\u00e5 medlemmer av eller p\u00e5. Ekskluderte medlemmer vises ikke i spillene.<br>
          Bruk dette for \u00e5 ekskludere foreldre/foresatte eller fokusere p\u00e5 bestemte spillere.
        </p>
        <div class="snl-settings-actions">
          <button class="snl-btn" id="snl-set-all">Inkluder alle</button>
          <button class="snl-btn" id="snl-set-none">Ekskluder alle</button>
          <button class="snl-btn snl-btn-danger" id="snl-set-reset">Nullstill fremgang</button>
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
      if (confirm('Nullstille all l\u00e6ringsfremgang? Dette kan ikke angres.')) {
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

    const colors = ['#e92c5b', '#f43f5e', '#f97316', '#fb923c', '#ec4899', '#facc15'];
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
