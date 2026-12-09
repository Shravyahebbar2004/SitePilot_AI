import { useEffect, useRef, useState, type FormEvent } from 'react';
import { AlertCircle, ArrowRight, FileText, Loader2, Lock, Mic, MicOff, Sparkles } from 'lucide-react';
import type { ProjectCreatePayload } from '../types/project';

const WEBSITE_CATEGORIES = [
  { value: '', label: 'Auto-detect / Not sure yet' },
  { value: 'business_portfolio', label: 'Business / Portfolio' },
  { value: 'restaurant', label: 'Restaurant / Hospitality' },
  { value: 'salon_service', label: 'Service / Booking' },
  { value: 'catalogue_ecommerce', label: 'Product Catalogue / E-Commerce' },
];

const SAMPLE_REQUESTS = [
  {
    label: 'Vague bakery request',
    businessName: 'Sunrise Bakery',
    businessType: '',
    text: 'I need a modern website for my bakery so customers can see our cakes and contact us easily.',
  },
  {
    label: 'Clothing store catalogue',
    businessName: 'Loom Apparel',
    businessType: 'catalogue_ecommerce',
    text: 'I own a clothing store and want a website to display my products.',
  },
  {
    label: 'Restaurant bookings',
    businessName: 'Spice Garden',
    businessType: 'restaurant',
    text: 'We want a clean website to show our menu and let people book tables online.',
  },
  {
    label: 'Potential conflict',
    businessName: 'Members Studio',
    businessType: 'business_portfolio',
    text: 'Only members can view the portfolio, and all pages must be public for search engines.',
  },
];

interface SpeechRecognitionAlternativeLike {
  transcript: string;
}

interface SpeechRecognitionResultLike {
  isFinal: boolean;
  0: SpeechRecognitionAlternativeLike;
}

interface SpeechRecognitionEventLike {
  resultIndex: number;
  results: ArrayLike<SpeechRecognitionResultLike>;
}

interface SpeechRecognitionLike {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  onerror: ((event: { error: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

interface SpeechWindow extends Window {
  SpeechRecognition?: new () => SpeechRecognitionLike;
  webkitSpeechRecognition?: new () => SpeechRecognitionLike;
}

interface IntakeFormProps {
  onCreateProject: (
    payload: ProjectCreatePayload,
    runAnalysisImmediately: boolean
  ) => Promise<void>;
}

export function IntakeForm({ onCreateProject }: IntakeFormProps) {
  const [businessName, setBusinessName] = useState('');
  const [businessType, setBusinessType] = useState('');
  const [contact, setContact] = useState('');
  const [originalRequest, setOriginalRequest] = useState('');
  const [submittingMode, setSubmittingMode] = useState<'analyze' | 'draft' | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Voice-to-text dictation (Web Speech API)
  const [isListening, setIsListening] = useState(false);
  const [voiceNote, setVoiceNote] = useState<string | null>(null);
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);

  const speechSupported =
    typeof window !== 'undefined' &&
    Boolean((window as SpeechWindow).SpeechRecognition || (window as SpeechWindow).webkitSpeechRecognition);

  useEffect(() => {
    return () => {
      recognitionRef.current?.stop();
    };
  }, []);

  const toggleVoiceDictation = () => {
    setVoiceNote(null);
    if (isListening) {
      recognitionRef.current?.stop();
      setIsListening(false);
      return;
    }

    const speechWin = window as SpeechWindow;
    const SpeechCtor = speechWin.SpeechRecognition || speechWin.webkitSpeechRecognition;
    if (!SpeechCtor) {
      setVoiceNote('Voice dictation is supported in Chrome and Edge browsers.');
      return;
    }

    const recognition = new SpeechCtor();
    recognition.continuous = true;
    recognition.interimResults = false;
    recognition.lang = 'en-US';

    recognition.onresult = (event) => {
      let transcript = '';
      for (let i = event.resultIndex; i < event.results.length; i += 1) {
        if (event.results[i].isFinal) {
          transcript += `${event.results[i][0].transcript.trim()} `;
        }
      }
      if (transcript.trim()) {
        setOriginalRequest((prev) =>
          prev.trim() ? `${prev.trim()} ${transcript.trim()}` : transcript.trim()
        );
      }
    };

    recognition.onerror = (event) => {
      setIsListening(false);
      if (event.error === 'not-allowed') {
        setVoiceNote('Microphone access was blocked. Allow microphone permission to dictate.');
      } else if (event.error !== 'aborted') {
        setVoiceNote(`Voice dictation stopped (${event.error}).`);
      }
    };

    recognition.onend = () => {
      setIsListening(false);
    };

    recognitionRef.current = recognition;
    recognition.start();
    setIsListening(true);
  };

  const submitForm = async (runAnalysis: boolean) => {
    setError(null);
    if (isListening) {
      recognitionRef.current?.stop();
      setIsListening(false);
    }

    if (!originalRequest.trim()) {
      setError("Please paste or dictate the client's original website request.");
      return;
    }

    setSubmittingMode(runAnalysis ? 'analyze' : 'draft');
    try {
      await onCreateProject(
        {
          business_name: businessName.trim() || undefined,
          business_type: businessType || undefined,
          contact: contact.trim() || undefined,
          original_request: originalRequest,
        },
        runAnalysis
      );
      setBusinessName('');
      setBusinessType('');
      setContact('');
      setOriginalRequest('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save or analyse project.');
    } finally {
      setSubmittingMode(null);
    }
  };

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    await submitForm(true);
  };

  const isSubmitting = submittingMode !== null;

  return (
    <section
      aria-labelledby="intake-heading"
      className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8"
    >
      <div className="mb-6">
        <span className="inline-flex items-center gap-1.5 rounded-full bg-slate-100 px-2.5 py-1 text-xs font-medium text-slate-700">
          <FileText className="h-3.5 w-3.5" aria-hidden="true" />
          Screen 1 • Client Request Intake
        </span>
        <h1 id="intake-heading" className="mt-2 text-2xl font-bold tracking-tight text-slate-900">
          Turn your website idea into a clear project brief
        </h1>
        <p className="mt-1 text-sm text-slate-600">
          Paste or dictate the client&apos;s informal message below. Business details are optional;
          the exact original wording is preserved immutably before AI extraction begins.
        </p>
      </div>

      {/* Quick Scenario Examples */}
      <div className="mb-5">
        <p className="mb-2 text-xs font-medium text-slate-500">Try a sample client request:</p>
        <div className="flex flex-wrap gap-2">
          {SAMPLE_REQUESTS.map((sample) => (
            <button
              key={sample.label}
              type="button"
              disabled={isSubmitting}
              onClick={() => {
                setBusinessName(sample.businessName);
                setBusinessType(sample.businessType);
                setOriginalRequest(sample.text);
                setError(null);
              }}
              className="rounded-full border border-slate-200 bg-slate-50 px-3 py-1 text-xs font-medium text-slate-700 transition hover:border-blue-300 hover:bg-blue-50 hover:text-blue-700 disabled:opacity-50"
            >
              {sample.label}
            </button>
          ))}
        </div>
      </div>

      {error && (
        <div
          role="alert"
          className="mb-5 flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 p-3.5 text-sm text-red-800"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-600" aria-hidden="true" />
          <span>{error}</span>
        </div>
      )}

      <form onSubmit={handleSubmit} className="space-y-5">
        <div className="grid gap-4 sm:grid-cols-3">
          <div>
            <label htmlFor="business-name" className="block text-sm font-medium text-slate-700">
              Business name <span className="font-normal text-slate-400">(optional)</span>
            </label>
            <input
              id="business-name"
              type="text"
              maxLength={200}
              disabled={isSubmitting}
              value={businessName}
              onChange={(e) => setBusinessName(e.target.value)}
              placeholder="e.g., Sunrise Bakery"
              className="mt-1 block w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 disabled:bg-slate-50"
            />
          </div>

          <div>
            <label htmlFor="business-type" className="block text-sm font-medium text-slate-700">
              Website archetype <span className="font-normal text-slate-400">(optional)</span>
            </label>
            <select
              id="business-type"
              disabled={isSubmitting}
              value={businessType}
              onChange={(e) => setBusinessType(e.target.value)}
              className="mt-1 block w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-600 disabled:bg-slate-50"
            >
              {WEBSITE_CATEGORIES.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="client-contact" className="block text-sm font-medium text-slate-700">
              Client contact <span className="font-normal text-slate-400">(email or WhatsApp)</span>
            </label>
            <input
              id="client-contact"
              type="text"
              maxLength={200}
              disabled={isSubmitting}
              value={contact}
              onChange={(e) => setContact(e.target.value)}
              placeholder="client@bakery.com or +91..."
              className="mt-1 block w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 disabled:bg-slate-50"
            />
          </div>
        </div>

        <div>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <label htmlFor="original-request" className="block text-sm font-medium text-slate-700">
              Client&apos;s original request <span className="text-red-600">*</span>
            </label>
            <div className="flex items-center gap-3">
              {speechSupported && (
                <button
                  type="button"
                  disabled={isSubmitting}
                  onClick={toggleVoiceDictation}
                  className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-semibold transition ${
                    isListening
                      ? 'border-red-300 bg-red-50 text-red-700'
                      : 'border-blue-200 bg-blue-50 text-blue-700 hover:bg-blue-100'
                  }`}
                >
                  {isListening ? (
                    <>
                      <MicOff className="h-3.5 w-3.5 animate-pulse" aria-hidden="true" />
                      Stop dictation
                    </>
                  ) : (
                    <>
                      <Mic className="h-3.5 w-3.5" aria-hidden="true" />
                      Voice dictate
                    </>
                  )}
                </button>
              )}
              <span className="text-xs text-slate-500">
                {originalRequest.length.toLocaleString()} / 15,000 chars
              </span>
            </div>
          </div>

          {isListening && (
            <p role="status" className="mt-1.5 text-xs font-medium text-red-700">
              Listening... speak the client&apos;s website request clearly; pauses append to the box
              below.
            </p>
          )}
          {voiceNote && <p className="mt-1.5 text-xs text-amber-700">{voiceNote}</p>}

          <textarea
            id="original-request"
            required
            rows={7}
            maxLength={15000}
            disabled={isSubmitting}
            value={originalRequest}
            onChange={(e) => setOriginalRequest(e.target.value)}
            placeholder="Paste or voice-dictate the client's original request here... e.g., I own a clothing store and want a modern website to display my products so customers can contact us easily."
            className="mt-1.5 block w-full rounded-lg border border-slate-300 px-3.5 py-2.5 text-sm leading-relaxed text-slate-900 placeholder:text-slate-400 focus:border-blue-600 disabled:bg-slate-50"
          />
        </div>

        <div className="flex flex-col items-start justify-between gap-3 border-t border-slate-100 pt-4 sm:flex-row sm:items-center">
          <p className="inline-flex items-center gap-1.5 text-xs text-slate-500">
            <Lock className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
            Original request is saved immutably first. AI output is always a draft for human review.
          </p>

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              disabled={isSubmitting}
              onClick={() => void submitForm(false)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-4 py-2.5 text-sm font-medium text-slate-700 transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {submittingMode === 'draft' ? 'Saving...' : 'Save draft only'}
            </button>

            <button
              type="submit"
              disabled={isSubmitting}
              className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {submittingMode === 'analyze' ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                  Analysing request...
                </>
              ) : (
                <>
                  <Sparkles className="h-4 w-4" aria-hidden="true" />
                  Analyse request
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </>
              )}
            </button>
          </div>
        </div>
      </form>
    </section>
  );
}
