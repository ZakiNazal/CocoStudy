import { useEffect, useRef, useState } from 'react';
import { useGSAP } from '@gsap/react';
import {
  ChevronDown,
  ChevronRight,
  FolderPlus,
  Library,
  Moon,
  MoreHorizontal,
  Plus,
  Search,
  Settings,
  Sun,
  Trash2,
  X,
} from 'lucide-react';
import { gsap, DUR, EASE, STAGGER, shouldAnimate } from '../../lib/motion';
import { setMastery } from '../../lib/mastery';
import { isDue } from '../../lib/srs';
import { groupSets, MAX_FOLDER_NAME } from '../../lib/folders';
import { nextTheme, normalizeTheme, type Theme } from '../../lib/theme';
import MasteryBar from '../ui/MasteryBar';
import type { Folder, StudySet } from '../../types';

interface SidebarProps {
  sets: StudySet[];
  folders: Folder[];
  activeSetId: string | null;
  onSelectSet: (id: string) => void;
  onNewSet: () => void;
  onCloseNav?: () => void;
  onOpenSettings: () => void;
  onCreateFolder: (name: string) => void;
  onRenameFolder: (id: string, name: string) => void;
  onDeleteFolder: (id: string) => void;
  onDeleteSet: (id: string) => void;
  onMoveSet: (setId: string, folderId: string | null) => void;
  theme: Theme;
  onChangeTheme: (theme: Theme) => void;
}

/** The two footer controls read as one pair, so they share a face. */
const footerButton =
  'flex h-11 items-center gap-2.5 rounded-[12px] border border-[var(--rule)] text-sm text-[var(--ink-2)] transition-colors duration-150 hover:border-[var(--accent-line)] hover:text-[var(--accent)] md:h-9';

/** The name field used for both creating and renaming, so they read alike. */
const nameInput =
  'h-8 w-full rounded-[10px] border border-[var(--accent)] bg-[var(--paper-2)] px-2.5 text-xs text-[var(--ink)] focus:outline-none';

const menuItem =
  'flex w-full items-center gap-2 rounded-[8px] px-2.5 py-1.5 text-left text-xs text-[var(--ink-2)] transition-colors duration-100 hover:bg-[var(--paper-3)] hover:text-[var(--ink)]';

const dangerMenuItem =
  'flex w-full items-center gap-2 rounded-[8px] px-2.5 py-1.5 text-left text-xs text-[var(--pink-ink)] transition-colors duration-100 hover:bg-[var(--pink-wash)]';

function dueCount(set: StudySet, now: Date): number {
  return set.flashcards.filter(c => isDue(c.srs, now)).length;
}

export default function Sidebar({
  sets,
  folders,
  activeSetId,
  onSelectSet,
  onNewSet,
  onCloseNav,
  onOpenSettings,
  onCreateFolder,
  onRenameFolder,
  onDeleteFolder,
  onDeleteSet,
  onMoveSet,
  theme,
  onChangeTheme,
}: SidebarProps) {
  const [query, setQuery] = useState('');
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set());
  const [creating, setCreating] = useState(false);
  const [draft, setDraft] = useState('');
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [folderMenu, setFolderMenu] = useState<string | null>(null);
  const [setMenu, setSetMenu] = useState<string | null>(null);
  const [dropTarget, setDropTarget] = useState<string | null>(null);
  const root = useRef<HTMLDivElement>(null);
  const now = new Date();

  const searching = query.trim().length > 0;
  const filtered = sets.filter(s => s.title.toLowerCase().includes(query.toLowerCase()));
  const totalDue = sets.reduce((sum, s) => sum + dueCount(s, now), 0);
  // The icon names the palette you would switch to, the way a light switch
  // shows its destination rather than the room you are standing in.
  const dark = normalizeTheme(theme) === 'dark';

  // A search cuts across the shelves, so its results are one flat list. Filing
  // stays put — the groups come back the moment the field is cleared.
  const groups = groupSets(sets, folders);

  // Escape backs out of whatever is open. The ref is what keeps the blur that
  // follows an unmounting input from committing the name you just abandoned.
  const cancelled = useRef(false);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      cancelled.current = true;
      setCreating(false);
      setRenamingId(null);
      setDraft('');
      setFolderMenu(null);
      setSetMenu(null);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  useGSAP(
    () => {
      if (!shouldAnimate()) return;
      gsap.from('[data-row]', {
        opacity: 0,
        x: -8,
        duration: DUR.base,
        ease: EASE.out,
        stagger: STAGGER.micro,
        clearProps: 'transform,opacity',
      });
    },
    { scope: root, dependencies: [sets.length, folders.length] },
  );

  const closeMenus = () => {
    setFolderMenu(null);
    setSetMenu(null);
  };

  const toggle = (id: string) =>
    setCollapsed(current => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  const commitNew = () => {
    if (!cancelled.current) onCreateFolder(draft);
    setDraft('');
    setCreating(false);
  };

  const commitRename = (id: string) => {
    if (!cancelled.current) onRenameFolder(id, draft);
    setDraft('');
    setRenamingId(null);
  };

  /** The destinations a set can be filed under, minus where it already sits. */
  const destinations = (set: StudySet) => [
    ...folders.filter(f => f.id !== set.folderId),
    ...(set.folderId ? [null] : []),
  ];

  function renderSet(set: StudySet) {
    const active = set.id === activeSetId;
    const due = dueCount(set, now);
    const mastery = Math.round(setMastery(set.flashcards) * 100);
    const open = setMenu === set.id;

    return (
      <div
        key={set.id}
        data-row
        draggable
        onDragStart={e => {
          e.dataTransfer.setData('text/plain', set.id);
          e.dataTransfer.effectAllowed = 'move';
        }}
        onDragEnd={() => setDropTarget(null)}
        className={`group relative rounded-[12px] border transition-colors duration-150 ${
          open ? 'z-30' : ''
        } ${
          active
            ? 'border-[color-mix(in_srgb,var(--accent)_25%,var(--rule))] bg-[var(--accent-wash)]'
            : 'border-[var(--rule)] bg-[var(--paper)] hover:border-[var(--accent-line)]'
        }`}
      >

        <button
          onClick={() => onSelectSet(set.id)}
          aria-current={active ? 'true' : undefined}
          className="block w-full px-3 py-3 pr-9 text-left"
        >
          <div className="flex items-start justify-between gap-2">
            <span className="line-clamp-2 text-[0.8125rem] leading-[1.35] text-[var(--ink)]">
              {set.title}
            </span>
            {due > 0 && (
              <span className="numeral shrink-0 rounded-full bg-[var(--due-wash)] px-1.5 text-2xs leading-[1.4] text-[var(--due-ink)]">
                {due}
              </span>
            )}
          </div>

          <div className="mt-1.5 text-xs text-[var(--ink-2)]">
            {set.flashcards.length} cards · {mastery}%
          </div>

          <MasteryBar cards={set.flashcards} height={5} className="mt-2" />
        </button>

        {/*
         * Filing is a drag on a desktop and this menu is the shortcut. On a
         * touch screen there is no drag and no hover to reveal the menu with,
         * so it was the only way in and it was invisible: folders could be made
         * on a phone but never filled. It stays out until the pointer arrives.
         */}
        <button
          onClick={() => setSetMenu(open ? null : set.id)}
          aria-label={`File “${set.title}” in a folder`}
          aria-expanded={open}
          className={`absolute right-1 top-1.5 flex h-8 w-8 items-center justify-center rounded-[8px] text-[var(--ink-3)] transition-opacity duration-150 hover:bg-[var(--paper-2)] hover:text-[var(--ink)] focus:opacity-100 ${
            open ? 'opacity-100' : 'opacity-100 md:opacity-0 md:group-hover:opacity-100'
          }`}
        >
          <MoreHorizontal size={16} />
        </button>

        {open && (
          <>
            <button
              aria-label="Close menu"
              onClick={closeMenus}
              className="fixed inset-0 z-40 cursor-default"
            />
            <div className="absolute right-2 top-9 z-50 w-48 rounded-[14px] border border-[var(--rule)] bg-[var(--paper-2)] p-1 shadow-xl">
              <p className="label px-2.5 py-1">Move to</p>
              {destinations(set).map(folder => (
                <button
                  key={folder?.id ?? 'unfiled'}
                  onClick={() => {
                    onMoveSet(set.id, folder?.id ?? null);
                    closeMenus();
                  }}
                  className={menuItem}
                >
                  <span className="truncate">{folder ? folder.name : 'Unfiled'}</span>
                </button>
              ))}
              {destinations(set).length === 0 && (
                <p className="px-3 py-1.5 text-2xs text-[var(--ink-3)]">
                  No folders yet.
                </p>
              )}
              <div className="my-1 border-t border-[var(--rule)]" />
              <button
                onClick={() => {
                  onDeleteSet(set.id);
                  closeMenus();
                }}
                className={dangerMenuItem}
              >
                <Trash2 size={13} />
                <span>Delete</span>
              </button>
            </div>
          </>
        )}
      </div>
    );
  }

  function renderGroup(folder: Folder | null, groupSetsList: StudySet[]) {
    const id = folder?.id ?? 'unfiled';
    const shut = collapsed.has(id);
    const open = folderMenu === id;
    const over = dropTarget === id;

    return (
      <section key={id}>
        <div
          onDragOver={e => {
            e.preventDefault();
            e.dataTransfer.dropEffect = 'move';
            setDropTarget(id);
          }}
          onDragLeave={() => setDropTarget(current => (current === id ? null : current))}
          onDrop={e => {
            e.preventDefault();
            const setId = e.dataTransfer.getData('text/plain');
            if (setId) onMoveSet(setId, folder?.id ?? null);
            setDropTarget(null);
          }}
          className={`relative flex items-center gap-1.5 rounded-[10px] px-1.5 py-1 transition-colors duration-150 ${
            open ? 'z-30' : ''
          } ${over ? 'bg-[var(--accent-wash)]' : ''}`}
        >
          {renamingId === id && folder ? (
            <input
              autoFocus
              value={draft}
              maxLength={MAX_FOLDER_NAME}
              onChange={e => setDraft(e.target.value)}
              onBlur={() => commitRename(folder.id)}
              onKeyDown={e => e.key === 'Enter' && commitRename(folder.id)}
              aria-label="Folder name"
              className={nameInput}
            />
          ) : (
            <>
              <button
                onClick={() => toggle(id)}
                aria-expanded={!shut}
                className="-my-1.5 flex min-w-0 flex-1 items-center gap-1.5 py-3 text-left"
              >
                {shut ? (
                  <ChevronRight size={13} className="shrink-0 text-[var(--ink-3)]" />
                ) : (
                  <ChevronDown size={13} className="shrink-0 text-[var(--ink-3)]" />
                )}
                <span className="label truncate text-[var(--ink-2)]">{folder ? folder.name : 'Unfiled'}</span>
                <span className="numeral ml-auto pl-2 text-2xs text-[var(--ink-3)]">
                  {groupSetsList.length}
                </span>
              </button>

              {folder && (
                <button
                  onClick={() => setFolderMenu(open ? null : id)}
                  aria-label={`Options for “${folder.name}”`}
                  aria-expanded={open}
                  className="-my-2 -mr-1 flex h-9 w-9 shrink-0 items-center justify-center rounded-[10px] text-[var(--ink-3)] hover:bg-[var(--paper-3)] hover:text-[var(--ink)]"
                >
                  <MoreHorizontal size={15} />
                </button>
              )}
            </>
          )}

          {open && folder && (
            <>
              <button
                aria-label="Close menu"
                onClick={closeMenus}
                className="fixed inset-0 z-40 cursor-default"
              />
              <div className="absolute right-2 top-7 z-50 w-40 rounded-[14px] border border-[var(--rule)] bg-[var(--paper-2)] p-1 shadow-xl">
                <button
                  onClick={() => {
                    cancelled.current = false;
                    setDraft(folder.name);
                    setRenamingId(id);
                    closeMenus();
                  }}
                  className={menuItem}
                >
                  Rename
                </button>
                <button
                  onClick={() => {
                    onDeleteFolder(folder.id);
                    closeMenus();
                  }}
                  className={dangerMenuItem}
                >
                  <Trash2 size={13} />
                  <span>Delete</span>
                </button>
              </div>
            </>
          )}
        </div>

        {!shut &&
          (groupSetsList.length > 0 ? (
            <div className="mt-1.5 space-y-2">{groupSetsList.map(renderSet)}</div>
          ) : (
            <p className="px-2 py-2 text-xs text-[var(--ink-3)]">
              {folder ? 'Drag a set here to file it.' : 'Everything is filed.'}
            </p>
          ))}
      </section>
    );
  }

  return (
    <div
      ref={root}
      // Narrow phones keep a strip of the page showing, so there is always
      // something to tap to dismiss the drawer.
      className="flex h-full w-[min(80vw,16rem)] flex-col border-r border-[var(--rule)] bg-[var(--paper-2)] md:w-64"
    >
      {/* Masthead */}
      <div className="px-[1.125rem] pb-5 pt-[1.375rem]">
        <div className="flex items-center gap-2.5">
          <img src="/mark.png" alt="" className="h-9 w-9 shrink-0" />
          <h1 className="display text-[1.375rem] leading-none text-[var(--ink)]">CocoStudy</h1>
          {onCloseNav && (
            <button
              onClick={onCloseNav}
              aria-label="Close library"
              className="-mr-2 ml-auto flex h-10 w-10 shrink-0 items-center justify-center rounded-[10px] text-[var(--ink-3)] transition-colors hover:bg-[var(--paper-3)] hover:text-[var(--ink)] md:hidden"
            >
              <X size={18} />
            </button>
          )}
        </div>

        {/* Actions */}
        <div className="mt-6 space-y-2.5">
          <button
            onClick={onNewSet}
            className="flex h-12 w-full items-center justify-center gap-2 rounded-[10px] bg-[var(--accent-fill)] text-sm text-white transition-[background-color,transform] duration-150 hover:bg-[var(--accent-fill-hover)] active:scale-[0.98] md:h-11"
          >
            <Plus size={17} strokeWidth={2.25} />
            <span>New study set</span>
          </button>

          <div className="relative">
            <Search
              size={16}
              className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[var(--ink-2)]"
            />
            <input
              type="search"
              value={query}
              onChange={e => setQuery(e.target.value)}
              placeholder="Search sets"
              aria-label="Search your library"
              className="h-11 w-full rounded-[10px] border border-[var(--rule)] bg-[var(--paper)] pl-9 pr-3 text-[0.8125rem] text-[var(--ink)] placeholder:text-[var(--ink-2)] focus:border-[var(--accent)] focus:outline-none md:h-10"
            />
          </div>
        </div>
      </div>

      {/* Library */}
      <div className="flex items-center justify-between gap-2 px-[1.125rem] pb-2.5">
        <div className="flex min-w-0 items-center gap-2 text-[var(--ink)]">
          <Library size={17} className="shrink-0" />
          <span className="text-sm">Library</span>
          <span className="numeral text-xs text-[var(--ink-3)]">{sets.length}</span>
        </div>
        <div className="flex shrink-0 items-center gap-1.5">
          {totalDue > 0 && (
            <span
              className="numeral shrink-0 whitespace-nowrap rounded-full bg-[var(--due-wash)] px-2 py-0.5 text-xs text-[var(--due-ink)]"
              title={`${totalDue} cards due for review`}
            >
              {totalDue} due
            </span>
          )}
          <button
            onClick={() => {
              cancelled.current = false;
              setDraft('');
              setCreating(true);
            }}
            aria-label="New folder"
            title="New folder"
            className="-my-2 flex h-9 w-9 items-center justify-center rounded-[10px] text-[var(--ink-2)] hover:bg-[var(--paper-3)] hover:text-[var(--ink)]"
          >
            <FolderPlus size={16} />
          </button>
        </div>
      </div>

      {creating && (
        <div className="px-[1.125rem] pb-2">
          <input
            autoFocus
            value={draft}
            maxLength={MAX_FOLDER_NAME}
            placeholder="Folder name"
            onChange={e => setDraft(e.target.value)}
            onBlur={commitNew}
            onKeyDown={e => e.key === 'Enter' && commitNew()}
            aria-label="New folder name"
            className={nameInput}
          />
        </div>
      )}

      <nav className="flex-1 space-y-2 overflow-y-auto px-[1.125rem] pb-3" aria-label="Study sets">
        {sets.length === 0 ? (
          <div className="rounded-[12px] border border-dashed border-[var(--rule)] px-3 py-5">
            <p className="text-sm text-[var(--ink)]">Nothing here yet.</p>
            <p className="mt-1 text-xs text-[var(--ink-2)]">
              Drop in a lecture or paste your notes to start a set.
            </p>
          </div>
        ) : searching ? (
          filtered.length === 0 ? (
            <p className="px-1 py-6 text-sm text-[var(--ink-3)]">No sets match “{query}”.</p>
          ) : (
            filtered.map(renderSet)
          )
        ) : folders.length === 0 ? (
          // One shelf needs no label. Folders only appear once you make one.
          sets.map(renderSet)
        ) : (
          groups.map(g => renderGroup(g.folder, g.sets))
        )}

        {sets.length > 0 && (
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 px-0.5 pt-1" aria-hidden="true">
            {(
              [
                ['Learning', 'var(--pink-ink)'],
                ['Reviewing', 'var(--yellow-ink)'],
                ['Mastered', 'var(--green-ink)'],
              ] as const
            ).map(([label, color]) => (
              <span key={label} className="flex items-center gap-1 text-2xs text-[var(--ink-2)]">
                <span className="h-1.5 w-1.5 rounded-full" style={{ background: color }} />
                {label}
              </span>
            ))}
          </div>
        )}
      </nav>

      <div className="pb-safe [--pb-base:1.375rem] flex items-center gap-2 px-[1.125rem] pt-3">
        <button onClick={onOpenSettings} className={`${footerButton} px-4`}>
          <Settings size={15} />
          Settings
        </button>

        <button
          onClick={() => onChangeTheme(nextTheme(theme))}
          title={dark ? 'Switch to light mode' : 'Switch to dark mode'}
          aria-label={dark ? 'Switch to light mode' : 'Switch to dark mode'}
          className={`${footerButton} ml-auto w-11 justify-center md:w-9`}
        >
          {dark ? <Sun size={15} /> : <Moon size={15} />}
        </button>
      </div>
    </div>
  );
}
