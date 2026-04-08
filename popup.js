// Spond Name Learner — Popup Script
document.addEventListener('DOMContentLoaded', () => {
  chrome.storage.local.get(
    ['members', 'groupName', 'snl_memberStats'],
    (data) => {
      if (data.members && data.members.length > 0) {
        document.getElementById('popup-empty').style.display = 'none';
        document.getElementById('popup-stats').style.display = 'block';

        // Group name
        document.getElementById('popup-group').textContent =
          data.groupName || 'Unknown Group';

        // Member count
        document.getElementById('stat-members').textContent =
          data.members.length;

        // Stats
        const stats = data.snl_memberStats || {};
        let totalShown = 0;
        let totalCorrect = 0;
        Object.values(stats).forEach((s) => {
          totalShown += s.shown || 0;
          totalCorrect += s.correct || 0;
        });

        document.getElementById('stat-attempts').textContent = totalShown;
        document.getElementById('stat-accuracy').textContent =
          totalShown > 0
            ? Math.round((totalCorrect / totalShown) * 100) + '%'
            : '—';
      }
    }
  );
});
