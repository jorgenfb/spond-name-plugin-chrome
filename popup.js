// Spond Name Learner — Popup Script
document.addEventListener('DOMContentLoaded', () => {
  window.SNL_storage.getCurrentGroupState().then(({ group }) => {
    if (!group || !group.members.length) return;

    const summary = window.SNL_storage.summarizeGroup(group);

    document.getElementById('popup-empty').style.display = 'none';
    document.getElementById('popup-stats').style.display = 'block';
    document.getElementById('popup-group').textContent = group.groupName || 'Ukjent gruppe';
    document.getElementById('stat-members').textContent = summary.members;
    document.getElementById('stat-attempts').textContent = summary.attempts;
    document.getElementById('stat-accuracy').textContent =
      summary.accuracy !== null ? `${summary.accuracy}%` : '—';
  });
});
