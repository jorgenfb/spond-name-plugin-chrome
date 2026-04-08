// =========================================================
//  Spond Name Learner — Content Script
//  Detects the member list, scrapes data, shows FAB
// =========================================================
(function () {
  'use strict';

  // Guard: only act on group member pages
  if (!window.location.href.includes('/members') && !window.location.href.includes('/group')) return;

  let initialized = false;

  // Wait for member list to render (Spond is a SPA)
  const observer = new MutationObserver(() => {
    if (document.querySelector('div[name="person-name"]') && !initialized) {
      initialized = true;
      observer.disconnect();
      setTimeout(init, 500); // small delay for images to load
    }
  });
  observer.observe(document.body, { childList: true, subtree: true });

  // Also check immediately
  if (document.querySelector('div[name="person-name"]')) {
    initialized = true;
    setTimeout(init, 500);
  }

  function init() {
    createFab();
  }

  /* ---- Scraping ---- */

  function scrapeMembers() {
    const members = [];
    // Try multiple selectors for robustness
    const items = document.querySelectorAll(
      'li[class*="GroupMembersListItem"], li[class*="groupMember"]'
    );

    items.forEach((item, index) => {
      const nameEl = item.querySelector('div[name="person-name"]');
      const imgEl = item.querySelector('img.MuiAvatar-img, img[class*="Avatar"]');

      if (!nameEl) return;

      const name = nameEl.textContent.trim();
      if (!name) return;

      // Only include members with actual photos
      if (!imgEl || !imgEl.src) return;

      // Request a higher resolution image
      let imageUrl = imgEl.src;
      if (imageUrl.includes('?w=')) {
        imageUrl = imageUrl.replace(/\?w=\d+/, '?w=400');
      }

      members.push({
        id: `member-${index}-${name.replace(/\s+/g, '-').toLowerCase()}`,
        name: name,
        imageUrl: imageUrl,
        excluded: false,
      });
    });

    return members;
  }

  function getGroupName() {
    // Try to find the active/selected group name in the sidebar
    const selectors = [
      '[class*="GroupName"]',
      '[class*="groupName"]',
      '[class*="SelectedGroup"]',
      '.active[class*="group"] span',
      '[class*="SidebarItem"][class*="active"] span',
      '[class*="SidebarItem"][class*="selected"] span',
    ];

    for (const sel of selectors) {
      const el = document.querySelector(sel);
      if (el && el.textContent.trim()) return el.textContent.trim();
    }

    // Fallback: look for highlighted sidebar item
    const sidebarItems = document.querySelectorAll('[class*="sidebar"] li, [class*="Sidebar"] li');
    for (const li of sidebarItems) {
      const style = window.getComputedStyle(li);
      if (style.backgroundColor !== 'rgba(0, 0, 0, 0)' && style.backgroundColor !== 'transparent') {
        const span = li.querySelector('span');
        if (span) return span.textContent.trim();
      }
    }

    return 'Lag';
  }

  /* ---- Floating Action Button ---- */

  function createFab() {
    // Remove existing if any
    const existing = document.getElementById('snl-fab');
    if (existing) existing.remove();

    const fab = document.createElement('div');
    fab.id = 'snl-fab';
    fab.innerHTML = `
      <div class="snl-fab-inner">
        <span class="snl-fab-icon">⚽</span>
        <span class="snl-fab-text">L\u00e6r navn</span>
      </div>
    `;

    fab.addEventListener('click', handleFabClick);
    document.body.appendChild(fab);
  }

  function handleFabClick() {
    const members = scrapeMembers();

    if (members.length === 0) {
      showToast('Fant ingen medlemmer med bilde. Kontroller at du er p\u00e5 en gruppes medlemsside.', 'error');
      return;
    }

    const groupName = getGroupName();
    const groupContext = window.SNL_storage.buildGroupContext({ groupName: groupName });

    window.SNL_storage
      .updateGroupState(groupContext, (group) => {
        group.groupId = groupContext.groupId;
        group.groupName = groupName;
        group.members = members;
        group.lastScraped = Date.now();
        return group;
      })
      .then(() => {
        // Launch the game overlay
        if (typeof window.SNL_launchOverlay === 'function') {
          window.SNL_launchOverlay(members, groupContext);
        } else {
          showToast('Spillmodulen er ikke lastet inn. Pr\u00f8v \u00e5 oppdatere siden.', 'error');
        }
      });
  }

  /* ---- Toast notification ---- */

  function showToast(message, type = 'info') {
    const toast = document.createElement('div');
    toast.style.cssText = `
      position: fixed;
      bottom: 100px;
      right: 28px;
      z-index: 9999999;
      padding: 14px 24px;
      border-radius: 12px;
      font-family: 'Inter', sans-serif;
      font-size: 14px;
      font-weight: 500;
      color: #fff;
      background: ${type === 'error' ? '#ef4444' : '#14b8a6'};
      box-shadow: 0 8px 30px rgba(0,0,0,0.3);
      animation: snl-fadeUp 0.3s ease both;
      max-width: 340px;
    `;
    toast.textContent = message;
    document.body.appendChild(toast);
    setTimeout(() => {
      toast.style.opacity = '0';
      toast.style.transition = 'opacity 0.3s';
      setTimeout(() => toast.remove(), 300);
    }, 3000);
  }
})();
