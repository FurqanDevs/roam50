import React, { useState, useRef, useEffect, useCallback } from 'react';
import {
  X,
  Bug,
  Lightbulb,
  MapPin,
  Send,
  Info,
  RefreshCw,
  WifiOff,
  AlertCircle,
  ChevronDown,
} from 'lucide-react';
import { Roam50Mark } from './Roam50Logo';
import { useDialogModal } from '../hooks/useDialogModal';
import {
  FEEDBACK_MIN_MESSAGE_LENGTH,
  FEEDBACK_MAX_MESSAGE_LENGTH,
  FEEDBACK_MAX_EMAIL_LENGTH,
  FEEDBACK_EMAIL_REGEX,
  countCodePoints,
  sliceCodePoints,
  getFeedbackContext,
} from '../lib/feedbackContext';
import { submitUserFeedback } from '../lib/supabase';

const CATEGORY_OPTIONS = [
  {
    id: 'bug',
    label: 'Bug',
    icon: Bug,
    placeholder: "What happened, and what did you expect? (e.g., 'Tapped Yosemite on iPhone and the stamp didn't save')",
  },
  {
    id: 'idea',
    label: 'Idea',
    icon: Lightbulb,
    placeholder: 'What would make Roam50 more helpful for tracking your 50 states, 63 parks, or 50 cities?',
  },
  {
    id: 'data',
    label: 'Data Fix',
    icon: MapPin,
    placeholder: 'Which state, park, or city needs a fix—and what should it say? (e.g., gateway airport, hike name, or metro spelling)',
  },
];

const APP_AREA_OPTIONS = [
  { value: 'states', label: '50 States' },
  { value: 'parks', label: '63 Parks' },
  { value: 'cities', label: 'Top 50 Cities' },
  { value: 'leaderboard', label: 'Explorers' },
  { value: 'optimizer', label: 'Trip Optimizer' },
  { value: 'profile', label: 'Profile & Sync' },
  { value: 'other', label: 'Other' },
];

const VALID_APP_AREAS = new Set(APP_AREA_OPTIONS.map((opt) => opt.value));
const AMBER_ERROR_CODES = new Set(['OFFLINE', 'COOLDOWN', 'RATE_LIMITED', 'TIMEOUT']);

function defaultErrorCopy(code) {
  switch (code) {
    case 'OFFLINE':
      return 'You appear to be offline. Your draft is safe here—reconnect and tap Try Again.';
    case 'TIMEOUT':
      return 'This is taking longer than expected. Your draft is safe—check your connection and tap Try Again.';
    case 'COOLDOWN':
      return 'Please wait a few seconds before sending another note. Your draft is safe here.';
    case 'RATE_LIMITED':
      return 'You’ve sent a few notes recently—please wait a bit before sending another. Your draft is still here.';
    case 'NOT_CONFIGURED':
      return 'Feedback submission isn’t configured in this local build yet. Your draft is preserved.';
    case 'NETWORK_ERROR':
      return 'Could not reach Roam50 right now. Check your connection and tap Try Again.';
    default:
      return 'Could not send your feedback just now. Your draft is safe—please try again in a moment.';
  }
}

export default function FeedbackModal({
  isOpen,
  onClose,
  onSuccess,
  activeTab,
  isCloudMode,
  syncStatus,
  userEmail,
  draft,
  onDraftChange,
  onResetDraft,
  fallbackFocusRef,
}) {
  const [submitting, setSubmitting] = useState(false);
  const [honeypot, setHoneypot] = useState('');
  const [validationError, setValidationError] = useState(null); // { field: 'message' | 'email', text: string }
  const [submitError, setSubmitError] = useState(null); // { code: string, text: string }

  const dialogRef = useRef(null);
  const closeBtnRef = useRef(null);
  const textareaRef = useRef(null);
  const emailRef = useRef(null);
  const wasOpenRef = useRef(false);
  const submittingRef = useRef(false);

  const handleRequestClose = useCallback(() => {
    if (submittingRef.current) return;
    onClose();
  }, [onClose]);

  useDialogModal({
    isOpen,
    onClose: handleRequestClose,
    dialogRef,
    initialFocusRef: closeBtnRef,
    fallbackFocusRef,
    preventEscape: submitting,
  });

  // Auto-select appArea from current activeTab whenever opening with an empty, untouched draft
  useEffect(() => {
    if (isOpen && !wasOpenRef.current) {
      setValidationError(null);
      setSubmitError(null);
      if (!draft.areaManuallyChosen && !draft.message.trim()) {
        const mappedArea = VALID_APP_AREAS.has(activeTab) ? activeTab : 'other';
        if (draft.appArea !== mappedArea) {
          onDraftChange((prev) => ({ ...prev, appArea: mappedArea }));
        }
      }
    }
    wasOpenRef.current = isOpen;
  }, [isOpen, activeTab, draft.areaManuallyChosen, draft.message, draft.appArea, onDraftChange]);

  const activeCategory =
    CATEGORY_OPTIONS.find((opt) => opt.id === draft.category) || CATEGORY_OPTIONS[0];
  const messageLength = countCodePoints(draft.message);

  const counterColorClass =
    validationError?.field === 'message' || messageLength >= FEEDBACK_MAX_MESSAGE_LENGTH
      ? 'text-red-700 font-semibold'
      : messageLength >= 1350
      ? 'text-[#B45309] font-semibold'
      : 'text-[#1F2933]/60';

  const submitFeedback = useCallback(async () => {
    if (submittingRef.current) return;

    const trimmedMessage = draft.message.trim();
    if (countCodePoints(trimmedMessage) < FEEDBACK_MIN_MESSAGE_LENGTH) {
      setValidationError({
        field: 'message',
        text: `Please share at least ${FEEDBACK_MIN_MESSAGE_LENGTH} characters so we have enough context to help.`,
      });
      setSubmitError(null);
      textareaRef.current?.focus();
      return;
    }

    let allowContact = false;
    let replyEmail = null;

    if (isCloudMode) {
      allowContact = Boolean(draft.allowContact && userEmail);
      replyEmail = allowContact ? userEmail : null;
    } else {
      const trimmedEmail = draft.demoReplyEmail.trim();
      if (trimmedEmail) {
        if (trimmedEmail.length > FEEDBACK_MAX_EMAIL_LENGTH || !FEEDBACK_EMAIL_REGEX.test(trimmedEmail)) {
          setValidationError({
            field: 'email',
            text: 'Please enter a valid email address, or leave this blank to send anonymously.',
          });
          setSubmitError(null);
          emailRef.current?.focus();
          return;
        }
        allowContact = true;
        replyEmail = trimmedEmail;
      }
    }

    submittingRef.current = true;
    setValidationError(null);
    setSubmitError(null);
    setSubmitting(true);

    try {
      const context = getFeedbackContext({
        currentTab: activeTab,
        authMode: isCloudMode ? 'cloud' : 'demo',
        syncStatus: isCloudMode ? syncStatus : 'demo',
      });
      const res = await submitUserFeedback({
        category: draft.category,
        appArea: draft.appArea,
        message: trimmedMessage,
        allowContact,
        replyEmail,
        honeypot,
        context,
      });

      if (res?.ok) {
        const sentCategory = draft.category;
        setHoneypot('');
        setValidationError(null);
        setSubmitError(null);
        onResetDraft();
        onClose();
        onSuccess?.(sentCategory);
        return;
      }

      const code = res?.code || 'SUBMIT_ERROR';
      if (code === 'VALIDATION_ERROR' && res?.field === 'message') {
        setValidationError({
          field: 'message',
          text: res.message || `Please share at least ${FEEDBACK_MIN_MESSAGE_LENGTH} characters so we have enough context to help.`,
        });
        setSubmitError(null);
        textareaRef.current?.focus();
        return;
      }
      if (code === 'VALIDATION_ERROR' && res?.field === 'replyEmail' && !isCloudMode) {
        setValidationError({
          field: 'email',
          text: res.message || 'Please enter a valid email address, or leave this blank to send anonymously.',
        });
        setSubmitError(null);
        emailRef.current?.focus();
        return;
      }

      setSubmitError({
        code,
        text: res?.message || defaultErrorCopy(code),
      });
    } catch {
      setSubmitError({
        code: 'NETWORK_ERROR',
        text: defaultErrorCopy('NETWORK_ERROR'),
      });
    } finally {
      submittingRef.current = false;
      setSubmitting(false);
    }
  }, [
    draft,
    isCloudMode,
    userEmail,
    activeTab,
    syncStatus,
    honeypot,
    onResetDraft,
    onClose,
    onSuccess,
  ]);

  const handleFormSubmit = (e) => {
    e.preventDefault();
    submitFeedback();
  };

  const handleTextareaKeyDown = (e) => {
    if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
      e.preventDefault();
      submitFeedback();
    }
  };

  if (!isOpen) return null;

  const isAmberError = submitError && AMBER_ERROR_CODES.has(submitError.code);

  return (
    <div
      className="fixed inset-0 z-50 bg-black/45 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4"
      onClick={handleRequestClose}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="feedback-modal-title"
        className="w-full sm:max-w-lg max-h-[90vh] supports-[height:90dvh]:max-h-[90dvh] overflow-y-auto overscroll-contain bg-white rounded-t-3xl sm:rounded-3xl p-5 sm:p-6 pb-modal-safe space-y-4 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="w-10 h-1 rounded-full bg-[#1B4332]/20 mx-auto -mt-1 sm:hidden" aria-hidden="true" />

        {/* Header */}
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-widest text-[#C85A32] flex items-center gap-1.5">
              <Roam50Mark size={16} tone="default" simplified /> Field Feedback
            </p>
            <h3 id="feedback-modal-title" className="font-serif text-2xl font-bold text-[#1B4332] mt-0.5">
              Help Improve Roam50
            </h3>
          </div>
          <button
            ref={closeBtnRef}
            type="button"
            disabled={submitting}
            onClick={handleRequestClose}
            aria-label="Close feedback form"
            className="w-11 h-11 rounded-full bg-[#FAF8F5] text-[#1B4332] hover:bg-[#1B4332]/10 disabled:opacity-50 flex items-center justify-center shrink-0 transition focus:outline-none focus:ring-2 focus:ring-[#1B4332]"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        <form onSubmit={handleFormSubmit} noValidate className="space-y-4">
          {/* Category Pills */}
          <div>
            <span
              id="feedback-category-label"
              className="block text-[11px] font-semibold uppercase tracking-wider text-[#1B4332]/75 mb-1.5"
            >
              What kind of note is this?
            </span>
            <div role="group" aria-labelledby="feedback-category-label" className="grid grid-cols-3 gap-2">
              {CATEGORY_OPTIONS.map((opt) => {
                const Icon = opt.icon;
                const active = draft.category === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    disabled={submitting}
                    aria-pressed={active}
                    onClick={() => {
                      onDraftChange((prev) => ({ ...prev, category: opt.id }));
                      if (submitError) setSubmitError(null);
                    }}
                    className={`min-h-[44px] px-2.5 py-2.5 rounded-xl text-xs font-semibold border transition flex items-center justify-center gap-1.5 disabled:opacity-60 focus:outline-none focus:ring-2 focus:ring-[#1B4332] focus:ring-offset-1 ${
                      active
                        ? 'bg-[#1B4332] text-white border-[#1B4332] shadow-sm'
                        : 'bg-[#FAF8F5] text-[#1B4332] border-[#1B4332]/15 hover:border-[#C85A32]'
                    }`}
                  >
                    <Icon
                      className={`w-4 h-4 shrink-0 ${active ? 'text-[#D4A373]' : 'text-[#C85A32]'}`}
                      aria-hidden="true"
                    />
                    <span>{opt.label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Details Textarea */}
          <div>
            <div className="flex items-baseline justify-between gap-2 mb-1.5">
              <label
                htmlFor="feedback-message"
                className="block text-[11px] font-semibold uppercase tracking-wider text-[#1B4332]/75"
              >
                Details <span className="text-[#C85A32]" aria-hidden="true">*</span>
              </label>
              <span
                id="feedback-message-counter"
                className={`text-[11px] tabular-nums ${counterColorClass}`}
              >
                {messageLength.toLocaleString()} / {FEEDBACK_MAX_MESSAGE_LENGTH.toLocaleString()}
              </span>
            </div>
            <textarea
              ref={textareaRef}
              id="feedback-message"
              rows={4}
              disabled={submitting}
              value={draft.message}
              onChange={(e) => {
                const next = sliceCodePoints(e.target.value, FEEDBACK_MAX_MESSAGE_LENGTH);
                onDraftChange((prev) => ({ ...prev, message: next }));
                if (
                  validationError?.field === 'message' &&
                  countCodePoints(next.trim()) >= FEEDBACK_MIN_MESSAGE_LENGTH
                ) {
                  setValidationError(null);
                }
                if (submitError) setSubmitError(null);
              }}
              onKeyDown={handleTextareaKeyDown}
              placeholder={activeCategory.placeholder}
              aria-invalid={validationError?.field === 'message'}
              aria-describedby={
                validationError?.field === 'message'
                  ? 'feedback-message-error feedback-message-counter'
                  : 'feedback-message-counter'
              }
              className={`w-full min-h-[116px] p-3.5 rounded-2xl bg-[#FAF8F5] border text-base sm:text-sm text-[#1F2933] placeholder:text-[#1F2933]/45 leading-relaxed focus:outline-none focus:ring-2 disabled:opacity-60 resize-y transition ${
                validationError?.field === 'message'
                  ? 'border-red-500 bg-red-50/30 focus:ring-red-600'
                  : 'border-[#1B4332]/15 focus:ring-[#1B4332]'
              }`}
            />
            {validationError?.field === 'message' && (
              <p
                id="feedback-message-error"
                role="alert"
                className="text-xs font-medium text-red-700 mt-1.5"
              >
                {validationError.text}
              </p>
            )}
          </div>

          {/* Hidden Honeypot Field (excluded from tab order, assistive tech & password-manager autofill) */}
          <div className="sr-only pointer-events-none select-none" aria-hidden="true">
            <label htmlFor="feedback-hp-token">Leave this field blank</label>
            <input
              id="feedback-hp-token"
              name="roam50_hp_token"
              type="text"
              tabIndex={-1}
              autoComplete="off"
              data-1p-ignore="true"
              data-lpignore="true"
              data-bwignore="true"
              data-form-type="other"
              value={honeypot}
              onChange={(e) => setHoneypot(e.target.value)}
            />
          </div>

          {/* App Area Select */}
          <div>
            <div className="flex items-center justify-between gap-2 mb-1.5">
              <label
                htmlFor="feedback-app-area"
                className="block text-[11px] font-semibold uppercase tracking-wider text-[#1B4332]/75"
              >
                App Area
              </label>
              {!draft.areaManuallyChosen && (
                <span className="text-[11px] text-[#1B4332]/65">Auto-selected</span>
              )}
            </div>
            <div className="relative">
              <select
                id="feedback-app-area"
                disabled={submitting}
                value={draft.appArea}
                onChange={(e) =>
                  onDraftChange((prev) => ({
                    ...prev,
                    appArea: e.target.value,
                    areaManuallyChosen: true,
                  }))
                }
                className="w-full min-h-[44px] pl-3.5 pr-10 py-2.5 rounded-xl bg-[#FAF8F5] border border-[#1B4332]/15 text-base sm:text-sm font-medium text-[#1B4332] appearance-none focus:outline-none focus:ring-2 focus:ring-[#1B4332] disabled:opacity-60"
              >
                {APP_AREA_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
              <ChevronDown
                className="w-4 h-4 text-[#1B4332]/60 pointer-events-none absolute right-3.5 top-1/2 -translate-y-1/2"
                aria-hidden="true"
              />
            </div>
          </div>

          {/* Follow-Up Contact */}
          {isCloudMode ? (
            <label
              htmlFor="feedback-allow-followup"
              className="flex items-start gap-3 p-3.5 rounded-2xl bg-[#FAF8F5] border border-[#1B4332]/10 hover:border-[#1B4332]/25 cursor-pointer transition min-h-[44px]"
            >
              <input
                id="feedback-allow-followup"
                type="checkbox"
                disabled={submitting}
                checked={Boolean(draft.allowContact)}
                onChange={(e) =>
                  onDraftChange((prev) => ({ ...prev, allowContact: e.target.checked }))
                }
                className="w-4 h-4 mt-0.5 accent-[#1B4332] shrink-0"
              />
              <span className="min-w-0">
                <span className="block text-xs font-bold text-[#1B4332]">
                  Okay to email me about this
                </span>
                <span className="block text-[11px] text-[#1F2933]/70 mt-0.5 break-all">
                  {userEmail
                    ? `Only used to follow up at ${userEmail}—never marketing.`
                    : 'Uses your account email only for this note—never marketing.'}
                </span>
              </span>
            </label>
          ) : (
            <div>
              <label
                htmlFor="feedback-reply-email"
                className="block text-[11px] font-semibold uppercase tracking-wider text-[#1B4332]/75 mb-1.5"
              >
                Email for follow-up{' '}
                <span className="normal-case font-normal text-[#1F2933]/60">(optional)</span>
              </label>
              <input
                ref={emailRef}
                id="feedback-reply-email"
                type="email"
                inputMode="email"
                autoComplete="email"
                disabled={submitting}
                value={draft.demoReplyEmail}
                onChange={(e) => {
                  onDraftChange((prev) => ({ ...prev, demoReplyEmail: e.target.value }));
                  if (validationError?.field === 'email') setValidationError(null);
                  if (submitError) setSubmitError(null);
                }}
                placeholder="you@example.com — leave blank to send anonymously"
                aria-invalid={validationError?.field === 'email'}
                aria-describedby={
                  validationError?.field === 'email' ? 'feedback-email-error' : undefined
                }
                className={`w-full min-h-[44px] px-3.5 py-2.5 rounded-xl bg-[#FAF8F5] border text-base sm:text-sm text-[#1F2933] placeholder:text-[#1F2933]/45 focus:outline-none focus:ring-2 disabled:opacity-60 ${
                  validationError?.field === 'email'
                    ? 'border-red-500 bg-red-50/30 focus:ring-red-600'
                    : 'border-[#1B4332]/15 focus:ring-[#1B4332]'
                }`}
              />
              {validationError?.field === 'email' && (
                <p
                  id="feedback-email-error"
                  role="alert"
                  className="text-xs font-medium text-red-700 mt-1.5"
                >
                  {validationError.text}
                </p>
              )}
            </div>
          )}

          {/* Submission Error Banner (Preserves 100% of draft text) */}
          {submitError && (
            <div
              role="alert"
              className={`rounded-xl px-3.5 py-3 border text-xs font-medium flex items-start gap-2.5 ${
                isAmberError
                  ? 'bg-amber-50 border-amber-300/80 text-amber-950'
                  : 'bg-red-50 border-red-200 text-red-800'
              }`}
            >
              {submitError.code === 'OFFLINE' ? (
                <WifiOff className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
              ) : (
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
              )}
              <span>{submitError.text}</span>
            </div>
          )}

          {/* Actions */}
          <div className="flex flex-col-reverse sm:flex-row sm:items-center sm:justify-end gap-2.5 pt-1">
            <button
              type="button"
              disabled={submitting}
              onClick={handleRequestClose}
              className="w-full sm:w-auto min-h-[44px] px-4 py-2.5 rounded-xl border border-[#1B4332]/15 text-[#1B4332] text-sm font-semibold hover:bg-[#FAF8F5] disabled:opacity-50 transition"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="w-full sm:w-auto sm:min-w-[168px] min-h-[44px] px-5 py-2.5 rounded-xl bg-[#1B4332] hover:bg-[#2D6A4F] disabled:opacity-60 text-white text-sm font-semibold flex items-center justify-center gap-2 transition shadow-sm"
            >
              {submitting ? (
                <>
                  <RefreshCw className="w-4 h-4 animate-spin" aria-hidden="true" />
                  Sending…
                </>
              ) : (
                <>
                  <Send className="w-4 h-4" aria-hidden="true" />
                  {submitError ? 'Try Again' : 'Send Feedback'}
                </>
              )}
            </button>
          </div>

          {/* Transparent 1-line Disclosure Footer */}
          <p className="text-[11px] leading-relaxed text-[#1F2933]/70 pt-3 border-t border-[#1B4332]/10 flex items-start gap-1.5">
            <Info className="w-3.5 h-3.5 text-[#1B4332]/60 shrink-0 mt-0.5" aria-hidden="true" />
            <span>
              Includes app version, current screen, sync mode &amp; device type—never your trip notes or visited list.
            </span>
          </p>
        </form>
      </div>
    </div>
  );
}
