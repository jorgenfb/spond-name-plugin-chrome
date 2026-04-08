// =========================================================
//  Spond Name Learner — Shared Storage Helpers
// =========================================================
(function () {
  'use strict';

  const ROOT_KEY = 'snl_groups';
  const CURRENT_GROUP_KEY = 'snl_currentGroupKey';
  const LEGACY_KEYS = ['members', 'groupName', 'lastScraped', 'snl_excludedIds', 'snl_memberStats'];

  function slugify(value) {
    return String(value || '')
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '');
  }

  function sanitizeKey(value) {
    return String(value || '')
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9:_-]+/g, '-');
  }

  function extractGroupIdFromUrl(url) {
    try {
      const parsed = new URL(url || window.location.href);
      const segments = parsed.pathname.split('/').filter(Boolean);
      const groupIndex = segments.findIndex((segment) => {
        const lower = segment.toLowerCase();
        return lower === 'group' || lower === 'groups';
      });

      if (groupIndex !== -1 && segments[groupIndex + 1]) {
        return segments[groupIndex + 1];
      }

      const queryId = parsed.searchParams.get('groupId') || parsed.searchParams.get('group_id');
      return queryId || null;
    } catch (_error) {
      return null;
    }
  }

  function buildPathFallback(url) {
    try {
      const parsed = new URL(url || window.location.href);
      const segments = parsed.pathname
        .split('/')
        .filter(Boolean)
        .filter((segment) => !['members', 'member', 'overview'].includes(segment.toLowerCase()));

      return segments.length ? segments.map(sanitizeKey).join('/') : '';
    } catch (_error) {
      return '';
    }
  }

  function buildGroupKey(context) {
    if (context.groupId) return `group:${sanitizeKey(context.groupId)}`;

    const pathFallback = buildPathFallback(context.url);
    if (pathFallback) return `path:${pathFallback}`;

    const groupSlug = slugify(context.groupName);
    if (groupSlug) return `name:${groupSlug}`;

    return 'group:default';
  }

  function buildGroupContext(input = {}) {
    const url = input.url || window.location.href;
    const groupId = input.groupId || extractGroupIdFromUrl(url);
    const groupName = String(input.groupName || 'Team').trim() || 'Team';
    const groupKey = input.groupKey || buildGroupKey({ groupId, groupName, url });

    return { groupKey, groupId, groupName, url };
  }

  function createEmptyGroupRecord(context) {
    return {
      groupKey: context.groupKey,
      groupId: context.groupId || null,
      groupName: context.groupName || 'Team',
      members: [],
      settings: {
        excludedIds: [],
        phases: {
          includedIds: [],
          hiddenIds: [],
        },
      },
      stats: {
        memberStats: {},
      },
      lastScraped: 0,
      updatedAt: Date.now(),
    };
  }

  function normalizeGroupRecord(record, context) {
    const normalized = createEmptyGroupRecord(context);
    const source = record && typeof record === 'object' ? record : {};

    normalized.groupKey = context.groupKey || source.groupKey || normalized.groupKey;
    normalized.groupId = context.groupId || source.groupId || normalized.groupId;
    normalized.groupName = context.groupName || source.groupName || normalized.groupName;
    normalized.members = Array.isArray(source.members) ? source.members : normalized.members;
    normalized.lastScraped = typeof source.lastScraped === 'number' ? source.lastScraped : normalized.lastScraped;
    normalized.updatedAt = typeof source.updatedAt === 'number' ? source.updatedAt : normalized.updatedAt;

    const settings = source.settings && typeof source.settings === 'object' ? source.settings : {};
    const phases = settings.phases && typeof settings.phases === 'object' ? settings.phases : {};
    normalized.settings.excludedIds = Array.isArray(settings.excludedIds)
      ? settings.excludedIds
      : Array.isArray(source.excludedIds)
        ? source.excludedIds
        : [];
    normalized.settings.phases.includedIds = Array.isArray(phases.includedIds) ? phases.includedIds : [];
    normalized.settings.phases.hiddenIds = Array.isArray(phases.hiddenIds) ? phases.hiddenIds : [];

    const stats = source.stats && typeof source.stats === 'object' ? source.stats : {};
    normalized.stats.memberStats = stats.memberStats && typeof stats.memberStats === 'object'
      ? stats.memberStats
      : source.memberStats && typeof source.memberStats === 'object'
        ? source.memberStats
        : {};

    return normalized;
  }

  function hasLegacyState(raw) {
    return Boolean(
      (Array.isArray(raw.members) && raw.members.length) ||
      raw.groupName ||
      (Array.isArray(raw.snl_excludedIds) && raw.snl_excludedIds.length) ||
      (raw.snl_memberStats && Object.keys(raw.snl_memberStats).length)
    );
  }

  function readStorage(keys) {
    return new Promise((resolve) => {
      chrome.storage.local.get(keys, resolve);
    });
  }

  function writeStorage(data) {
    return new Promise((resolve) => {
      chrome.storage.local.set(data, resolve);
    });
  }

  async function getStateSnapshot(preferredContext) {
    const raw = await readStorage([ROOT_KEY, CURRENT_GROUP_KEY, ...LEGACY_KEYS]);
    const groups = {};

    if (raw[ROOT_KEY] && typeof raw[ROOT_KEY] === 'object') {
      Object.entries(raw[ROOT_KEY]).forEach(([groupKey, record]) => {
        const context = buildGroupContext({
          groupKey,
          groupId: record && record.groupId,
          groupName: record && record.groupName,
        });
        groups[groupKey] = normalizeGroupRecord(record, context);
      });
    }

    let currentGroupKey = raw[CURRENT_GROUP_KEY] || null;
    let shouldPersistMigration = false;

    if (!Object.keys(groups).length && hasLegacyState(raw)) {
      const context = buildGroupContext({
        groupId: preferredContext && preferredContext.groupId,
        groupName: (preferredContext && preferredContext.groupName) || raw.groupName || 'Team',
        url: preferredContext && preferredContext.url,
      });

      groups[context.groupKey] = normalizeGroupRecord(
        {
          groupKey: context.groupKey,
          groupId: context.groupId,
          groupName: context.groupName,
          members: Array.isArray(raw.members) ? raw.members : [],
          settings: {
            excludedIds: Array.isArray(raw.snl_excludedIds) ? raw.snl_excludedIds : [],
          },
          stats: {
            memberStats: raw.snl_memberStats && typeof raw.snl_memberStats === 'object' ? raw.snl_memberStats : {},
          },
          lastScraped: typeof raw.lastScraped === 'number' ? raw.lastScraped : 0,
        },
        context
      );
      currentGroupKey = context.groupKey;
      shouldPersistMigration = true;
    }

    if (!currentGroupKey && preferredContext && preferredContext.groupKey && groups[preferredContext.groupKey]) {
      currentGroupKey = preferredContext.groupKey;
      shouldPersistMigration = true;
    }

    const snapshot = { groups, currentGroupKey };

    if (shouldPersistMigration) {
      await writeStorage({
        [ROOT_KEY]: snapshot.groups,
        [CURRENT_GROUP_KEY]: snapshot.currentGroupKey,
      });
    }

    return snapshot;
  }

  async function getGroupState(preferredContext) {
    const context = buildGroupContext(preferredContext);
    const snapshot = await getStateSnapshot(context);

    if (!snapshot.groups[context.groupKey]) {
      snapshot.groups[context.groupKey] = createEmptyGroupRecord(context);
      snapshot.currentGroupKey = context.groupKey;
      await writeStorage({
        [ROOT_KEY]: snapshot.groups,
        [CURRENT_GROUP_KEY]: snapshot.currentGroupKey,
      });
    }

    return {
      snapshot,
      context,
      group: normalizeGroupRecord(snapshot.groups[context.groupKey], context),
    };
  }

  async function updateGroupState(preferredContext, mutator) {
    const { snapshot, context, group } = await getGroupState(preferredContext);
    const draft = normalizeGroupRecord(group, context);
    const nextGroup = typeof mutator === 'function' ? mutator(draft) || draft : draft;
    const normalized = normalizeGroupRecord(nextGroup, context);
    normalized.updatedAt = Date.now();

    snapshot.groups[context.groupKey] = normalized;
    snapshot.currentGroupKey = context.groupKey;

    await writeStorage({
      [ROOT_KEY]: snapshot.groups,
      [CURRENT_GROUP_KEY]: snapshot.currentGroupKey,
    });

    return {
      snapshot,
      context,
      group: normalized,
    };
  }

  async function getCurrentGroupState() {
    const snapshot = await getStateSnapshot();
    if (!snapshot.currentGroupKey || !snapshot.groups[snapshot.currentGroupKey]) {
      return { snapshot, context: null, group: null };
    }

    const group = snapshot.groups[snapshot.currentGroupKey];
    const context = buildGroupContext({
      groupKey: snapshot.currentGroupKey,
      groupId: group.groupId,
      groupName: group.groupName,
    });

    return {
      snapshot,
      context,
      group: normalizeGroupRecord(group, context),
    };
  }

  function summarizeGroup(group) {
    const normalized = normalizeGroupRecord(group, buildGroupContext({
      groupKey: group && group.groupKey,
      groupId: group && group.groupId,
      groupName: group && group.groupName,
    }));
    const stats = normalized.stats.memberStats || {};

    let totalShown = 0;
    let totalCorrect = 0;
    Object.values(stats).forEach((value) => {
      totalShown += value.shown || 0;
      totalCorrect += value.correct || 0;
    });

    return {
      members: normalized.members.length,
      attempts: totalShown,
      accuracy: totalShown > 0 ? Math.round((totalCorrect / totalShown) * 100) : null,
    };
  }

  window.SNL_storage = {
    ROOT_KEY,
    CURRENT_GROUP_KEY,
    buildGroupContext,
    getStateSnapshot,
    getGroupState,
    updateGroupState,
    getCurrentGroupState,
    summarizeGroup,
  };
})();