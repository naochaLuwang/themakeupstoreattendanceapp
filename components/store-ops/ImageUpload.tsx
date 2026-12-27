'use client';

import { useRef, useState } from 'react';
import { Camera, ImageIcon, Loader2, Upload, X } from 'lucide-react';
import { prepareImage } from '@/lib/store-ops/image-compression';
import { removeDraftImage } from '@/app/actions/store-ops/media';
import StoreImage from './StoreImage';

interface ImageUploadProps {
    images: string[];
    onChange: (urls: string[]) => void;
    maxImages?: number;
    uploadAction: (formData: FormData) => Promise<{ success?: boolean; url?: string; error?: string }>;
}

export default function ImageUpload({ images, onChange, maxImages = 5, uploadAction }: ImageUploadProps) {
    const [uploading, setUploading] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const cameraInputRef = useRef<HTMLInputElement>(null);
    const galleryInputRef = useRef<HTMLInputElement>(null);
    const locked = useRef(false);

    const handleUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
        const files = e.target.files;
        if (!files || files.length === 0 || locked.current) return;
        locked.current = true;

        setError(null);
        setUploading(true);

        const next = [...images];
        try {
            if (files.length > maxImages - next.length) {
                setError(`You can attach up to ${maxImages} photos. Extra files were skipped.`);
            }
            for (const source of Array.from(files).slice(0, Math.max(0, maxImages - next.length))) {
                const prepared = await prepareImage(source);
                const formData = new FormData();
                formData.append('file', prepared.file);
                formData.append('thumbnail', prepared.thumbnail);
                const result = await uploadAction(formData);
                if (!result.success || !result.url) throw new Error(result.error || 'Upload failed');
                next.push(result.url);
                onChange([...next]);
            }
        } catch (cause) {
            setError(cause instanceof Error ? cause.message : 'Could not upload this photo.');
        } finally {
            locked.current = false;
            setUploading(false);
            if (cameraInputRef.current) cameraInputRef.current.value = '';
            if (galleryInputRef.current) galleryInputRef.current.value = '';
        }
    };

    const removeImage = async (index: number) => {
        if (locked.current) return;
        locked.current = true;
        setUploading(true);
        setError(null);
        try {
            const result = await removeDraftImage(images[index]);
            if (result.error) setError('Stored photo will be removed when you save.');
            onChange(images.filter((_, position) => position !== index));
        } catch {
            setError('Photo could not be removed. Please retry.');
        } finally {
            locked.current = false;
            setUploading(false);
        }
    };

    const canAddMore = images.length < maxImages;

    return (
        <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-medium" style={{ color: 'var(--store-secondary)' }}>
                    Photos ({images.length}/{maxImages})
                </span>
                {uploading && (
                    <span className="inline-flex items-center gap-1.5 text-xs" style={{ color: 'var(--store-accent-ink)' }}>
                        <Loader2 size={13} className="animate-spin" aria-hidden />
                        Uploading…
                    </span>
                )}
            </div>

            {canAddMore && (
                <div className="grid grid-cols-2 gap-2">
                    <button
                        type="button"
                        onClick={() => cameraInputRef.current?.click()}
                        disabled={uploading}
                        className="flex min-h-[46px] items-center justify-center gap-2 rounded-xl px-3 text-sm font-medium transition-opacity disabled:opacity-50"
                        style={{
                            background: 'var(--store-accent-soft)',
                            color: 'var(--store-accent-ink)',
                            border: '1px solid color-mix(in srgb, var(--store-accent) 28%, var(--store-border))',
                        }}
                    >
                        <Camera size={16} aria-hidden />
                        <span>Take photo</span>
                    </button>

                    <button
                        type="button"
                        onClick={() => galleryInputRef.current?.click()}
                        disabled={uploading}
                        className="flex min-h-[46px] items-center justify-center gap-2 rounded-xl border px-3 text-sm font-medium transition-colors hover:bg-[var(--store-raised)] disabled:opacity-50"
                        style={{
                            borderColor: 'var(--store-border)',
                            background: 'var(--store-surface)',
                            color: 'var(--store-ink)',
                        }}
                    >
                        <Upload size={15} aria-hidden />
                        <span>Gallery</span>
                    </button>
                </div>
            )}

            <input
                ref={cameraInputRef}
                type="file"
                accept="image/jpeg,image/png,image/webp"
                capture="environment"
                onChange={(e) => void handleUpload(e)}
                className="hidden"
                aria-label="Take a photo"
            />
            <input
                ref={galleryInputRef}
                type="file"
                accept="image/jpeg,image/png,image/webp"
                multiple={maxImages - images.length > 1}
                onChange={(e) => void handleUpload(e)}
                className="hidden"
                aria-label="Upload from gallery"
            />

            {error && (
                <p
                    role="alert"
                    className="rounded-lg border px-3 py-2 text-xs"
                    style={{
                        borderColor: 'var(--store-negative)',
                        background: 'var(--store-negative-soft)',
                        color: 'var(--store-negative)',
                    }}
                >
                    {error}
                </p>
            )}

            {images.length > 0 ? (
                <div className="grid grid-cols-3 gap-2 sm:grid-cols-4">
                    {images.map((url, idx) => (
                        <div
                            key={`${url}-${idx}`}
                            className="relative aspect-square overflow-hidden rounded-xl border"
                            style={{ borderColor: 'var(--store-border)', background: 'var(--store-canvas)' }}
                        >
                            <StoreImage
                                src={url}
                                alt={`Uploaded photo ${idx + 1}`}
                                className="h-full w-full object-cover"
                            />
                            <button
                                type="button"
                                onClick={() => void removeImage(idx)}
                                disabled={uploading}
                                aria-label={`Remove photo ${idx + 1}`}
                                className="absolute right-1.5 top-1.5 flex h-7 w-7 items-center justify-center rounded-full shadow-sm transition-opacity disabled:opacity-50"
                                style={{ background: 'rgb(23 25 23 / 78%)', color: '#fff' }}
                            >
                                <X size={14} aria-hidden />
                            </button>
                        </div>
                    ))}
                </div>
            ) : (
                <div
                    className="flex items-center justify-center gap-2 rounded-xl border border-dashed py-4 text-xs"
                    style={{ borderColor: 'var(--store-border)', color: 'var(--store-muted)' }}
                >
                    <ImageIcon size={15} aria-hidden />
                    <span>No photos added yet</span>
                </div>
            )}
        </div>
    );
}
