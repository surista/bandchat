import { useState, useEffect, useCallback, useRef } from 'react';
import { formatDistanceToNow, addDays, parseISO, isValid } from 'date-fns';
import { useAuth } from '../../context/AuthContext';
import { useSocket } from '../../context/SocketContext';
import { useToast } from '../../context/ToastContext';
import api from '../../services/api';
import Modal from '../common/Modal';
import ConfirmDialog from '../common/ConfirmDialog';
import ErrorMessage from '../common/ErrorMessage';
import Skeleton from '../common/Skeleton';
import {
  ANSWERS,
  ANSWER_META,
  formatPollDate,
  toDayString,
  myAnswer,
  groupResponses,
  countRespondents,
  bestOptionIds,
} from '../../utils/datePoll';

const MAX_DATES = 31;

/**
 * Scheduler — propose an event with candidate dates; everyone answers
 * yes / maybe / no on each date. Mobile twin: SchedulerScreen.js.
 */
function Scheduler({ workspaceId, isAdmin = false, onCreateEvent }) {
  const { user } = useAuth();
  const { socket } = useSocket();
  const toast = useToast();
  const [polls, setPolls] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [showClosed, setShowClosed] = useState(false);
  const [showForm, setShowForm] = useState(false);
  const [editingPoll, setEditingPoll] = useState(null);
  const [deletePollId, setDeletePollId] = useState(null);
  // { poll, option } after a date is picked — offers to add it to the calendar.
  const [calendarPrompt, setCalendarPrompt] = useState(null);

  const loadPolls = useCallback(async () => {
    try {
      const data = await api.getDatePolls(workspaceId, { includeClosed: showClosed });
      setPolls(data);
      setError(null);
    } catch (err) {
      setError(err.message || 'Failed to load');
    } finally {
      setLoading(false);
    }
  }, [workspaceId, showClosed]);

  useEffect(() => { loadPolls(); }, [loadPolls]);

  // Live updates: other people's answers appear as they come in.
  useEffect(() => {
    if (!socket) return;
    const handleCreated = (poll) => {
      if (poll.workspaceId !== workspaceId) return;
      setPolls(prev => prev.some(p => p.id === poll.id) ? prev : [poll, ...prev]);
    };
    const handleUpdated = (poll) => {
      setPolls(prev => prev.map(p => p.id === poll.id ? poll : p));
    };
    const handleDeleted = ({ pollId }) => {
      setPolls(prev => prev.filter(p => p.id !== pollId));
    };
    socket.on('datePoll:created', handleCreated);
    socket.on('datePoll:updated', handleUpdated);
    socket.on('datePoll:deleted', handleDeleted);
    return () => {
      socket.off('datePoll:created', handleCreated);
      socket.off('datePoll:updated', handleUpdated);
      socket.off('datePoll:deleted', handleDeleted);
    };
  }, [socket, workspaceId]);

  const replacePoll = (poll) => setPolls(prev => prev.map(p => p.id === poll.id ? poll : p));

  const handleCreate = async (data) => {
    const created = await api.createDatePoll(workspaceId, data);
    setPolls(prev => prev.some(p => p.id === created.id) ? prev : [created, ...prev]);
    setShowForm(false);
  };

  const handleEdit = async (data) => {
    replacePoll(await api.updateDatePoll(editingPoll.id, data));
    setEditingPoll(null);
  };

  const handleAnswer = async (poll, option, answer) => {
    if (!user) return;
    // Clicking your current answer again clears it.
    const next = myAnswer(option, user.id) === answer ? null : answer;
    // Optimistic: show it immediately, reconcile with the server's copy.
    setPolls(prev => prev.map(p => p.id !== poll.id ? p : {
      ...p,
      options: p.options.map(o => o.id !== option.id ? o : {
        ...o,
        responses: [
          ...o.responses.filter(r => r.userId !== user.id),
          ...(next ? [{ userId: user.id, displayName: user.displayName, answer: next }] : []),
        ],
      }),
    }));
    try {
      replacePoll(await api.respondDatePoll(poll.id, { [option.id]: next }));
    } catch (err) {
      toast.error(err.message || 'Could not save your answer');
      loadPolls();
    }
  };

  const handleClose = async (poll, chosenOptionId = null) => {
    try {
      replacePoll(await api.closeDatePoll(poll.id, chosenOptionId));
    } catch (err) {
      toast.error(err.message || 'Could not close it');
      return;
    }
    const option = chosenOptionId ? poll.options.find(o => o.id === chosenOptionId) : null;
    if (option && onCreateEvent) setCalendarPrompt({ poll, option });
  };

  const handleReopen = async (poll) => {
    try {
      replacePoll(await api.reopenDatePoll(poll.id));
    } catch (err) {
      toast.error(err.message || 'Could not reopen it');
    }
  };

  const handleDelete = async (pollId) => {
    setDeletePollId(null);
    try {
      await api.deleteDatePoll(pollId);
      setPolls(prev => prev.filter(p => p.id !== pollId));
    } catch (err) {
      toast.error(err.message || 'Could not delete it');
    }
  };

  if (loading) {
    return (
      <div className="space-y-4 p-4">
        {Array.from({ length: 3 }).map((_, i) => <Skeleton.Card key={i} />)}
      </div>
    );
  }

  return (
    <div className="flex-1 flex flex-col bg-[var(--color-bg-primary)] min-h-0">
      {/* lg:pr-32 clears WorkspaceView's floating "Split right" button. */}
      <div className="p-4 lg:pr-32 border-b border-[var(--color-border)]">
        <div className="flex items-center justify-between gap-3 mb-3">
          <h2 className="text-xl font-bold text-[var(--color-text-primary)]">Scheduler</h2>
          <button
            onClick={() => setShowForm(true)}
            className="btn bg-green-600 hover:bg-green-700 text-white whitespace-nowrap"
          >
            + Propose Dates
          </button>
        </div>
        <label className="flex items-center gap-2 text-sm text-[var(--color-text-muted)] cursor-pointer">
          <input
            type="checkbox"
            checked={showClosed}
            onChange={(e) => setShowClosed(e.target.checked)}
            className="w-4 h-4 rounded"
          />
          Show closed
        </label>
      </div>

      <div className="flex-1 overflow-y-auto p-4">
        {error && polls.length === 0 ? (
          <ErrorMessage message={error} onRetry={loadPolls} className="py-16" />
        ) : polls.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-16 text-center">
            <div className="text-5xl mb-4">🗓️</div>
            <h3 className="text-lg font-medium text-[var(--color-text-primary)] mb-2">
              Nothing to schedule yet
            </h3>
            <p className="text-[var(--color-text-muted)] max-w-sm mb-4">
              Find a date that works for everyone. Propose a rehearsal, gig or meet-up with a few
              possible dates, and each member answers yes, maybe or no.
            </p>
            <button
              onClick={() => setShowForm(true)}
              className="btn bg-green-600 hover:bg-green-700 text-white"
            >
              + Propose Dates
            </button>
          </div>
        ) : (
          <div className="space-y-4 max-w-3xl">
            {polls.map(poll => (
              <DatePollCard
                key={poll.id}
                poll={poll}
                userId={user?.id}
                canManage={isAdmin || poll.createdBy?.id === user?.id}
                onAnswer={(option, answer) => handleAnswer(poll, option, answer)}
                onClose={(chosenOptionId) => handleClose(poll, chosenOptionId)}
                onEdit={() => setEditingPoll(poll)}
                onReopen={() => handleReopen(poll)}
                onDelete={() => setDeletePollId(poll.id)}
              />
            ))}
          </div>
        )}
      </div>

      <ConfirmDialog
        isOpen={!!calendarPrompt}
        title="Add to the calendar?"
        message={calendarPrompt ? `${formatPollDate(calendarPrompt.option.date)} is picked for "${calendarPrompt.poll.title}". Create a calendar event for it now?` : ''}
        confirmText="Create Event"
        cancelText="Not Now"
        onConfirm={() => {
          const { poll, option } = calendarPrompt;
          setCalendarPrompt(null);
          onCreateEvent({ title: poll.title, date: option.date, notes: option.note || '' });
        }}
        onCancel={() => setCalendarPrompt(null)}
      />
      {showForm && <DatePollForm onSave={handleCreate} onClose={() => setShowForm(false)} />}
      {editingPoll && <DatePollForm poll={editingPoll} onSave={handleEdit} onClose={() => setEditingPoll(null)} />}

      <ConfirmDialog
        isOpen={deletePollId !== null}
        title="Delete"
        message="Delete this and everyone's answers?"
        confirmText="Delete"
        confirmVariant="danger"
        onConfirm={() => handleDelete(deletePollId)}
        onCancel={() => setDeletePollId(null)}
      />
    </div>
  );
}

function DatePollCard({ poll, userId, canManage, onAnswer, onClose, onEdit, onReopen, onDelete }) {
  const best = poll.isClosed ? [] : bestOptionIds(poll);
  const respondents = countRespondents(poll);
  const proposer = poll.createdBy?.displayName || poll.removedCreatorName || 'Deleted User';

  return (
    <div className="bg-[var(--color-bg-secondary)] rounded-lg p-4">
      <div className="flex items-start justify-between gap-3 mb-1">
        <h4 className="font-medium text-[var(--color-text-primary)] text-lg break-words min-w-0">{poll.title}</h4>
        <div className="flex items-center gap-2 flex-shrink-0">
          {poll.isClosed && (
            <span className="text-xs bg-[var(--color-bg-tertiary)] text-[var(--color-text-secondary)] px-2 py-0.5 rounded">Closed</span>
          )}
          {canManage && (
            poll.isClosed ? (
              <button onClick={onReopen} className="text-xs text-[var(--color-text-muted)] hover:text-[var(--color-text-primary)]">
                Reopen
              </button>
            ) : (
              <>
                <button onClick={onEdit} className="text-xs text-[var(--color-text-muted)] hover:text-[var(--color-text-primary)]">
                  Edit
                </button>
                <button onClick={() => onClose(null)} className="text-xs text-[var(--color-text-muted)] hover:text-[var(--color-text-primary)]">
                  Close
                </button>
              </>
            )
          )}
          {canManage && (
            <button
              onClick={onDelete}
              className="p-1 text-[var(--color-text-muted)] hover:text-red-400"
              aria-label={`Delete ${poll.title}`}
              title="Delete"
            >
              <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
              </svg>
            </button>
          )}
        </div>
      </div>
      {poll.description && (
        <p className="text-[var(--color-text-muted)] text-sm mb-1 whitespace-pre-wrap break-words">{poll.description}</p>
      )}
      <p className="text-xs text-[var(--color-text-muted)] mb-3">
        Proposed by {proposer} • {formatDistanceToNow(new Date(poll.createdAt), { addSuffix: true })} • {respondents} answered
      </p>

      <ul className="divide-y divide-[var(--color-border)] border-t border-[var(--color-border)]">
        {poll.options.map(option => {
          const mine = myAnswer(option, userId);
          const groups = groupResponses(option);
          const isChosen = poll.chosenOptionId === option.id;
          const isBest = best.includes(option.id);
          return (
            <li key={option.id} className={`py-3 ${isChosen ? 'bg-green-600/10 -mx-4 px-4' : ''}`}>
              <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
                <div className="flex-1 min-w-[10rem]">
                  <span className="font-medium text-[var(--color-text-primary)]">{formatPollDate(option.date)}</span>
                  {option.note && <span className="text-[var(--color-text-secondary)] ml-2">{option.note}</span>}
                  {isChosen && (
                    <span className="ml-2 text-xs font-medium text-green-400 whitespace-nowrap">✓ Picked</span>
                  )}
                  {isBest && (
                    <span className="ml-2 text-xs font-medium text-yellow-400 whitespace-nowrap">★ Best so far</span>
                  )}
                </div>
                <div className="flex items-center gap-1.5" role="group" aria-label={`Your answer for ${formatPollDate(option.date)}`}>
                  {ANSWERS.map(answer => {
                    const meta = ANSWER_META[answer];
                    const selected = mine === answer;
                    return (
                      <button
                        key={answer}
                        onClick={() => onAnswer(option, answer)}
                        disabled={poll.isClosed}
                        aria-pressed={selected}
                        aria-label={`${meta.label}${selected ? ' (your answer)' : ''}, ${groups[answer].length} so far`}
                        title={meta.label}
                        style={selected ? { backgroundColor: meta.color, borderColor: meta.color } : undefined}
                        className={`min-w-[4.25rem] min-h-[36px] px-2 rounded-md border text-sm font-medium transition-colors ${
                          selected
                            ? 'text-white'
                            : 'border-[var(--color-border)] bg-[var(--color-bg-tertiary)] text-[var(--color-text-secondary)]'
                        } ${poll.isClosed ? 'cursor-default opacity-80' : selected ? '' : 'hover:text-[var(--color-text-primary)] hover:border-[var(--color-text-muted)]'}`}
                      >
                        <span aria-hidden="true">{meta.symbol}</span> {meta.label} <span className="tabular-nums">{groups[answer].length}</span>
                      </button>
                    );
                  })}
                </div>
                {canManage && !poll.isClosed && (
                  <button
                    onClick={() => onClose(option.id)}
                    className="text-xs text-blue-400 hover:text-blue-300 whitespace-nowrap"
                    title="Close this and mark this date as the one"
                  >
                    Pick this date
                  </button>
                )}
              </div>
              {(groups.YES.length > 0 || groups.MAYBE.length > 0 || groups.NO.length > 0) && (
                <div className="mt-1.5 text-xs text-[var(--color-text-muted)] flex flex-wrap gap-x-4 gap-y-0.5">
                  {ANSWERS.filter(a => groups[a].length > 0).map(a => (
                    <span key={a}>
                      <span aria-hidden="true">{ANSWER_META[a].symbol}</span>
                      <span className="sr-only">{ANSWER_META[a].label}:</span> {groups[a].join(', ')}
                    </span>
                  ))}
                </div>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}

// `poll` set = editing an existing item; rows then carry the option `id` so
// the server keeps the answers already given on that date.
function DatePollForm({ poll = null, onSave, onClose }) {
  const isEdit = !!poll;
  const [title, setTitle] = useState(poll?.title || '');
  const [description, setDescription] = useState(poll?.description || '');
  const [rows, setRows] = useState(() => (
    poll
      ? poll.options.map(o => ({ id: o.id, date: o.date, note: o.note || '', originalDate: o.date, answered: o.responses.length > 0 }))
      : [{ date: '', note: '' }, { date: '', note: '' }]
  ));
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const today = toDayString(new Date());
  const bodyRef = useRef(null);
  const scrollToEndRef = useRef(false);

  // After "+ Add date", bring the new row into view.
  useEffect(() => {
    if (!scrollToEndRef.current) return;
    scrollToEndRef.current = false;
    bodyRef.current?.scrollTo({ top: bodyRef.current.scrollHeight, behavior: 'smooth' });
  }, [rows.length]);

  const updateRow = (index, patch) => {
    setRows(prev => prev.map((row, i) => i === index ? { ...row, ...patch } : row));
  };

  const addRow = () => {
    scrollToEndRef.current = true;
    setRows(prev => {
      if (prev.length >= MAX_DATES) return prev;
      // Default the new row to the day after the last date entered.
      const last = [...prev].reverse().find(r => r.date);
      const lastDate = last ? parseISO(last.date) : null;
      const date = lastDate && isValid(lastDate) ? toDayString(addDays(lastDate, 1)) : '';
      return [...prev, { date, note: '' }];
    });
  };

  const removeRow = (index) => {
    setRows(prev => prev.length <= 1 ? prev : prev.filter((_, i) => i !== index));
  };

  // Editing: answers are lost on a date that was removed, emptied or moved.
  const answersAtRisk = isEdit && poll.options.some(o => {
    if (o.responses.length === 0) return false;
    const row = rows.find(r => r.id === o.id);
    return !row || row.date !== o.date;
  });

  const handleSubmit = async (e) => {
    e.preventDefault();
    const options = rows.filter(r => r.date).map(r => ({ ...(r.id ? { id: r.id } : {}), date: r.date, note: r.note.trim() || null }));
    if (options.length === 0) {
      setError('Add at least one date');
      return;
    }
    setLoading(true);
    setError('');
    try {
      await onSave({ title: title.trim(), description: description.trim() || null, options });
    } catch (err) {
      setError(err.message || 'Failed to save');
      setLoading(false);
      bodyRef.current?.scrollTo({ top: 0 });
    }
  };

  return (
    <Modal isOpen={true} onClose={onClose} title={isEdit ? 'Edit' : 'Propose Dates'} maxWidth="max-w-lg" className="flex flex-col">
      {/* The fields scroll; Cancel/Save stay pinned below them, so a long list
          of dates can never push the buttons off screen. */}
      <form onSubmit={handleSubmit} className="flex flex-col flex-1 min-h-0">
        <div ref={bodyRef} className="modal-body flex-1 min-h-0 overflow-y-auto space-y-4">
        {error && (
          <div role="alert" className="bg-red-900/50 border border-red-500 text-red-200 px-4 py-2 rounded-lg">
            {error}
          </div>
        )}

          <div>
            <label className="modal-label" htmlFor="date-poll-title">What is it? <span className="text-red-400">*</span></label>
            <input
              id="date-poll-title"
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              className="modal-input"
              placeholder="e.g. Extra rehearsal before the WaterLine gig"
              maxLength={200}
              required
            />
          </div>

          <div>
            <label className="modal-label" htmlFor="date-poll-description">Details (optional)</label>
            <textarea
              id="date-poll-description"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              className="modal-input"
              rows={2}
              maxLength={500}
              placeholder="Where, how long, anything people should know"
            />
          </div>

          <div>
            <span className="modal-label">Possible dates</span>
            <div className="space-y-2">
              {rows.map((row, index) => (
                <div key={index} className="flex gap-2 items-center">
                  <input
                    type="date"
                    value={row.date}
                    min={isEdit ? undefined : today}
                    onChange={(e) => updateRow(index, { date: e.target.value })}
                    className="modal-input w-[10.5rem] flex-shrink-0"
                    aria-label={`Date ${index + 1}`}
                  />
                  <input
                    type="text"
                    value={row.note}
                    onChange={(e) => updateRow(index, { note: e.target.value })}
                    className="modal-input flex-1 min-w-0"
                    placeholder="Time / note (optional)"
                    maxLength={60}
                    aria-label={`Time or note for date ${index + 1}`}
                  />
                  <button
                    type="button"
                    onClick={() => removeRow(index)}
                    disabled={rows.length <= 1}
                    className="p-2 min-w-[44px] min-h-[44px] flex items-center justify-center text-[var(--color-text-muted)] hover:text-red-400 disabled:opacity-30 disabled:hover:text-[var(--color-text-muted)]"
                    aria-label={`Remove date ${index + 1}`}
                  >
                    <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                    </svg>
                  </button>
                </div>
              ))}
            </div>
            {rows.length < MAX_DATES && (
              <button type="button" onClick={addRow} className="mt-2 text-sm text-blue-400 hover:text-blue-300">
                + Add date
              </button>
            )}
            {isEdit && answersAtRisk && (
              <p className="mt-2 text-xs text-yellow-400" role="status">
                Answers already given for a date you changed or removed will be cleared.
              </p>
            )}
          </div>
        </div>

          <div className="flex gap-2 justify-end p-4 border-t border-[var(--color-border)] flex-shrink-0">
            <button type="button" onClick={onClose} className="btn btn-secondary">
              Cancel
            </button>
            <button
              type="submit"
              disabled={loading || !title.trim()}
              className="btn bg-green-600 hover:bg-green-700 text-white"
            >
              {loading ? 'Saving...' : isEdit ? 'Save' : 'Propose'}
            </button>
          </div>
      </form>
    </Modal>
  );
}

export default Scheduler;
