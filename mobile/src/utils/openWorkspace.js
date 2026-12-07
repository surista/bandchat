/**
 * Open a workspace from outside the normal tap-through flow (notification tap,
 * deep link, home-screen quick action) and leave a clean back stack behind it:
 * [WorkspaceList, Workspace].
 *
 * `navigate('Workspace')` is not enough here. React Navigation 7 only reuses a
 * route when it is the focused one, so calling it from inside a channel pushed
 * a second Workspace on top of [WorkspaceList, Workspace, Channel]. Back from
 * that workspace then landed on the old channel instead of the workspace list.
 *
 * Existing WorkspaceList / matching Workspace routes are kept by key, so those
 * screens stay mounted and keep their scroll position and loaded data.
 *
 * Returns false when the stack could not be cleaned up — a screen with unsaved
 * edits vetoed its removal and is asking the user about it. Callers should skip
 * any follow-up navigation in that case.
 */
export function openWorkspace(nav, id, name) {
  if (!nav || !id) return false;

  const routes = nav.getRootState?.()?.routes || [];
  const list = routes.find((r) => r.name === 'WorkspaceList');
  const existing = routes.find((r) => r.name === 'Workspace' && r.params?.id === id);

  const alreadyClean =
    routes.length === 2 && routes[0] === list && routes[1] === existing;
  if (alreadyClean) return true;

  nav.reset({
    index: 1,
    routes: [
      list
        ? { key: list.key, name: list.name, params: list.params }
        : { name: 'WorkspaceList' },
      existing
        ? { key: existing.key, name: existing.name, params: existing.params }
        : { name: 'Workspace', params: { id, name: name || 'Workspace' } },
    ],
  });

  const after = nav.getRootState?.()?.routes || [];
  return after.length === 2 && after[1]?.name === 'Workspace' && after[1]?.params?.id === id;
}

export default openWorkspace;
