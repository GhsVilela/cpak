'use client';

import { useState, useRef, useEffect } from 'react';
import { getImageUrl as getResolvedImageUrl } from '../services/imageUrl';

interface Game {
  _id: string;
  gameId: string;
  title: string;
  customTitle?: string;
  platform: string;
  capsuleImagePath?: string;
  iconImagePath?: string;
  heroImagePath?: string;
}

interface GameEditModalProps {
  game: Game;
  onClose: () => void;
  onSave: (updates: { customTitle?: string | null; images?: { type: string; file: File }[]; deleteImages?: string[] }) => Promise<void>;
}

export default function GameEditModal({ game, onClose, onSave }: GameEditModalProps) {
  const [customTitle, setCustomTitle] = useState(game.customTitle || game.title);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  // Image preview state
  const [iconPreview, setIconPreview] = useState<string | null>(null);
  const [heroPreview, setHeroPreview] = useState<string | null>(null);
  const [capsulePreview, setCapsulePreview] = useState<string | null>(null);
  const [iconFile, setIconFile] = useState<File | null>(null);
  const [heroFile, setHeroFile] = useState<File | null>(null);
  const [capsuleFile, setCapsuleFile] = useState<File | null>(null);
  const [deletedImages, setDeletedImages] = useState<Set<string>>(new Set());

  const iconInputRef = useRef<HTMLInputElement>(null);
  const heroInputRef = useRef<HTMLInputElement>(null);
  const capsuleInputRef = useRef<HTMLInputElement>(null);

  // Lock body scroll while modal is open
  useEffect(() => {
    const originalOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = originalOverflow;
    };
  }, []);

  const MAX_FILE_SIZE = 10 * 1024 * 1024; // 10MB

  const handleFileSelect = (type: 'icon' | 'hero' | 'capsule', file: File | null) => {
    if (!file) return;

    if (file.size > MAX_FILE_SIZE) {
      setError(`File exceeds 10MB limit`);
      return;
    }

    if (!file.type.startsWith('image/')) {
      setError('Please select a valid image file');
      return;
    }

    setError('');
    if (type === 'icon') {
      setIconFile(file);
    } else if (type === 'hero') {
      setHeroFile(file);
    } else {
      setCapsuleFile(file);
    }

    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result !== 'string' || !reader.result.startsWith('data:image/')) {
        setError('Please select a valid image file');
        return;
      }
      const previewUrl = reader.result;
      if (type === 'icon') {
        setIconPreview(previewUrl);
      } else if (type === 'hero') {
        setHeroPreview(previewUrl);
      } else {
        setCapsulePreview(previewUrl);
      }
    };
    reader.onerror = () => setError('Failed to read image file');
    reader.readAsDataURL(file);
  };

  const getImageUrl = (imagePath?: string) => {
    if (!imagePath) return null;
    return getResolvedImageUrl(imagePath) ?? null;
  };

  const handleDeleteImage = (type: 'icon' | 'hero' | 'capsule') => {
    setDeletedImages((prev) => new Set(prev).add(type));
    // Clear any pending upload for this type
    if (type === 'icon') { setIconFile(null); setIconPreview(null); }
    if (type === 'hero') { setHeroFile(null); setHeroPreview(null); }
    if (type === 'capsule') { setCapsuleFile(null); setCapsulePreview(null); }
  };

  const handleUndoDelete = (type: string) => {
    setDeletedImages((prev) => { const next = new Set(prev); next.delete(type); return next; });
  };

  const isImageAvailable = (type: 'icon' | 'hero' | 'capsule') => {
    if (deletedImages.has(type)) return false;
    if (type === 'icon') return !!(iconPreview || game.iconImagePath);
    if (type === 'hero') return !!(heroPreview || game.heroImagePath);
    return !!(capsulePreview || game.capsuleImagePath);
  };

  const handleSave = async () => {
    setSaving(true);
    setError('');

    try {
      const titleChanged = customTitle !== (game.customTitle || game.title);
      const images: { type: string; file: File }[] = [];
      if (iconFile) images.push({ type: 'icon', file: iconFile });
      if (heroFile) images.push({ type: 'hero', file: heroFile });
      if (capsuleFile) images.push({ type: 'capsule', file: capsuleFile });

      // Only include deletions for images that aren't being replaced by an upload
      const deleteList = [...deletedImages].filter(
        (type) => !images.some((img) => img.type === type)
      );

      await onSave({
        customTitle: titleChanged ? (customTitle.trim() === game.title ? null : customTitle.trim()) : undefined,
        images: images.length > 0 ? images : undefined,
        deleteImages: deleteList.length > 0 ? deleteList : undefined,
      });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save changes');
    } finally {
      setSaving(false);
    }
  };

  const handleResetTitle = () => {
    setCustomTitle(game.title);
  };

  return (
    <div className="fixed inset-0 z-[100] flex items-end justify-center bg-black/75 p-4 backdrop-blur-sm sm:items-center" onClick={onClose}>
      <div
        className="panel max-h-[90dvh] w-full max-w-2xl overflow-y-auto !rounded-[24px] p-5 sm:p-6"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between mb-5">
          <h2 className="section-title text-lg">Edit Game</h2>
          <button onClick={onClose} className="flex h-9 w-9 items-center justify-center rounded-full text-ink-subtle transition hover:bg-white/[0.06] hover:text-ink" aria-label="Close">
            <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
        </div>

        {/* Title edit */}
        <div className="mb-5">
          <label className="field-label">Display Title</label>
          <div className="flex gap-2">
            <input
              type="text"
              value={customTitle}
              onChange={(e) => setCustomTitle(e.target.value)}
              className="field flex-1"
            />
            {customTitle !== game.title && (
              <button
                onClick={handleResetTitle}
                className="btn btn-secondary btn-sm"
                title="Reset to original title"
              >
                Reset
              </button>
            )}
          </div>
          <p className="field-hint">Original: {game.title}</p>
        </div>

        {/* Image previews and uploads */}
        <div className="space-y-4 mb-5">
          {/* Icon */}
          <div>
            <label className="field-label">Icon (64×64)</label>
            <div className="flex items-center gap-4">
              <div className="h-16 w-16 shrink-0 overflow-hidden rounded-xl border border-white/[0.07] bg-white/[0.035]">
                {deletedImages.has('icon') ? (
                  <div className="w-full h-full flex items-center justify-center text-rose-300 text-xs">Deleted</div>
                ) : iconPreview ? (
                  <img src={iconPreview} alt="Icon preview" className="w-full h-full object-cover" />
                ) : getImageUrl(game.iconImagePath) ? (
                  <img src={getImageUrl(game.iconImagePath)!} alt="Current icon" className="w-full h-full object-cover" />
                ) : (
                  <div className="w-full h-full flex items-center justify-center text-ink-subtle text-2xl font-bold">
                    {game.title[0]}
                  </div>
                )}
              </div>
              <input
                ref={iconInputRef}
                type="file"
                accept="image/*"
                className="hidden"
                onChange={(e) => handleFileSelect('icon', e.target.files?.[0] || null)}
              />
              <button
                onClick={() => iconInputRef.current?.click()}
                className="btn btn-secondary btn-sm"
              >
                Upload Icon
              </button>
              {deletedImages.has('icon') ? (
                <button
                  onClick={() => handleUndoDelete('icon')}
                  className="btn btn-ghost btn-sm !text-amber-300"
                >
                  Undo
                </button>
              ) : isImageAvailable('icon') && (
                <button
                  onClick={() => handleDeleteImage('icon')}
                  className="btn btn-ghost btn-sm !text-rose-300"
                >
                  Delete
                </button>
              )}
            </div>
          </div>

          {/* Hero */}
          <div>
            <label className="field-label">Hero Banner (1920×620)</label>
            <div className="space-y-2">
              <div className="aspect-[16/5] w-full overflow-hidden rounded-xl border border-white/[0.07] bg-white/[0.035]">
                {deletedImages.has('hero') ? (
                  <div className="w-full h-full flex items-center justify-center text-rose-300 text-sm">Deleted</div>
                ) : heroPreview ? (
                  <img src={heroPreview} alt="Hero preview" className="w-full h-full object-cover" />
                ) : getImageUrl(game.heroImagePath) ? (
                  <img src={getImageUrl(game.heroImagePath)!} alt="Current hero" className="w-full h-full object-cover" />
                ) : (
                  <div className="w-full h-full flex items-center justify-center text-ink-subtle text-sm">No hero image</div>
                )}
              </div>
              <div className="flex gap-2">
                <input
                  ref={heroInputRef}
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={(e) => handleFileSelect('hero', e.target.files?.[0] || null)}
                />
                <button
                  onClick={() => heroInputRef.current?.click()}
                  className="btn btn-secondary btn-sm"
                >
                  Upload Hero
                </button>
                {deletedImages.has('hero') ? (
                  <button
                    onClick={() => handleUndoDelete('hero')}
                    className="btn btn-ghost btn-sm !text-amber-300"
                  >
                    Undo
                  </button>
                ) : isImageAvailable('hero') && (
                  <button
                    onClick={() => handleDeleteImage('hero')}
                    className="btn btn-ghost btn-sm !text-rose-300"
                  >
                    Delete
                  </button>
                )}
              </div>
            </div>
          </div>

          {/* Capsule */}
          <div>
            <label className="field-label">Capsule (600×900)</label>
            <div className="flex items-start gap-4">
              <div className="h-36 w-24 shrink-0 overflow-hidden rounded-xl border border-white/[0.07] bg-white/[0.035]">
                {deletedImages.has('capsule') ? (
                  <div className="w-full h-full flex items-center justify-center text-rose-300 text-xs">Deleted</div>
                ) : capsulePreview ? (
                  <img src={capsulePreview} alt="Capsule preview" className="w-full h-full object-cover" />
                ) : getImageUrl(game.capsuleImagePath) ? (
                  <img src={getImageUrl(game.capsuleImagePath)!} alt="Current capsule" className="w-full h-full object-cover" />
                ) : (
                  <div className="w-full h-full flex items-center justify-center text-ink-subtle text-sm">No image</div>
                )}
              </div>
              <div className="flex flex-col gap-2">
                <input
                  ref={capsuleInputRef}
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={(e) => handleFileSelect('capsule', e.target.files?.[0] || null)}
                />
                <button
                  onClick={() => capsuleInputRef.current?.click()}
                  className="btn btn-secondary btn-sm"
                >
                  Upload Capsule
                </button>
                {deletedImages.has('capsule') ? (
                  <button
                    onClick={() => handleUndoDelete('capsule')}
                    className="btn btn-ghost btn-sm !text-amber-300"
                  >
                    Undo
                  </button>
                ) : isImageAvailable('capsule') && (
                  <button
                    onClick={() => handleDeleteImage('capsule')}
                    className="btn btn-ghost btn-sm !text-rose-300"
                  >
                    Delete
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>

        {/* Error */}
        {error && (
          <div className="notice notice-danger mb-4">{error}</div>
        )}

        {/* Action buttons */}
        <div className="flex justify-end gap-3">
          <button
            onClick={onClose}
            className="btn btn-secondary"
            disabled={saving}
          >
            Cancel
          </button>
          <button
            onClick={handleSave}
            className="btn btn-primary"
            disabled={saving}
          >
            {saving ? 'Saving...' : 'Save Changes'}
          </button>
        </div>
      </div>
    </div>
  );
}
