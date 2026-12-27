import React, { useState, useRef } from 'react';
import { X, Trash2, Upload } from '../ui/icons';
import { motion } from 'framer-motion';
import { useWorkStore } from '../../store/useWorkStore';
import { useToastStore } from '../../store/useToastStore';
import { useAuthStore } from '../../store/useAuthStore';
import { useEscape } from '../../lib/useEscape';
import { modalMotion } from '../../lib/motion';
import { useErrorShake } from '../ui/transitions';

interface Props {
  onClose: (createdRoadmapId?: string) => void;
  initialName?: string;
}

type PhaseItem = { name: string; type: 'phase' | 'subtask' };

// ── parsing helpers ────────────────────────────────────────────────────────

function guessType(rawLine: string): 'phase' | 'subtask' {
  if (/^#{1,3}\s/.test(rawLine) || /^\*\*/.test(rawLine)) return 'phase';
  if (/^(\s{2,}|\t|[-*•]\s)/.test(rawLine)) return 'subtask';
  return 'phase';
}

function extractLines(raw: string): PhaseItem[] {
  return raw
    .split(/\r?\n/)
    .filter(l => l.trim().length > 0 && !/^[-*•]$/.test(l.trim()))
    .map(line => ({
      name: line.trim()
        .replace(/^#{1,6}\s+/, '')
        .replace(/\*\*/g, '')
        .replace(/^[-*•]\s+/, '')
        .replace(/^\d+\.\s+/, '')
        .trim(),
      type: guessType(line),
    }))
    .filter(p => p.name.length > 0);
}

async function parseFile(file: File): Promise<PhaseItem[]> {
  const ext = file.name.split('.').pop()?.toLowerCase() ?? '';

  if (['txt', 'md', 'csv'].includes(ext)) {
    return extractLines(await file.text());
  }
  if (['doc', 'docx'].includes(ext)) {
    const mammoth = await import('mammoth');
    const result = await mammoth.extractRawText({ arrayBuffer: await file.arrayBuffer() });
    return extractLines(result.value);
  }
  if (ext === 'pdf') {
    const pdfjs = await import('pdfjs-dist');
    pdfjs.GlobalWorkerOptions.workerSrc = new URL(
      'pdfjs-dist/build/pdf.worker.min.mjs',
      import.meta.url,
    ).toString();
    const pdf = await pdfjs.getDocument({ data: await file.arrayBuffer() }).promise;
    let text = '';
    for (let i = 1; i <= pdf.numPages; i++) {
      const page = await pdf.getPage(i);
      const content = await page.getTextContent();
      text += content.items.map((it) => ('str' in it ? it.str : '')).join(' ') + '\n';
    }
    return extractLines(text);
  }
  throw new Error(`Unsupported file type: .${ext}`);
}

// ── component ──────────────────────────────────────────────────────────────

export default function CreateRoadmapModal({ onClose, initialName = '' }: Props) {

  const createRoadmap = useWorkStore(s => s.createRoadmap);
  const showToast     = useToastStore(s => s.showToast);
  const user          = useAuthStore(s => s.user);

  const [name, setName]                   = useState(initialName);
  const [description, setDescription]     = useState('');
  const [outline, setOutline] = useState('');
  const phases = extractLines(outline);
  const phaseCount = phases.filter(item => item.type === 'phase').length;
  const totalPhases = phaseCount + Number(phases[0]?.type === 'subtask');
  const taskCount = phases.length - phaseCount;
  const editor = useRef<HTMLTextAreaElement>(null);
  const [isSubmitting, setIsSubmitting]   = useState(false);
  const nameErr = useErrorShake();

  const fileInputRef                    = useRef<HTMLInputElement>(null);
  const [isParsing, setIsParsing]       = useState(false);
  const [importedFile, setImportedFile] = useState<string | null>(null);
  const [preview, setPreview]           = useState<PhaseItem[] | null>(null);

  useEscape(() => {
    if (preview) handleCancelImport();
    else if (!isSubmitting) onClose();
  });

  function addDeliverable() {
    const field = editor.current;
    if (!field) return;
    const start = field.selectionStart;
    const pos = outline.lastIndexOf('\n', start - 1) + 1;
    const line = outline.slice(pos).split('\n')[0];
    const prefix = line.trim() ? '\n- ' : '- ';
    const insertAt = pos + line.length;
    setOutline(outline.slice(0, insertAt) + prefix + outline.slice(insertAt));
    requestAnimationFrame(() => {
      field.focus();
      field.setSelectionRange(insertAt + prefix.length, insertAt + prefix.length);
    });
  }

  const handleCreate = async () => {
    if (isSubmitting || isParsing || preview) return;
    if (!name.trim()) { nameErr.showError(); return; }
    setIsSubmitting(true);
    try {
      const newRoadmap = await createRoadmap(
        name.trim(), '#6B7280', user?.email, user?.name,
        description.trim(), phases,
      );
      showToast(`Project Roadmap "${name.trim()}" created`, 'success');
      onClose(newRoadmap.id);
    } catch (err) {
      console.error('[CreateRoadmapModal] error:', err);
      showToast('Could not create the roadmap. Your outline is still here.', 'error');
      setIsSubmitting(false);
    }
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    e.target.value = '';
    setIsParsing(true);
    setImportedFile(file.name);
    try {
      const items = await parseFile(file);
      if (items.length === 0) {
        showToast('No recognisable lines found in the file.', 'error');
        setImportedFile(null);
      } else {
        setPreview(items);
      }
    } catch (err: unknown) {
      showToast(err instanceof Error ? err.message : 'Failed to parse file', 'error');
      setImportedFile(null);
    } finally {
      setIsParsing(false);
    }
  };

  const handleConfirmImport = () => {
    if (!preview) return;
    const imported = preview.map(item => (item.type === 'phase' ? '' : '- ') + item.name);
    setOutline([outline.trimEnd(), ...imported].filter(Boolean).join('\n'));
    showToast(`Imported ${preview.length} item${preview.length !== 1 ? 's' : ''}`, 'success');
    setPreview(null);
  };

  const handleCancelImport = () => { setPreview(null); setImportedFile(null); };

  const close = () => { if (!isSubmitting) onClose(); };
  return (
    <div className="modal-overlay" onClick={preview ? handleCancelImport : close}>
      <motion.div {...modalMotion} className="modal roadmap-setup" role="dialog" aria-modal="true"
        aria-labelledby="setup-heading" onClick={e => e.stopPropagation()}>
        <header>
          <h2 id="setup-heading">{preview ? 'Review import' : 'Create roadmap'}</h2>
          <button className="wp-icon-ghost" aria-label="Close" onClick={preview ? handleCancelImport : close}><X size={18} /></button>
        </header>
        {preview ? (
          <div className="modal-body setup-review">
            <p>{importedFile} · Select a label to change its type.</p>
            {preview.map((item, i) => (
              <div key={i}>
                <button className="wp-btn wp-btn-ghost" onClick={() => setPreview(preview.map((p, j) =>
                  j === i ? { ...p, type: p.type === 'phase' ? 'subtask' : 'phase' } : p))}>
                  {item.type === 'phase' ? 'Phase' : 'Deliverable'}
                </button>
                <span>{item.name}</span>
                <button aria-label={'Remove ' + item.name} className="wp-icon-ghost"
                  onClick={() => preview.length === 1 ? handleCancelImport() : setPreview(preview.filter((_, j) => i !== j))}>
                  <Trash2 size={15} />
                </button>
              </div>
            ))}
          </div>
        ) : (
          <div className="modal-body setup-body">
            <div ref={nameErr.wrapRef} className="t-input-wrap wp-field-err">
              <label htmlFor="roadmap-name">Project name</label>
              <div ref={nameErr.inputRef} className="t-input">
                <input id="roadmap-name" className="text-input" placeholder="Website launch" autoFocus
                  value={name} maxLength={60} onChange={e => { setName(e.target.value); nameErr.clear(); }}
                  onKeyDown={e => { if (e.key === 'Enter' && !e.nativeEvent.isComposing) handleCreate(); }} />
              </div>
              <p className="t-error-msg">Enter a project name</p>
            </div>
            <details open={description ? true : undefined}>
              <summary>Project goal (optional)</summary>
              <input className="text-input" aria-label="Project goal" maxLength={120} value={description}
                placeholder="What will this project achieve?" onChange={e => setDescription(e.target.value)} />
            </details>
            <div className="setup-row">
              <label htmlFor="roadmap-outline">Outline <span>(optional)</span></label>
              <input ref={fileInputRef} type="file" hidden accept=".pdf,.doc,.docx,.txt,.md,.csv" onChange={handleFileChange} />
              <button className="wp-text-link" disabled={isParsing} onClick={() => fileInputRef.current?.click()}
                title="PDF, DOCX, TXT, Markdown or CSV"><Upload size={15} />{isParsing ? 'Reading file…' : 'Import file'}</button>
            </div>
            <p id="outline-help">Type or paste one phase per line. Start a deliverable with a dash.</p>
            <textarea ref={editor} className="text-input" id="roadmap-outline" aria-describedby="outline-help"
              placeholder={'Planning\n- Confirm scope\n- Assign owners\nLaunch\n- Publish website'}
              value={outline} onChange={e => setOutline(e.target.value)}
              onKeyDown={e => {
                if (e.key !== 'Enter' || e.nativeEvent.isComposing) return;
                if (e.ctrlKey || e.metaKey) { e.preventDefault(); handleCreate(); return; }
                const field = e.currentTarget;
                if (e.shiftKey || field.selectionStart !== field.selectionEnd) return;
                const before = outline.slice(0, field.selectionStart);
                const line = before.slice(before.lastIndexOf('\n') + 1);
                if (!/^\s*[-*•] /.test(line)) return;
                e.preventDefault();
                const empty = line.trim().length === 1;
                field.setRangeText(empty ? '' : '\n- ', empty ? before.length - line.length : before.length, before.length, 'end');
                setOutline(field.value);
                if (field.selectionStart === field.value.length) field.scrollTop = field.scrollHeight;
              }} />
            <div className="setup-row">
              <button className="wp-text-link" onClick={addDeliverable}>+ Deliverable</button>
              <p>{phases.length ? `${totalPhases} phase${totalPhases === 1 ? '' : 's'} · ${taskCount} deliverable${taskCount === 1 ? '' : 's'}` : 'You can add phases later.'}</p>
            </div>
            {phases[0]?.type === 'subtask' && <p>Opening deliverables will go under Phase 1: Planning.</p>}
          </div>
        )}
        <footer>
          <button className="wp-btn wp-btn-ghost" disabled={isSubmitting} onClick={preview ? handleCancelImport : close}>Cancel</button>
          <button className="wp-btn wp-btn-primary" disabled={isParsing || isSubmitting || (!preview && !name.trim())}
            onClick={preview ? handleConfirmImport : handleCreate}>
            {preview ? 'Add to outline' : isSubmitting ? 'Creating…' : 'Create roadmap'}
          </button>
        </footer>
      </motion.div>
    </div>
  );
}
