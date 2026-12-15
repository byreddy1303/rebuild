import { backendConfig } from '@/lib/backend-config';
import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowUpRight, Search, X } from 'lucide-react';

// Local mode shows five places in the menu; everything else is found here.
const SECTIONS: {
  to: string;
  label: string;
  group: string;
  keywords: string;
  localOnly?: boolean;
}[] = [
  {
    to: '/',
    label: backendConfig.isLocal ? 'Today' : 'Dashboard',
    group: 'Overview',
    keywords: 'home progress plan'
  },
  {
    to: '/pyq',
    label: backendConfig.isLocal ? 'Practice' : 'PYQ practice',
    group: 'Study',
    keywords: 'pyq questions previous year gate practice set'
  },
  {
    to: '/reattempts',
    label: backendConfig.isLocal ? 'Mistakes' : 'Re-attempts',
    group: backendConfig.isLocal ? 'Study' : 'Reflect',
    keywords: 're-attempts reattempt due wrong ladder review retrieval recall'
  },
  {
    to: '/tests',
    label: 'Tests',
    group: 'Study',
    keywords: 'test series mock coaching timed exam hall',
    localOnly: true
  },
  {
    to: '/tests/previous',
    label: 'Previous tests',
    group: 'Study',
    keywords:
      'past tests taken history results score accuracy debrief mock analysis summary pyq practice sets',
    localOnly: true
  },
  {
    to: '/progress',
    label: 'Progress',
    group: 'Evidence',
    keywords: 'learning results marks coverage',
    localOnly: true
  },
  {
    to: '/reattempts/debrief',
    label: 'Debrief',
    group: 'Mistakes',
    keywords: "re-attempt walkthrough explain basics similar questions today's mistakes",
    localOnly: true
  },
  {
    to: '/practice-lab',
    label: 'Practice packs',
    group: 'Mistakes',
    keywords: 'mistake repairs original exercises checks',
    localOnly: true
  },
  {
    to: '/skills',
    label: 'Skill practice and evidence',
    group: 'Mistakes',
    keywords: 'skill repairs contrast diagnosis transfer delayed',
    localOnly: true
  },
  {
    to: '/concept-review',
    label: 'Concept checks',
    group: 'Mistakes',
    keywords: 'concept recall explanation memory',
    localOnly: true
  },
  {
    to: '/mocks',
    label: 'Mock tests',
    group: 'Study',
    keywords: 'exam test mock debrief analysis'
  },
  {
    to: '/weekly-review',
    label: 'Weekly focus',
    group: 'Reflect',
    keywords: 'weekly review reflection upstream'
  },
  {
    to: '/journal',
    label: 'Journal',
    group: 'Reflect',
    keywords: 'history sessions notes reasoning'
  },
  {
    to: '/workflows',
    label: 'Saved workflows',
    group: 'Reflect',
    keywords: 'resume unfinished workflow',
    localOnly: true
  },
  {
    to: '/memory',
    label: 'Learning Memory',
    group: 'Reflect',
    keywords: 'history search evidence follow-ups'
  },
  { to: '/patterns', label: 'Patterns', group: 'Reflect', keywords: 'mistakes analysis recurring' },
  { to: '/heatmap', label: 'Heatmap', group: 'Reflect', keywords: 'topics coverage weakness' },
  {
    to: '/calibration',
    label: 'Calibration',
    group: 'Reflect',
    keywords: 'confidence accuracy sure guess'
  },
  { to: '/readiness', label: 'Readiness', group: 'Reflect', keywords: 'exam prepare progress' },
  { to: '/today', label: 'Do now', group: 'Study', keywords: 'queue next due' },
  {
    to: '/log',
    label: 'Manual logging',
    group: 'Study',
    keywords: 'record track practice session timer focus solve'
  },
  { to: '/planner', label: 'Planner', group: 'Study', keywords: 'calendar schedule plan' },
  { to: '/buddy', label: 'Buddy', group: 'Study', keywords: 'community friends study chat' },
  {
    to: '/knowledge',
    label: 'Knowledge',
    group: 'Library',
    keywords: 'sources concepts notes',
    localOnly: true
  },
  {
    to: '/learning-library',
    label: 'Saved discussions',
    group: 'Library',
    keywords: 'chatgpt conversation concept reasoning learning'
  },
  { to: '/topper-notes', label: 'Topper notes', group: 'Library', keywords: 'learn study notes' },
  {
    to: '/revision-pack',
    label: 'Revision pack',
    group: 'Library',
    keywords: 'revise mistakes review'
  },
  {
    to: '/syllabus',
    label: 'Syllabus tracker',
    group: 'Library',
    keywords: 'subjects topics coverage'
  },
  {
    to: '/trigger-drill',
    label: 'Trigger drill',
    group: 'Library',
    keywords: 'recall recognition cues practice'
  },
  { to: '/formulas', label: 'Formulas', group: 'Library', keywords: 'equations recall revision' },
  {
    to: '/capture',
    label: 'Capture a question',
    group: 'Library',
    keywords: 'screenshot add import',
    localOnly: true
  },
  {
    to: '/linear-algebra-lab',
    label: 'Linear algebra lab',
    group: 'Library',
    keywords: 'matrix vectors visual',
    localOnly: true
  },
  {
    to: '/settings',
    label: 'Settings',
    group: 'Workspace',
    keywords: 'profile account theme countdown preferences text size'
  }
];

export default function WorkspaceSearch({ open, onClose }: { open: boolean; onClose: () => void }) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState('');
  const navigate = useNavigate();
  const results = SECTIONS.filter((section) => backendConfig.isLocal || !section.localOnly).filter(
    (section) =>
      `${section.label} ${section.group} ${section.keywords}`
        .toLowerCase()
        .includes(query.trim().toLowerCase())
  );

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!open || !dialog) return;
    const previousFocus = document.activeElement as HTMLElement | null;
    const previousOverflow = document.body.style.overflow;
    setQuery('');
    dialog.showModal();
    document.body.style.overflow = 'hidden';
    inputRef.current?.focus();
    return () => {
      dialog.close();
      document.body.style.overflow = previousOverflow;
      if (previousFocus?.isConnected) previousFocus.focus();
    };
  }, [open]);

  function go(to: string) {
    onClose();
    navigate(to);
  }
  function handleKeyDown(event: KeyboardEvent<HTMLDialogElement>) {
    if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;
    event.preventDefault();
    const entries = Array.from(
      dialogRef.current?.querySelectorAll<HTMLButtonElement>('[data-search-result]') ?? []
    );
    if (!entries.length) return;
    const index = entries.indexOf(document.activeElement as HTMLButtonElement);
    const next =
      event.key === 'ArrowDown'
        ? (index + 1) % entries.length
        : index <= 0
          ? entries.length - 1
          : index - 1;
    entries[next]?.focus();
  }
  return (
    <dialog
      ref={dialogRef}
      className="workspace-search-dialog"
      aria-labelledby="workspace-search-title"
      onCancel={onClose}
      onKeyDown={handleKeyDown}
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div className="workspace-search-panel">
        <div className="workspace-search-heading">
          <div>
            <h2 id="workspace-search-title">Find your next step</h2>
            <p>Search every section of your workspace.</p>
          </div>
          <button
            type="button"
            className="workspace-icon-button"
            onClick={onClose}
            aria-label="Close search"
          >
            <X size={18} aria-hidden />
          </button>
        </div>
        <label className="workspace-search-field">
          <Search size={19} aria-hidden />
          <input
            ref={inputRef}
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Try “mistakes”, “formulas” or “planner”"
            aria-label="Search sections"
            onKeyDown={(event) => {
              if (event.key === 'Enter' && results[0]) {
                event.preventDefault();
                go(results[0].to);
              }
            }}
          />
          <kbd>Esc</kbd>
        </label>
        <div className="workspace-search-results" aria-label="Search results">
          {results.length ? (
            results.map((section) => (
              <button
                type="button"
                data-search-result
                key={section.to}
                onClick={() => go(section.to)}
              >
                <span>
                  <strong>{section.label}</strong>
                  <small>{section.group}</small>
                </span>
                <ArrowUpRight size={16} aria-hidden />
              </button>
            ))
          ) : (
            <p className="workspace-search-empty">
              No sections match “{query}”. Try a subject or another section name.
            </p>
          )}
        </div>
        <p className="workspace-search-help">
          <span>
            <kbd>↑</kbd> <kbd>↓</kbd> to move
          </span>
          <span>
            <kbd>Enter</kbd> to open
          </span>
          <span aria-live="polite">{results.length} sections</span>
        </p>
      </div>
    </dialog>
  );
}
